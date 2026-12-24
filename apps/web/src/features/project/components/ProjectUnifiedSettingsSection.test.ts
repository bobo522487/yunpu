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

describe('ProjectUnifiedSettingsSection (unified family settings aligned with book workspace)', () => {
  it('renders separated 家族信息 (single-column) and 家族设置 (shared 2-way 选择封面|设置版式 + unified preview)', () => {
    const profileHtml = renderUnified(true, null, undefined, 'info');

    // 家族信息 renders single-column 基本信息 + 管理员 + 参与者 without tabs or preview
    expect(profileHtml).not.toContain('data-testid="unified-top-tabs"');
    expect(profileHtml).toContain('data-testid="unified-section-profile"');
    expect(profileHtml).toContain('data-testid="family-region-display"');
    expect(profileHtml).toContain('data-testid="info-section-admins"');
    expect(profileHtml).toContain('data-testid="info-section-participants"');
    expect(profileHtml).toContain('张族长');
    expect(profileHtml).toContain('张编委');
    expect(profileHtml).not.toContain('data-testid="book-preview-resize-handle"');
    expect(profileHtml).not.toContain('data-testid="unified-preview-stage"');
    expect(profileHtml).not.toContain('修改即时生效');
    expect(profileHtml).not.toContain('保存更改');

    // 家族设置 (选择封面) uses shared BookModeSegmentedBar (选择封面 | 设置版式) + BookBindingAndStylePicker + BookUnifiedReaderStage
    const coverHtml = renderUnified(true, null, 'front_matter', 'settings');
    expect(coverHtml).toContain('data-testid="family-settings-mode-switcher"');
    expect(coverHtml).toContain('选择封面');
    expect(coverHtml).toContain('设置版式');
    expect(coverHtml).not.toContain('编辑内容');
    expect(coverHtml).not.toContain('编辑家族信息');
    expect(coverHtml).not.toContain('修改即时生效');
    expect(coverHtml).toContain('data-testid="book-binding-and-style-picker"');
    expect(coverHtml).toContain('data-testid="settings-step-cover"');
    expect(coverHtml).toContain('data-testid="settings-binding-style-selector"');
    expect(coverHtml).toContain('古籍线装');
    expect(coverHtml).toContain('硬壳精装');
    expect(coverHtml).toContain('data-testid="binding-size-locked-thread"');
    expect(coverHtml).toContain('185×290mm');
    expect(coverHtml).toContain('data-front-matter-style="pine_gold"');
    expect(coverHtml).toContain('data-front-matter-style="cinnabar_gold"');
    expect(coverHtml).toContain('data-testid="unified-preview-stage"');
    expect(coverHtml).toContain('data-testid="book-preview-resize-handle"');

    // 家族设置 (设置版式) switches left pane to shared BookLayoutSettingsPanel
    const layoutHtml = renderUnified(true, null, 'layout', 'settings');
    expect(layoutHtml).toContain('data-testid="family-settings-mode-switcher"');
    expect(layoutHtml).toContain('data-testid="unified-preview-stage"');
    expect(layoutHtml).toContain('欧式');
    expect(layoutHtml).toContain('苏式');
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
