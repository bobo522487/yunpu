import {
  authMember,
  authOrganization,
  authUser,
  invite,
  organizationJoinRequest,
  project,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  CollaboratedProjectRecord,
  CreateInviteResult,
  CreateProjectInviteInput,
  InviteRecord,
  JoinRequestRecord,
  MemberRole,
  ProjectCollaboratorRole,
  ProjectMemberRecord,
  ResendInviteResult,
  VisibleProjectsPayload,
} from "@yunpu/shared";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { requireProjectAction } from "../../access";
import { isManagerOrgRole } from "../../access-helpers";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, notFound } from "../../lib/errors";
import {
  parseTimestampUuidCursor,
  sliceCursorPage,
} from "../../lib/pagination";
import { isoTimestamp as timestamp } from "../../lib/sql";
import {
  checkResendCooldown,
  parseInviteTarget,
} from "../organization/invite-helpers";
import {
  dispatchTargetedInviteNotification,
  lookupUserByIdentifier,
  mintInviteToken,
  revokeInviteViaFunction,
  rotateInviteViaFunction,
} from "../organization/service";
import {
  getMyPersonBindingMapForProjects,
  getProjectMemberBindingsMap,
} from "../person-binding/service";
import { projectColumns } from "./queries";

const DEFAULT_INVITE_TTL_HOURS = 7 * 24;

function sanitizeEmail(email: string | null | undefined): string {
  if (!email) return "";
  return email.toLowerCase().endsWith(".yunpu.local") ? "" : email;
}

const projectInviteColumns = {
  id: invite.id,
  projectId: invite.projectId,
  kind: invite.kind,
  email: invite.email,
  phone: invite.phone,
  role: invite.role,
  status: invite.status,
  maxUses: invite.maxUses,
  usedCount: invite.usedCount,
  requireApproval: invite.requireApproval,
  lastSentAt: sql<
    string | null
  >`CASE WHEN ${invite.lastSentAt} IS NULL THEN NULL ELSE to_char(${invite.lastSentAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
  expiresAt: timestamp(invite.expiresAt),
  createdAt: timestamp(invite.createdAt),
};

async function getProjectInviteRecord(
  db: TxDatabase,
  projectId: string,
  inviteId: string,
): Promise<InviteRecord | null> {
  const rows = await db
    .select(projectInviteColumns)
    .from(invite)
    .where(and(eq(invite.id, inviteId), eq(invite.projectId, projectId)))
    .limit(1);
  return rows[0] ?? null;
}

async function getProjectMemberRecord(
  db: TxDatabase,
  projectId: string,
  targetUserId: string,
): Promise<ProjectMemberRecord | null> {
  const rows = await db
    .select({
      userId: projectMember.userId,
      name: authUser.name,
      email: authUser.email,
      phoneNumber: authUser.phoneNumber,
      role: projectMember.role,
      joinedAt: timestamp(projectMember.createdAt),
    })
    .from(projectMember)
    .innerJoin(authUser, eq(authUser.id, projectMember.userId))
    .where(
      and(
        eq(projectMember.projectId, projectId),
        eq(projectMember.userId, targetUserId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    email: sanitizeEmail(row.email),
    source: "project",
    isOrgOwner: false,
  };
}

async function getProjectAndOrgName(
  db: TxDatabase,
  projectId: string,
): Promise<{ projectName: string; organizationName: string } | null> {
  const rows = await db
    .select({
      projectName: project.name,
      organizationName: authOrganization.name,
    })
    .from(project)
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, project.organizationId),
    )
    .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * 列出家族所有有效成员（组织核心成员 + 单家族协作者，按 ADR-0075 Q3 合并去重）。
 */
export async function listProjectMembers(
  userId: string,
  projectId: string,
): Promise<{
  items: ProjectMemberRecord[];
  myRole: MemberRole;
  isOrgAdmin: boolean;
}> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const access = await requireProjectAction(db, projectId, userId, "read");

    const projectRows = await db
      .select({
        userId: projectMember.userId,
        name: authUser.name,
        email: authUser.email,
        phoneNumber: authUser.phoneNumber,
        role: projectMember.role,
        joinedAt: timestamp(projectMember.createdAt),
      })
      .from(projectMember)
      .innerJoin(authUser, eq(authUser.id, projectMember.userId))
      .where(eq(projectMember.projectId, projectId))
      .orderBy(desc(projectMember.createdAt));

    const orgRows = await db
      .select({
        userId: authMember.userId,
        name: authUser.name,
        email: authUser.email,
        phoneNumber: authUser.phoneNumber,
        role: authMember.role,
        joinedAt: timestamp(authMember.createdAt),
      })
      .from(authMember)
      .innerJoin(authUser, eq(authUser.id, authMember.userId))
      .where(eq(authMember.organizationId, access.organizationId))
      .orderBy(desc(authMember.createdAt));

    const managerIds = new Set(
      orgRows.filter((r) => isManagerOrgRole(r.role)).map((r) => r.userId),
    );
    const items: ProjectMemberRecord[] = [];
    const seen = new Set<string>();

    // 家族协作者（editor / viewer）
    for (const row of projectRows) {
      if (managerIds.has(row.userId)) continue;
      seen.add(row.userId);
      items.push({
        userId: row.userId,
        name: row.name,
        email: sanitizeEmail(row.email),
        phoneNumber: row.phoneNumber,
        role: row.role,
        source: "project",
        isOrgOwner: false,
        joinedAt: row.joinedAt,
      });
    }

    // 家族所有者 / 管理者（来自 Better Auth auth.member）
    for (const row of orgRows) {
      if (!isManagerOrgRole(row.role) || seen.has(row.userId)) continue;
      seen.add(row.userId);
      items.push({
        userId: row.userId,
        name: row.name,
        email: sanitizeEmail(row.email),
        phoneNumber: row.phoneNumber,
        role: "admin",
        source: "organization",
        isOrgOwner: row.role === "owner",
        joinedAt: row.joinedAt,
      });
    }

    const bindingsMap = await getProjectMemberBindingsMap(db, projectId);
    const enrichedItems = items.map((item) => ({
      ...item,
      boundPerson: bindingsMap.get(item.userId) ?? null,
    }));
    return {
      items: enrichedItems,
      myRole: access.role,
      isOrgAdmin: access.isOrgManager,
    };
  });
}

export async function updateProjectMemberRole(
  userId: string,
  projectId: string,
  targetUserId: string,
  role: ProjectCollaboratorRole,
): Promise<ProjectMemberRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      userId,
      "manage_members",
    );
    const result = await db.execute<{ updated: boolean }>(
      sql`SELECT app.update_project_member_role(${projectId}::uuid, ${targetUserId}::uuid, ${role}) AS updated`,
    );
    const updated = Boolean(
      (result as unknown as { rows: { updated: boolean }[] }).rows[0]?.updated,
    );
    if (!updated) throw notFound();
    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId: userId,
      action: "member.role_change",
      entityType: "user",
      entityId: targetUserId,
      payload: { role },
    });
    const record = await getProjectMemberRecord(db, projectId, targetUserId);
    if (!record) throw notFound();
    return record;
  });
}

export async function removeProjectMember(
  userId: string,
  projectId: string,
  targetUserId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      userId,
      "manage_members",
    );
    const result = await db.execute<{ removed: boolean }>(
      sql`SELECT app.remove_project_member(${projectId}::uuid, ${targetUserId}::uuid) AS removed`,
    );
    await db
      .delete(projectPersonBinding)
      .where(
        and(
          eq(projectPersonBinding.projectId, projectId),
          eq(projectPersonBinding.userId, targetUserId),
        ),
      );
    const removed = Boolean(
      (result as unknown as { rows: { removed: boolean }[] }).rows[0]?.removed,
    );
    if (!removed) throw notFound();
    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId: userId,
      action: "member.revoke",
      entityType: "user",
      entityId: targetUserId,
    });
  });
}

export async function listProjectInvites(
  userId: string,
  projectId: string,
  options: { cursor?: string; limit?: number },
): Promise<{ items: InviteRecord[]; nextCursor: string | null }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireProjectAction(db, projectId, userId, "manage_members");
    const limit = options.limit ?? 50;
    const conditions = [eq(invite.projectId, projectId)];
    if (options.cursor) {
      const { timestamp: createdAt, id } = parseTimestampUuidCursor(
        options.cursor,
      );
      conditions.push(
        sql`(${invite.createdAt}, ${invite.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
      );
    }

    const rows = await db
      .select(projectInviteColumns)
      .from(invite)
      .where(and(...conditions))
      .orderBy(desc(invite.createdAt), desc(invite.id))
      .limit(limit + 1);

    return sliceCursorPage(
      rows,
      limit,
      (last) => `${last.createdAt}|${last.id}`,
    );
  });
}

export async function createProjectInvite(
  userId: string,
  projectId: string,
  values: CreateProjectInviteInput,
  origin: string,
): Promise<CreateInviteResult> {
  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      userId,
      "manage_members",
    );
    const names = await getProjectAndOrgName(db, projectId);
    if (!names) throw notFound();

    const role: ProjectCollaboratorRole = values.role ?? "viewer";
    const ttlHours = values.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    // 轨道 B：家族链接 / 二维码邀请
    if (values.kind === "link") {
      const { token, tokenHash } = mintInviteToken();
      const maxUses = values.maxUses === undefined ? 1 : values.maxUses;
      const requireApproval = Boolean(values.requireApproval);
      const inserted = await db
        .insert(invite)
        .values({
          organizationId: access.organizationId,
          projectId,
          kind: "link",
          email: null,
          phone: null,
          role,
          tokenHash,
          maxUses,
          requireApproval,
          lastSentAt: null,
          expiresAt,
          invitedBy: userId,
        })
        .returning(projectInviteColumns);
      return {
        outcome: "invited",
        invite: inserted[0],
        inviteUrl: `${origin}/#/invite/${token}`,
        delivery: { channel: "link", sent: false },
      };
    }

    // 轨道 A：精准手机号 / 邮箱
    const target = parseInviteTarget(values);
    if (!target.email && !target.phone) {
      throw new AppError("VALIDATION", "请输入有效的手机号或邮箱");
    }

    const existingUser = await lookupUserByIdentifier(db, target);
    if (existingUser) {
      const addRes = await db.execute<{ added: boolean }>(
        sql`SELECT app.direct_add_project_member(${projectId}::uuid, ${existingUser.id}::uuid, ${role}) AS added`,
      );
      const added = Boolean(
        (addRes as unknown as { rows: { added: boolean }[] }).rows[0]?.added,
      );
      if (added) {
        await recordAuditLog(db, {
          organizationId: access.organizationId,
          projectId,
          actorUserId: userId,
          action: "member.grant",
          entityType: "user",
          entityId: existingUser.id,
          payload: { role },
        });
      }
      const projectMemberRow = await getProjectMemberRecord(
        db,
        projectId,
        existingUser.id,
      );
      if (!projectMemberRow) throw notFound();
      return {
        outcome: added ? "added_member" : "already_member",
        projectMember: projectMemberRow,
      };
    }

    const { token, tokenHash } = mintInviteToken();
    const inviteUrl = `${origin}/#/invite/${token}`;

    const targetCond = target.phone
      ? eq(invite.phone, target.phone)
      : target.email
        ? eq(invite.email, target.email)
        : null;
    const existingPendingRows = targetCond
      ? await db
          .select(projectInviteColumns)
          .from(invite)
          .where(
            and(
              eq(invite.projectId, projectId),
              eq(invite.kind, "targeted"),
              eq(invite.status, "pending"),
              targetCond,
            ),
          )
          .limit(1)
      : [];
    const existingPending = existingPendingRows[0] ?? null;

    let record: InviteRecord;
    if (existingPending) {
      await rotateInviteViaFunction(
        db,
        existingPending.id,
        role,
        tokenHash,
        expiresAt,
      );
      const refreshed = await getProjectInviteRecord(
        db,
        projectId,
        existingPending.id,
      );
      if (!refreshed) throw notFound();
      record = refreshed;
    } else {
      const inserted = await db
        .insert(invite)
        .values({
          organizationId: access.organizationId,
          projectId,
          kind: "targeted",
          email: target.email,
          phone: target.phone,
          role,
          tokenHash,
          maxUses: 1,
          requireApproval: false,
          lastSentAt: new Date(),
          expiresAt,
          invitedBy: userId,
        })
        .returning(projectInviteColumns);
      record = inserted[0];
    }

    const delivery = await dispatchTargetedInviteNotification({
      email: target.email,
      phone: target.phone,
      organizationName: `${names.organizationName} · ${names.projectName}`,
      role,
      inviteUrl,
    });

    return {
      outcome: "invited",
      invite: record,
      inviteUrl,
      delivery,
    };
  });
}

export async function resendProjectInvite(
  userId: string,
  projectId: string,
  inviteId: string,
  origin: string,
): Promise<ResendInviteResult> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireProjectAction(db, projectId, userId, "manage_members");
    const names = await getProjectAndOrgName(db, projectId);
    if (!names) throw notFound();

    const existing = await getProjectInviteRecord(db, projectId, inviteId);
    if (!existing || existing.status !== "pending") throw notFound();
    if (existing.kind !== "targeted") {
      throw new AppError("VALIDATION", "仅定向邀请支持重新发送");
    }

    const cooldown = checkResendCooldown(existing.lastSentAt);
    if (!cooldown.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        `发送过于频繁，请 ${cooldown.retryAfterSeconds} 秒后再试`,
        429,
        { retryAfterSeconds: cooldown.retryAfterSeconds },
      );
    }

    const { token, tokenHash } = mintInviteToken();
    const expiresAt = new Date(
      Date.now() + DEFAULT_INVITE_TTL_HOURS * 60 * 60 * 1000,
    );
    await rotateInviteViaFunction(
      db,
      inviteId,
      existing.role,
      tokenHash,
      expiresAt,
    );
    const updated = await getProjectInviteRecord(db, projectId, inviteId);
    if (!updated) throw notFound();

    const inviteUrl = `${origin}/#/invite/${token}`;
    const delivery = await dispatchTargetedInviteNotification({
      email: updated.email,
      phone: updated.phone,
      organizationName: `${names.organizationName} · ${names.projectName}`,
      role: updated.role,
      inviteUrl,
    });

    return { invite: updated, inviteUrl, delivery };
  });
}

export async function revokeProjectInvite(
  userId: string,
  projectId: string,
  inviteId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await requireProjectAction(db, projectId, userId, "manage_members");
    const existing = await getProjectInviteRecord(db, projectId, inviteId);
    if (!existing || existing.status !== "pending") throw notFound();
    await revokeInviteViaFunction(db, inviteId, "");
  });
}

export async function listProjectJoinRequests(
  userId: string,
  projectId: string,
): Promise<JoinRequestRecord[]> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireProjectAction(db, projectId, userId, "manage_members");
    const rows = await db
      .select({
        id: organizationJoinRequest.id,
        organizationId: organizationJoinRequest.organizationId,
        projectId: organizationJoinRequest.projectId,
        projectName: project.name,
        inviteId: organizationJoinRequest.inviteId,
        userId: organizationJoinRequest.userId,
        userName: authUser.name,
        userEmail: authUser.email,
        userPhone: authUser.phoneNumber,
        role: organizationJoinRequest.role,
        status: organizationJoinRequest.status,
        note: organizationJoinRequest.note,
        reviewedAt: sql<
          string | null
        >`CASE WHEN ${organizationJoinRequest.reviewedAt} IS NULL THEN NULL ELSE to_char(${organizationJoinRequest.reviewedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
        createdAt: timestamp(organizationJoinRequest.createdAt),
      })
      .from(organizationJoinRequest)
      .innerJoin(authUser, eq(authUser.id, organizationJoinRequest.userId))
      .leftJoin(project, eq(project.id, organizationJoinRequest.projectId))
      .where(
        and(
          eq(organizationJoinRequest.projectId, projectId),
          eq(organizationJoinRequest.status, "pending"),
        ),
      )
      .orderBy(desc(organizationJoinRequest.createdAt));

    return rows.map((row) => ({
      ...row,
      userEmail: sanitizeEmail(row.userEmail),
    }));
  });
}

export async function reviewProjectJoinRequest(
  userId: string,
  projectId: string,
  requestId: string,
  approve: boolean,
): Promise<{ reviewed: true; approved: boolean }> {
  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      userId,
      "manage_members",
    );
    const existing = await db
      .select({ id: organizationJoinRequest.id })
      .from(organizationJoinRequest)
      .where(
        and(
          eq(organizationJoinRequest.id, requestId),
          eq(organizationJoinRequest.projectId, projectId),
        ),
      )
      .limit(1);
    if (existing.length === 0) throw notFound();

    await db.execute(
      sql`SELECT app.review_join_request(${requestId}::uuid, ${approve})`,
    );
    if (approve) {
      await recordAuditLog(db, {
        organizationId: access.organizationId,
        projectId,
        actorUserId: userId,
        action: "member.grant",
        entityType: "join_request",
        entityId: requestId,
      });
    }
    return { reviewed: true, approved: approve };
  });
}

/**
 * 列出当前用户跨组织被授权的全部「单家族协作」项目（ADR-0075）。
 * 排除用户本身已是组织核心成员的组织，避免与用户自己组织下的家族重复。
 */
async function queryCollaboratedProjectsInTx(
  db: TxDatabase,
  userId: string,
  managedOrgIds: Set<string>,
): Promise<CollaboratedProjectRecord[]> {
  const rows = await db
    .select({
      ...projectColumns,
      organizationName: authOrganization.name,
      myRole: projectMember.role,
    })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, project.organizationId),
    )
    .where(and(eq(projectMember.userId, userId), isNull(project.deletedAt)))
    .orderBy(desc(project.updatedAt), desc(project.id));

  return rows
    .filter((row) => !managedOrgIds.has(row.organizationId))
    .map((row) => ({
      ...row,
      organizationStatus: "active" as const,
      isOrgAdmin: false,
    }));
}

/**
 * 显式可见家族集合入口 `visibleProjects(u)`（ADR-0076）：
 * 返回用户本人个人组织下未软删家族 + 外部被授权协作家族，与 `can(u, 'read', p)` 严格等价。
 */
export async function listVisibleProjects(
  userId: string,
): Promise<VisibleProjectsPayload> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const myMemberships = await db
      .select({
        organizationId: authMember.organizationId,
        role: authMember.role,
      })
      .from(authMember)
      .where(eq(authMember.userId, userId));

    const managedOrgIds = new Set(
      myMemberships
        .filter((m) => isManagerOrgRole(m.role))
        .map((m) => m.organizationId),
    );

    const ownProjects =
      managedOrgIds.size > 0
        ? await db
            .select(projectColumns)
            .from(project)
            .where(
              and(
                inArray(project.organizationId, Array.from(managedOrgIds)),
                isNull(project.deletedAt),
              ),
            )
            .orderBy(desc(project.updatedAt), desc(project.id))
        : [];

    const collaboratedProjects = await queryCollaboratedProjectsInTx(
      db,
      userId,
      managedOrgIds,
    );

    const allProjectIds = [
      ...ownProjects.map((p) => p.id),
      ...collaboratedProjects.map((p) => p.id),
    ];
    const bindingMap = await getMyPersonBindingMapForProjects(
      db,
      userId,
      allProjectIds,
    );
    return {
      ownProjects: ownProjects.map((item) => {
        const binding = bindingMap.get(item.id);
        return {
          ...item,
          myRole: "admin" as const,
          isOrgAdmin: true,
          organizationStatus: "active" as const,
          myBoundPerson: binding?.boundPerson ?? null,
          suggestedBindPerson: binding?.suggestedBindPerson ?? null,
        };
      }),
      collaboratedProjects: collaboratedProjects.map((item) => {
        const binding = bindingMap.get(item.id);
        return {
          ...item,
          myBoundPerson: binding?.boundPerson ?? null,
          suggestedBindPerson: binding?.suggestedBindPerson ?? null,
        };
      }),
    };
  });
}

export async function listMyCollaboratedProjects(
  userId: string,
): Promise<CollaboratedProjectRecord[]> {
  const { collaboratedProjects } = await listVisibleProjects(userId);
  return collaboratedProjects;
}
