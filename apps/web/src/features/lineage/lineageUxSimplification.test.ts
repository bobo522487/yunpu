import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('谱系录入零门槛体验架构守护（ADR-0175）', () => {
  it('0 谱系图空态提供一键创建主谱系并录入始祖、发微信采丁码和自定义入口', () => {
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

  it('AddRelativeModal 默认折叠生卒婚配与父母细节，并提供保存并继续添加按钮', () => {
    const src = readFileSync(
      resolve(__dirname, './components/AddRelativeModal.tsx'),
      'utf-8',
    );
    expect(src).toContain('add-relative-more-toggle');
    expect(src).toContain('add-relative-more-fields');
    expect(src).toContain('add-relative-save-and-continue');
    expect(src).toContain('useState(false)');
  });

  it('LineagePage 在 1～3 人起步阶段渲染可关闭的新手指引条并联动采丁与谱书', () => {
    const src = readFileSync(
      resolve(__dirname, './pages/LineagePage.tsx'),
      'utf-8',
    );
    expect(src).toContain('lineage-starter-tip-banner');
    expect(src).toContain('chartPersons.length <= 3');
  });

  it('PersonDetailPanel 在可编辑态提供顶部 +配偶 / +子女 / +父母 快捷添加条', () => {
    const src = readFileSync(
      resolve(__dirname, './components/PersonDetailPanel.tsx'),
      'utf-8',
    );
    expect(src).toContain('person-detail-quick-add-bar');
    expect(src).toContain('person-detail-add-spouse-btn');
    expect(src).toContain('person-detail-add-child-btn');
    expect(src).toContain('person-detail-add-parent-btn');
  });
});
