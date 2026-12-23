/**
 * 家族成员四角色权限与能力派生（单一真相源位于 `@yunpu/genealogy-core/permissions`，ADR-0078 / ADR-0154）。
 * 本文件仅作透传，确保 API / Web / 小程序三端执行同一份零外部依赖实现。
 */
export {
  canAddRelative,
  canAssignMemberRole,
  canEditPerson,
  canExportBookPdf,
  canLocateSelfInLineage,
  canManageTargetRole,
  canMemberInvite,
  DEFAULT_ROLE_LABEL,
  evaluateProjectAction,
  formatRoleLabel,
  MEMBER_ROLES,
  type MemberRole,
  PROJECT_ACTIONS,
  type ProjectAction,
  type ProjectPermissionFacts,
  type ProjectRoleCapabilities,
  parseMemberRole,
  ROLE_ALLOW,
  ROLE_LABELS,
  resolveProjectCapabilities,
  roleAllowsProjectAction,
} from "@yunpu/genealogy-core";
