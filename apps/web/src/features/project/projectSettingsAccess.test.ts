import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROLE_ALLOW,
  evaluateProjectAction,
  parseMemberRole,
  resolveProjectCapabilities,
  roleAllowsProjectAction,
} from '@yunpu/shared';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(__dirname, '../..');

describe('ADR-0078: @yunpu/shared projectAccessPolicy 全栈角色能力策略', () => {
  it('owner 拥有读、写、成员管理、删除家族与设置页全部能力', () => {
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
      canDeleteProject: true,
      canAccessSettings: true,
      canDirectBind: true,
      isViewer: false,
      settingsReadonlyReason: null,
    });
  });

  it('editor 可读写、直绑与进入设置编辑档案，不可管理成员或删除家族', () => {
    expect(resolveProjectCapabilities('editor')).toEqual({
      role: 'editor',
      canRead: true,
      canWrite: true,
      canEdit: true,
      canManageMembers: false,
      canDeleteProject: false,
      canAccessSettings: true,
      canDirectBind: true,
      isViewer: false,
      settingsReadonlyReason: null,
    });
  });

  it('viewer 与未知角色一律不可写、不可直绑、不可访问家族设置', () => {
    const viewer = resolveProjectCapabilities('viewer');
    expect(viewer.role).toBe('viewer');
    expect(viewer.canRead).toBe(true);
    expect(viewer.canWrite).toBe(false);
    expect(viewer.canAccessSettings).toBe(false);
    expect(viewer.canDirectBind).toBe(false);
    expect(viewer.isViewer).toBe(true);
    expect(viewer.settingsReadonlyReason).toBeTruthy();

    const unknown = resolveProjectCapabilities(undefined);
    expect(unknown.role).toBeNull();
    expect(unknown.canRead).toBe(false);
    expect(unknown.canAccessSettings).toBe(false);
    expect(unknown.isViewer).toBe(false);
    expect(parseMemberRole('admin')).toBeNull();
    expect(roleAllowsProjectAction('admin', 'read')).toBe(false);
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
      'features/dashboard/components/FamilyCard.tsx',
      'features/lineage/hooks/useLineageSelfBinding.ts',
      'components/layout/project-mini-rail.tsx',
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(SRC_ROOT, rel), 'utf-8');
      expect(content, `${rel} should use resolveProjectCapabilities`).toContain(
        'resolveProjectCapabilities',
      );
      expect(content, `${rel} should not hardcode myRole ===`).not.toMatch(
        /myRole\s*[!=]==\s*['"](owner|editor|viewer)['"]/,
      );
    }

    const lineagePage = readFileSync(
      resolve(SRC_ROOT, 'features/lineage/pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(lineagePage).not.toMatch(
      /myRole\s*[!=]==\s*['"](owner|editor|viewer)['"]/,
    );
  });
});
