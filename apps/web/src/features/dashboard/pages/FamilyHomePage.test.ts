import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('家族首页左侧实体谱书展台、右侧三行叠放入口与最新动态架构守护（ADR-0212）', () => {
  it('将 /projects/$projectId/ 挂载为 FamilyHomePage，不再直接重定向到世系画布', () => {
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

  it('FamilyHomePage 采用 max-w-5xl 左右 5:7 分栏，移除多家族轮播，右侧叠放「世系 / 谱文 / 谱书」三行', () => {
    const homeSrc = readFileSync(
      resolve(__dirname, './FamilyHomePage.tsx'),
      'utf-8',
    );
    expect(homeSrc).toContain('max-w-5xl');
    expect(homeSrc).toContain('family-home-stage');
    expect(homeSrc).toContain('FamilyBookShowcase');
    expect(homeSrc).toContain('useBooksQuery');
    expect(homeSrc).toContain('family-home-hub-rows');
    expect(homeSrc).toContain('md:col-span-5');
    expect(homeSrc).toContain('md:col-span-7');
    expect(homeSrc).toContain("title: '世系'");
    expect(homeSrc).toContain("title: '谱文'");
    expect(homeSrc).toContain("title: '谱书'");
    expect(homeSrc).toContain('family-home-row-${row.id}');
    expect(homeSrc).toContain('tabular-nums');
    expect(homeSrc).toContain('InviteLinkDialog');
    expect(homeSrc).toContain('AssetEditorModal');
    expect(homeSrc).toContain('family-home-latest-updates');
    expect(homeSrc).toContain('const HOME_LATEST_UPDATES_LIMIT = 5;');
    expect(homeSrc).toContain('useFamilyRemindersQuery');
    // 已移除多家族书封轮播与首页重复的新建家族弹窗
    expect(homeSrc).not.toContain('FamilyCoverCarousel');
    expect(homeSrc).not.toContain('CreateFamilyWizardModal');
    expect(homeSrc).not.toContain('family-home-switch-btn');
    expect(homeSrc).not.toContain('FamilySwitcherModal');
  });

  it('FamilyBookShowcase 展示真实谱书立体封面、支持多本切书，并将家族铭牌与快捷操作置于书封下方无遮挡', () => {
    const showcaseSrc = readFileSync(
      resolve(__dirname, '../components/FamilyBookShowcase.tsx'),
      'utf-8',
    );
    expect(showcaseSrc).toContain('FrontMatterPage');
    expect(showcaseSrc).toContain('buildFrontMatterPages');
    expect(showcaseSrc).toContain('buildFamilyCoverPreview');
    expect(showcaseSrc).toContain('family-book-showcase');
    expect(showcaseSrc).toContain('family-home-book-cover');
    expect(showcaseSrc).toContain('family-book-switcher');
    expect(showcaseSrc).toContain('family-book-dots');
    expect(showcaseSrc).toContain('family-home-nameplate');
    expect(showcaseSrc).toContain('family-home-action-dock');
    expect(showcaseSrc).toContain('family-home-info-btn');
    expect(showcaseSrc).toContain('family-home-invite-btn');
    expect(showcaseSrc).toContain('family-home-settings-btn');
    expect(showcaseSrc).toContain('aria-label="家族信息"');
    expect(showcaseSrc).toContain('aria-label="邀请族人"');
    expect(showcaseSrc).toContain('aria-label="家族设置"');
    expect(showcaseSrc).toContain('motion-reduce:transition-none');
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

  it('兜底路由 $.tsx 与 AppTitle 跳转 /，/projects 在已有可见家族时自动重定向到单家族首页', () => {
    const catchAllSrc = readFileSync(
      resolve(__dirname, '../../../routes/$.tsx'),
      'utf-8',
    );
    const appTitleSrc = readFileSync(
      resolve(__dirname, '../../../components/layout/app-title.tsx'),
      'utf-8',
    );
    const projectsIndexSrc = readFileSync(
      resolve(__dirname, '../../../routes/_authenticated/projects/index.tsx'),
      'utf-8',
    );
    expect(catchAllSrc).toContain("throw redirect({ to: '/', replace: true })");
    expect(appTitleSrc).toContain("navigate({ to: '/' })");
    expect(projectsIndexSrc).toContain("to: '/projects/$projectId'");
    expect(projectsIndexSrc).toContain('replace: true');
  });
});
