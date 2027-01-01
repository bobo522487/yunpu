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

import { FamilyInfoSettingsSection } from './FamilyInfoSettingsSection';
import { FamilyLayoutSettingsSection } from './FamilyLayoutSettingsSection';
import { FamilyPresetStyleSection } from './FamilyPresetStyleSection';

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

function renderWithQuery(node: React.ReactElement) {
  const qc = new QueryClient();
  return renderToStaticMarkup(
    React.createElement(QueryClientProvider, { client: qc }, node),
  );
}

describe('FamilyInfoSettingsSection & FamilyLayoutSettingsSection', () => {
  it('renders separated 家族信息 (single-column) and 家族默认版式 (3-pane contextual workbench)', () => {
    const profileHtml = renderWithQuery(
      React.createElement(FamilyInfoSettingsSection, {
        project: sampleProject,
        canEdit: true,
        onRefreshProject: vi.fn(),
      }),
    );

    expect(profileHtml).not.toContain('data-testid="unified-top-tabs"');
    expect(profileHtml).toContain('data-testid="unified-section-profile"');
    expect(profileHtml).toContain('data-testid="family-region-display"');
    expect(profileHtml).toContain('data-testid="info-section-admins"');
    expect(profileHtml).toContain('data-testid="info-section-participants"');
    expect(profileHtml).toContain('张族长');
    expect(profileHtml).toContain('张编委');
    expect(profileHtml).not.toContain('data-testid="book-preview-resize-handle"');
    expect(profileHtml).not.toContain('data-testid="unified-preview-stage"');

    const generationHtml = renderWithQuery(
      React.createElement(FamilyLayoutSettingsSection, {
        project: sampleProject,
        canEdit: true,
        activeFocus: 'general',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(generationHtml).not.toContain('data-testid="family-settings-outline"');
    expect(generationHtml).not.toContain('data-testid="family-settings-left-pane-outline"');
    expect(generationHtml).toContain('data-testid="family-generation-section-general"');
    expect(generationHtml).toContain('谱书信息');
    expect(generationHtml).toContain('data-testid="inline-preset-group-binding"');
    expect(generationHtml).toContain('data-testid="inline-preset-group-border"');
    expect(generationHtml).toContain('data-testid="script-conversion-group"');
    expect(generationHtml).toContain('data-testid="header-show-hall-switch"');
    expect(generationHtml).toContain('data-testid="unified-preview-stage"');

    const coverFocusHtml = renderWithQuery(
      React.createElement(FamilyLayoutSettingsSection, {
        project: sampleProject,
        canEdit: true,
        activeFocus: 'cover',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(coverFocusHtml).toContain('data-testid="family-generation-section-cover"');
    expect(coverFocusHtml).toContain('data-testid="family-settings-section-cover"');

    const tocFocusHtml = renderWithQuery(
      React.createElement(FamilyLayoutSettingsSection, {
        project: sampleProject,
        canEdit: true,
        activeFocus: 'toc',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(tocFocusHtml).toContain('data-testid="inline-toc-group-visibility"');
    expect(tocFocusHtml).toContain('data-testid="inline-toc-group-direction"');

    const treeFocusHtml = renderWithQuery(
      React.createElement(FamilyLayoutSettingsSection, {
        project: sampleProject,
        canEdit: true,
        activeFocus: 'lineage_tree',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(treeFocusHtml).toContain('data-testid="inline-preset-group-generations"');
    expect(treeFocusHtml).toContain('data-testid="inline-preset-group-tree-variant"');
    expect(treeFocusHtml).toContain('data-testid="show-diaoxian-group"');
    expect(treeFocusHtml).toContain('data-testid="chart-member-scope-group"');

    const tableFocusHtml = renderWithQuery(
      React.createElement(FamilyLayoutSettingsSection, {
        project: sampleProject,
        canEdit: true,
        activeFocus: 'lineage_table',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(tableFocusHtml).toContain('data-testid="inline-preset-group-register-style"');
    expect(tableFocusHtml).toContain('data-testid="inline-preset-group-gen-border"');
    expect(tableFocusHtml).toContain('data-testid="inline-preset-group-photo"');
    expect(tableFocusHtml).toContain('data-testid="show-shixi-group"');

    const presetHtml = renderWithQuery(
      React.createElement(FamilyPresetStyleSection, {
        project: sampleProject,
        canEdit: true,
        selectedPresetId: 'euler_vertical',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(presetHtml).toContain('data-testid="family-preset-style-section"');
    expect(presetHtml).toContain('欧式竖排');
    expect(presetHtml).toContain('data-testid="preset-option-group-generations"');
    expect(presetHtml).toContain('data-testid="preset-option-group-register-style"');
    expect(presetHtml).toContain('data-testid="preset-style-preview-stage"');
    expect(presetHtml).toContain('样式范例');
    expect(presetHtml).not.toContain('保存并应用');
    expect(presetHtml).not.toContain('恢复默认');
  });

  it('shows readonly status banner and disables auto-save indicator for non-editors', () => {
    const html = renderWithQuery(
      React.createElement(FamilyInfoSettingsSection, {
        project: sampleProject,
        canEdit: false,
        readonlyReason:
          '仅家族所有者与管理者可修改家族信息与版式，当前为只读模式',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(html).toContain('data-testid="unified-settings-readonly-banner"');
    expect(html).toContain('只读预览');
  });

  it('renders clean single-value read-only fields without inputs, placeholders, or unselected pills when canEdit=false', () => {
    const infoHtml = renderWithQuery(
      React.createElement(FamilyInfoSettingsSection, {
        project: { ...sampleProject, originText: null, junwang: null, description: null },
        canEdit: false,
        readonlyReason: '只读模式',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(infoHtml).toContain('data-readonly="true"');
    expect(infoHtml).not.toContain('点击选择所在地区');
    expect(infoHtml).not.toContain('<input');
    expect(infoHtml).not.toContain('<textarea');

    const presetHtml = renderWithQuery(
      React.createElement(FamilyPresetStyleSection, {
        project: sampleProject,
        canEdit: false,
        selectedPresetId: 'euler_vertical',
        readonlyReason: '只读模式',
        onRefreshProject: vi.fn(),
      }),
    );
    expect(presetHtml).toContain('data-testid="preset-option-group-generations"');
    expect(presetHtml).toContain('data-readonly="true"');
    expect(presetHtml).not.toContain('data-testid="preset-gen-');
    expect(presetHtml).not.toContain('data-testid="preset-register-');
  });
});
