import { organizationMember, project, projectMember } from "@yunpu/db";
import type { MemberRole } from "@yunpu/shared";
import { and, eq } from "drizzle-orm";
import {
  hasMinimumRole,
  parseMemberRole,
  resolveEffectiveProjectRole,
} from "./access-helpers";
import type { TxDatabase } from "./db/with-tenant-transaction";
import { forbidden, notFound } from "./lib/errors";

export async function memberRole(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<MemberRole | null> {
  const rows = await db
    .select({ role: organizationMember.role })
    .from(organizationMember)
    .where(
      and(
        eq(organizationMember.organizationId, organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .limit(1);
  return parseMemberRole(rows[0]?.role);
}

/** Non-members are not found. A member below `min` is forbidden. `min` null only checks membership. */
export async function requireMember(
  db: TxDatabase,
  organizationId: string,
  userId: string,
  min: Exclude<MemberRole, "viewer"> | null,
): Promise<MemberRole> {
  const role = await memberRole(db, organizationId, userId);
  if (role === null) throw notFound();
  if (!hasMinimumRole(role, min)) throw forbidden();
  return role;
}

/** Check whether user is an organization member or a single-family collaborator in this org. */
export async function requireOrgOrCollaboratorAccess(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<{ isOrgMember: boolean; orgRole: MemberRole | null }> {
  const orgRole = await memberRole(db, organizationId, userId);
  if (orgRole !== null) {
    return { isOrgMember: true, orgRole };
  }
  const collabRows = await db
    .select({ projectId: projectMember.projectId })
    .from(projectMember)
    .where(
      and(
        eq(projectMember.organizationId, organizationId),
        eq(projectMember.userId, userId),
      ),
    )
    .limit(1);
  if (collabRows.length === 0) throw notFound();
  return { isOrgMember: false, orgRole: null };
}

export interface ProjectAccessContext {
  organizationId: string;
  role: MemberRole;
  isOrgMember: boolean;
  orgRole: MemberRole | null;
  projectRole: MemberRole | null;
}

/**
 * Resolve a project's organization and check caller membership across BOTH
 * `organization_member` (inherited) and `project_member` (single-family collaborator).
 * Effective role = max(orgRole, projectRole) per ADR-0075.
 */
export async function requireProjectMember(
  db: TxDatabase,
  projectId: string,
  userId: string,
  min: Exclude<MemberRole, "viewer"> | null,
): Promise<ProjectAccessContext> {
  const rows = await db
    .select({
      organizationId: project.organizationId,
      orgRole: organizationMember.role,
      projectRole: projectMember.role,
    })
    .from(project)
    .leftJoin(
      organizationMember,
      and(
        eq(organizationMember.organizationId, project.organizationId),
        eq(organizationMember.userId, userId),
      ),
    )
    .leftJoin(
      projectMember,
      and(
        eq(projectMember.projectId, project.id),
        eq(projectMember.userId, userId),
      ),
    )
    .where(eq(project.id, projectId))
    .limit(1);

  const row = rows[0];
  if (!row) throw notFound();

  const orgRole = parseMemberRole(row.orgRole);
  const projectRole = parseMemberRole(row.projectRole);
  const effectiveRole = resolveEffectiveProjectRole(orgRole, projectRole);
  if (!effectiveRole) throw notFound();

  if (!hasMinimumRole(effectiveRole, min)) throw forbidden();
  return {
    organizationId: row.organizationId,
    role: effectiveRole,
    isOrgMember: orgRole !== null,
    orgRole,
    projectRole,
  };
}
