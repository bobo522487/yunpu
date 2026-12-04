import { MEMBER_ROLES, type MemberRole } from "@yunpu/shared";

export const ROLE_RANK: Record<MemberRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
};

export function parseMemberRole(value: unknown): MemberRole | null {
  if (
    typeof value === "string" &&
    MEMBER_ROLES.some((candidate) => candidate === value)
  ) {
    return value as MemberRole;
  }
  return null;
}

/**
 * 双层权限叠加规则（ADR-0075 Q3）：
 * 当用户同时拥有组织成员角色和单家族协作者角色时，取更高权限 `max(orgRole, projectRole)`。
 */
export function resolveEffectiveProjectRole(
  orgRole: MemberRole | null | undefined,
  projectRole: MemberRole | null | undefined,
): MemberRole | null {
  const normalizedOrg = parseMemberRole(orgRole);
  const normalizedProject = parseMemberRole(projectRole);
  if (!normalizedOrg && !normalizedProject) return null;
  if (!normalizedOrg) return normalizedProject;
  if (!normalizedProject) return normalizedOrg;
  return ROLE_RANK[normalizedOrg] >= ROLE_RANK[normalizedProject]
    ? normalizedOrg
    : normalizedProject;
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

/**
 * 家族删除/归档门控（ADR-0075 Q5）：
 * 仅组织 admin/owner 可删除家族，单家族 admin 无权删除或归档家族。
 */
export function canDeleteProjectByOrgRole(
  orgRole: MemberRole | null | undefined,
): boolean {
  return parseMemberRole(orgRole) === "admin";
}
