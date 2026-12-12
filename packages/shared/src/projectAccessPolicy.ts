import { MEMBER_ROLES, type MemberRole, type ProjectAction } from "./enums";

/** 单表三角色到显式四动作的静态映射（ADR-0078：零组织层，零角色表）。 */
export const ROLE_ALLOW: Record<MemberRole, readonly ProjectAction[]> = {
  viewer: ["read"],
  editor: ["read", "write"],
  owner: ["read", "write", "manage_members", "delete_project"],
};

export function parseMemberRole(value: unknown): MemberRole | null {
  if (
    typeof value === "string" &&
    (MEMBER_ROLES as readonly string[]).includes(value)
  ) {
    return value as MemberRole;
  }
  return null;
}

export interface ProjectPermissionFacts {
  deletedAt: string | Date | null | undefined;
  /** 来自 `public.project_member` 的唯一角色（owner | editor | viewer）。 */
  role: string | null | undefined;
}

/**
 * 显式四动作单条判定纯函数（ADR-0078）：
 * - 已软删家族一律拒绝；
 * - 其余仅按 project_member.role（owner / editor / viewer）查静态映射，默认拒绝。
 */
export function evaluateProjectAction(
  facts: ProjectPermissionFacts,
  action: ProjectAction,
): boolean {
  if (facts.deletedAt != null) return false;
  return roleAllowsProjectAction(facts.role, action);
}

/** 仅按成员角色查询是否允许指定动作（默认拒绝未知或缺失角色）。 */
export function roleAllowsProjectAction(
  role: string | null | undefined,
  action: ProjectAction,
): boolean {
  const parsed = parseMemberRole(role);
  return parsed !== null && ROLE_ALLOW[parsed].includes(action);
}

export interface ProjectRoleCapabilities {
  role: MemberRole | null;
  canRead: boolean;
  canWrite: boolean;
  canEdit: boolean;
  canManageMembers: boolean;
  canDeleteProject: boolean;
  canAccessSettings: boolean;
  canDirectBind: boolean;
  isViewer: boolean;
  settingsReadonlyReason: string | null;
}

const SETTINGS_READONLY_REASON = "当前角色仅有查看权限，无法访问家族设置";

/**
 * 全栈统一的家族成员角色能力派生（ADR-0078）：
 * 由唯一的 ROLE_ALLOW 动作矩阵衍生前端与后端共用的能力布尔值，消除裸角色字面量判断。
 */
export function resolveProjectCapabilities(
  role: string | null | undefined,
): ProjectRoleCapabilities {
  const parsed = parseMemberRole(role);
  const canRead = roleAllowsProjectAction(parsed, "read");
  const canWrite = roleAllowsProjectAction(parsed, "write");
  const canManageMembers = roleAllowsProjectAction(parsed, "manage_members");
  const canDeleteProject = roleAllowsProjectAction(parsed, "delete_project");
  const canAccessSettings = canWrite;

  return {
    role: parsed,
    canRead,
    canWrite,
    canEdit: canWrite,
    canManageMembers,
    canDeleteProject,
    canAccessSettings,
    canDirectBind: canWrite,
    isViewer: parsed === "viewer",
    settingsReadonlyReason: canAccessSettings ? null : SETTINGS_READONLY_REASON,
  };
}
