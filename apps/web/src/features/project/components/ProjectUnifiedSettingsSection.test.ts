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

describe('ProjectUnifiedSettingsSection (split info & settings + QR image upload)', () => {
  it('renders separated 家族信息 (single-column, no tabs/preview) and 家族设置 (2 tabs: 封面扉页 / 体例设置 + 50/50 preview + QR upload)', () => {
    const profileHtml = renderUnified(true, null, undefined, 'info');

    // 家族信息 renders single-column基本信息 + 管理员 + 参与者 without tabs or preview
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

    // 家族设置 Tab 1: 封面扉页 enables 2-tab bar, 50/50 preview, 封一→封二→扉页→版权页→封三→封四, and 小程序码 image upload
    const fmHtml = renderUnified(true, null, 'front_matter', 'settings');
    expect(fmHtml).toContain('data-testid="unified-top-tabs"');
    expect(fmHtml).not.toContain('data-testid="unified-top-tab-profile"');
    expect(fmHtml).toContain('>封面扉页<');
    expect(fmHtml).toContain('>体例设置<');
    expect(fmHtml).toContain('data-testid="unified-split-handle"');
    expect(fmHtml).toContain('aria-valuenow="50"');
    expect(fmHtml).toContain('data-testid="unified-preview-stage"');
    expect(fmHtml).toContain('data-testid="unified-section-front-matter"');
    const idxF1 = fmHtml.indexOf('>封一<');
    const idxF2 = fmHtml.indexOf('>封二<');
    const idxTitle = fmHtml.indexOf('>扉页<');
    const idxCopy = fmHtml.indexOf('>牌记<');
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
    // 版权页小程序码改为上传图片方式（无开关）
    expect(fmHtml).toContain('data-testid="fm-copyright-qr-upload"');
    expect(fmHtml).toContain('>小程序码<');
    expect(fmHtml).toContain('>上传图片<');
    expect(fmHtml).not.toContain('id="fm-showCopyrightQr"');
    // 封一年份独立于扉页编撰日期，封四包含郡望/堂号开关 (ADR-0170)
    expect(fmHtml).toContain('id="family-fm-cover-year"');
    expect(fmHtml).toContain('id="fm-showBackCoverJunwang"');
    expect(fmHtml).toContain('id="fm-showBackCoverHallName"');
    // 单册专属领谱字号不再出现在家族设置；牌记保留出版时间、页码（162页）、印数（100本）默认预览与编辑
    expect(fmHtml).not.toContain('id="family-fm-archive-code"');
    expect(fmHtml).toContain('>出版时间<');
    expect(fmHtml).toContain('id="family-fm-print-sheets"');
    expect(fmHtml).toContain('>页码<');
    expect(fmHtml).toContain('value="162页"');
    expect(fmHtml).toContain('id="family-fm-print-run"');
    expect(fmHtml).toContain('>印数<');
    expect(fmHtml).toContain('value="100本"');
    // 藏青新色值 #2C5081 与暗纹下拉控件
    expect(fmHtml).toContain('background-color:#2C5081');
    expect(fmHtml).toContain('aria-label="暗纹"');
    // 年份排在修次之前，效果图左右翻页带键盘快捷键提示
    expect(fmHtml.indexOf('id="family-fm-cover-year"')).toBeLessThan(
      fmHtml.indexOf('id="family-fm-edition-round"'),
    );
    expect(fmHtml).toContain('(←)');
    expect(fmHtml).toContain('(→)');

    // 家族设置 Tab 2: 体例设置 enables 50/50 preview + preset cards + 4 generation parameter cards
    const layoutHtml = renderUnified(true, null, 'layout', 'settings');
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
    // ADR-0171: 起始页码与卷号均归属单册谱书，家族体例设置不再展示
    expect(layoutHtml).not.toContain('data-testid="layout-volume-no-row"');
    expect(layoutHtml).not.toContain('data-testid="layout-start-page-no-row"');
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
