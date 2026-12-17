import { createHash, randomBytes } from "node:crypto";
import {
  article,
  authUser,
  book,
  invite,
  lineage,
  person,
  project,
  projectJoinRequest,
  projectMember,
} from "@yunpu/db";
import type {
  AcceptInvitePayload,
  ApproveJoinRequestInput,
  CreateInviteResult,
  CreateProjectInviteInput,
  InviteDelivery,
  InviteRecord,
  JoinRequestRecord,
  MemberRole,
  MyPendingInvite,
  ProjectMemberRecord,
  ResendInviteResult,
  VisibleProjectsPayload,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { conflict, notFound } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import { sliceCursorPage } from "../../lib/pagination";
import { isoTimestamp as timestamp } from "../../lib/sql";
import {
  getMyPersonBindingMapForProjects,
  getProjectMemberBindingsMap,
} from "../person-binding/service";
import { getEmailProvider } from "./email-provider";
import { checkResendCooldown, parseInviteTarget } from "./invite-helpers";
import {
  applyJoinRequestApprovalActionInTx,
  parseApplicantProfile,
} from "./invite-onboarding";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
function generateInviteToken(): string {
  return randomBytes(24).toString("base64url");
}
function hashInviteToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}
function buildInviteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/invite/${token}`;
}

import { projectColumns } from "./queries";

const inviteColumns = {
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
  lastSentAt: timestamp(invite.lastSentAt),
  expiresAt: timestamp(invite.expiresAt),
  createdAt: timestamp(invite.createdAt),
};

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
  const bindingsMap = await getProjectMemberBindingsMap(db, projectId);
  return {
    ...row,
    boundPerson: bindingsMap.get(row.userId) ?? null,
  };
}

/**
 * ADR-0078：visibleProjects(user) 单表集合查询，
 * 天然与 can(user, 'read', project) 100% 一致。
 */
export async function listVisibleProjects(
  userId: string,
): Promise<VisibleProjectsPayload> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const rows = await db
      .select({
        ...projectColumns,
        myRole: projectMember.role,
      })
      .from(projectMember)
      .innerJoin(project, eq(project.id, projectMember.projectId))
      .where(and(eq(projectMember.userId, userId), isNull(project.deletedAt)))
      .orderBy(desc(project.updatedAt), desc(project.id));

    const projectIds = rows.map((r) => r.id);
    if (projectIds.length === 0) {
      return { items: [] };
    }

    const [
      bindingMap,
      personCounts,
      lineageCounts,
      articleCounts,
      bookCounts,
      latestBookRows,
      ownerRows,
    ] = await Promise.all([
      getMyPersonBindingMapForProjects(db, userId, projectIds),
      db
        .select({
          projectId: person.projectId,
          count: sql<number>`count(*)::int`,
        })
        .from(person)
        .where(inArray(person.projectId, projectIds))
        .groupBy(person.projectId),
      db
        .select({
          projectId: lineage.projectId,
          count: sql<number>`count(*)::int`,
        })
        .from(lineage)
        .where(inArray(lineage.projectId, projectIds))
        .groupBy(lineage.projectId),
      db
        .select({
          projectId: article.projectId,
          count: sql<number>`count(*)::int`,
        })
        .from(article)
        .where(inArray(article.projectId, projectIds))
        .groupBy(article.projectId),
      db
        .select({
          projectId: book.projectId,
          count: sql<number>`count(*)::int`,
        })
        .from(book)
        .where(inArray(book.projectId, projectIds))
        .groupBy(book.projectId),
      db
        .select({
          projectId: book.projectId,
          bookName: book.bookName,
          hallName: book.hallName,
          compilationDate: book.compilationDate,
          layoutConfig: book.layoutConfig,
        })
        .from(book)
        .where(inArray(book.projectId, projectIds))
        .orderBy(desc(book.updatedAt), desc(book.id)),
      db
        .select({
          projectId: projectMember.projectId,
          name: authUser.name,
        })
        .from(projectMember)
        .innerJoin(authUser, eq(authUser.id, projectMember.userId))
        .where(
          and(
            inArray(projectMember.projectId, projectIds),
            eq(projectMember.role, "owner"),
          ),
        )
        .orderBy(asc(projectMember.createdAt)),
    ]);

    const personCountMap = new Map(
      personCounts.map((r) => [r.projectId, Number(r.count)]),
    );
    const lineageCountMap = new Map(
      lineageCounts.map((r) => [r.projectId, Number(r.count)]),
    );
    const articleCountMap = new Map(
      articleCounts.map((r) => [r.projectId, Number(r.count)]),
    );
    const bookCountMap = new Map(
      bookCounts.map((r) => [r.projectId, Number(r.count)]),
    );
    const latestBookCoverMap = new Map<
      string,
      {
        bookName: string;
        hallName: string;
        compilationDate: string;
        layoutConfig: Record<string, unknown>;
      }
    >();
    for (const b of latestBookRows) {
      if (!latestBookCoverMap.has(b.projectId)) {
        latestBookCoverMap.set(b.projectId, {
          bookName: b.bookName,
          hallName: b.hallName,
          compilationDate: b.compilationDate,
          layoutConfig: (b.layoutConfig ?? {}) as Record<string, unknown>,
        });
      }
    }
    const ownerNameMap = new Map<string, string>();
    for (const ownerRow of ownerRows) {
      if (!ownerNameMap.has(ownerRow.projectId)) {
        ownerNameMap.set(ownerRow.projectId, ownerRow.name);
      }
    }

    return {
      items: rows.map((item) => {
        const binding = bindingMap.get(item.id);
        return {
          ...item,
          myBoundPerson: binding?.boundPerson ?? null,
          suggestedBindPerson: binding?.suggestedBindPerson ?? null,
          personCount: personCountMap.get(item.id) ?? 0,
          lineageCount: lineageCountMap.get(item.id) ?? 0,
          articleCount: articleCountMap.get(item.id) ?? 0,
          bookCount: bookCountMap.get(item.id) ?? 0,
          latestBookCover: latestBookCoverMap.get(item.id) ?? null,
          ownerName: ownerNameMap.get(item.id) ?? null,
        };
      }),
    };
  });
}

/** 单表列出家族所有成员（ADR-0078：不再双表合并去重）。 */
export async function listProjectMembers(
  userId: string,
  projectId: string,
): Promise<{
  items: ProjectMemberRecord[];
  myRole: MemberRole;
}> {
  return withProjectAction(userId, projectId, "read", async ({ db, role }) => {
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
      .where(eq(projectMember.projectId, projectId))
      .orderBy(desc(projectMember.createdAt));

    const bindingsMap = await getProjectMemberBindingsMap(db, projectId);
    return {
      items: rows.map((row) => ({
        ...row,
        boundPerson: bindingsMap.get(row.userId) ?? null,
      })),
      myRole: role,
    };
  });
}

export async function updateProjectMemberRole(
  userId: string,
  projectId: string,
  targetUserId: string,
  role: MemberRole,
): Promise<ProjectMemberRecord> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      await db.execute(
        sql`SELECT app.update_project_member_role(${projectId}::uuid, ${targetUserId}::uuid, ${role}::text)`,
      );
      await recordAuditLog(db, {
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
    },
  );
}

export async function removeProjectMember(
  userId: string,
  projectId: string,
  targetUserId: string,
): Promise<void> {
  await withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const result = await db.execute<{ removed: boolean }>(
        sql`SELECT app.remove_project_member(${projectId}::uuid, ${targetUserId}::uuid) AS removed`,
      );
      const removed = Boolean(
        (result as unknown as { rows?: Array<{ removed: boolean }> }).rows?.[0]
          ?.removed,
      );
      if (!removed) throw notFound();
      await recordAuditLog(db, {
        projectId,
        actorUserId: userId,
        action: "member.revoke",
        entityType: "user",
        entityId: targetUserId,
        payload: {},
      });
    },
  );
}

async function dispatchInviteNotification(params: {
  email?: string | null;
  phone?: string | null;
  projectName: string;
  role: MemberRole;
  inviteUrl: string;
}): Promise<InviteDelivery> {
  if (params.email) {
    try {
      const sent = await getEmailProvider().sendInviteEmail({
        to: params.email,
        familyName: params.projectName,
        roleLabel: params.role,
        inviteUrl: params.inviteUrl,
      });
      return { channel: "email", sent };
    } catch (error) {
      logEvent({
        event: "invite.email_failed",
        result: "failed",
        reason: error instanceof Error ? error.message : String(error),
      });
      return { channel: "email", sent: false };
    }
  }
  return { channel: "link", sent: false };
}

export async function createProjectInvite(
  userId: string,
  projectId: string,
  input: CreateProjectInviteInput,
  origin: string,
): Promise<CreateInviteResult> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const [projRow] = await db
        .select({ name: project.name })
        .from(project)
        .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
        .limit(1);
      if (!projRow) throw notFound();

      const kind = input.kind ?? "targeted";
      const role: MemberRole = input.role;

      if (kind === "targeted") {
        const { email, phone } = parseInviteTarget(input);

        // 优先精准查找已注册用户，直接加入家族
        const existingUsers = await db.execute<{ id: string }>(
          sql`SELECT id FROM app.lookup_user_by_identifier(${email}, ${phone})`,
        );
        const targetUserId = (
          existingUsers as unknown as { rows?: Array<{ id: string }> }
        ).rows?.[0]?.id;

        if (targetUserId) {
          const addRes = await db.execute<{ outcome: string }>(
            sql`SELECT app.direct_add_project_member(${projectId}::uuid, ${targetUserId}::uuid, ${role}::text) AS outcome`,
          );
          const outcome = (
            addRes as unknown as { rows?: Array<{ outcome: string }> }
          ).rows?.[0]?.outcome;

          if (outcome === "added") {
            await recordAuditLog(db, {
              projectId,
              actorUserId: userId,
              action: "member.grant",
              entityType: "user",
              entityId: targetUserId,
              payload: { role, directAdd: true },
            });
          }
          const memberRecord = await getProjectMemberRecord(
            db,
            projectId,
            targetUserId,
          );
          return {
            outcome:
              outcome === "already_member" ? "already_member" : "added_member",
            projectMember: memberRecord ?? undefined,
          };
        }

        // 未注册则创建定向邀请
        const token = generateInviteToken();
        const tokenHash = hashInviteToken(token);
        const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

        const inserted = await db
          .insert(invite)
          .values({
            projectId,
            kind: "targeted",
            email,
            phone,
            role,
            tokenHash,
            status: "pending",
            maxUses: 1,
            usedCount: 0,
            requireApproval: false,
            lastSentAt: new Date(),
            expiresAt,
            invitedBy: userId,
          })
          .returning(inviteColumns);

        const inviteUrl = buildInviteUrl(origin, token);
        const delivery = await dispatchInviteNotification({
          email,
          phone,
          projectName: projRow.name,
          role,
          inviteUrl,
        });

        return {
          outcome: "invited",
          invite: inserted[0],
          inviteUrl,
          delivery,
        };
      }

      // 链接邀请（微信群 / 二维码）
      const token = generateInviteToken();
      const tokenHash = hashInviteToken(token);
      const ttlHours = input.expiresInHours ?? 168;
      const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);

      const inserted = await db
        .insert(invite)
        .values({
          projectId,
          kind: "link",
          email: null,
          phone: null,
          role,
          tokenHash,
          status: "pending",
          maxUses: input.maxUses ?? null,
          usedCount: 0,
          requireApproval: input.requireApproval ?? false,
          lastSentAt: new Date(),
          expiresAt,
          invitedBy: userId,
        })
        .returning(inviteColumns);

      const inviteUrl = buildInviteUrl(origin, token);
      return {
        outcome: "invited",
        invite: inserted[0],
        inviteUrl,
        delivery: { channel: "link", sent: false },
      };
    },
  );
}

export async function listProjectInvites(
  userId: string,
  projectId: string,
  options: { limit: number },
): Promise<{ items: InviteRecord[]; nextCursor: string | null }> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const rows = await db
        .select(inviteColumns)
        .from(invite)
        .where(eq(invite.projectId, projectId))
        .orderBy(desc(invite.createdAt), desc(invite.id))
        .limit(options.limit + 1);
      return sliceCursorPage(
        rows,
        options.limit,
        (last) => `${last.createdAt}|${last.id}`,
      );
    },
    { readOnly: true },
  );
}

export async function resendProjectInvite(
  userId: string,
  projectId: string,
  inviteId: string,
  origin: string,
): Promise<ResendInviteResult> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const [existing] = await db
        .select(inviteColumns)
        .from(invite)
        .where(and(eq(invite.id, inviteId), eq(invite.projectId, projectId)))
        .limit(1);
      if (!existing) throw notFound();
      if (existing.status !== "pending") {
        throw conflict("该邀请已失效，无法重发");
      }
      const cooldown = checkResendCooldown(existing.lastSentAt);
      if (!cooldown.allowed) {
        throw conflict(
          `重发过于频繁，请 ${cooldown.retryAfterSeconds} 秒后再试`,
        );
      }

      const token = generateInviteToken();
      const tokenHash = hashInviteToken(token);
      const newExpiresAt = new Date(Date.now() + INVITE_TTL_MS);

      await db.execute(
        sql`SELECT app.rotate_invite(${inviteId}::uuid, ${tokenHash}::bytea, ${newExpiresAt.toISOString()}::timestamptz)`,
      );

      const [updated] = await db
        .select(inviteColumns)
        .from(invite)
        .where(eq(invite.id, inviteId))
        .limit(1);
      const [projRow] = await db
        .select({ name: project.name })
        .from(project)
        .where(eq(project.id, projectId))
        .limit(1);

      const inviteUrl = buildInviteUrl(origin, token);
      const delivery = await dispatchInviteNotification({
        email: updated.email,
        phone: updated.phone,
        projectName: projRow?.name ?? "家族",
        role: updated.role,
        inviteUrl,
      });

      return { invite: updated, inviteUrl, delivery };
    },
  );
}

export async function revokeProjectInvite(
  userId: string,
  projectId: string,
  inviteId: string,
): Promise<void> {
  await withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      await db.execute(
        sql`SELECT app.revoke_invite(${inviteId}::uuid, 'manual'::text)`,
      );
    },
  );
}

export async function listProjectJoinRequests(
  userId: string,
  projectId: string,
): Promise<{ items: JoinRequestRecord[] }> {
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const rows = await db
        .select({
          id: projectJoinRequest.id,
          projectId: projectJoinRequest.projectId,
          projectName: project.name,
          inviteId: projectJoinRequest.inviteId,
          userId: projectJoinRequest.userId,
          userName: authUser.name,
          userEmail: authUser.email,
          userPhone: authUser.phoneNumber,
          role: projectJoinRequest.role,
          status: projectJoinRequest.status,
          note: projectJoinRequest.note,
          applicantProfile: projectJoinRequest.applicantProfile,
          reviewedAt: timestamp(projectJoinRequest.reviewedAt),
          createdAt: timestamp(projectJoinRequest.createdAt),
        })
        .from(projectJoinRequest)
        .innerJoin(authUser, eq(authUser.id, projectJoinRequest.userId))
        .innerJoin(project, eq(project.id, projectJoinRequest.projectId))
        .where(
          and(
            eq(projectJoinRequest.projectId, projectId),
            eq(projectJoinRequest.status, "pending"),
          ),
        )
        .orderBy(desc(projectJoinRequest.createdAt));

      return {
        items: rows.map((row) => ({
          ...row,
          applicantProfile: parseApplicantProfile(row.applicantProfile),
        })),
      };
    },
    { readOnly: true },
  );
}

export async function reviewProjectJoinRequest(
  userId: string,
  projectId: string,
  requestId: string,
  approve: boolean,
  options?: ApproveJoinRequestInput,
): Promise<{ boundPersonId: string | null; createdPersonId: string | null }> {
  return withProjectAction(userId, projectId, "manage_members", async (tx) => {
    const { db } = tx;
    let applicantRow:
      | {
          userId: string;
          applicantProfile: unknown;
          userPhone: string | null;
          userName: string;
        }
      | undefined;

    if (approve) {
      const rows = await db
        .select({
          userId: projectJoinRequest.userId,
          applicantProfile: projectJoinRequest.applicantProfile,
          userPhone: authUser.phoneNumber,
          userName: authUser.name,
        })
        .from(projectJoinRequest)
        .innerJoin(authUser, eq(authUser.id, projectJoinRequest.userId))
        .where(
          and(
            eq(projectJoinRequest.projectId, projectId),
            eq(projectJoinRequest.id, requestId),
          ),
        )
        .limit(1);
      applicantRow = rows[0];
    }

    await db.execute(
      sql`SELECT app.review_join_request(${requestId}::uuid, ${approve}::boolean)`,
    );

    let result: {
      boundPersonId: string | null;
      createdPersonId: string | null;
    } = { boundPersonId: null, createdPersonId: null };

    if (approve) {
      if (applicantRow && options && options.mode !== "approve_only") {
        result = await applyJoinRequestApprovalActionInTx(tx, {
          actorUserId: userId,
          requestId,
          applicantUserId: applicantRow.userId,
          applicantProfile: parseApplicantProfile(
            applicantRow.applicantProfile,
          ),
          applicantPhoneFallback: applicantRow.userPhone,
          applicantWechatFallback: applicantRow.userName,
          options,
        });
      }

      await recordAuditLog(db, {
        projectId,
        actorUserId: userId,
        action: "member.grant",
        entityType: "join_request",
        entityId: requestId,
        payload: {
          approved: true,
          mode: options?.mode ?? "approve_only",
          ...result,
        },
      });
    }

    return result;
  });
}

export async function acceptInvite(
  userId: string,
  token: string,
): Promise<AcceptInvitePayload> {
  return withTenantTransaction({ userId }, async (db) => {
    const res = await db.execute<{
      outcome: "joined" | "already_member" | "pending_approval";
      project_id: string;
      role: MemberRole;
      join_request_id: string | null;
    }>(sql`SELECT * FROM app.accept_invite(${token}::text)`);

    const row = (
      res as unknown as {
        rows?: Array<{
          outcome: "joined" | "already_member" | "pending_approval";
          project_id: string;
          role: MemberRole;
          join_request_id: string | null;
        }>;
      }
    ).rows?.[0];
    if (!row) throw notFound();

    const [projRow] = await db
      .select({ name: project.name })
      .from(project)
      .where(eq(project.id, row.project_id))
      .limit(1);

    return {
      status:
        row.outcome === "joined"
          ? "accepted"
          : row.outcome === "pending_approval"
            ? "pending_approval"
            : "already_member",
      projectId: row.project_id,
      projectName: projRow?.name ?? null,
      role: row.role,
    };
  });
}

export async function listMyPendingInvites(
  userId: string,
): Promise<{ items: MyPendingInvite[] }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const res = await db.execute<{
      id: string;
      project_id: string;
      project_name: string;
      email: string | null;
      phone: string | null;
      role: MemberRole;
      expires_at: string | Date;
      created_at: string | Date;
    }>(sql`SELECT * FROM app.list_my_pending_invites()`);

    const rows =
      (
        res as unknown as {
          rows?: Array<{
            id: string;
            project_id: string;
            project_name: string;
            email: string | null;
            phone: string | null;
            role: MemberRole;
            expires_at: string | Date;
            created_at: string | Date;
          }>;
        }
      ).rows ?? [];

    return {
      items: rows.map((r) => ({
        id: r.id,
        projectId: r.project_id,
        projectName: r.project_name,
        email: r.email,
        phone: r.phone,
        role: r.role,
        expiresAt:
          r.expires_at instanceof Date
            ? r.expires_at.toISOString()
            : String(r.expires_at),
        createdAt:
          r.created_at instanceof Date
            ? r.created_at.toISOString()
            : String(r.created_at),
      })),
    };
  });
}

export async function acceptMyInviteById(
  userId: string,
  inviteId: string,
): Promise<AcceptInvitePayload> {
  return withTenantTransaction({ userId }, async (db) => {
    const res = await db.execute<{
      outcome: string;
      project_id: string;
      role: MemberRole;
    }>(sql`SELECT * FROM app.accept_invite_by_id(${inviteId}::uuid)`);

    const row = (
      res as unknown as {
        rows?: Array<{
          outcome: string;
          project_id: string;
          role: MemberRole;
        }>;
      }
    ).rows?.[0];
    if (!row) throw notFound();

    const [projRow] = await db
      .select({ name: project.name })
      .from(project)
      .where(eq(project.id, row.project_id))
      .limit(1);

    return {
      status: "accepted",
      projectId: row.project_id,
      projectName: projRow?.name ?? null,
      role: row.role,
    };
  });
}
