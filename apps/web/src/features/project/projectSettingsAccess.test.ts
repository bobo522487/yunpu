import { describe, expect, it } from 'vitest';
import { resolveProjectSettingsAccess } from './projectSettingsAccess';

describe('ADR-0078: resolveProjectSettingsAccess 单表三角色门控', () => {
  it('owner 拥有编辑、成员管理与删除全部权限', () => {
    expect(resolveProjectSettingsAccess('owner')).toEqual({
      canEdit: true,
      canDelete: true,
      canManageMembers: true,
      readonlyReason: null,
    });
  });

  it('editor 仅可编辑家族档案，不可管理成员或删除家族', () => {
    expect(resolveProjectSettingsAccess('editor')).toEqual({
      canEdit: true,
      canDelete: false,
      canManageMembers: false,
      readonlyReason: null,
    });
  });

  it('viewer 与未知角色一律只读', () => {
    const viewer = resolveProjectSettingsAccess('viewer');
    expect(viewer.canEdit).toBe(false);
    expect(viewer.canDelete).toBe(false);
    expect(viewer.canManageMembers).toBe(false);
    expect(viewer.readonlyReason).toBeTruthy();

    expect(resolveProjectSettingsAccess(undefined).canEdit).toBe(false);
  });
});
