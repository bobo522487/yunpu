import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('家族首页、切换家族弹窗与最新动态架构守护（ADR-0174 / ADR-0180）', () => {
  it('将 /projects/$projectId/ 挂载为 FamilyHomePage，不再直接重定向到谱系画布', () => {
    const routeSrc = readFileSync(
      resolve(__dirname, '../../../routes/_authenticated/projects/$projectId/index.tsx'),
      'utf-8',
    );
    expect(routeSrc).toContain('FamilyHomePage');
    expect(routeSrc).not.toContain('throw redirect');
  });

  it('登录后默认落点为单家族首页 /projects/$projectId', () => {
    const landingSrc = readFileSync(
      resolve(__dirname, '../../../routes/_authenticated/index.tsx'),
      'utf-8',
    );
    expect(landingSrc).toContain("to: '/projects/$projectId'");
    expect(landingSrc).not.toContain("to: '/projects/$projectId/lineage'");
  });

  it('FamilyHomePage 移除常用功能直达，恢复最新动态、提供邀请族人弹窗与切换家族弹窗', () => {
    const homeSrc = readFileSync(
      resolve(__dirname, './FamilyHomePage.tsx'),
      'utf-8',
    );
    expect(homeSrc).toContain('family-home-next-step-card');
    expect(homeSrc).toContain('family-home-primary-cta');
    expect(homeSrc).not.toContain('family-home-module-grid');
    expect(homeSrc).toContain('family-home-latest-updates');
    expect(homeSrc).toContain('const HOME_LATEST_UPDATES_LIMIT = 5;');
    expect(homeSrc).toContain('.slice(\n        0,\n        HOME_LATEST_UPDATES_LIMIT,\n      )');
    expect(homeSrc).toContain('useFamilyRemindersQuery');
    expect(homeSrc).toContain('family-home-invite-btn');
    expect(homeSrc).toContain('InviteLinkDialog');
    expect(homeSrc).toContain('family-home-switch-btn');
    expect(homeSrc).toContain('FamilySwitcherModal');
    expect(homeSrc).toContain('family-home-info-btn');
    expect(homeSrc).toContain('family-home-settings-btn');
    expect(homeSrc).toContain('AssetEditorModal');
    expect(homeSrc).toContain("search={{ section: 'settings' }}");
    expect(homeSrc).toContain("search={{ section: 'census' }}");
  });

  it('FamilySwitcherModal 复用全出血真实书封网格（无统计栏，当前项 primary 描边与徽章）', () => {
    const modalSrc = readFileSync(
      resolve(__dirname, '../components/FamilySwitcherModal.tsx'),
      'utf-8',
    );
    expect(modalSrc).toContain('FrontMatterPage');
    expect(modalSrc).toContain('buildFamilyCoverPreview');
    expect(modalSrc).toContain('size="2xl"');
    expect(modalSrc).toContain('ring-primary');
    expect(modalSrc).toContain('family-switcher-current-badge');
    expect(modalSrc).not.toContain('位族人');
    expect(modalSrc).not.toContain('family-card-progress-footer');
  });

  it('ProjectMiniRail 顶部当前家族图标唤起 FamilySwitcherModal 且移除独立「家族」与「采丁」导航', () => {
    const railSrc = readFileSync(
      resolve(__dirname, '../../../components/layout/project-mini-rail.tsx'),
      'utf-8',
    );
    expect(railSrc).toContain('FamilySwitcherModal');
    expect(railSrc).toContain('setSwitcherOpen(true)');
    expect(railSrc).not.toContain("to='/projects'");
  });

  it('DashboardPage 保留 0 家族 3 步引导与当前家族继续修谱条，新建后直达单家族首页', () => {
    const dashSrc = readFileSync(
      resolve(__dirname, './DashboardPage.tsx'),
      'utf-8',
    );
    expect(dashSrc).toContain('dashboard-empty-onboarding');
    expect(dashSrc).toContain('dashboard-continue-card');
    expect(dashSrc).toContain('dashboard-continue-home-btn');
    expect(dashSrc).toContain("to: '/projects/$projectId'");
  });
});
