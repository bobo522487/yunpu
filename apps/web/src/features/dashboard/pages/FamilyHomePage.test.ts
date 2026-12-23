import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('家族首页画廊切换、主题底座与最新动态架构守护（ADR-0174 / ADR-0180）', () => {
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

  it('FamilyHomePage 采用画廊书封轮播 + 随书封联动的家族操作底座 + 三步修谱卡 + 下滚最新动态', () => {
    const homeSrc = readFileSync(
      resolve(__dirname, './FamilyHomePage.tsx'),
      'utf-8',
    );
    expect(homeSrc).toContain('family-home-gallery-stage');
    expect(homeSrc).toContain('FamilyCoverCarousel');
    expect(homeSrc).toContain('family-home-action-dock');
    expect(homeSrc).toContain('family-home-steps-grid');
    expect(homeSrc).toContain('family-home-info-btn');
    expect(homeSrc).toContain('family-home-settings-btn');
    expect(homeSrc).toContain('family-home-invite-btn');
    expect(homeSrc).toContain('InviteLinkDialog');
    expect(homeSrc).toContain('AssetEditorModal');
    expect(homeSrc).toContain('family-home-latest-updates');
    expect(homeSrc).toContain('const HOME_LATEST_UPDATES_LIMIT = 5;');
    expect(homeSrc).toContain('useFamilyRemindersQuery');
    expect(homeSrc).toContain("search={{ section: 'settings' }}");
    expect(homeSrc).toContain("search={{ section: 'census' }}");
    // 已移除顶部「切换家族」按钮与独立弹窗入口
    expect(homeSrc).not.toContain('family-home-switch-btn');
    expect(homeSrc).not.toContain('FamilySwitcherModal');
  });

  it('FamilyCoverCarousel 左侧追加「+ 新建家族」槽位，默认聚焦当前家族，支持环境柔光与指示条', () => {
    const carouselSrc = readFileSync(
      resolve(__dirname, '../components/FamilyCoverCarousel.tsx'),
      'utf-8',
    );
    expect(carouselSrc).toContain('FrontMatterPage');
    expect(carouselSrc).toContain('buildFamilyCoverPreview');
    expect(carouselSrc).toContain('family-carousel-create-card');
    expect(carouselSrc).toContain('family-carousel-dots');
    expect(carouselSrc).toContain('family-carousel-dot-create');
    expect(carouselSrc).toContain('activeProjectIndex + 1');
    expect(carouselSrc).toContain('ArrowLeft');
    expect(carouselSrc).toContain('ArrowRight');
  });

  it('FamilySwitcherModal 保留纯净书封网格与新建家族，已去掉搜索与邀请码加入', () => {
    const modalSrc = readFileSync(
      resolve(__dirname, '../components/FamilySwitcherModal.tsx'),
      'utf-8',
    );
    expect(modalSrc).toContain('FrontMatterPage');
    expect(modalSrc).toContain('buildFamilyCoverPreview');
    expect(modalSrc).toContain('size="2xl"');
    expect(modalSrc).toContain('ring-primary');
    expect(modalSrc).toContain('family-switcher-current-badge');
    expect(modalSrc).not.toContain('family-switcher-search');
    expect(modalSrc).not.toContain('family-switcher-join-btn');
    expect(modalSrc).not.toContain('family-switcher-join-form');
  });

  it('ProjectMiniRail 顶部当前家族图标直接回到家族首页，且移除独立「家族」与「采丁」导航', () => {
    const railSrc = readFileSync(
      resolve(__dirname, '../../../components/layout/project-mini-rail.tsx'),
      'utf-8',
    );
    expect(railSrc).toContain("to={projectId ? '/projects/$projectId' : '/projects'}");
    expect(railSrc).not.toContain('FamilySwitcherModal');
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
