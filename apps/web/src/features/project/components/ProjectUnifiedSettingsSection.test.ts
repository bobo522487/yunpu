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
) {
  const qc = new QueryClient();
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(ProjectUnifiedSettingsSection, {
        project: sampleProject,
        canEdit,
        readonlyReason,
        initialFocus,
        onRefreshProject: vi.fn(),
      }),
    ),
  );
}

describe('ProjectUnifiedSettingsSection (ADR-0157 / ADR-0168 IA refactor)', () => {
  it('renders 3 top-level tabs (信息设置 / 封面扉页 / 体例设置), single-column info with admins & participants, and 50/50 preview for front_matter & layout', () => {
    const profileHtml = renderUnified(true, null, 'profile');

    // Top-level 3 tabs
    expect(profileHtml).toContain('data-testid="unified-top-tabs"');
    expect(profileHtml).toContain('data-testid="unified-top-tab-profile"');
    expect(profileHtml).toContain('>信息设置<');
    expect(profileHtml).toContain('>封面扉页<');
    expect(profileHtml).toContain('>体例设置<');
    expect(profileHtml).toContain('data-testid="unified-section-profile"');
    expect(profileHtml).toContain('data-testid="family-region-display"');
    expect(profileHtml).toContain('data-testid="info-section-admins"');
    expect(profileHtml).toContain('data-testid="info-section-participants"');
    expect(profileHtml).toContain('张族长');
    expect(profileHtml).toContain('张编委');

    // 信息设置 uses spacious single-column layout without preview stage
    expect(profileHtml).not.toContain('data-testid="unified-split-handle"');
    expect(profileHtml).not.toContain('data-testid="unified-preview-stage"');
    expect(profileHtml).toContain('修改即时生效');
    expect(profileHtml).not.toContain('保存更改');

    // Tab 2: 封面扉页 enables 50/50 preview and renders 封一→封二→扉页→版权页→封三→封四
    const fmHtml = renderUnified(true, null, 'front_matter');
    expect(fmHtml).toContain('data-testid="unified-split-handle"');
    expect(fmHtml).toContain('aria-valuenow="50"');
    expect(fmHtml).toContain('data-testid="unified-preview-stage"');
    expect(fmHtml).toContain('data-testid="unified-section-front-matter"');
    const idxF1 = fmHtml.indexOf('>封一<');
    const idxF2 = fmHtml.indexOf('>封二<');
    const idxTitle = fmHtml.indexOf('>扉页<');
    const idxCopy = fmHtml.indexOf('>版权页<');
    const idxF3 = fmHtml.indexOf('>封三<');
    const idxF4 = fmHtml.indexOf('>封四<');
    expect(idxF1).toBeGreaterThan(-1);
    expect(idxF2).toBeGreaterThan(idxF1);
    expect(idxTitle).toBeGreaterThan(idxF2);
    expect(idxCopy).toBeGreaterThan(idxTitle);
    expect(idxF3).toBeGreaterThan(idxCopy);
    expect(idxF4).toBeGreaterThan(idxF3);
    expect(fmHtml).toContain('>题签框<');
    expect(fmHtml).toContain('>扉页内容<');

    // Tab 3: 体例设置 enables 50/50 preview + preset cards + 4 generation parameter cards
    const layoutHtml = renderUnified(true, null, 'layout');
    expect(layoutHtml).toContain('data-testid="unified-split-handle"');
    expect(layoutHtml).toContain('data-testid="unified-preview-stage"');
    expect(layoutHtml).toContain('data-testid="unified-section-layout"');
    expect(layoutHtml).toContain('data-testid="layout-preset-row-card"');
    const idxGeneral = layoutHtml.indexOf('data-testid="layout-panel-general"');
    const idxStyle = layoutHtml.indexOf('data-testid="layout-panel-style"');
    const idxLineage = layoutHtml.indexOf('data-testid="layout-panel-lineage"');
    const idxBio = layoutHtml.indexOf('data-testid="layout-panel-biography"');
    expect(idxGeneral).toBeGreaterThan(-1);
    expect(idxStyle).toBeGreaterThan(idxGeneral);
    expect(idxLineage).toBeGreaterThan(idxStyle);
    expect(idxBio).toBeGreaterThan(idxLineage);
    expect(layoutHtml).toContain('>样式设置<');
    expect(layoutHtml).toContain('>字体设置<');
    expect(layoutHtml).toContain('>世系设置<');
    expect(layoutHtml).toContain('>行传设置<');
    // 起始页码 lives under 样式设置; duplicate 卷号 removed from 样式设置
    expect(layoutHtml).not.toContain('data-testid="layout-volume-no-row"');
    const idxStart = layoutHtml.indexOf('data-testid="layout-start-page-no-row"');
    expect(idxStart).toBeGreaterThan(idxGeneral);
    expect(idxStart).toBeLessThan(idxStyle);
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
