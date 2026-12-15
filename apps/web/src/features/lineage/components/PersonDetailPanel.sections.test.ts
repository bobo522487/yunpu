import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 人物详情 5 段式分区卡片、极简悬停反馈与术语规范守护（ADR-0089 / GLOSSARY「界面用词规范」）：
 * ① 重要资料 → ② 其他资料（空态默认折叠，名号/事件/属性）→ ③ 家庭成员（默认折叠）→ ④ 行传 → ⑤ 照片。
 */
describe('人物详情五段式分区卡片与交互规范（ADR-0089）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8',
  );
  const vitalsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonVitalsSection.tsx'),
    'utf8',
  );
  const otherInfoSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonOtherInfoSection.tsx'),
    'utf8',
  );
  const editableItemSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonEditableItem.tsx'),
    'utf8',
  );
  const vitalModalSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonVitalEditModal.tsx'),
    'utf8',
  );
  const familySrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFamilySection.tsx'),
    'utf8',
  );
  const gallerySrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonGallerySection.tsx'),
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

  it('段落顺序为 重要资料 → 其他资料 → 家庭成员 → 行传 → 照片，并使用 v4 折叠键', () => {
    const vitals = panelSrc.indexOf('<PersonVitalsSection');
    const other = panelSrc.indexOf('<PersonOtherInfoSection');
    const family = panelSrc.indexOf('testId="section-card-family"');
    const biography = panelSrc.indexOf('testId="section-card-biography"');
    const gallery = panelSrc.indexOf('<PersonGallerySection');

    expect(vitals).toBeGreaterThan(-1);
    expect(other).toBeGreaterThan(vitals);
    expect(family).toBeGreaterThan(other);
    expect(biography).toBeGreaterThan(family);
    expect(gallery).toBeGreaterThan(biography);

    expect(panelSrc).toContain('yunpu:person-drawer:collapsed:v4');
    expect(panelSrc).toContain('title="家庭成员"');
    expect(panelSrc).toContain('title="行传"');
    expect(gallerySrc).toContain('PersonSectionCard');
    expect(gallerySrc).toContain('title="照片"');
  });

  it('抽屉头部精简为 2 行，删除操作收拢到「···」更多菜单且无 5 项锚点条', () => {
    expect(panelSrc).toContain('MoreHorizontal');
    expect(panelSrc).toContain('Crosshair');
    expect(panelSrc).toContain('data-testid="header-generation-badge"');
    expect(panelSrc).toContain('删除此人');
    expect(panelSrc).not.toContain('PersonAttributesSection');
    expect(panelSrc).not.toContain('PersonFactsSection');
  });

  it('[重要资料] 涵盖 5 项核心事实，在世人物隐藏埋葬，时间地点项独占整行', () => {
    expect(vitalsSrc).toContain('title="重要资料"');
    expect(vitalsSrc).toContain('>姓名<');
    expect(vitalsSrc).toContain('>性别<');
    expect(vitalsSrc).toContain('>出生<');
    expect(vitalsSrc).toContain('>状态<');
    expect(vitalsSrc).toContain('>死亡<');
    expect(vitalsSrc).toContain('{!person.isLiving && (');
    expect(vitalsSrc).toContain('>埋葬<');
    expect(vitalsSrc).toContain('col-span-2');
    expect(vitalsSrc).toContain('PersonInlineAddButton');
  });

  it('[其他资料] 严格使用「名号」术语（不用「别名」），采用统一「+ 新增」下拉菜单', () => {
    expect(otherInfoSrc).toContain('title="其他资料"');
    expect(otherInfoSrc).toContain('名号');
    expect(otherInfoSrc).toContain('添加名号');
    expect(otherInfoSrc).toContain('添加事件');
    expect(otherInfoSrc).toContain('添加属性');
    expect(otherInfoSrc).toContain('DropdownMenu');
    expect(otherInfoSrc).not.toContain('别名');
    expect(panelSrc).toContain('otherInfoGroups.totalCount === 0');
  });

  it('PersonEditableItem 默认态透明无静态边框、不预留右侧占位，右侧垂直居中浮动自定义铅笔图标', () => {
    expect(editableItemSrc).toContain('hover:bg-[var(--surface-hover)]');
    expect(editableItemSrc).toContain('group-hover:opacity-100');
    expect(editableItemSrc).toContain('top-1/2 -translate-y-1/2');
    expect(editableItemSrc).toContain('viewBox="0 0 24 24"');
    expect(editableItemSrc).not.toContain('pr-7');
    expect(editableItemSrc).not.toContain('hover:ring-1');
  });

  it('抽屉滚动区采用纯白底面 bg-card，基本资料弹窗仅含姓氏/名字/性别，状态移入去世弹窗', () => {
    expect(panelSrc).not.toContain('bg-[var(--surface-subtle)]');
    expect(vitalModalSrc).not.toContain('relationTitle');
    expect(vitalModalSrc).not.toContain('generationWord');
    expect(vitalModalSrc).not.toContain('vital-person-living');
    expect(eventModalSrc).toContain('data-testid="death-status-toggle"');
    expect(eventModalSrc).toContain('isDeathStatusModal');
  });

  it('家庭段保持四组单行头像人物行（父母→兄妹→配偶→儿女）与行内 13 项关系选择', () => {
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

  it('事件 / 名号 / 属性弹窗均保持平铺选择而非 FormSelect 下拉框', () => {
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
      '基本资料与生卒纪事',
    ]) {
      expect(panelSrc, legacy).not.toContain(legacy);
    }
  });

  it('世次标尺文案统一为「第 X 世」而非「X世」', () => {
    expect(rulerSrc).toContain('第 {gen} 世');
    expect(rulerSrc).not.toContain('{gen}世');
  });
});