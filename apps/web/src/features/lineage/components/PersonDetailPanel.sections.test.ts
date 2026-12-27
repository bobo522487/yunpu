import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * NocoDB 风格扁平人物属性检查器与面板内面包屑下钻规范守护（ADR-0198）：
 * - 固定 40px 单行面包屑顶栏 + 无性别彩条的身份摘要块；
 * - 纯白底面上以 gap-5（20px）平铺 6 个无框无折叠分组：
 *   ① 基本资料（行内直编 + 分段控件 + 生卒葬下钻）→ ② 详细资料 → ③ 事件
 *   → ④ 家庭成员（一级计数入口，点击下钻）→ ⑤ 传记（失焦自动保存）→ ⑥ 照片；
 * - 世系人物卡片加人菜单与世次标尺守护保持一致。
 */
describe('人物详情 NocoDB 扁平属性检查器规范（ADR-0198）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8',
  );
  const primitivesSrc = readFileSync(
    path.resolve(import.meta.dirname, '../../../components/ui/inspector-primitives.tsx'),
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
  const familySrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFamilySection.tsx'),
    'utf8',
  );
  const gallerySrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonGallerySection.tsx'),
    'utf8',
  );
  const eventSubViewSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonEventSubView.tsx'),
    'utf8',
  );
  const attrSubViewSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonAttributeSubView.tsx'),
    'utf8',
  );
  const lineagePageSrc = readFileSync(
    path.resolve(import.meta.dirname, '../pages/LineagePage.tsx'),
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

  it('段落顺序为 基本资料 → 详细资料 → 事件 → 家庭成员 → 传记 → 照片，彻底去卡片化与去折叠', () => {
    const vitals = panelSrc.indexOf('<PersonVitalsSection');
    const basicInfo = panelSrc.indexOf('<PersonBasicInfoSection');
    const events = panelSrc.indexOf('<PersonEventsSection');
    const family = panelSrc.indexOf('testId="section-family"');
    const biography = panelSrc.indexOf('testId="section-biography"');
    const gallery = panelSrc.indexOf('<PersonGallerySection');

    expect(vitals).toBeGreaterThan(-1);
    expect(basicInfo).toBeGreaterThan(vitals);
    expect(events).toBeGreaterThan(basicInfo);
    expect(family).toBeGreaterThan(events);
    expect(biography).toBeGreaterThan(family);
    expect(gallery).toBeGreaterThan(biography);

    expect(panelSrc).not.toContain('PersonSectionCard');
    expect(panelSrc).not.toContain('yunpu:person-drawer:collapsed');
    expect(panelSrc).toContain('gap-5');
    expect(panelSrc).toContain('title="家庭成员"');
    expect(panelSrc).toContain('title="传记"');
    expect(gallerySrc).toContain('InspectorSection');
    expect(gallerySrc).toContain('title="照片"');
  });

  it('采用 40px 单行面包屑顶栏 + 无性别彩条身份摘要块，默认宽度收紧至 320px（312–440px）', () => {
    expect(panelSrc).toContain('h-[40px]');
    expect(panelSrc).toContain('data-testid="person-inspector-breadcrumb"');
    expect(panelSrc).toContain('data-testid="person-identity-summary"');
    expect(panelSrc).toContain('MoreVertical');
    expect(panelSrc).toContain('Crosshair');
    expect(panelSrc).toContain('data-testid="header-generation-badge"');
    expect(panelSrc).toContain('删除此人');
    expect(panelSrc).not.toContain('getGenderBarClass');

    expect(lineagePageSrc).toContain('initialWidth: 320');
    expect(lineagePageSrc).toContain('minWidth: 312');
    expect(lineagePageSrc).toContain('maxWidth: 440');
  });

  it('[基本资料] 采用行内直编输入框、分段控件与生卒葬下钻按钮，彻底废弃 PersonVitalEditModal', () => {
    expect(vitalsSrc).toContain('title="基本资料"');
    expect(vitalsSrc).toContain('data-testid="vital-input-surname"');
    expect(vitalsSrc).toContain('data-testid="vital-input-name"');
    expect(vitalsSrc).toContain('data-testid="vital-input-generation-word"');
    expect(vitalsSrc).toContain('testId="vital-segment-gender"');
    expect(vitalsSrc).toContain('testId="vital-segment-living"');
    expect(vitalsSrc).toContain('testId="vital-cell-birth"');
    expect(vitalsSrc).toContain('{!person.isLiving && (');
    expect(vitalsSrc).toContain('testId="vital-cell-death"');
    expect(vitalsSrc).toContain('testId="vital-cell-burial"');
    expect(panelSrc).not.toContain('PersonVitalEditModal');
  });

  it('[详细资料] 与 [事件] 无框平铺并支持面板内下钻编辑，废弃居中弹窗 ModalShell', () => {
    expect(basicInfoSrc).toContain('title="详细资料"');
    expect(basicInfoSrc).toContain('新增详细资料');
    expect(basicInfoSrc).not.toContain('DropdownMenu');
    expect(eventsSrc).toContain('title="事件"');
    expect(eventsSrc).toContain('添加事件');
    expect(eventsSrc).not.toContain('DropdownMenu');

    expect(panelSrc).toContain('<PersonAttributeSubView');
    expect(panelSrc).toContain('<PersonEventSubView');
    expect(panelSrc).toContain('data-testid="person-family-subview"');
    expect(panelSrc).not.toContain('PersonAttributeModal');
    expect(panelSrc).not.toContain('PersonEventModal');

    expect(attrSubViewSrc).not.toContain('ModalShell');
    expect(attrSubViewSrc).toContain('data-testid="attribute-kind-tiles"');
    expect(attrSubViewSrc).toContain('data-testid="alias-type-tiles"');

    expect(eventSubViewSrc).not.toContain('ModalShell');
    expect(eventSubViewSrc).toContain('data-testid="event-group-tiles"');
    expect(eventSubViewSrc).toContain('data-testid="event-type-tiles"');
    expect(eventSubViewSrc).toContain('data-testid="event-spouse-tiles"');
    expect(eventSubViewSrc).toContain('data-testid="event-evidence-toggle"');
  });

  it('NocoDB 属性原语具备中性色阶、32px 行高与分段控件/下钻触发按钮', () => {
    expect(primitivesSrc).toContain('#E7E7E9');
    expect(primitivesSrc).toContain('#1F293A');
    expect(primitivesSrc).toContain('#374151');
    expect(primitivesSrc).toContain('InspectorSegmentedControl');
    expect(primitivesSrc).toContain('InspectorDrillButton');
  });

  it('家庭成员子视图保持四组单行头像人物行与行内 13 项关系选择', () => {
    expect(familySrc).toContain('PersonAvatarPortrait');
    expect(familySrc).not.toContain('<table');
    expect(panelSrc).toContain('onUpdateRelationKind=');
    expect(panelSrc).toContain('toRoleLabel');
    expect(familySrc).toContain("title: '父母'");
    expect(familySrc).toContain("title: '兄妹'");
    expect(familySrc).toContain("title: '配偶'");
    expect(familySrc).toContain("title: '儿女'");
    expect(familySrc).toContain('PARENT_CHILD_RELATION_OPTIONS');
    expect(familySrc).toContain('<select');
  });

  it('世系人物卡片加人菜单缩减为 加入配偶 / 加入儿女 / 加入兄妹，弹窗标题对齐', () => {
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