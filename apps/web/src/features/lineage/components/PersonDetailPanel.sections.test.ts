import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 人物详情六段式、平铺弹窗与世次文案守护（ADR-0087 / GLOSSARY「界面用词规范」）：
 * ① 行传 → ② 基本（无灰底阴影、自适应 2 列）→ ③ 属性（空态默认折叠）→ ④ 家庭（默认折叠，关系编辑弹窗，兄弟姐妹不可点）→ ⑤ 事件 → ⑥ 照片。
 */
describe('人物详情六段式与交互规范（ADR-0087）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8',
  );
  const factsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFactsSection.tsx'),
    'utf8',
  );
  const familySrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFamilySection.tsx'),
    'utf8',
  );
  const eventModalSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonEventModal.tsx'),
    'utf8',
  );
  const attrModalSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonAttributeModal.tsx'),
    'utf8',
  );
  const rulerSrc = readFileSync(
    path.resolve(
      import.meta.dirname,
      '../canvas/components/GenerationRuler.tsx',
    ),
    'utf8',
  );

  it('段落顺序为 行传 → 基本 → 属性 → 家庭 → 事件 → 照片', () => {
    const biography = panelSrc.indexOf('<span>行传</span>');
    const basic = panelSrc.indexOf('<span>基本</span>');
    const attributes = panelSrc.indexOf('<PersonAttributesSection');
    const family = panelSrc.indexOf('<span>家庭</span>');
    const events = panelSrc.indexOf('<PersonFactsSection');
    const gallery = panelSrc.indexOf('<PersonGallerySection');

    expect(biography).toBeGreaterThan(-1);
    expect(basic).toBeGreaterThan(biography);
    expect(attributes).toBeGreaterThan(basic);
    expect(family).toBeGreaterThan(attributes);
    expect(events).toBeGreaterThan(family);
    expect(gallery).toBeGreaterThan(events);
    expect(factsSrc).toContain('<span>事件</span>');
  });

  it('家庭段默认折叠，属性段在无内容时默认折叠', () => {
    expect(panelSrc).toContain("return key === 'family';");
    expect(panelSrc).toContain('personDetail.attributes.length === 0');
  });

  it('基本段去掉灰底阴影块并采用 2 列布局，世代移至头部徽章', () => {
    const basicStart = panelSrc.indexOf('data-testid="section-card-basic"');
    const basicEnd = panelSrc.indexOf('<PersonAttributesSection', basicStart);
    const basicSlice = panelSrc.slice(basicStart, basicEnd);

    expect(basicSlice).toContain('grid-cols-2');
    expect(basicSlice).not.toContain('bg-[var(--surface-subtle)]');
    expect(basicSlice).not.toContain('sm:grid-cols-3');
    expect(basicSlice).not.toContain('>世代<');
    expect(panelSrc).toContain('data-testid="header-generation-badge"');
    for (const label of ['姓氏', '名字', '性别', '状态', '排行', '字辈']) {
      expect(basicSlice, label).toContain(label);
    }
  });

  it('行传去掉左侧竖线与展开全文折叠', () => {
    const bioStart = panelSrc.indexOf('data-testid="section-card-biography"');
    const bioEnd = panelSrc.indexOf('data-testid="section-card-basic"', bioStart);
    const bioSlice = panelSrc.slice(bioStart, bioEnd);
    expect(bioSlice).not.toContain('border-l-2');
    expect(bioSlice).not.toContain('line-clamp-4');
    expect(bioSlice).not.toContain('展开全文');
    expect(bioSlice).not.toContain('bioExpanded');
  });

  it('家庭段改为无表头四组单行头像人物行（父母→兄妹→配偶→儿女），悬停浮出编辑按钮进入行内 13 项选择且移除重型关系弹窗', () => {
    expect(familySrc).toContain('PersonAvatarPortrait');
    expect(familySrc).not.toContain('<table');
    expect(panelSrc).not.toContain('PersonRelationModal');
    expect(panelSrc).toContain('onUpdateRelationKind=');
    expect(panelSrc).toContain('toRoleLabel');
    expect(familySrc).toContain("title: '父母'");
    expect(familySrc).toContain("title: '兄妹'");
    expect(familySrc).toContain("title: '配偶'");
    expect(familySrc).toContain("title: '儿女'");
    expect(familySrc).toContain('PARENT_CHILD_RELATION_OPTIONS');
    expect(familySrc).toContain('<select');
    expect(familySrc).not.toContain('<Popover');
  });

  it('事件 / 名号 / 属性弹窗均已移除 FormSelect 下拉框改为平铺选择', () => {
    expect(eventModalSrc).not.toContain('FormSelect');
    expect(eventModalSrc).toContain('data-testid="event-group-tiles"');
    expect(eventModalSrc).toContain('data-testid="event-type-tiles"');
    expect(eventModalSrc).toContain('data-testid="event-spouse-tiles"');

    expect(attrModalSrc).not.toContain('FormSelect');
    expect(attrModalSrc).toContain('data-testid="alias-type-tiles"');
    expect(attrModalSrc).toContain('data-testid="attribute-kind-tiles"');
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