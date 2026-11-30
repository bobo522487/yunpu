import type { MemberRole, OrganizationStatus } from '@yunpu/shared';

export interface ProjectSettingsAccess {
  canEdit: boolean;
  canDelete: boolean;
  readonlyReason: string | null;
}

/**
 * 家族设置页权限门控（FR-006）。
 *
 * 组织未就绪 / 已归档时一律按不可写处理：后端服务层在组织非 active 时拒绝写入，
 * 前端不能在 orgQuery 尚未返回时先放出可写控件。
 */
export function resolveProjectSettingsAccess(
  role: MemberRole | undefined,
  orgStatus: OrganizationStatus | undefined,
): ProjectSettingsAccess {
  const isOrgActive = orgStatus === 'active';
  const canEdit = isOrgActive && (role === 'admin' || role === 'editor');
  const canDelete = isOrgActive && role === 'admin';

  if (canEdit) {
    return { canEdit, canDelete, readonlyReason: null };
  }
  if (orgStatus === 'archived') {
    return {
      canEdit,
      canDelete,
      readonlyReason: '组织已归档，家族档案仅支持查看',
    };
  }
  if (!orgStatus) {
    // 组织详情尚未返回：保守只读，且给出与「角色不足」不同的说明，避免误导管理员。
    return {
      canEdit,
      canDelete,
      readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
    };
  }
  return {
    canEdit,
    canDelete,
    readonlyReason: '当前角色仅有查看权限，无法编辑家族档案，请联系组织管理员',
  };
}
