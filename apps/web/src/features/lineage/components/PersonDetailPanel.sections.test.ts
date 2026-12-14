import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 人物详情六段式与世次文案守护（ADR-0086 / GLOSSARY「界面用词规范」）：
 * ① 基本 → ② 属性 → ③ 家庭（默认折叠）→ ④ 事件 → ⑤ 行传 → ⑥ 照片。
 * 用源码断言替代浏览器快照，防止段落顺序、默认折叠状态与废弃用词回退。
 */
describe('人物详情六段式（ADR-0086）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8',
  );
  const factsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFactsSection.tsx'),
    'utf8',
  );
  const rulerSrc = readFileSync(
    path.resolve(
      import.meta.dirname,
      '../canvas/components/GenerationRuler.tsx',
    ),
    'utf8',
  );

  it('段落顺序为 基本 → 属性 → 家庭 → 事件 → 行传 → 照片', () => {
    const basic = panelSrc.indexOf('<span>基本</span>');
    const attributes = panelSrc.indexOf('<PersonAttributesSection');
    const family = panelSrc.indexOf('<span>家庭</span>');
    const events = panelSrc.indexOf('<PersonFactsSection');
    const biography = panelSrc.indexOf('<span>行传</span>');
    const gallery = panelSrc.indexOf('<PersonGallerySection');

    expect(basic).toBeGreaterThan(-1);
    expect(attributes).toBeGreaterThan(basic);
    expect(family).toBeGreaterThan(attributes);
    expect(events).toBeGreaterThan(family);
    expect(biography).toBeGreaterThan(events);
    expect(gallery).toBeGreaterThan(biography);
    expect(factsSrc).toContain('<span>事件</span>');
  });

  it('家庭段默认折叠', () => {
    expect(panelSrc).toContain("return key === 'family';");
  });

  it('基本段包含 姓氏 / 名字 / 性别 / 状态 / 世代 / 排行 / 字辈', () => {
    for (const label of ['姓氏', '名字', '性别', '状态', '世代', '排行', '字辈']) {
      expect(panelSrc, label).toContain(label);
    }
  });

  it('不再出现「传记」「直系亲属」「基本资料与生卒纪事」「事实」等旧段落名', () => {
    for (const legacy of [
      '<span>传记</span>',
      '<span>直系亲属</span>',
      '暂无传记',
      '添加传记',
      '编辑传记',
    ]) {
      expect(panelSrc, legacy).not.toContain(legacy);
    }
    expect(factsSrc).not.toContain('<span>基本资料与生卒纪事</span>');
    expect(factsSrc).not.toContain('<span>事实</span>');
  });

  it('世次标尺文案统一为「第 X 世」而非「X世」', () => {
    expect(rulerSrc).toContain('第 {gen} 世');
    expect(rulerSrc).not.toContain('{gen}世');
  });
});