import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('世系表入零门槛体验与个人详情菜单架构守护（ADR-0175 / ADR-0180）', () => {
  it('0 世系图空态提供一键创建主世系并录入始祖、发微信采丁码和自定义入口', () => {
    const src = readFileSync(
      resolve(__dirname, './pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(src).toContain('lineage-empty-quick-start');
    expect(src).toContain('lineage-quick-start-btn');
    expect(src).toContain('handleQuickCreateMainLineage');
    expect(src).toContain('lineage-empty-census-btn');
    expect(src).toContain('lineage-empty-custom-create-btn');
  });

  it('AddRelativeModal 直接平铺生卒婚配与父母细节（取消折叠），并提供保存并继续添加按钮', () => {
    const src = readFileSync(
      resolve(__dirname, './components/AddRelativeModal.tsx'),
      'utf-8',
    );
    expect(src).not.toContain('add-relative-more-toggle');
    expect(src).not.toContain('add-relative-more-fields');
    expect(src).not.toContain('showMoreDetails');
    expect(src).not.toContain('补充生卒、婚配与亲属细节（选填）');
    expect(src).toContain('add-relative-save-and-continue');
  });

  it('LineagePage 在 1～3 人起步阶段渲染可关闭的新手指引条并联动采丁与谱书', () => {
    const src = readFileSync(
      resolve(__dirname, './pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(src).toContain('lineage-starter-tip-banner');
    expect(src).toContain('chartPersons.length <= 3');
  });

  it('PersonDetailPanel 移除快捷添加卡片条，将添加配偶/子女/父母以纯文字菜单项放入右上角更多下拉菜单', () => {
    const src = readFileSync(
      resolve(__dirname, './components/PersonDetailPanel.tsx'),
      'utf-8',
    );
    expect(src).not.toContain('person-detail-quick-add-bar');
    expect(src).toContain('person-drawer-more-trigger');
    expect(src).toContain('person-drawer-add-spouse-item');
    expect(src).toContain('person-drawer-add-child-item');
    expect(src).toContain('person-drawer-add-parent-item');
    expect(src).toContain('DropdownMenuSeparator');
  });

  it('LineagePage 谱系视图顶栏不注入「采丁码」与「制作谱书」跨模块快捷按钮（#655）', () => {
    const src = readFileSync(
      resolve(__dirname, './pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(src).not.toContain('headerActions=');
  });
});
