import { createHash, randomBytes } from "node:crypto";
import { invite, project, projectPersonBinding } from "@yunpu/db";
import type {
  AcceptInvitePayload,
  CreateInviteResult,
  CreateProjectInviteInput,
  InviteDelivery,
  InviteRecord,
  MemberRole,
  MyPendingInvite,
  ResendInviteResult,
} from "@yunpu/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, forbidden, notFound } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import { sliceCursorPage } from "../../lib/pagination";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { getProjectMemberRecord } from "./collaboration-members";
import { getEmailProvider } from "./email-provider";
import { checkResendCooldown, parseInviteTarget } from "./invite-helpers";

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

const MEMBER_INVITE_MAX_PER_24H = 10;
const MEMBER_INVITE_MAX_ACTIVE = 20;

export async function createProjectInvite(
  userId: string,
  projectId: string,
  input: CreateProjectInviteInput,
  origin: string,
): Promise<CreateInviteResult> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db, role: actorRole }) => {
      const [projRow] = await db
        .select({
          name: project.name,
          memberInvitePolicy: project.memberInvitePolicy,
        })
        .from(project)
        .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
        .limit(1);
      if (!projRow) throw notFound();

      const isOwner = actorRole === "owner";

      if (!isOwner) {
        if (projRow.memberInvitePolicy === "disabled") {
          throw forbidden("当前家族已关闭普通成员邀请");
        }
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
        if (!bindingRow) {
          throw forbidden("请先完成本人身份绑定后再邀请亲友");
        }

        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const nowDate = new Date();
        const [rateRow] = await db
          .select({
            recentCount: sql<number>`count(*) FILTER (WHERE ${invite.createdAt} >= ${since24h})::int`,
            activeCount: sql<number>`count(*) FILTER (WHERE ${invite.status} = 'pending' AND ${invite.expiresAt} > ${nowDate})::int`,
          })
          .from(invite)
          .where(
            and(
              eq(invite.projectId, projectId),
              eq(invite.invitedBy, userId),
            ),
          );

        if ((rateRow?.recentCount ?? 0) >= MEMBER_INVITE_MAX_PER_24H) {
          throw new AppError(
            "RATE_LIMITED",
            `24 小时内最多创建 ${MEMBER_INVITE_MAX_PER_24H} 条邀请链接，请稍后再试`,
          );
        }
        if ((rateRow?.activeCount ?? 0) >= MEMBER_INVITE_MAX_ACTIVE) {
          throw conflict(
            `当前有效邀请链接已达上限（${MEMBER_INVITE_MAX_ACTIVE} 条），请等待旧链接过期后再试`,
          );
        }
      }

      const kind = isOwner ? (input.kind ?? "targeted") : "link";
      const role: MemberRole = isOwner ? input.role : "viewer";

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

      // 链接邀请（微信群 / 二维码；非 owner 强制锁定 viewer + 需审批 + 7 天有效）
      const token = generateInviteToken();
      const tokenHash = hashInviteToken(token);
      const ttlHours = isOwner ? (input.expiresInHours ?? 168) : 168;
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
          maxUses: isOwner ? (input.maxUses ?? null) : null,
          usedCount: 0,
          requireApproval: isOwner ? (input.requireApproval ?? false) : true,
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
    // ADR-0136：邀请需向 viewer 放开，鉴权 action 只能是 "read"，但 withProjectAction
    // 会把 "read" 默认推断为只读事务，而本回调含 INSERT。显式覆盖为可写事务，
    // 否则只读事务内 INSERT 抛 25006 → 500「服务器内部错误」。
    { readOnly: false },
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
