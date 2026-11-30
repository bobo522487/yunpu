import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { MemberRole, OrganizationStatus } from '@yunpu/shared';
import { resolveProjectSettingsAccess } from './projectSettingsAccess.ts';

type Case = {
  role: MemberRole | undefined;
  orgStatus: OrganizationStatus | undefined;
  canEdit: boolean;
  canDelete: boolean;
  readonlyReason: string | null;
};

/** admin/editor/viewer（含未知角色）× active/archived/undefined 全组合矩阵。 */
const MATRIX: Case[] = [
  {
    role: 'admin',
    orgStatus: 'active',
    canEdit: true,
    canDelete: true,
    readonlyReason: null,
  },
  {
    role: 'editor',
    orgStatus: 'active',
    canEdit: true,
    canDelete: false,
    readonlyReason: null,
  },
  {
    role: 'viewer',
    orgStatus: 'active',
    canEdit: false,
    canDelete: false,
    readonlyReason: '当前角色仅有查看权限，无法编辑家族档案，请联系组织管理员',
  },
  {
    role: undefined,
    orgStatus: 'active',
    canEdit: false,
    canDelete: false,
    readonlyReason: '当前角色仅有查看权限，无法编辑家族档案，请联系组织管理员',
  },
  {
    role: 'admin',
    orgStatus: 'archived',
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织已归档，家族档案仅支持查看',
  },
  {
    role: 'editor',
    orgStatus: 'archived',
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织已归档，家族档案仅支持查看',
  },
  {
    role: 'viewer',
    orgStatus: 'archived',
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织已归档，家族档案仅支持查看',
  },
  {
    role: undefined,
    orgStatus: 'archived',
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织已归档，家族档案仅支持查看',
  },
  {
    role: 'admin',
    orgStatus: undefined,
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
  },
  {
    role: 'editor',
    orgStatus: undefined,
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
  },
  {
    role: 'viewer',
    orgStatus: undefined,
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
  },
  {
    role: undefined,
    orgStatus: undefined,
    canEdit: false,
    canDelete: false,
    readonlyReason: '组织信息尚未就绪，家族档案暂不可编辑',
  },
];

describe('resolveProjectSettingsAccess', () => {
  for (const item of MATRIX) {
    test(`${item.role ?? '未知角色'} × ${item.orgStatus ?? '未就绪'}`, () => {
      assert.deepEqual(
        resolveProjectSettingsAccess(item.role, item.orgStatus),
        {
          canEdit: item.canEdit,
          canDelete: item.canDelete,
          readonlyReason: item.readonlyReason,
        },
      );
    });
  }
});
