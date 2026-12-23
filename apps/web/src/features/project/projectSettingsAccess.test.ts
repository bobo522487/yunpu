import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROLE_ALLOW,
  canAssignMemberRole,
  canManageTargetRole,
  evaluateProjectAction,
  parseMemberRole,
  resolveProjectCapabilities,
  roleAllowsProjectAction,
} from '@yunpu/shared';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(__dirname, '../..');

describe('ADR-0078 / ADR-0154: @yunpu/shared projectAccessPolicy 全栈四角色能力策略', () => {
  it('owner 拥有读、写、成员管理、家族信息与版式编辑、删除家族全部能力', () => {
    expect(ROLE_ALLOW.owner).toEqual([
      'read',
      'write',
      'manage_members',
      'delete_project',
    ]);
    expect(resolveProjectCapabilities('owner')).toEqual({
      role: 'owner',
      canRead: true,
      canWrite: true,
      canEdit: true,
      canManageMembers: true,
      canEditFamilyInfo: true,
      canEditFamilyLayout: true,
      canDeleteProject: true,
      canAccessSettings: true,
      canDirectBind: true,
      canExportBookPdf: true,
      isOwner: true,
      isAdmin: false,
      isViewer: false,
      settingsReadonlyReason: null,
    });
  });

  it('admin 拥有读、写、成员治理与家族信息/版式编辑能力，但不可删除家族', () => {
    expect(ROLE_ALLOW.admin).toEqual(['read', 'write', 'manage_members']);
    expect(resolveProjectCapabilities('admin')).toEqual({
      role: 'admin',
      canRead: true,
      canWrite: true,
      canEdit: true,
      canManageMembers: true,
      canEditFamilyInfo: true,
      canEditFamilyLayout: true,
      canDeleteProject: false,
      canAccessSettings: true,
      canDirectBind: true,
      canExportBookPdf: true,
      isOwner: false,
      isAdmin: true,
      isViewer: false,
      settingsReadonlyReason: null,
    });
  });

  it('editor 可读写内容与直绑、只读进入家族设置，不可编辑家族信息/版式、不可管理成员或删除家族', () => {
    expect(resolveProjectCapabilities('editor')).toEqual({
      role: 'editor',
      canRead: true,
      canWrite: true,
      canEdit: true,
      canManageMembers: false,
      canEditFamilyInfo: false,
      canEditFamilyLayout: false,
      canDeleteProject: false,
      canAccessSettings: true,
      canDirectBind: true,
      canExportBookPdf: true,
      isOwner: false,
      isAdmin: false,
      isViewer: false,
      settingsReadonlyReason: null,
    });
  });

  it('viewer 与未知角色一律不可写、不可直绑、不可访问家族设置', () => {
    const viewer = resolveProjectCapabilities('viewer');
    expect(viewer.role).toBe('viewer');
    expect(viewer.canRead).toBe(true);
    expect(viewer.canWrite).toBe(false);
    expect(viewer.canEditFamilyInfo).toBe(false);
    expect(viewer.canEditFamilyLayout).toBe(false);
    expect(viewer.canAccessSettings).toBe(false);
    expect(viewer.canDirectBind).toBe(false);
    expect(viewer.isViewer).toBe(true);
    expect(viewer.settingsReadonlyReason).toBeTruthy();

    const unknown = resolveProjectCapabilities(undefined);
    expect(unknown.role).toBeNull();
    expect(unknown.canRead).toBe(false);
    expect(unknown.canAccessSettings).toBe(false);
    expect(unknown.isViewer).toBe(false);
    expect(parseMemberRole('admin')).toBe('admin');
    expect(roleAllowsProjectAction('admin', 'manage_members')).toBe(true);
    expect(parseMemberRole('guest')).toBeNull();
    expect(roleAllowsProjectAction('guest', 'read')).toBe(false);
  });

  it('角色层级治理：owner 可管理全角色，admin 仅可管理 editor/viewer', () => {
    expect(canManageTargetRole('owner', 'owner')).toBe(true);
    expect(canManageTargetRole('owner', 'admin')).toBe(true);
    expect(canManageTargetRole('owner', 'editor')).toBe(true);
    expect(canManageTargetRole('owner', 'viewer')).toBe(true);

    expect(canManageTargetRole('admin', 'owner')).toBe(false);
    expect(canManageTargetRole('admin', 'admin')).toBe(false);
    expect(canManageTargetRole('admin', 'editor')).toBe(true);
    expect(canManageTargetRole('admin', 'viewer')).toBe(true);
    expect(canAssignMemberRole('admin', 'admin')).toBe(false);
    expect(canAssignMemberRole('admin', 'editor')).toBe(true);

    expect(canManageTargetRole('editor', 'viewer')).toBe(false);
  });

  it('evaluateProjectAction 对已软删家族一律拒绝', () => {
    expect(
      evaluateProjectAction({ role: 'owner', deletedAt: null }, 'delete_project'),
    ).toBe(true);
    expect(
      evaluateProjectAction(
        { role: 'owner', deletedAt: '2026-01-01T00:00:00.000Z' },
        'read',
      ),
    ).toBe(false);
  });

  it('前端权限消费者不再散落裸 myRole 字面量比较', () => {
    const files = [
      'hooks/useActiveProject.ts',
      'features/project/pages/ProjectSettingsPage.tsx',
      'features/dashboard/pages/FamilyHomePage.tsx',
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(SRC_ROOT, rel), 'utf-8');
      expect(content, `${rel} should use resolveProjectCapabilities`).toContain(
        'resolveProjectCapabilities',
      );
      expect(content, `${rel} should not hardcode myRole ===`).not.toMatch(
        /myRole\s*[!=]==\s*['"](owner|admin|editor|viewer)['"]/,
      );
    }

    const lineagePage = readFileSync(
      resolve(SRC_ROOT, 'features/lineage/pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(lineagePage).not.toMatch(
      /myRole\s*[!=]==\s*['"](owner|admin|editor|viewer)['"]/,
    );
  });
});
