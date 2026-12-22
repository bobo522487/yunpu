import {
  article,
  authUser,
  book,
  invite,
  lineage,
  lineageProjection,
  person,
  project,
  projectJoinRequest,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import {
  type ApproveJoinRequestInput,
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  type JoinRequestInviter,
  type JoinRequestRecord,
  type MemberRole,
  type ProjectMemberRecord,
  type VisibleProjectsPayload,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import {
  getMyPersonBindingMapForProjects,
  getProjectMemberBindingsMap,
} from "../person-binding/service";
import {
  applyJoinRequestApprovalActionInTx,
  parseApplicantProfile,
} from "./invite-onboarding";
import { getFamilyLayoutConfigMapInTx } from "./layout-config";
import { projectColumns } from "./queries";

export async function getProjectMemberRecord(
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

    // 单 pg.Client 事务内按序执行，避免 Promise.all 伪并发引发 25P02 连环中断；
    // 封面通过 PostgreSQL DISTINCT ON 每家族仅取最新 1 本，避免全表回传 layoutConfig JSONB。
    const bindingMap = await getMyPersonBindingMapForProjects(
      db,
      userId,
      projectIds,
    );
    const personCounts = await db
      .select({
        projectId: person.projectId,
        count: sql<number>`count(*)::int`,
      })
      .from(person)
      .where(inArray(person.projectId, projectIds))
      .groupBy(person.projectId);
    const lineageCounts = await db
      .select({
        projectId: lineage.projectId,
        count: sql<number>`count(*)::int`,
      })
      .from(lineage)
      .where(inArray(lineage.projectId, projectIds))
      .groupBy(lineage.projectId);
    const articleCounts = await db
      .select({
        projectId: article.projectId,
        count: sql<number>`count(*)::int`,
      })
      .from(article)
      .where(inArray(article.projectId, projectIds))
      .groupBy(article.projectId);
    const bookCounts = await db
      .select({
        projectId: book.projectId,
        count: sql<number>`count(*)::int`,
      })
      .from(book)
      .where(inArray(book.projectId, projectIds))
      .groupBy(book.projectId);
    const familyLayoutMap = await getFamilyLayoutConfigMapInTx(db, projectIds);
    const latestBookRows = await db
      .selectDistinctOn([book.projectId], {
        projectId: book.projectId,
        bookName: book.bookName,
        hallName: book.hallName,
        compilationDate: book.compilationDate,
        publishingMeta: book.publishingMeta,
        startPageNo: book.startPageNo,
      })
      .from(book)
      .where(inArray(book.projectId, projectIds))
      .orderBy(asc(book.projectId), desc(book.updatedAt), desc(book.id));
    const ownerRows = await db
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
      .orderBy(asc(projectMember.createdAt));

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
    const latestBookCoverMap = new Map(
      latestBookRows.map((b) => [
        b.projectId,
        {
          bookName: b.bookName,
          hallName: b.hallName,
          compilationDate: b.compilationDate,
          layoutConfig: composeBookLayoutConfig(
            familyLayoutMap.get(b.projectId) ?? DEFAULT_FAMILY_LAYOUT,
            b.publishingMeta,
            b.startPageNo,
          ) as unknown as Record<string, unknown>,
        },
      ]),
    );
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
          latestBookCover:
            latestBookCoverMap.get(item.id) ??
            (familyLayoutMap.has(item.id)
              ? {
                  bookName: item.name,
                  hallName: item.hallName ?? "",
                  compilationDate: "",
                  layoutConfig: composeBookLayoutConfig(
                    familyLayoutMap.get(item.id),
                    {},
                    1,
                  ) as unknown as Record<string, unknown>,
                }
              : null),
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
          invitedBy: invite.invitedBy,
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
        .leftJoin(invite, eq(invite.id, projectJoinRequest.inviteId))
        .where(
          and(
            eq(projectJoinRequest.projectId, projectId),
            eq(projectJoinRequest.status, "pending"),
          ),
        )
        .orderBy(desc(projectJoinRequest.createdAt));

      const inviterIds = Array.from(
        new Set(
          rows
            .map((r) => r.invitedBy)
            .filter(
              (uid): uid is string => typeof uid === "string" && uid.length > 0,
            ),
        ),
      );
      const inviterMap = new Map<string, JoinRequestInviter>();
      if (inviterIds.length > 0) {
        // 单 pg.Client 事务内按序执行，避免 Promise.all 伪并发引发 25P02 连环中断
        const inviterUsers = await db
          .select({ id: authUser.id, name: authUser.name })
          .from(authUser)
          .where(inArray(authUser.id, inviterIds));
        const inviterMembers = await db
          .select({
            userId: projectMember.userId,
            role: projectMember.role,
          })
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, projectId),
              inArray(projectMember.userId, inviterIds),
            ),
          );
        const inviterBindings = await db
          .select({
            userId: projectPersonBinding.userId,
            personId: person.id,
            personName: person.displayName,
            generation: lineageProjection.generation,
            lineageName: lineage.name,
          })
          .from(projectPersonBinding)
          .innerJoin(
            person,
            and(
              eq(person.id, projectPersonBinding.personId),
              eq(person.projectId, projectPersonBinding.projectId),
              isNull(person.mergedIntoId),
            ),
          )
          .leftJoin(lineage, eq(lineage.id, person.lineageId))
          .leftJoin(
            lineageProjection,
            and(
              eq(lineageProjection.personId, person.id),
              eq(lineageProjection.projectId, person.projectId),
            ),
          )
          .where(
            and(
              eq(projectPersonBinding.projectId, projectId),
              inArray(projectPersonBinding.userId, inviterIds),
            ),
          );

        const roleByUid = new Map(
          inviterMembers.map((m) => [m.userId, m.role]),
        );
        const bindingByUid = new Map(inviterBindings.map((b) => [b.userId, b]));
        for (const u of inviterUsers) {
          const b = bindingByUid.get(u.id);
          inviterMap.set(u.id, {
            userId: u.id,
            userName: u.name,
            role: roleByUid.get(u.id) ?? null,
            personId: b?.personId ?? null,
            personName: b?.personName ?? null,
            generation: b?.generation ?? null,
            lineageName: b?.lineageName ?? null,
          });
        }
      }

      return {
        items: rows.map(({ invitedBy, ...row }) => ({
          ...row,
          applicantProfile: parseApplicantProfile(row.applicantProfile),
          inviter: invitedBy ? (inviterMap.get(invitedBy) ?? null) : null,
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
