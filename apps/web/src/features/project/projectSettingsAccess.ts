import type { MemberRole } from '@yunpu/shared';

export interface ProjectSettingsAccess {
  canAccessSettings: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canManageMembers: boolean;
  readonlyReason: string | null;
}

/**
 * 家族设置页权限门控（ADR-0078：单表三角色 owner / editor / viewer）。
 * - owner：可进入设置页，编辑档案、管理成员、软删除家族。
 * - editor：可进入设置页，编辑档案，不可管理成员或删除家族。
 * - viewer：不可见且不可进入家族设置（路由守卫重定向回谱系页）。
 */
export function resolveProjectSettingsAccess(
  role: MemberRole | undefined,
): ProjectSettingsAccess {
  const canEdit = role === 'owner' || role === 'editor';
  const canAccessSettings = canEdit;
  const canManageMembers = role === 'owner';
  const canDelete = role === 'owner';

  if (canEdit) {
    return {
      canAccessSettings,
      canEdit,
      canDelete,
      canManageMembers,
      readonlyReason: null,
    };
  }
  return {
    canAccessSettings,
    canEdit,
    canDelete,
    canManageMembers,
    readonlyReason: '当前角色仅有查看权限，无法访问家族设置',
  };
}
