import {
  authMember,
  authOrganization,
  authUser,
  invite,
  organizationJoinRequest,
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
  ProjectCollaboratorRole,
} from "@yunpu/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import {
  parseTimestampUuidCursor,
  sliceCursorPage,
} from "../../lib/pagination";
import { isoTimestamp as timestamp } from "../../lib/sql";

export type { OrganizationDetail, OrganizationListItem, OrganizationSummary };

function mapAuthRoleToMemberRole(role: string): MemberRole {
  if (role === "owner" || role === "admin") return "admin";
  if (role === "editor") return "editor";
  return "viewer";
}

export async function findDefaultOrganization(
  db: TxDatabase,
  userId: string,
): Promise<OrganizationSummary | null> {
  const rows = await db
    .select({
      id: authOrganization.id,
      name: authOrganization.name,
      role: authMember.role,
    })
    .from(authMember)
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, authMember.organizationId),
    )
    .where(eq(authMember.userId, userId))
    .orderBy(asc(authMember.createdAt), asc(authOrganization.id))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    role: mapAuthRoleToMemberRole(row.role),
    isOwner: row.role === "owner",
    isCollaboratorOnly: false,
  };
}

export async function listOrganizations(
  db: TxDatabase,
  userId: string,
): Promise<OrganizationListItem[]> {
  const rows = await db
    .select({
      id: authOrganization.id,
      name: authOrganization.name,
      role: authMember.role,
      createdAt: timestamp(authMember.createdAt),
    })
    .from(authMember)
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, authMember.organizationId),
    )
    .where(eq(authMember.userId, userId))
    .orderBy(asc(authMember.createdAt), asc(authOrganization.id));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: mapAuthRoleToMemberRole(row.role),
    isOwner: row.role === "owner",
    isCollaboratorOnly: false,
    lastUsedAt: row.createdAt,
  }));
}

export async function getOrganizationSummary(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<OrganizationSummary | null> {
  const rows = await db
    .select({
      id: authOrganization.id,
      name: authOrganization.name,
      role: authMember.role,
    })
    .from(authMember)
    .innerJoin(
      authOrganization,
      eq(authOrganization.id, authMember.organizationId),
    )
    .where(
      and(
        eq(authOrganization.id, organizationId),
        eq(authMember.userId, userId),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    role: mapAuthRoleToMemberRole(row.role),
    isOwner: row.role === "owner",
    isCollaboratorOnly: false,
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
      id: authOrganization.id,
      name: authOrganization.name,
      myRole: authMember.role,
      memberCount: sql<number>`(
        SELECT count(*) FROM auth.member m
        WHERE m.organization_id = ${authOrganization.id}
      )`,
      pendingInviteCount: sql<number>`(
        SELECT count(*) FROM public.invite i
        WHERE i.organization_id = ${authOrganization.id} AND i.status = 'pending'
      )`,
      projectCount: sql<number>`(
        SELECT count(*) FROM public.project p
        WHERE p.organization_id = ${authOrganization.id} AND p.deleted_at IS NULL
      )`,
      ownerUserId: sql<string>`COALESCE(
        (SELECT m2.user_id FROM auth.member m2 WHERE m2.organization_id = ${authOrganization.id} AND m2.role = 'owner' LIMIT 1),
        ${authMember.userId}
      )`,
    })
    .from(authOrganization)
    .innerJoin(
      authMember,
      and(
        eq(authMember.organizationId, authOrganization.id),
        eq(authMember.userId, userId),
      ),
    )
    .where(eq(authOrganization.id, organizationId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    status: "active",
    ownerUserId: row.ownerUserId,
    myRole: mapAuthRoleToMemberRole(row.myRole),
    isOwner: row.myRole === "owner",
    isCollaboratorOnly: false,
    memberCount: Number(row.memberCount),
    pendingInviteCount: Number(row.pendingInviteCount),
    projectCount: Number(row.projectCount),
  };
}

export async function createOrganizationWithFunction(
  _db: TxDatabase,
  _name: string,
): Promise<string> {
  throw new Error(
    "ADR-0076: organizations are created exclusively via Better Auth organization plugin",
  );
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
  const rows = await db
    .select({ id: authMember.id })
    .from(authMember)
    .where(
      and(
        eq(authMember.organizationId, organizationId),
        eq(authMember.userId, userId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// ---- 控制台：成员 / 邀请 / 所有权 ----

export type MemberListItem = MemberRecord;

function sanitizeEmail(email: string | null | undefined): string {
  if (!email) return "";
  return email.toLowerCase().endsWith(".yunpu.local") ? "" : email;
}

export async function listMembers(
  db: TxDatabase,
  organizationId: string,
  options: { cursor?: string; limit: number },
): Promise<{ items: MemberListItem[]; nextCursor: string | null }> {
  const conditions = [eq(authMember.organizationId, organizationId)];
  if (options.cursor) {
    const { timestamp: joinedAt, id: userId } = parseTimestampUuidCursor(
      options.cursor,
    );
    conditions.push(
      sql`(${authMember.createdAt}, ${authMember.userId}) < (${joinedAt}::timestamptz, ${userId}::uuid)`,
    );
  }
  const rows = await db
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
    .where(and(...conditions))
    .orderBy(desc(authMember.createdAt), desc(authMember.userId))
    .limit(options.limit + 1);
  const page = sliceCursorPage(
    rows,
    options.limit,
    (last) => `${last.joinedAt}|${last.userId}`,
  );
  return {
    ...page,
    items: page.items.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: sanitizeEmail(row.email),
      phoneNumber: row.phoneNumber,
      role: mapAuthRoleToMemberRole(row.role),
      isOwner: row.role === "owner",
      joinedAt: row.joinedAt,
    })),
  };
}

export async function getMemberRecord(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<MemberListItem | null> {
  const rows = await db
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
    .where(
      and(
        eq(authMember.organizationId, organizationId),
        eq(authMember.userId, userId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    userId: row.userId,
    name: row.name,
    email: sanitizeEmail(row.email),
    phoneNumber: row.phoneNumber,
    role: mapAuthRoleToMemberRole(row.role),
    isOwner: row.role === "owner",
    joinedAt: row.joinedAt,
  };
}

export async function updateMemberRoleRecord(
  _db: TxDatabase,
  _organizationId: string,
  _userId: string,
  _role: MemberRole,
): Promise<boolean> {
  return false;
}

export async function deleteMemberRecord(
  _db: TxDatabase,
  _organizationId: string,
  _userId: string,
): Promise<boolean> {
  return false;
}

export async function removeMemberRecord(
  _db: TxDatabase,
  _organizationId: string,
  _userId: string,
): Promise<boolean> {
  return false;
}

export async function organizationOwnerId(
  db: TxDatabase,
  organizationId: string,
): Promise<string | null> {
  const rows = await db
    .select({ userId: authMember.userId })
    .from(authMember)
    .where(
      and(
        eq(authMember.organizationId, organizationId),
        eq(authMember.role, "owner"),
      ),
    )
    .limit(1);
  return rows[0]?.userId ?? null;
}

export async function organizationStatus(
  db: TxDatabase,
  organizationId: string,
): Promise<OrganizationStatus | null> {
  const rows = await db
    .select({ id: authOrganization.id, metadata: authOrganization.metadata })
    .from(authOrganization)
    .where(eq(authOrganization.id, organizationId))
    .limit(1);
  if (!rows[0]) return null;
  return rows[0].metadata?.includes('"archived"') ? "archived" : "active";
}

export async function updateOrganizationRecord(
  _db: TxDatabase,
  _organizationId: string,
  _patch: { name?: string; status?: string },
): Promise<void> {}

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
  const conditions = [eq(invite.organizationId, organizationId)];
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
    projectId: string;
    kind: InviteKind;
    email: string | null;
    phone: string | null;
    role: ProjectCollaboratorRole;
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
      projectId: values.projectId,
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
    .select({ userId: authMember.userId })
    .from(authMember)
    .where(eq(authMember.organizationId, organizationId));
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
