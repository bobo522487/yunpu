import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * 人物详情 6 段式分区卡片、统一基本资料弹窗、家庭悬浮阴影与谱系卡片三项加人菜单守护
 * （ADR-0089 / ADR-0091 / GLOSSARY「界面用词规范」）：
 * ① 基本资料 → ② 详细资料（空态默认折叠，名号/属性平铺）→ ③ 事件（空态默认折叠）
 * → ④ 家庭成员（默认折叠）→ ⑤ 传记 → ⑥ 照片。
 */
describe('人物详情六段式分区卡片与交互规范（ADR-0091）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8',
  );
  const vitalsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonVitalsSection.tsx'),
    'utf8',
  );
  const basicInfoSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonBasicInfoSection.tsx'),
    'utf8',
  );
  const eventsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonEventsSection.tsx'),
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
  const personNodeSrc = readFileSync(
    path.resolve(import.meta.dirname, '../canvas/nodes/PersonNode.tsx'),
    'utf8',
  );
  const addRelativeModalSrc = readFileSync(
    path.resolve(import.meta.dirname, 'AddRelativeModal.tsx'),
    'utf8',
  );
  const rulerSrc = readFileSync(
    path.resolve(
      import.meta.dirname,
      '../canvas/components/GenerationRuler.tsx',
    ),
    'utf8',
  );

  it('段落顺序为 基本资料 → 详细资料 → 事件 → 家庭成员 → 传记 → 照片，并使用 v5 折叠键', () => {
    const vitals = panelSrc.indexOf('<PersonVitalsSection');
    const basicInfo = panelSrc.indexOf('<PersonBasicInfoSection');
    const events = panelSrc.indexOf('<PersonEventsSection');
    const family = panelSrc.indexOf('testId="section-card-family"');
    const biography = panelSrc.indexOf('testId="section-card-biography"');
    const gallery = panelSrc.indexOf('<PersonGallerySection');

    expect(vitals).toBeGreaterThan(-1);
    expect(basicInfo).toBeGreaterThan(vitals);
    expect(events).toBeGreaterThan(basicInfo);
    expect(family).toBeGreaterThan(events);
    expect(biography).toBeGreaterThan(family);
    expect(gallery).toBeGreaterThan(biography);

    expect(panelSrc).toContain('yunpu:person-drawer:collapsed:v5');
    expect(panelSrc).toContain('title="家庭成员"');
    expect(panelSrc).toContain('title="传记"');
    expect(gallerySrc).toContain('PersonSectionCard');
    expect(gallerySrc).toContain('title="照片"');
  });

  it('抽屉头部精简为 2 行，删除操作收拢到「···」更多菜单且无 5 项锚点条', () => {
    expect(panelSrc).toContain('MoreHorizontal');
    expect(panelSrc).toContain('Crosshair');
    expect(panelSrc).toContain('data-testid="header-generation-badge"');
    expect(panelSrc).toContain('删除此人');
    expect(panelSrc).not.toContain('PersonOtherInfoSection');
    expect(panelSrc).not.toContain('PersonAttributesSection');
    expect(panelSrc).not.toContain('PersonFactsSection');
  });

  it('[基本资料] 采用单行模式涵盖 5 项核心事实，在世人物隐藏安葬', () => {
    expect(vitalsSrc).toContain('title="基本资料"');
    expect(vitalsSrc).toContain("label: '姓名'");
    expect(vitalsSrc).toContain("label: '性别'");
    expect(vitalsSrc).toContain("label: '出生'");
    expect(vitalsSrc).toContain("label: '状态'");
    expect(vitalsSrc).toContain("label: '死亡'");
    expect(vitalsSrc).toContain('{!person.isLiving &&');
    expect(vitalsSrc).toContain("label: '安葬'");
    expect(vitalsSrc).toContain('space-y-0.5');
    expect(vitalsSrc).toContain('PersonEditableItem');
  });

  it('[详细资料] 与 [事件] 各自独立成卡，单点「+ 新增」按钮，且详细资料平铺称谓与属性', () => {
    expect(basicInfoSrc).toContain('title="详细资料"');
    expect(basicInfoSrc).toContain('新增详细资料');
    expect(basicInfoSrc).not.toContain('DropdownMenu');
    expect(basicInfoSrc).not.toContain('别名');
    expect(basicInfoSrc).not.toContain('其他资料');

    expect(eventsSrc).toContain('title="事件"');
    expect(eventsSrc).toContain('添加事件');
    expect(eventsSrc).not.toContain('DropdownMenu');

    expect(panelSrc).toContain('basicInfoCount === 0');
    expect(panelSrc).toContain('detailSections.events.length === 0');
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

  it('家庭段保持四组单行头像人物行，可编辑的父母/儿女行带悬浮阴影，支持行内 13 项关系选择', () => {
    expect(familySrc).toContain('PersonAvatarPortrait');
    expect(familySrc).not.toContain('<table');
    expect(panelSrc).not.toContain('PersonRelationModal');
    expect(panelSrc).toContain('onUpdateRelationKind=');
    expect(panelSrc).toContain('toRoleLabel');
    expect(familySrc).toContain("title: '父母'");
    expect(familySrc).toContain("title: '兄妹'");
    expect(familySrc).toContain("title: '配偶'");
    expect(familySrc).toContain("title: '儿女'");
    expect(familySrc).toContain('hover:shadow-');
    expect(familySrc).toContain('hover:bg-[var(--surface-hover)]');
    expect(familySrc).toContain('PARENT_CHILD_RELATION_OPTIONS');
    expect(familySrc).toContain('<select');
    expect(familySrc).not.toContain('<Popover');
  });

  it('统一「新增基本资料」弹窗将「名号」与 7 类属性并列平铺，事件弹窗保持平铺选择', () => {
    expect(eventModalSrc).not.toContain('FormSelect');
    expect(eventModalSrc).toContain('data-testid="event-group-tiles"');
    expect(eventModalSrc).toContain('data-testid="event-type-tiles"');
    expect(eventModalSrc).toContain('data-testid="event-spouse-tiles"');
    expect(eventModalSrc).toContain('currentType: context.initialEvent.type');
    expect(eventModalSrc).not.toContain('selectedGroupLabel');

    expect(attrModalSrc).not.toContain('FormSelect');
    expect(attrModalSrc).toContain('新增基本资料');
    expect(attrModalSrc).toContain("label: '称谓'");
    expect(attrModalSrc).toContain("label: opt.value === 'custom' ? '自定义' : opt.label");
    expect(attrModalSrc).toContain('data-testid="alias-type-tiles"');
    expect(attrModalSrc).toContain('data-testid="attribute-kind-tiles"');
  });

  it('谱系人物卡片加人菜单缩减为 加入配偶 / 加入儿女 / 加入兄妹，弹窗标题对齐', () => {
    expect(personNodeSrc).toContain('加入配偶');
    expect(personNodeSrc).toContain('加入儿女');
    expect(personNodeSrc).toContain('加入兄妹');
    expect(personNodeSrc).not.toContain('加入儿子');
    expect(personNodeSrc).not.toContain('加入女儿');
    expect(personNodeSrc).not.toContain('加入兄弟');
    expect(personNodeSrc).not.toContain('加入姐妹');

    expect(addRelativeModalSrc).toContain("child: '加入儿女'");
    expect(addRelativeModalSrc).toContain("sibling: '加入兄妹'");
    expect(addRelativeModalSrc).not.toContain('加入兄弟');
    expect(addRelativeModalSrc).not.toContain('加入姐妹');
  });

  it('不再出现「行传」「直系亲属」「基本资料与生卒纪事」「其他资料」等旧段落名', () => {
    for (const legacy of [
      'title="行传"',
      '<span>直系亲属</span>',
      '暂无行传',
      '添加行传',
      '编辑行传',
      '基本资料与生卒纪事',
      'title="其他资料"',
    ]) {
      expect(panelSrc, legacy).not.toContain(legacy);
    }
  });

  it('世次标尺文案统一为紧凑「X世」而非「第 X 世」', () => {
    expect(rulerSrc).toContain('{gen}世');
    expect(rulerSrc).not.toContain('第 {gen} 世');
  });
});