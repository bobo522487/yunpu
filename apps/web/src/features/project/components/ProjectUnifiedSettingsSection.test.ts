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

function renderUnified(canEdit = true, readonlyReason?: string | null) {
  const qc = new QueryClient();
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(ProjectUnifiedSettingsSection, {
        project: sampleProject,
        canEdit,
        readonlyReason,
        onRefreshProject: vi.fn(),
      }),
    ),
  );
}

describe('ProjectUnifiedSettingsSection (ADR-0157)', () => {
  it('fuses 家族信息, 封面与扉页, and 版式设置 into one page with 3 preset tabs, 4 detail tabs, shared 5-spread preview, and zero save button', () => {
    const html = renderUnified(true);

    // Three fused mini-program form groups
    expect(html).toContain('data-testid="unified-section-profile"');
    expect(html).toContain('data-testid="family-region-display"');
    expect(html).toContain('data-testid="unified-section-front-matter"');
    expect(html).toContain('data-testid="unified-section-layout"');

    // 3 preset tabs (欧式 / 苏式 / 现代)
    expect(html).toContain('data-testid="unified-layout-preset-tabs"');
    expect(html).toContain('data-testid="layout-preset-card-euler"');
    expect(html).toContain('data-testid="layout-preset-card-su"');
    expect(html).toContain('data-testid="layout-preset-card-modern_double"');

    // 4 detail tabs: 通用 / 边框 / 谱系图 / 谱系录 (检索表 merged into 谱系录)
    expect(html).toContain('data-testid="layout-detail-tab-general"');
    expect(html).toContain('data-testid="layout-detail-tab-header"');
    expect(html).toContain('data-testid="layout-detail-tab-lineage"');
    expect(html).toContain('data-testid="layout-detail-tab-biography"');
    expect(html).not.toContain('data-testid="layout-detail-tab-index"');

    // 50/50 draggable splitter (30%~70%, default 50%)
    expect(html).toContain('data-testid="unified-split-handle"');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('aria-valuemin="30"');
    expect(html).toContain('aria-valuemax="70"');

    // Pure live preview stage: no top page-tab text bar, no bottom caption, keeps prev/next arrows
    expect(html).toContain('data-testid="unified-preview-stage"');
    expect(html).toContain('data-testid="unified-preview-prev"');
    expect(html).toContain('data-testid="unified-preview-next"');
    expect(html).not.toContain('data-testid="preview-spread-tab-cover"');
    expect(html).not.toContain('data-testid="unified-preview-caption"');

    // Instant auto-save: zero save button
    expect(html).toContain('data-testid="unified-autosave-status"');
    expect(html).toContain('修改即时生效');
    expect(html).not.toContain('保存更改');
    expect(html).not.toContain('保存版式设置');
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
