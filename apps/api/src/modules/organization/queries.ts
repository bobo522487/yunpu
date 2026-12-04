import {
  authUser,
  invite,
  organization,
  organizationJoinRequest,
  organizationMember,
  project,
  projectMember,
} from "@yunpu/db";
import type {
  InviteKind,
  InviteRecord,
  JoinRequestRecord,
  MemberRecord,
  MemberRole,
  MyPendingInvite,
  OrganizationDetail,
  OrganizationListItem,
  OrganizationStatus,
  OrganizationSummary,
  OrgCollaboratorSummary,
} from "@yunpu/shared";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import {
  parseTimestampUuidCursor,
  sliceCursorPage,
} from "../../lib/pagination";
import { nullableIsoTimestamp, isoTimestamp as timestamp } from "../../lib/sql";

export type { OrganizationDetail, OrganizationListItem, OrganizationSummary };

const summaryColumns = {
  id: organization.id,
  name: organization.name,
  role: organizationMember.role,
  isOwner: sql<boolean>`${organization.ownerUserId} = ${organizationMember.userId}`,
};

export async function findDefaultOrganization(
  db: TxDatabase,
  userId: string,
): Promise<OrganizationSummary | null> {
  const rows = await db
    .select(summaryColumns)
    .from(organizationMember)
    .innerJoin(
      organization,
      eq(organization.id, organizationMember.organizationId),
    )
    .where(
      and(
        eq(organizationMember.userId, userId),
        eq(organization.status, "active"),
      ),
    )
    .orderBy(
      sql`${organizationMember.lastUsedAt} DESC NULLS LAST`,
      asc(organizationMember.createdAt),
      asc(organization.id),
    )
    .limit(1);

  if (rows[0]) {
    return { ...rows[0], isCollaboratorOnly: false };
  }

  const collabRows = await db
    .select({
      id: organization.id,
      name: organization.name,
    })
    .from(projectMember)
    .innerJoin(organization, eq(organization.id, projectMember.organizationId))
    .where(
      and(eq(projectMember.userId, userId), eq(organization.status, "active")),
    )
    .orderBy(asc(projectMember.createdAt), asc(organization.id))
    .limit(1);

  const collab = collabRows[0];
  if (!collab) return null;
  return {
    id: collab.id,
    name: collab.name,
    role: "viewer",
    isOwner: false,
    isCollaboratorOnly: true,
  };
}

export async function listOrganizations(
  db: TxDatabase,
  userId: string,
): Promise<OrganizationListItem[]> {
  const memberOrgs = await db
    .select({
      ...summaryColumns,
      lastUsedAt: nullableIsoTimestamp(organizationMember.lastUsedAt),
    })
    .from(organizationMember)
    .innerJoin(
      organization,
      eq(organization.id, organizationMember.organizationId),
    )
    .where(
      and(
        eq(organizationMember.userId, userId),
        eq(organization.status, "active"),
      ),
    )
    .orderBy(
      sql`${organizationMember.lastUsedAt} DESC NULLS LAST`,
      asc(organizationMember.createdAt),
      asc(organization.id),
    );

  const memberOrgIds = new Set(memberOrgs.map((org) => org.id));

  const collabRows = await db
    .select({
      id: organization.id,
      name: organization.name,
      createdAt: projectMember.createdAt,
    })
    .from(projectMember)
    .innerJoin(organization, eq(organization.id, projectMember.organizationId))
    .where(
      and(eq(projectMember.userId, userId), eq(organization.status, "active")),
    )
    .orderBy(asc(projectMember.createdAt), asc(organization.id));

  const collabOrgs: OrganizationListItem[] = [];
  const seenCollab = new Set<string>();
  for (const row of collabRows) {
    if (memberOrgIds.has(row.id) || seenCollab.has(row.id)) continue;
    seenCollab.add(row.id);
    collabOrgs.push({
      id: row.id,
      name: row.name,
      role: "viewer",
      isOwner: false,
      isCollaboratorOnly: true,
      lastUsedAt: null,
    });
  }

  return [
    ...memberOrgs.map((org) => ({ ...org, isCollaboratorOnly: false })),
    ...collabOrgs,
  ];
}

export async function getOrganizationSummary(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<OrganizationSummary | null> {
  const rows = await db
    .select(summaryColumns)
    .from(organizationMember)
    .innerJoin(
      organization,
      eq(organization.id, organizationMember.organizationId),
    )
    .where(
      and(
        eq(organization.id, organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .limit(1);

  if (rows[0]) {
    return { ...rows[0], isCollaboratorOnly: false };
  }

  const collabRows = await db
    .select({
      id: organization.id,
      name: organization.name,
    })
    .from(projectMember)
    .innerJoin(organization, eq(organization.id, projectMember.organizationId))
    .where(
      and(
        eq(organization.id, organizationId),
        eq(projectMember.userId, userId),
      ),
    )
    .limit(1);

  const collab = collabRows[0];
  if (!collab) return null;
  return {
    id: collab.id,
    name: collab.name,
    role: "viewer",
    isOwner: false,
    isCollaboratorOnly: true,
  };
}

/** 组织详情：非成员返回 null（路由映射为 404「不存在或无权」，不泄漏存在性）。 */
export async function getOrganizationDetail(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<OrganizationDetail | null> {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      status: organization.status,
      ownerUserId: organization.ownerUserId,
      myRole: organizationMember.role,
      isOwner: sql<boolean>`${organization.ownerUserId} = ${organizationMember.userId}`,
      memberCount: sql<number>`(
        SELECT count(*) FROM public.organization_member m
        WHERE m.organization_id = ${organization.id}
      )`,
      pendingInviteCount: sql<number>`(
        SELECT count(*) FROM public.invite i
        WHERE i.organization_id = ${organization.id} AND i.status = 'pending'
      )`,
      projectCount: sql<number>`(
        SELECT count(*) FROM public.project p
        WHERE p.organization_id = ${organization.id}
      )`,
    })
    .from(organization)
    .innerJoin(
      organizationMember,
      and(
        eq(organizationMember.organizationId, organization.id),
        eq(organizationMember.userId, userId),
      ),
    )
    .where(eq(organization.id, organizationId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    memberCount: Number(row.memberCount),
    pendingInviteCount: Number(row.pendingInviteCount),
    projectCount: Number(row.projectCount),
  };
}

export async function createOrganizationWithFunction(
  db: TxDatabase,
  name: string,
): Promise<string> {
  const result = await db.execute<{ id: string }>(
    sql`SELECT app.create_organization(${name}) AS id`,
  );
  const rows = (result as unknown as { rows: { id: string }[] }).rows;
  const id = rows[0]?.id;
  if (!id) throw new Error("app.create_organization returned no id");
  return id;
}

export async function acceptInviteWithFunction(
  db: TxDatabase,
  token: string,
): Promise<string> {
  const result = await db.execute<{ org_id: string }>(
    sql`SELECT app.accept_invite(${token}) AS org_id`,
  );
  const rows = (result as unknown as { rows: { org_id: string }[] }).rows;
  const id = rows[0]?.org_id;
  if (!id) throw new Error("app.accept_invite returned no organization");
  return id;
}

export async function activateOrganization(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const updated = await db
    .update(organizationMember)
    .set({ lastUsedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(organizationMember.organizationId, organizationId),
        eq(organizationMember.userId, userId),
        sql`EXISTS (SELECT 1 FROM ${organization} o WHERE o.id = ${organizationId} AND o.status = 'active')`,
      ),
    )
    .returning({ organizationId: organizationMember.organizationId });

  if (updated.length > 0) return true;

  const collabRows = await db
    .select({ projectId: projectMember.projectId })
    .from(projectMember)
    .innerJoin(organization, eq(organization.id, projectMember.organizationId))
    .where(
      and(
        eq(projectMember.organizationId, organizationId),
        eq(projectMember.userId, userId),
        eq(organization.status, "active"),
      ),
    )
    .limit(1);
  return collabRows.length > 0;
}

// ---- 控制台：成员 / 邀请 / 所有权 ----

export type MemberListItem = MemberRecord;

function sanitizeEmail(email: string | null | undefined): string {
  if (!email) return "";
  return email.toLowerCase().endsWith(".yunpu.local") ? "" : email;
}

const memberColumns = {
  userId: organizationMember.userId,
  name: authUser.name,
  email: authUser.email,
  phoneNumber: authUser.phoneNumber,
  role: organizationMember.role,
  isOwner: sql<boolean>`${organization.ownerUserId} = ${organizationMember.userId}`,
  joinedAt: timestamp(organizationMember.createdAt),
};

export async function listMembers(
  db: TxDatabase,
  organizationId: string,
  options: { cursor?: string; limit: number },
): Promise<{ items: MemberListItem[]; nextCursor: string | null }> {
  const conditions = [eq(organizationMember.organizationId, organizationId)];
  if (options.cursor) {
    const { timestamp: joinedAt, id: userId } = parseTimestampUuidCursor(
      options.cursor,
    );
    conditions.push(
      sql`(${organizationMember.createdAt}, ${organizationMember.userId}) < (${joinedAt}::timestamptz, ${userId}::uuid)`,
    );
  }

  const rows = await db
    .select(memberColumns)
    .from(organizationMember)
    .innerJoin(authUser, eq(authUser.id, organizationMember.userId))
    .innerJoin(
      organization,
      eq(organization.id, organizationMember.organizationId),
    )
    .where(and(...conditions))
    .orderBy(
      desc(organizationMember.createdAt),
      desc(organizationMember.userId),
    )
    .limit(options.limit + 1);

  const sanitized = rows.map((row) => ({
    ...row,
    email: sanitizeEmail(row.email),
  }));
  return sliceCursorPage(
    sanitized,
    options.limit,
    (last) => `${last.joinedAt}|${last.userId}`,
  );
}

export async function getMemberRecord(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<MemberListItem | null> {
  const rows = await db
    .select(memberColumns)
    .from(organizationMember)
    .innerJoin(authUser, eq(authUser.id, organizationMember.userId))
    .innerJoin(
      organization,
      eq(organization.id, organizationMember.organizationId),
    )
    .where(
      and(
        eq(organizationMember.organizationId, organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? { ...row, email: sanitizeEmail(row.email) } : null;
}

export async function updateMemberRoleRecord(
  db: TxDatabase,
  organizationId: string,
  userId: string,
  role: MemberRole,
): Promise<boolean> {
  const rows = await db
    .update(organizationMember)
    .set({ role, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(organizationMember.organizationId, organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .returning({ userId: organizationMember.userId });
  return rows.length > 0;
}

/** owner 行由 `fk_organization_owner` RESTRICT 兜底（23001 → 409）。 */
export async function removeMemberRecord(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .delete(organizationMember)
    .where(
      and(
        eq(organizationMember.organizationId, organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .returning({ userId: organizationMember.userId });
  return rows.length > 0;
}

export async function organizationOwnerId(
  db: TxDatabase,
  organizationId: string,
): Promise<string | null> {
  const rows = await db
    .select({ ownerUserId: organization.ownerUserId })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  return rows[0]?.ownerUserId ?? null;
}

/** 组织状态（RLS 内）：不可见组织返回 null。 */
export async function organizationStatus(
  db: TxDatabase,
  organizationId: string,
): Promise<OrganizationStatus | null> {
  const rows = await db
    .select({ status: organization.status })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  return rows[0]?.status ?? null;
}

/** 组织改名 / 归档（RLS WITH CHECK 兜底；调用方负责权限与状态前置）。 */
export async function updateOrganizationRecord(
  db: TxDatabase,
  organizationId: string,
  patch: { name?: string; status?: string },
): Promise<void> {
  const set: Record<string, unknown> = { updatedAt: sql`clock_timestamp()` };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.status !== undefined) set.status = patch.status;
  await db
    .update(organization)
    .set(set)
    .where(eq(organization.id, organizationId))
    .returning({ id: organization.id });
}

export type InviteListItem = InviteRecord;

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
  lastSentAt: sql<
    string | null
  >`CASE WHEN ${invite.lastSentAt} IS NULL THEN NULL ELSE to_char(${invite.lastSentAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END`,
  expiresAt: timestamp(invite.expiresAt),
  createdAt: timestamp(invite.createdAt),
};

export async function listInvites(
  db: TxDatabase,
  organizationId: string,
  options: { cursor?: string; limit: number },
): Promise<{ items: InviteListItem[]; nextCursor: string | null }> {
  const conditions = [
    eq(invite.organizationId, organizationId),
    isNull(invite.projectId),
  ];
  if (options.cursor) {
    const { timestamp: createdAt, id } = parseTimestampUuidCursor(
      options.cursor,
    );
    conditions.push(
      sql`(${invite.createdAt}, ${invite.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
    );
  }

  const rows = await db
    .select(inviteColumns)
    .from(invite)
    .where(and(...conditions))
    .orderBy(desc(invite.createdAt), desc(invite.id))
    .limit(options.limit + 1);

  return sliceCursorPage(
    rows,
    options.limit,
    (last) => `${last.createdAt}|${last.id}`,
  );
}

export async function getInviteRecord(
  db: TxDatabase,
  organizationId: string,
  inviteId: string,
): Promise<InviteListItem | null> {
  const rows = await db
    .select(inviteColumns)
    .from(invite)
    .where(
      and(eq(invite.id, inviteId), eq(invite.organizationId, organizationId)),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function insertInviteRecord(
  db: TxDatabase,
  organizationId: string,
  values: {
    kind: InviteKind;
    email: string | null;
    phone: string | null;
    role: MemberRole;
    tokenHash: Buffer;
    maxUses: number | null;
    requireApproval: boolean;
    lastSentAt: Date | null;
    expiresAt: Date;
    invitedBy: string;
  },
): Promise<InviteListItem> {
  const rows = await db
    .insert(invite)
    .values({
      organizationId,
      kind: values.kind,
      email: values.email,
      phone: values.phone,
      role: values.role,
      tokenHash: values.tokenHash,
      maxUses: values.maxUses,
      requireApproval: values.requireApproval,
      lastSentAt: values.lastSentAt,
      expiresAt: values.expiresAt,
      invitedBy: values.invitedBy,
    })
    .returning(inviteColumns);
  return rows[0];
}

export async function findPendingTargetedInvite(
  db: TxDatabase,
  organizationId: string,
  target: { email: string | null; phone: string | null },
): Promise<InviteListItem | null> {
  const targetCond = target.phone
    ? eq(invite.phone, target.phone)
    : target.email
      ? eq(invite.email, target.email)
      : null;
  if (!targetCond) return null;
  const rows = await db
    .select(inviteColumns)
    .from(invite)
    .where(
      and(
        eq(invite.organizationId, organizationId),
        isNull(invite.projectId),
        eq(invite.kind, "targeted"),
        eq(invite.status, "pending"),
        targetCond,
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function rotateInviteViaFunction(
  db: TxDatabase,
  inviteId: string,
  role: MemberRole,
  tokenHash: Buffer,
  expiresAt: Date,
): Promise<void> {
  await db.execute(
    sql`SELECT app.rotate_invite(${inviteId}::uuid, ${role}, ${tokenHash}, ${expiresAt.toISOString()}::timestamptz)`,
  );
}

export async function lookupUserByIdentifier(
  db: TxDatabase,
  target: { email: string | null; phone: string | null },
): Promise<{
  id: string;
  name: string;
  email: string;
  phoneNumber: string | null;
} | null> {
  const result = await db.execute<{
    id: string;
    name: string;
    email: string;
    phone_number: string | null;
  }>(
    sql`SELECT id, name, email, phone_number FROM app.lookup_user_by_identifier(${target.email}, ${target.phone})`,
  );
  const rows = (
    result as unknown as {
      rows: {
        id: string;
        name: string;
        email: string;
        phone_number: string | null;
      }[];
    }
  ).rows;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: sanitizeEmail(row.email),
    phoneNumber: row.phone_number,
  };
}

export async function directAddMemberViaFunction(
  db: TxDatabase,
  organizationId: string,
  targetUserId: string,
  role: MemberRole,
): Promise<boolean> {
  const result = await db.execute<{ added: boolean }>(
    sql`SELECT app.direct_add_member(${organizationId}::uuid, ${targetUserId}::uuid, ${role}) AS added`,
  );
  const rows = (result as unknown as { rows: { added: boolean }[] }).rows;
  return Boolean(rows[0]?.added);
}

export async function inspectInviteTargetViaFunction(
  db: TxDatabase,
  token: string,
): Promise<{
  kind: InviteKind;
  email: string | null;
  phone: string | null;
  organizationName: string;
  projectId: string | null;
  projectName: string | null;
} | null> {
  const result = await db.execute<{
    kind: InviteKind;
    email: string | null;
    phone: string | null;
    organization_name: string;
    project_id: string | null;
    project_name: string | null;
  }>(
    sql`SELECT kind, email, phone, organization_name, project_id, project_name FROM app.inspect_invite_target(${token})`,
  );
  const rows = (
    result as unknown as {
      rows: {
        kind: InviteKind;
        email: string | null;
        phone: string | null;
        organization_name: string;
        project_id: string | null;
        project_name: string | null;
      }[];
    }
  ).rows;
  const row = rows[0];
  if (!row) return null;
  return {
    kind: row.kind,
    email: row.email,
    phone: row.phone,
    organizationName: row.organization_name,
    projectId: row.project_id,
    projectName: row.project_name,
  };
}

export async function listMyPendingInvitesViaFunction(
  db: TxDatabase,
): Promise<MyPendingInvite[]> {
  const result = await db.execute<{
    id: string;
    organization_id: string;
    organization_name: string;
    project_id: string | null;
    project_name: string | null;
    email: string | null;
    phone: string | null;
    role: MemberRole;
    expires_at: string | Date;
    created_at: string | Date;
  }>(
    sql`SELECT id, organization_id, organization_name, project_id, project_name, email, phone, role,
               to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS expires_at,
               to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
          FROM app.list_my_pending_invites()`,
  );
  const rows = (
    result as unknown as {
      rows: {
        id: string;
        organization_id: string;
        organization_name: string;
        project_id: string | null;
        project_name: string | null;
        email: string | null;
        phone: string | null;
        role: MemberRole;
        expires_at: string;
        created_at: string;
      }[];
    }
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    projectId: row.project_id,
    projectName: row.project_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }));
}

export async function acceptInviteByIdViaFunction(
  db: TxDatabase,
  inviteId: string,
): Promise<string> {
  const result = await db.execute<{ org_id: string }>(
    sql`SELECT app.accept_invite_by_id(${inviteId}::uuid) AS org_id`,
  );
  const rows = (result as unknown as { rows: { org_id: string }[] }).rows;
  const id = rows[0]?.org_id;
  if (!id) throw new Error("app.accept_invite_by_id returned no organization");
  return id;
}

export async function listJoinRequests(
  db: TxDatabase,
  organizationId: string,
): Promise<JoinRequestRecord[]> {
  const rows = await db
    .select({
      id: organizationJoinRequest.id,
      organizationId: organizationJoinRequest.organizationId,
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
    .where(
      and(
        eq(organizationJoinRequest.organizationId, organizationId),
        isNull(organizationJoinRequest.projectId),
        eq(organizationJoinRequest.status, "pending"),
      ),
    )
    .orderBy(desc(organizationJoinRequest.createdAt));

  return rows.map((row) => ({
    ...row,
    userEmail: sanitizeEmail(row.userEmail),
  }));
}

export async function reviewJoinRequestViaFunction(
  db: TxDatabase,
  requestId: string,
  approve: boolean,
): Promise<string> {
  const result = await db.execute<{ org_id: string }>(
    sql`SELECT app.review_join_request(${requestId}::uuid, ${approve}) AS org_id`,
  );
  const rows = (result as unknown as { rows: { org_id: string }[] }).rows;
  const id = rows[0]?.org_id;
  if (!id) throw new Error("app.review_join_request returned no organization");
  return id;
}

export async function revokeInviteViaFunction(
  db: TxDatabase,
  inviteId: string,
  reason: string,
): Promise<void> {
  await db.execute(sql`SELECT app.revoke_invite(${inviteId}, ${reason})`);
}

export async function transferOwnershipViaFunction(
  db: TxDatabase,
  organizationId: string,
  newOwnerUserId: string,
): Promise<void> {
  await db.execute(
    sql`SELECT app.transfer_organization_ownership(${organizationId}, ${newOwnerUserId})`,
  );
}

export async function listOrgCollaborators(
  db: TxDatabase,
  organizationId: string,
): Promise<OrgCollaboratorSummary[]> {
  const orgMembers = await db
    .select({ userId: organizationMember.userId })
    .from(organizationMember)
    .where(eq(organizationMember.organizationId, organizationId));
  const orgMemberIds = new Set(orgMembers.map((m) => m.userId));

  const rows = await db
    .select({
      userId: projectMember.userId,
      name: authUser.name,
      email: authUser.email,
      phoneNumber: authUser.phoneNumber,
      projectId: projectMember.projectId,
      projectName: project.name,
      role: projectMember.role,
      joinedAt: timestamp(projectMember.createdAt),
    })
    .from(projectMember)
    .innerJoin(authUser, eq(authUser.id, projectMember.userId))
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(eq(projectMember.organizationId, organizationId))
    .orderBy(desc(projectMember.createdAt), asc(project.name));

  const grouped = new Map<string, OrgCollaboratorSummary>();
  for (const row of rows) {
    if (orgMemberIds.has(row.userId)) continue;
    let entry = grouped.get(row.userId);
    if (!entry) {
      entry = {
        userId: row.userId,
        name: row.name,
        email: sanitizeEmail(row.email),
        phoneNumber: row.phoneNumber,
        projects: [],
      };
      grouped.set(row.userId, entry);
    }
    entry.projects.push({
      projectId: row.projectId,
      projectName: row.projectName,
      role: row.role,
      joinedAt: row.joinedAt,
    });
  }
  return Array.from(grouped.values());
}

export async function revokeOrgCollaboratorViaFunction(
  db: TxDatabase,
  organizationId: string,
  targetUserId: string,
): Promise<number> {
  const result = await db.execute<{ removed_count: number }>(
    sql`SELECT app.revoke_collaborator_in_org(${organizationId}::uuid, ${targetUserId}::uuid) AS removed_count`,
  );
  const rows = (result as unknown as { rows: { removed_count: number }[] })
    .rows;
  return Number(rows[0]?.removed_count ?? 0);
}
