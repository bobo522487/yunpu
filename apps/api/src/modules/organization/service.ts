import { createHash, randomBytes } from "node:crypto";
import type {
  AcceptInvitePayload,
  CreateInviteInput,
  CreateInviteResult,
  InviteDelivery,
  JoinRequestRecord,
  MemberRole,
  MyPendingInvite,
  OrgCollaboratorSummary,
  ResendInviteResult,
} from "@yunpu/shared";
import { memberRole, requireMember } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import {
  AppError,
  conflict,
  extractDatabaseError,
  notFound,
} from "../../lib/errors";
import { getEmailProvider } from "./email-provider";
import {
  checkResendCooldown,
  maskInviteTarget,
  parseInviteTarget,
} from "./invite-helpers";
import {
  acceptInviteByIdViaFunction,
  acceptInviteWithFunction,
  activateOrganization,
  createOrganizationWithFunction,
  directAddMemberViaFunction,
  findDefaultOrganization,
  findPendingTargetedInvite,
  getInviteRecord,
  getMemberRecord,
  getOrganizationDetail,
  getOrganizationSummary,
  type InviteListItem,
  insertInviteRecord,
  inspectInviteTargetViaFunction,
  listInvites,
  listJoinRequests,
  listMembers,
  listMyPendingInvitesViaFunction,
  listOrganizations,
  listOrgCollaborators,
  lookupUserByIdentifier,
  type MemberListItem,
  type OrganizationDetail,
  type OrganizationListItem,
  type OrganizationSummary,
  organizationOwnerId,
  organizationStatus,
  removeMemberRecord,
  reviewJoinRequestViaFunction,
  revokeInviteViaFunction,
  revokeOrgCollaboratorViaFunction,
  rotateInviteViaFunction,
  transferOwnershipViaFunction,
  updateMemberRoleRecord,
  updateOrganizationRecord,
} from "./queries";

const DEFAULT_INVITE_TTL_HOURS = 7 * 24;

const ROLE_LABELS: Record<MemberRole, string> = {
  admin: "管理员",
  editor: "编辑者",
  viewer: "查看者",
};

export {
  checkResendCooldown,
  lookupUserByIdentifier,
  maskInviteTarget,
  parseInviteTarget,
  revokeInviteViaFunction,
  rotateInviteViaFunction,
};
export type { OrganizationSummary } from "./queries";

export function mintInviteToken(): { token: string; tokenHash: Buffer } {
  // DM-INV-01：≥32 字节 CSPRNG，库存 sha256，明文只在本响应返回一次。
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest();
  return { token, tokenHash };
}

export async function dispatchTargetedInviteNotification(params: {
  email: string | null;
  phone: string | null;
  organizationName: string;
  role: MemberRole;
  inviteUrl: string;
}): Promise<InviteDelivery> {
  if (params.phone) {
    // 短信邀请目前在未配置模板通道时默认优雅降级为复制链接，后续可对接短信模板通知。
    if (process.env.SMS_INVITE_NOTIFY === "console") {
      console.info(
        `[invite-sms] to=${params.phone} org="${params.organizationName}" role=${ROLE_LABELS[params.role]} url=${params.inviteUrl}`,
      );
      return { channel: "sms", sent: true };
    }
    return { channel: "sms", sent: false };
  }
  if (params.email) {
    const provider = getEmailProvider();
    if (provider.isConfigured) {
      const sent = await provider.sendInviteEmail({
        to: params.email,
        organizationName: params.organizationName,
        roleLabel: ROLE_LABELS[params.role],
        inviteUrl: params.inviteUrl,
      });
      return { channel: "email", sent };
    }
    return { channel: "email", sent: false };
  }
  return { channel: "link", sent: false };
}

export async function createOrganizationInTx(
  db: TxDatabase,
  userId: string,
  name: string,
): Promise<OrganizationSummary> {
  const organizationId = await createOrganizationWithFunction(db, name);
  const summary = await getOrganizationSummary(db, organizationId, userId);
  if (!summary) throw notFound();
  return summary;
}

export async function createOrganization(
  userId: string,
  name: string,
): Promise<OrganizationSummary> {
  return withTenantTransaction({ userId }, (db) =>
    createOrganizationInTx(db, userId, name),
  );
}

export async function listMyOrganizations(
  userId: string,
): Promise<OrganizationListItem[]> {
  return withTenantTransaction({ userId, readOnly: true }, (db) =>
    listOrganizations(db, userId),
  );
}

/** 非成员或组织不存在均抛出 404「目标不存在或已失效」，不泄漏存在性（FR-009）。 */
export async function getOrganization(
  userId: string,
  organizationId: string,
): Promise<OrganizationDetail> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const organization = await getOrganizationDetail(
      db,
      organizationId,
      userId,
    );
    if (!organization) {
      throw new AppError("NOT_FOUND", "目标不存在或已失效");
    }
    return organization;
  });
}

export async function resolveDefaultOrganization(
  userId: string,
): Promise<OrganizationSummary | null> {
  return withTenantTransaction({ userId, readOnly: true }, (db) =>
    findDefaultOrganization(db, userId),
  );
}

export async function activateOrganizationForUser(
  userId: string,
  organizationId: string,
): Promise<OrganizationSummary> {
  return withTenantTransaction({ userId }, async (db) => {
    const activated = await activateOrganization(db, organizationId, userId);
    if (!activated) throw notFound();
    const summary = await getOrganizationSummary(db, organizationId, userId);
    if (!summary) throw notFound();
    return summary;
  });
}

export async function acceptInvite(
  userId: string,
  token: string,
): Promise<AcceptInvitePayload> {
  return withTenantTransaction({ userId }, async (db) => {
    const preInspected = await inspectInviteTargetViaFunction(db, token);
    try {
      const organizationId = await acceptInviteWithFunction(db, token);
      const summary = await getOrganizationSummary(db, organizationId, userId);
      if (!summary) throw notFound();
      return {
        status: "accepted",
        organization: summary,
        projectId: preInspected?.projectId ?? null,
        projectName: preInspected?.projectName ?? null,
        defaultOrganizationChanged: true,
      };
    } catch (error) {
      const dbErr = extractDatabaseError(error);
      if (dbErr?.code === "GX016") {
        const inspected =
          preInspected ?? (await inspectInviteTargetViaFunction(db, token));
        return {
          status: "pending_approval",
          organization: null,
          organizationName: inspected?.organizationName,
          projectId: inspected?.projectId ?? null,
          projectName: inspected?.projectName ?? null,
          defaultOrganizationChanged: false,
        };
      }
      if (dbErr?.code === "GX009") {
        const inspected = await inspectInviteTargetViaFunction(db, token);
        const masked = inspected ? maskInviteTarget(inspected) : null;
        throw new AppError(
          "CONFLICT",
          masked?.expectedChannel === "phone"
            ? `该定向邀请绑定了手机号 ${masked.maskedTarget}，请先绑定该手机号后再接受邀请`
            : masked?.expectedChannel === "email"
              ? `该定向邀请绑定了邮箱 ${masked.maskedTarget}，请先绑定该邮箱后再接受邀请`
              : "邀请目标与当前账号身份不一致",
          409,
          {
            reason: "INVITE_IDENTITY_MISMATCH",
            sqlstate: "GX009",
            ...(masked ?? {}),
            ...(inspected?.organizationName
              ? { organizationName: inspected.organizationName }
              : {}),
          },
        );
      }
      throw error;
    }
  });
}

export async function listMyPendingInvites(
  userId: string,
): Promise<MyPendingInvite[]> {
  return withTenantTransaction({ userId, readOnly: true }, (db) =>
    listMyPendingInvitesViaFunction(db),
  );
}

export async function acceptMyInviteById(
  userId: string,
  inviteId: string,
): Promise<AcceptInvitePayload> {
  return withTenantTransaction({ userId }, async (db) => {
    const organizationId = await acceptInviteByIdViaFunction(db, inviteId);
    const summary = await getOrganizationSummary(db, organizationId, userId);
    if (!summary) throw notFound();
    return {
      status: "accepted",
      organization: summary,
      defaultOrganizationChanged: true,
    };
  });
}

export async function listMembersForOrg(
  userId: string,
  organizationId: string,
  options: { cursor?: string; limit?: number },
): Promise<{ items: MemberListItem[]; nextCursor: string | null }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireMember(db, organizationId, userId, null);
    return listMembers(db, organizationId, {
      cursor: options.cursor,
      limit: options.limit ?? 50,
    });
  });
}

export async function updateMemberRoleForOrg(
  userId: string,
  organizationId: string,
  targetUserId: string,
  role: MemberRole,
): Promise<MemberListItem> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    const ownerId = await organizationOwnerId(db, organizationId);
    if (ownerId === targetUserId) {
      throw conflict("不能修改所有者角色");
    }
    const updated = await updateMemberRoleRecord(
      db,
      organizationId,
      targetUserId,
      role,
    );
    if (!updated) throw notFound();
    const member = await getMemberRecord(db, organizationId, targetUserId);
    if (!member) throw notFound();
    return member;
  });
}

export async function removeMemberFromOrg(
  userId: string,
  organizationId: string,
  targetUserId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    // owner 行由 fk_organization_owner RESTRICT 兜底（23001 → 409）。
    const removed = await removeMemberRecord(db, organizationId, targetUserId);
    if (!removed) throw notFound();
  });
}

export async function listInvitesForOrg(
  userId: string,
  organizationId: string,
  options: { cursor?: string; limit?: number },
): Promise<{ items: InviteListItem[]; nextCursor: string | null }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    return listInvites(db, organizationId, {
      cursor: options.cursor,
      limit: options.limit ?? 50,
    });
  });
}

/**
 * 统一邀请/添加入口（ADR-0074）：
 * - kind === "link"：生成微信转发/群扫码链接邀请（支持有效期、次数上限、需管理员审批）
 * - 定向手机号/邮箱：精准查找已注册用户 → 命中则直接加入组织（或提示已是成员）；未命中则创建/刷新定向邀请。
 */
export async function createInviteForOrg(
  userId: string,
  organizationId: string,
  values: CreateInviteInput,
  origin: string,
): Promise<CreateInviteResult> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    const org = await getOrganizationSummary(db, organizationId, userId);
    if (!org) throw notFound();

    const role: MemberRole = values.role ?? "viewer";
    const ttlHours = values.expiresInHours ?? DEFAULT_INVITE_TTL_HOURS;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    // 轨道 B：链接 / 二维码邀请
    if (values.kind === "link") {
      const { token, tokenHash } = mintInviteToken();
      const maxUses = values.maxUses === undefined ? 1 : values.maxUses;
      const requireApproval = Boolean(values.requireApproval);
      const invite = await insertInviteRecord(db, organizationId, {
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
      });
      return {
        outcome: "invited",
        invite,
        inviteUrl: `${origin}/#/invite/${token}`,
        delivery: { channel: "link", sent: false },
      };
    }

    // 轨道 A：精准输入手机号或邮箱
    const target = parseInviteTarget(values);
    if (!target.email && !target.phone) {
      throw new AppError("VALIDATION", "请输入有效的手机号或邮箱");
    }

    // 场景二：精确查找已注册用户
    const existingUser = await lookupUserByIdentifier(db, target);
    if (existingUser) {
      const added = await directAddMemberViaFunction(
        db,
        organizationId,
        existingUser.id,
        role,
      );
      const member = await getMemberRecord(db, organizationId, existingUser.id);
      if (!member) throw notFound();
      return {
        outcome: added ? "added_member" : "already_member",
        member,
      };
    }

    // 场景一：未注册，创建或刷新定向邀请
    const { token, tokenHash } = mintInviteToken();
    const inviteUrl = `${origin}/#/invite/${token}`;
    const existingPending = await findPendingTargetedInvite(
      db,
      organizationId,
      target,
    );

    let invite: InviteListItem;
    if (existingPending) {
      await rotateInviteViaFunction(
        db,
        existingPending.id,
        role,
        tokenHash,
        expiresAt,
      );
      const refreshed = await getInviteRecord(
        db,
        organizationId,
        existingPending.id,
      );
      if (!refreshed) throw notFound();
      invite = refreshed;
    } else {
      invite = await insertInviteRecord(db, organizationId, {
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
      });
    }

    const delivery = await dispatchTargetedInviteNotification({
      email: target.email,
      phone: target.phone,
      organizationName: org.name,
      role,
      inviteUrl,
    });

    return {
      outcome: "invited",
      invite,
      inviteUrl,
      delivery,
    };
  });
}

export async function resendInviteForOrg(
  userId: string,
  organizationId: string,
  inviteId: string,
  origin: string,
): Promise<ResendInviteResult> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    const org = await getOrganizationSummary(db, organizationId, userId);
    if (!org) throw notFound();

    const existing = await getInviteRecord(db, organizationId, inviteId);
    if (!existing || existing.status !== "pending") {
      throw notFound();
    }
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
    const updated = await getInviteRecord(db, organizationId, inviteId);
    if (!updated) throw notFound();

    const inviteUrl = `${origin}/#/invite/${token}`;
    const delivery = await dispatchTargetedInviteNotification({
      email: updated.email,
      phone: updated.phone,
      organizationName: org.name,
      role: updated.role,
      inviteUrl,
    });

    return { invite: updated, inviteUrl, delivery };
  });
}

export async function revokeInviteForOrg(
  userId: string,
  organizationId: string,
  inviteId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    const existing = await getInviteRecord(db, organizationId, inviteId);
    if (!existing || existing.status !== "pending") {
      throw notFound();
    }
    await revokeInviteViaFunction(db, inviteId, "");
  });
}

export async function listJoinRequestsForOrg(
  userId: string,
  organizationId: string,
): Promise<JoinRequestRecord[]> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    return listJoinRequests(db, organizationId);
  });
}

export async function reviewJoinRequestForOrg(
  userId: string,
  organizationId: string,
  requestId: string,
  approve: boolean,
): Promise<{ reviewed: true; approved: boolean }> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    await reviewJoinRequestViaFunction(db, requestId, approve);
    return { reviewed: true, approved: approve };
  });
}

export async function transferOwnerForOrg(
  userId: string,
  organizationId: string,
  newOwnerUserId: string,
): Promise<{ ownerUserId: string }> {
  return withTenantTransaction({ userId }, async (db) => {
    // 非成员先 404，避免受控函数的 GX006 泄漏组织存在性（FR-009）。
    await requireMember(db, organizationId, userId, null);
    await transferOwnershipViaFunction(db, organizationId, newOwnerUserId);
    return { ownerUserId: newOwnerUserId };
  });
}

export async function updateOrganizationForUser(
  userId: string,
  organizationId: string,
  patch: { name?: string; status?: string },
): Promise<OrganizationDetail> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    if (patch.status !== undefined && patch.status !== "archived") {
      throw new AppError("VALIDATION", "仅支持归档操作");
    }
    const status = await organizationStatus(db, organizationId);
    if (status !== "active") {
      throw conflict("组织已归档，无法写入");
    }
    await updateOrganizationRecord(db, organizationId, patch);
    const detail = await getOrganizationDetail(db, organizationId, userId);
    if (!detail) throw notFound();
    return detail;
  });
}

export async function leaveOrganizationForUser(
  userId: string,
  organizationId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    const role = await memberRole(db, organizationId, userId);
    if (role === null) throw notFound();
    const ownerId = await organizationOwnerId(db, organizationId);
    if (ownerId === userId) {
      throw conflict("请先转移所有权再退出组织");
    }
    const removed = await removeMemberRecord(db, organizationId, userId);
    if (!removed) throw notFound();
  });
}

export async function listOrgCollaboratorsForOrg(
  userId: string,
  organizationId: string,
): Promise<OrgCollaboratorSummary[]> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    return listOrgCollaborators(db, organizationId);
  });
}

export async function revokeOrgCollaboratorForOrg(
  userId: string,
  organizationId: string,
  targetUserId: string,
): Promise<{ revokedCount: number }> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "admin");
    const revokedCount = await revokeOrgCollaboratorViaFunction(
      db,
      organizationId,
      targetUserId,
    );
    return { revokedCount };
  });
}
