import { authMember, project, projectMember } from "@yunpu/db";
import type {
  MemberRole,
  ProjectAction,
  ProjectCollaboratorRole,
} from "@yunpu/shared";
import { and, eq, isNull } from "drizzle-orm";
import {
  evaluateProjectAction,
  hasMinimumRole,
  isManagerOrgRole,
  parseCollaboratorRole,
  parseMemberRole,
  resolveEffectiveProjectRole,
} from "./access-helpers";
import type { TxDatabase } from "./db/with-tenant-transaction";
import { forbidden, notFound } from "./lib/errors";

export async function rawOrgMemberRole(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<string | null> {
  const rows = await db
    .select({ role: authMember.role })
    .from(authMember)
    .where(
      and(
        eq(authMember.organizationId, organizationId),
        eq(authMember.userId, userId),
      ),
    )
    .limit(1);
  return rows[0]?.role ?? null;
}

export async function memberRole(
  db: TxDatabase,
  organizationId: string,
  userId: string,
): Promise<MemberRole | null> {
  const raw = await rawOrgMemberRole(db, organizationId, userId);
  if (!raw) return null;
  if (isManagerOrgRole(raw)) return "admin";
  return parseMemberRole(raw) ?? "viewer";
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
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(
      and(
        eq(projectMember.organizationId, organizationId),
        eq(projectMember.userId, userId),
        isNull(project.deletedAt),
      ),
    )
    .limit(1);
  if (collabRows.length === 0) throw notFound();
  return { isOrgMember: false, orgRole: null };
}

export interface ProjectAccessContext {
  organizationId: string;
  role: MemberRole;
  isOrgManager: boolean;
  isOrgMember: boolean;
  orgRole: MemberRole | null;
  projectRole: ProjectCollaboratorRole | null;
}

async function loadProjectAccessRow(
  db: TxDatabase,
  projectId: string,
  userId: string,
) {
  const rows = await db
    .select({
      organizationId: project.organizationId,
      deletedAt: project.deletedAt,
      orgRole: authMember.role,
      projectRole: projectMember.role,
    })
    .from(project)
    .leftJoin(
      authMember,
      and(
        eq(authMember.organizationId, project.organizationId),
        eq(authMember.userId, userId),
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

  return rows[0] ?? null;
}

/**
 * 显式单条权限判定入口 `can(db, userId, action, projectId)`（ADR-0076）：
 * 永远按 `project.organization_id` 回表查 `auth.member` 与 `public.project_member`，绝不缓存。
 */
export async function can(
  db: TxDatabase,
  userId: string,
  action: ProjectAction,
  projectId: string,
): Promise<boolean> {
  const row = await loadProjectAccessRow(db, projectId, userId);
  if (!row) return false;
  return evaluateProjectAction(
    {
      deletedAt: row.deletedAt,
      orgMemberRole: row.orgRole,
      projectCollaboratorRole: row.projectRole,
    },
    action,
  );
}

/**
 * 显式动作鉴权守卫（ADR-0076）：
 * - 项目不存在、已软删或用户无读权限 → 404（不泄漏存在性）；
 * - 有读权限但无目标动作权限 → 403。
 */
export async function requireProjectAction(
  db: TxDatabase,
  projectId: string,
  userId: string,
  action: ProjectAction,
): Promise<ProjectAccessContext> {
  const row = await loadProjectAccessRow(db, projectId, userId);
  if (!row || row.deletedAt !== null) throw notFound();

  const facts = {
    deletedAt: row.deletedAt,
    orgMemberRole: row.orgRole,
    projectCollaboratorRole: row.projectRole,
  };
  if (!evaluateProjectAction(facts, "read")) throw notFound();
  if (!evaluateProjectAction(facts, action)) throw forbidden();

  const isOrgManager = isManagerOrgRole(row.orgRole);
  const orgRole = isOrgManager ? "admin" : null;
  const projectRole = parseCollaboratorRole(row.projectRole);
  const effectiveRole = resolveEffectiveProjectRole(
    row.orgRole,
    row.projectRole,
  );
  if (!effectiveRole) throw notFound();

  return {
    organizationId: row.organizationId,
    role: effectiveRole,
    isOrgManager,
    isOrgMember: row.orgRole !== null,
    orgRole,
    projectRole,
  };
}

/**
 * 兼容既有按角色门槛调用的守卫，内部统一委派给五动作 `requireProjectAction`。
 */
export async function requireProjectMember(
  db: TxDatabase,
  projectId: string,
  userId: string,
  min: Exclude<MemberRole, "viewer"> | null,
): Promise<ProjectAccessContext> {
  const action: ProjectAction =
    min === "admin" ? "manage_members" : min === "editor" ? "write" : "read";
  return requireProjectAction(db, projectId, userId, action);
}
