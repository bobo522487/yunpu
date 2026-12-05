import { describe, expect, it } from 'vitest';
import { resolveProjectSettingsAccess } from './projectSettingsAccess';

describe('ADR-0078: resolveProjectSettingsAccess 单表三角色门控', () => {
  it('owner 拥有进入设置、编辑、成员管理与删除全部权限', () => {
    expect(resolveProjectSettingsAccess('owner')).toEqual({
      canAccessSettings: true,
      canEdit: true,
      canDelete: true,
      canManageMembers: true,
      readonlyReason: null,
    });
  });

  it('editor 可进入设置并编辑家族档案，不可管理成员或删除家族', () => {
    expect(resolveProjectSettingsAccess('editor')).toEqual({
      canAccessSettings: true,
      canEdit: true,
      canDelete: false,
      canManageMembers: false,
      readonlyReason: null,
    });
  });

  it('viewer 与未知角色一律不可访问家族设置', () => {
    const viewer = resolveProjectSettingsAccess('viewer');
    expect(viewer.canAccessSettings).toBe(false);
    expect(viewer.canEdit).toBe(false);
    expect(viewer.canDelete).toBe(false);
    expect(viewer.canManageMembers).toBe(false);
    expect(viewer.readonlyReason).toBeTruthy();

    const unknown = resolveProjectSettingsAccess(undefined);
    expect(unknown.canAccessSettings).toBe(false);
    expect(unknown.canEdit).toBe(false);
  });
});
