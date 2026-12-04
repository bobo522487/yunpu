import type { MemberRole, OrganizationStatus } from '@yunpu/shared';

export interface ProjectSettingsAccess {
  canEdit: boolean;
  canDelete: boolean;
  canManageMembers: boolean;
  readonlyReason: string | null;
}

/**
 * 家族设置页权限门控（FR-006 / ADR-0075 Q5）。
 *
 * - 组织未就绪 / 已归档时一律按不可写处理。
 * - 家族 admin/editor 可编辑家族基础档案；家族 admin 可管理家族协作成员。
 * - 删除家族仅限组织 admin/owner（若显式传入 `options.isOrgAdmin`，单家族 admin 无权删除）。
 */
export function resolveProjectSettingsAccess(
  role: MemberRole | undefined,
  orgStatus: OrganizationStatus | undefined,
  options?: { isOrgAdmin?: boolean },
): ProjectSettingsAccess {
  const isOrgActive = orgStatus === 'active';
  const canEdit = isOrgActive && (role === 'admin' || role === 'editor');
  const canManageMembers = isOrgActive && role === 'admin';
  const canDelete =
    isOrgActive &&
    (options?.isOrgAdmin !== undefined ? options.isOrgAdmin : role === 'admin');

  if (canEdit) {
    return { canEdit, canDelete, canManageMembers, readonlyReason: null };
  }
  if (orgStatus === 'archived') {
    return {
      canEdit,
      canDelete,
      canManageMembers,
      readonlyReason: '组织已归档，家族档案仅支持查看',
    };
  }
  if (!orgStatus) {
    // 组织详情尚未返回：保守只读，且给出与「角色不足」不同的说明，避免误导管理员。
    return {
      canEdit,
      canDelete,
      canManageMembers,
      readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
    };
  }
  return {
    canEdit,
    canDelete,
    canManageMembers,
    readonlyReason: '当前角色仅有查看权限，无法编辑家族档案，请联系组织管理员',
  };
}
