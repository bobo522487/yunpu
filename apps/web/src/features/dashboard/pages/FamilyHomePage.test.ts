import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('家族首页与零门槛修谱引导架构守护（ADR-0174）', () => {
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

  it('FamilyHomePage 提供动态下一步引导卡、4 大模块卡及右上角 2×2 对称家族信息/设置按钮', () => {
    const homeSrc = readFileSync(
      resolve(__dirname, './FamilyHomePage.tsx'),
      'utf-8',
    );
    expect(homeSrc).toContain('family-home-next-step-card');
    expect(homeSrc).toContain('family-home-primary-cta');
    expect(homeSrc).toContain('family-home-module-grid');
    expect(homeSrc).toContain('family-home-info-btn');
    expect(homeSrc).toContain('family-home-settings-btn');
    expect(homeSrc).toContain('AssetEditorModal');
    expect(homeSrc).toContain("search={{ section: 'settings' }}");
  });

  it('DashboardPage 提供 0 家族 3 步引导与当前家族继续修谱条，新建后直达单家族首页', () => {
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
