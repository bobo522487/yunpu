import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BookRecord } from '@/features/books/types';
import { pickLatestBook } from '../components/familyCoverPreview';

describe('家族首页平面最新谱书封面、紧凑三行入口与最新动态架构守护（ADR-0212）', () => {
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

  it('pickLatestBook 仅返回最新一本谱书，空列表时返回 null', () => {
    expect(pickLatestBook([])).toBeNull();
    const older = {
      id: 'book-old',
      bookName: '旧谱',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    } as BookRecord;
    const newest = {
      id: 'book-new',
      bookName: '新谱',
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    } as BookRecord;
    expect(pickLatestBook([older, newest])?.id).toBe('book-new');
  });

  it('FamilyHomePage 采用 max-w-4xl 与 212px 平面封面分栏、紧凑三行入口，并修复最新动态打开逻辑', () => {
    const homeSrc = readFileSync(
      resolve(__dirname, './FamilyHomePage.tsx'),
      'utf-8',
    );
    expect(homeSrc).toContain('max-w-4xl');
    expect(homeSrc).toContain('md:grid-cols-[212px_minmax(0,1fr)]');
    expect(homeSrc).toContain('md:h-[298px]');
    expect(homeSrc).toContain('family-home-stage');
    expect(homeSrc).toContain('FamilyBookShowcase');
    expect(homeSrc).toContain('useBooksQuery');
    expect(homeSrc).toContain('family-home-hub-rows');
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
    // 最新动态修复：全角色公告详情弹窗、谱书/谱文精准参数跳转、失败重试按钮
    expect(homeSrc).toContain('family-home-announcement-modal');
    expect(homeSrc).toContain('setActiveAnnouncement(item)');
    expect(homeSrc).toContain("search: item.targetId ? { book: item.targetId } : undefined");
    expect(homeSrc).toContain("search: item.targetId ? { articleId: item.targetId } : undefined");
    expect(homeSrc).toContain('family-home-updates-retry-btn');
    expect(homeSrc).toContain('remindersQuery.refetch()');
    // 已移除多家族书封轮播与首页重复的新建家族弹窗
    expect(homeSrc).not.toContain('FamilyCoverCarousel');
    expect(homeSrc).not.toContain('CreateFamilyWizardModal');
    expect(homeSrc).not.toContain('family-home-switch-btn');
    expect(homeSrc).not.toContain('FamilySwitcherModal');
  });

  it('FamilyBookShowcase 为纯净平面封面（无立体纸页/切书器/底部铭牌），快捷操作仅在 hover/focus 时浮现', () => {
    const showcaseSrc = readFileSync(
      resolve(__dirname, '../components/FamilyBookShowcase.tsx'),
      'utf-8',
    );
    expect(showcaseSrc).toContain('FrontMatterPage');
    expect(showcaseSrc).toContain('buildFrontMatterPages');
    expect(showcaseSrc).toContain('buildFamilyCoverPreview');
    expect(showcaseSrc).toContain('pickLatestBook');
    expect(showcaseSrc).toContain('family-book-showcase');
    expect(showcaseSrc).toContain('family-home-book-cover');
    expect(showcaseSrc).toContain('h-[298px] w-[212px]');
    expect(showcaseSrc).toContain('family-home-action-dock');
    expect(showcaseSrc).toContain('group-hover/cover:opacity-100');
    expect(showcaseSrc).toContain('group-focus-within/cover:opacity-100');
    expect(showcaseSrc).toContain('family-home-info-btn');
    expect(showcaseSrc).toContain('family-home-invite-btn');
    expect(showcaseSrc).toContain('family-home-settings-btn');
    expect(showcaseSrc).toContain('aria-label="家族信息"');
    expect(showcaseSrc).toContain('aria-label="邀请族人"');
    expect(showcaseSrc).toContain('aria-label="家族设置"');
    expect(showcaseSrc).toContain('motion-reduce:transition-none');
    // 已去除立体厚边、多书切换器与底部家族铭牌
    expect(showcaseSrc).not.toContain('family-book-switcher');
    expect(showcaseSrc).not.toContain('family-book-dots');
    expect(showcaseSrc).not.toContain('family-home-nameplate');
    expect(showcaseSrc).not.toContain('blur-3xl');
    expect(showcaseSrc).not.toContain('repeating-linear-gradient');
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
