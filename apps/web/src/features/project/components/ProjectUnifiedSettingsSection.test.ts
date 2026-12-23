import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectRecord } from '@yunpu/shared';

vi.mock('../../dashboard/queries', async () => {
  const { DEFAULT_FAMILY_LAYOUT } = await import('@yunpu/shared');
  return {
    dashboardKeys: {
      project: (id: string) => ['dashboard', 'project', id],
      familyLayoutConfig: (id: string) => ['dashboard', 'familyLayout', id],
      projectMembers: (id: string) => ['dashboard', 'projectMembers', id],
      projectInvites: (id: string) => ['dashboard', 'projectInvites', id],
    },
    invalidateVisibleProjects: vi.fn().mockResolvedValue(undefined),
    useFamilyLayoutConfigQuery: () => ({
      data: {
        projectId: 'p1',
        version: 2,
        layoutConfig: { ...DEFAULT_FAMILY_LAYOUT },
      },
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }),
    useProjectMembersQuery: () => ({
      data: {
        myRole: 'owner',
        items: [
          {
            userId: 'u1',
            name: '张族长',
            email: 'owner@example.com',
            phoneNumber: '13800138000',
            role: 'owner',
          },
          {
            userId: 'u2',
            name: '张编委',
            email: 'editor@example.com',
            phoneNumber: null,
            role: 'editor',
          },
        ],
      },
      isPending: false,
      isError: false,
      error: null,
    }),
    useProjectInvitesQuery: () => ({
      data: { items: [] },
      isPending: false,
      isError: false,
      error: null,
    }),
  };
});

import { ProjectUnifiedSettingsSection } from './ProjectUnifiedSettingsSection';

const sampleProject = {
  id: 'p1',
  name: '清河张氏',
  status: 'planning',
  surname: '张',
  ancestor: '张公',
  junwang: '清河郡',
  hallName: '百忍堂',
  generationWords: [],
  originCode: null,
  originArea: null,
  originRegion: null,
  ownerId: 'u1',
  memberInvitePolicy: 'invite_only',
  visibility: 'private',
  memberCount: 1,
  personCount: 0,
  originText: '河北清河',
  description: '清河张氏宗谱',
  projectLevel: 1,
  iconKey: null,
  version: 3,
  myRole: 'owner',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as ProjectRecord;

function renderUnified(
  canEdit = true,
  readonlyReason?: string | null,
  initialFocus?: 'profile' | 'front_matter' | 'layout',
  mode?: 'info' | 'settings',
) {
  const qc = new QueryClient();
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(ProjectUnifiedSettingsSection, {
        mode,
        project: sampleProject,
        canEdit,
        readonlyReason,
        initialFocus,
        onRefreshProject: vi.fn(),
      }),
    ),
  );
}

describe('ProjectUnifiedSettingsSection (ADR-0181 minimal two-step settings)', () => {
  it('renders separated 家族信息 (single-column) and 家族设置 (minimal two-step cover+layout picker + collapsed advanced drawer)', () => {
    const profileHtml = renderUnified(true, null, undefined, 'info');

    // 家族信息 renders single-column 基本信息 + 管理员 + 参与者 without tabs or preview
    expect(profileHtml).not.toContain('data-testid="unified-top-tabs"');
    expect(profileHtml).toContain('data-testid="unified-section-profile"');
    expect(profileHtml).toContain('data-testid="family-region-display"');
    expect(profileHtml).toContain('data-testid="info-section-admins"');
    expect(profileHtml).toContain('data-testid="info-section-participants"');
    expect(profileHtml).toContain('张族长');
    expect(profileHtml).toContain('张编委');
    expect(profileHtml).not.toContain('data-testid="unified-split-handle"');
    expect(profileHtml).not.toContain('data-testid="unified-preview-stage"');
    expect(profileHtml).toContain('修改即时生效');
    expect(profileHtml).not.toContain('保存更改');

    // 家族设置 renders the minimal two-step visual picker without persistent split preview
    const settingsHtml = renderUnified(true, null, 'front_matter', 'settings');
    expect(settingsHtml).toContain('data-testid="book-binding-and-style-picker"');
    expect(settingsHtml).toContain('data-testid="settings-step-cover"');
    expect(settingsHtml).toContain('data-testid="settings-step-layout"');

    // Step 1: 古籍线装 (default) + 硬壳精装, with locked 185×290mm notice for thread binding
    expect(settingsHtml).toContain('data-testid="binding-card-thread"');
    expect(settingsHtml).toContain('data-testid="binding-card-hardcover"');
    expect(settingsHtml).toContain('古籍线装');
    expect(settingsHtml).toContain('硬壳精装');
    expect(settingsHtml).toContain('data-testid="binding-size-locked-thread"');
    expect(settingsHtml).toContain('185×290mm');
    expect(settingsHtml).not.toContain('binding-preview-zoom-');
    expect(settingsHtml).toContain('data-front-matter-style="pine_gold"');
    expect(settingsHtml).toContain('data-front-matter-style="cinnabar_gold"');
    expect(settingsHtml).not.toContain('#d4a373');
    expect(settingsHtml).not.toContain('#fdf6ec');

    // Step 2: 欧式 / 苏式 / 现代式 thumbnails + zoom preview triggers
    expect(settingsHtml).toContain('data-testid="layout-style-card-euler"');
    expect(settingsHtml).toContain('data-testid="layout-style-card-su"');
    expect(settingsHtml).toContain('data-testid="layout-style-card-modern_double"');
    expect(settingsHtml).toContain('data-testid="layout-preview-zoom-euler"');
    expect(settingsHtml).toContain('data-testid="layout-preview-zoom-su"');
    expect(settingsHtml).toContain('data-testid="layout-preview-zoom-modern_double"');
    expect(settingsHtml).toContain('欧式');
    expect(settingsHtml).toContain('苏式');
    expect(settingsHtml).toContain('现代式');

    // Persistent 50/50 split preview is removed in favor of inline thumbnails + zoom modal
    expect(settingsHtml).not.toContain('data-testid="unified-split-handle"');
    expect(settingsHtml).not.toContain('data-testid="unified-preview-stage"');

    // Legacy 2-tab fine-grained editor is collapsed by default inside 高级自定义
    expect(settingsHtml).toContain('data-testid="family-settings-advanced-toggle"');
    expect(settingsHtml).toContain('aria-expanded="false"');
    expect(settingsHtml).toContain('高级自定义');
    expect(settingsHtml).not.toContain('data-testid="unified-top-tabs"');
  });

  it('shows readonly status banner and disables auto-save indicator for non-editors', () => {
    const html = renderUnified(
      false,
      '仅家族所有者与管理者可修改家族信息与版式，当前为只读模式',
    );
    expect(html).toContain('data-testid="unified-settings-readonly-banner"');
    expect(html).toContain('只读预览');
  });
});
