import {
  authUser,
  invite,
  project,
  projectJoinRequest,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  DelegatedApprovalsOverview,
  DelegatedUnboundRelative,
  MemberInvitePolicy,
  PersonSex,
} from "@yunpu/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { AppError, notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { authDb } from "../auth/better-auth";
import { recordMemberJoinedActivity } from "./family-reminders";
import {
  buildBirthPlaceStructured,
  parseApplicantProfile,
  parseBirthDateFields,
} from "./invite-onboarding";

type UnboundRelativeRow = {
  person_id: string;
  display_name: string;
  sex: PersonSex;
  generation: number | null;
  lineage_id: string;
  lineage_name: string | null;
  relation_label: string;
  sort_rank: number;
};

/**
 * 获取当前成员在家族内的直系近亲未认领清单与本人发出的待审加入申请（ADR-0136 Phase 2）。
 * - 任何已入族成员均可读取（基于本人绑定节点计算核心家庭 + 直系后代未认领清单）；
 * - 仅当家族策略为 delegated_approval 且本人已绑定时，canApprove 为 true 且返回本人可委托审批的申请列表。
 */
export async function getDelegatedApprovalsOverview(
  userId: string,
  projectId: string,
): Promise<DelegatedApprovalsOverview> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const [projRow] = await db
        .select({
          memberInvitePolicy: project.memberInvitePolicy,
        })
        .from(project)
        .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
        .limit(1);
      if (!projRow) throw notFound();

      const policy: MemberInvitePolicy = projRow.memberInvitePolicy;

      const [bindingRow] = await db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, userId),
          ),
        )
        .limit(1);

      const selfPersonId = bindingRow?.personId ?? null;
      const canApprove =
        policy === "delegated_approval" && selfPersonId !== null;

      let unboundRelatives: DelegatedUnboundRelative[] = [];
      if (selfPersonId) {
        const res = await db.execute<UnboundRelativeRow>(
          sql`SELECT * FROM app.list_delegated_unbound_relatives(${projectId}::uuid, ${selfPersonId}::uuid)`,
        );
        const rows =
          (res as unknown as { rows?: UnboundRelativeRow[] }).rows ?? [];
        unboundRelatives = rows.map((row) => ({
          personId: row.person_id,
          displayName: row.display_name,
          sex: row.sex,
          generation: row.generation ?? null,
          lineageId: row.lineage_id,
          lineageName: row.lineage_name ?? null,
          relationLabel: row.relation_label,
        }));
      }

      if (!canApprove) {
        return {
          policy,
          canApprove: false,
          unboundRelatives,
          pendingRequests: [],
        };
      }

      const pendingRows = await db
        .select({
          id: projectJoinRequest.id,
          projectId: projectJoinRequest.projectId,
          inviteId: projectJoinRequest.inviteId,
          userId: projectJoinRequest.userId,
          userName: authUser.name,
          role: projectJoinRequest.role,
          status: projectJoinRequest.status,
          note: projectJoinRequest.note,
          applicantProfile: projectJoinRequest.applicantProfile,
          createdAt: timestamp(projectJoinRequest.createdAt),
        })
        .from(projectJoinRequest)
        .innerJoin(invite, eq(invite.id, projectJoinRequest.inviteId))
        .innerJoin(authUser, eq(authUser.id, projectJoinRequest.userId))
        .where(
          and(
            eq(projectJoinRequest.projectId, projectId),
            eq(projectJoinRequest.status, "pending"),
            eq(invite.invitedBy, userId),
          ),
        )
        .orderBy(desc(projectJoinRequest.createdAt));

      return {
        policy,
        canApprove: true,
        unboundRelatives,
        pendingRequests: pendingRows.map((row) => ({
          id: row.id,
          projectId: row.projectId,
          inviteId: row.inviteId,
          userId: row.userId,
          userName: row.userName,
          role: row.role,
          status: row.status,
          note: row.note,
          applicantProfile: parseApplicantProfile(row.applicantProfile),
          createdAt: row.createdAt,
        })),
      };
    },
    { readOnly: true },
  );
}

/**
 * 原邀请人直系委托审批通过：仅允许绑定到核心家庭 + 直系后代范围内的已有在世未绑定族人。
 */
export async function approveDelegatedJoinRequest(
  userId: string,
  projectId: string,
  requestId: string,
  personId: string,
): Promise<{ boundPersonId: string; displayName: string }> {
  // 先在只读事务读取申请快照，以解析出生日期/地点结构并读取申请人账号回退信息
  const reqInfo = await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const [row] = await db
        .select({
          userId: projectJoinRequest.userId,
          applicantProfile: projectJoinRequest.applicantProfile,
        })
        .from(projectJoinRequest)
        .innerJoin(invite, eq(invite.id, projectJoinRequest.inviteId))
        .where(
          and(
            eq(projectJoinRequest.id, requestId),
            eq(projectJoinRequest.projectId, projectId),
            eq(invite.invitedBy, userId),
          ),
        )
        .limit(1);
      return row ?? null;
    },
    { readOnly: true },
  );

  if (!reqInfo) {
    throw notFound();
  }

  const profile = parseApplicantProfile(reqInfo.applicantProfile);
  const birth = parseBirthDateFields(profile?.birthDate, profile?.birthYear);
  const birthPlace = buildBirthPlaceStructured(profile?.birthPlace);

  const [applicantAuth] = await authDb
    .select({
      phoneNumber: authUser.phoneNumber,
      name: authUser.name,
    })
    .from(authUser)
    .where(eq(authUser.id, reqInfo.userId))
    .limit(1);

  const phoneFallback = applicantAuth?.phoneNumber?.trim() || null;
  const wechatFallback = applicantAuth?.name?.trim() || null;

  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const res = await db.execute<{
      project_id: string;
      person_id: string;
      display_name: string;
    }>(
      sql`SELECT * FROM app.delegated_approve_join_request(
        ${requestId}::uuid,
        ${personId}::uuid,
        ${phoneFallback}::text,
        ${wechatFallback}::text,
        ${birth.structuredDate ? JSON.stringify(birth.structuredDate) : null}::jsonb,
        ${birth.sortDate}::date,
        ${birthPlace ? JSON.stringify(birthPlace) : null}::jsonb
      )`,
    );
    const row = (
      res as unknown as {
        rows?: Array<{
          project_id: string;
          person_id: string;
          display_name: string;
        }>;
      }
    ).rows?.[0];
    if (!row) {
      throw new AppError("INTERNAL", "直系委托审批未返回结果");
    }
    await recordMemberJoinedActivity(db, {
      projectId,
      lineageId: null,
      personId: row.person_id,
      displayName: row.display_name,
      actorUserId: userId,
    });
    return {
      boundPersonId: row.person_id,
      displayName: row.display_name,
    };
  });
}

/**
 * 原邀请人直系委托审批拒绝：仅可拒绝经由自己邀请链接产生的待审申请。
 */
export async function rejectDelegatedJoinRequest(
  userId: string,
  projectId: string,
  requestId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "read", async ({ db }) => {
    await db.execute(
      sql`SELECT app.delegated_reject_join_request(${requestId}::uuid)`,
    );
  });
}
