import type { MemberRole } from '@yunpu/shared';

export interface ProjectSettingsAccess {
  canEdit: boolean;
  canDelete: boolean;
  canManageMembers: boolean;
  readonlyReason: string | null;
}

/**
 * 家族设置页权限门控（ADR-0078：单表三角色 owner / editor / viewer）。
 * - owner：可编辑档案、管理成员、软删除家族。
 * - editor：可编辑档案，不可管理成员或删除家族。
 * - viewer：只读。
 */
export function resolveProjectSettingsAccess(
  role: MemberRole | undefined,
): ProjectSettingsAccess {
  const canEdit = role === 'owner' || role === 'editor';
  const canManageMembers = role === 'owner';
  const canDelete = role === 'owner';

  if (canEdit) {
    return { canEdit, canDelete, canManageMembers, readonlyReason: null };
  }
  return {
    canEdit,
    canDelete,
    canManageMembers,
    readonlyReason: '当前角色仅有查看权限，无法编辑家族档案，请联系家族所有者',
  };
}
