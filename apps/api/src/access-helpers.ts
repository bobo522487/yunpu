import {
  MEMBER_ROLES,
  type MemberRole,
  type ProjectAction,
} from "@yunpu/shared";

export const ROLE_RANK: Record<MemberRole, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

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
  const role = parseMemberRole(facts.role);
  return role !== null && ROLE_ALLOW[role].includes(action);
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
