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

describe('ProjectUnifiedSettingsSection (ADR-0157 two-level tabs)', () => {
  it('renders only 3 top-level tabs (家族信息 / 封面扉页 / 版式设置), shared 50/50 preview, and zero save button', () => {
    const profileHtml = renderUnified(true, null, 'profile');

    // Top-level 3 tabs only
    expect(profileHtml).toContain('data-testid="unified-top-tabs"');
    expect(profileHtml).toContain('data-testid="unified-top-tab-profile"');
    expect(profileHtml).toContain('data-testid="unified-top-tab-front_matter"');
    expect(profileHtml).toContain('data-testid="unified-top-tab-layout"');
    expect(profileHtml).toContain('data-testid="unified-section-profile"');
    expect(profileHtml).toContain('data-testid="family-region-display"');

    // 50/50 draggable splitter & pure preview
    expect(profileHtml).toContain('data-testid="unified-split-handle"');
    expect(profileHtml).toContain('aria-valuenow="50"');
    expect(profileHtml).toContain('data-testid="unified-preview-stage"');
    expect(profileHtml).not.toContain('data-testid="preview-spread-tab-cover"');
    expect(profileHtml).not.toContain('data-testid="unified-preview-caption"');
    expect(profileHtml).toContain('修改即时生效');
    expect(profileHtml).not.toContain('保存更改');

    // Tab 2: 封面扉页 renders grouped 封面 + 扉页 cards with zero nested tabs
    const fmHtml = renderUnified(true, null, 'front_matter');
    expect(fmHtml).toContain('data-testid="unified-section-front-matter"');
    expect(fmHtml).not.toContain('data-testid="family-fm-tab-cover"');
    expect(fmHtml).not.toContain('data-testid="family-fm-tab-title"');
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

    // Tab 3: 版式设置 renders single-row 版式预设 + 5 grouped cards with zero nested tabs
    const layoutHtml = renderUnified(true, null, 'layout');
    expect(layoutHtml).toContain('data-testid="unified-section-layout"');
    expect(layoutHtml).toContain('data-testid="layout-preset-row"');
    expect(layoutHtml).not.toContain('data-testid="unified-layout-preset-tabs"');
    expect(layoutHtml).not.toContain('data-testid="layout-detail-tab-general"');
    const idxGeneral = layoutHtml.indexOf('data-testid="layout-panel-general"');
    const idxStyle = layoutHtml.indexOf('data-testid="layout-panel-style"');
    const idxHeader = layoutHtml.indexOf('data-testid="layout-panel-header"');
    const idxLineage = layoutHtml.indexOf('data-testid="layout-panel-lineage"');
    const idxBio = layoutHtml.indexOf('data-testid="layout-panel-biography"');
    expect(idxGeneral).toBeGreaterThan(-1);
    expect(idxStyle).toBeGreaterThan(idxGeneral);
    expect(idxHeader).toBeGreaterThan(idxStyle);
    expect(idxLineage).toBeGreaterThan(idxHeader);
    expect(idxBio).toBeGreaterThan(idxLineage);

    // 卷号 restored right before 起始页码 in 通用
    const idxVol = layoutHtml.indexOf('data-testid="layout-volume-no-row"');
    const idxStart = layoutHtml.indexOf('data-testid="layout-start-page-no-row"');
    expect(idxVol).toBeGreaterThan(idxGeneral);
    expect(idxStart).toBeGreaterThan(idxVol);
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
