import {
  MEMBER_ROLES,
  type MemberRole,
  ORG_MANAGER_ROLES,
  PROJECT_COLLABORATOR_ROLES,
  type ProjectAction,
  type ProjectCollaboratorRole,
} from "@yunpu/shared";

export const ROLE_RANK: Record<MemberRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
};

/** 动作到协作者角色的静态映射（ADR-0076：不建角色表）。 */
export const COLLABORATOR_ALLOW: Record<
  ProjectCollaboratorRole,
  readonly ProjectAction[]
> = {
  viewer: ["read"],
  editor: ["read", "write"],
};

export function isManagerOrgRole(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (ORG_MANAGER_ROLES as readonly string[]).includes(value)
  );
}

export function parseCollaboratorRole(
  value: unknown,
): ProjectCollaboratorRole | null {
  if (
    typeof value === "string" &&
    (PROJECT_COLLABORATOR_ROLES as readonly string[]).includes(value)
  ) {
    return value as ProjectCollaboratorRole;
  }
  return null;
}

export function parseMemberRole(value: unknown): MemberRole | null {
  if (value === "owner") return "admin";
  if (
    typeof value === "string" &&
    MEMBER_ROLES.some((candidate) => candidate === value)
  ) {
    return value as MemberRole;
  }
  return null;
}

export interface ProjectPermissionFacts {
  deletedAt: string | Date | null | undefined;
  /** 来自 Better Auth `auth.member` 按 `project.organization_id` 实时查询的角色（绝不读 activeOrg 缓存）。 */
  orgMemberRole: string | null | undefined;
  /** 来自 `public.project_member` 的协作者角色（仅 editor | viewer）。 */
  projectCollaboratorRole: string | null | undefined;
}

/**
 * 显式五动作单条判定纯函数（ADR-0076）：
 * - 已软删族谱一律拒绝；
 * - 族谱所属组织的 owner / admin 拥有全部五项动作；
 * - 其余仅按 project_member 的 editor / viewer 查静态映射，默认拒绝。
 */
export function evaluateProjectAction(
  facts: ProjectPermissionFacts,
  action: ProjectAction,
): boolean {
  if (facts.deletedAt != null) return false;
  if (isManagerOrgRole(facts.orgMemberRole)) return true;
  const collabRole = parseCollaboratorRole(facts.projectCollaboratorRole);
  return collabRole !== null && COLLABORATOR_ALLOW[collabRole].includes(action);
}

/**
 * 有效角色推导（ADR-0076）：
 * - 所属组织 owner / admin → `"admin"`（管理者）
 * - 否则取 `project_member.role`（`"editor"` | `"viewer"`）
 */
export function resolveEffectiveProjectRole(
  orgRole: string | null | undefined,
  projectRole: string | null | undefined,
): MemberRole | null {
  if (isManagerOrgRole(orgRole)) return "admin";
  return parseCollaboratorRole(projectRole);
}

export function hasMinimumRole(
  role: MemberRole | null | undefined,
  min: Exclude<MemberRole, "viewer"> | null,
): boolean {
  const normalized = parseMemberRole(role);
  if (!normalized) return false;
  if (min === null) return true;
  return ROLE_RANK[normalized] >= ROLE_RANK[min];
}

/** 仅家族所属组织 owner / admin 可删除家族、管理协作者或开关公开发布（ADR-0076）。 */
export function canDeleteProjectByOrgRole(
  orgRole: string | null | undefined,
): boolean {
  return isManagerOrgRole(orgRole);
}
