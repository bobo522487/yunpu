import type { PersonDto } from '../../api';
import {
  getParents,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import { getBirthComparableRange } from '../../utils/dateRange';
import { resolvePersonCardName } from '../../utils/nameUtils';
import {
  getPersonGeneration,
  getPersonSiblingSortOrder,
} from '../../utils/personDisplay';
import type { LineageViewDirection } from '../components/CanvasToolbar';
import type { GenealogyFlowEdge, GenealogyFlowNode } from '../types';

/**
 * 世系画布布局几何常量、契约接口、配偶总线路径与拓扑签名（P4-1）。
 */

// 竖向世系图几何常量（约 80% 紧凑卡片尺寸 + 紧凑间距）
export const FS_CARD_W = 108;
export const FS_CARD_H = 156;
export const FS_SPOUSE_GAP = 10;
export const FS_SPOUSE_STEP_X = FS_CARD_W + FS_SPOUSE_GAP; // 118px
export const FS_SIBLING_GAP = 16;
export const FS_SIBLING_STEP_X = FS_CARD_W + FS_SIBLING_GAP; // 124px
export const FS_BRANCH_GAP = 32;
export const FS_GEN_STEP_Y = 236;

// 横向世系图几何常量（供 GenerationRuler 与测试共享水平步距）
export const H_CARD_W = 260;
export const H_CARD_H = 44;
export const H_SPOUSE_GAP_X = 16;
export const H_GEN_STEP_X = 180;
export const H_SPOUSE_INDENT_X = 0; // 与丈夫卡片齐头左对齐，婚姻总线走左侧外通道
export const H_SPOUSE_BUS_OFFSET_X = 14; // 左侧婚姻总线距卡片左缘偏移（与底部子女干线双通道隔离）
export const H_ROW_GAP_Y = 10;
export const H_ROW_STEP_Y = H_CARD_H + H_ROW_GAP_Y; // 54px
export const H_TRUNK_OFFSET_X = 24;
export const H_COLLAPSE_SIZE = 24;
export const H_COLLAPSE_OFFSET_X = -24;
export const H_ACTION_H = 30;
export const H_ACTION_ROW_STEP_Y = H_ACTION_H + 10; // 40px
export const H_ORIGIN_X = 56;
export const H_ORIGIN_Y = 56;

/**
 * 构建横向世系图「丈夫 → 齐头依附配偶」左侧独立婚姻总线路径（`[` / 多配偶 `╠` 梳状）：
 * 从丈夫左侧偏下出口左移 busOffsetX 避开卡片与子女干线，垂直下探至配偶左侧中点后右折入卡。
 */
export function buildHorizontalSpouseBusPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  busOffsetX: number = H_SPOUSE_BUS_OFFSET_X,
): string {
  const busX = Math.min(sourceX, targetX) - busOffsetX;
  return [
    `M ${sourceX} ${sourceY}`,
    `L ${busX} ${sourceY}`,
    `L ${busX} ${targetY}`,
    `L ${targetX} ${targetY}`,
  ].join(' ');
}

export interface CanvasActions {
  onSelectPerson?: (id: string) => void;
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onDeletePerson?: (id: string) => void;
  onToggleCollapse?: (personId: string) => void;
  onExpandUpward?: () => void;
  onToggleAddMenu?: (personId: string | null) => void;
}

export interface CanvasSignatureOptions {
  viewDirection: LineageViewDirection;
  collapsedNodeIds: ReadonlySet<string>;
  visibleRootId?: string | null;
  selectedPersonId?: string | null;
  clanSurname?: string;
  graphIndex: LineageGraphIndex;
  readOnly?: boolean;
}

export interface CanvasBuildOptions {
  projectId?: string;
  viewDirection: LineageViewDirection;
  graphIndex: LineageGraphIndex;
  collapsedNodeIds?: ReadonlySet<string>;
  visibleRootId?: string | null;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
  actions?: CanvasActions;
  readOnly?: boolean;
}

export interface CanvasGraphResult {
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
  minGeneration: number;
  maxGeneration: number;
}

export interface CanvasPatchOptions {
  projectId?: string;
  persons: PersonDto[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
}

export interface CanvasTreeTopology {
  personById: Map<string, PersonDto>;
  childrenByParent: Map<string, PersonDto[]>;
  spousesByPartner: Map<string, PersonDto[]>;
  roots: PersonDto[];
  countDescendants: (personId: string) => number;
  getGeneration: (personId: string) => number;
  getAttachedAnchorId: (personId: string) => string | null;
  isFirstAncestor: (personId: string) => boolean;
}

export interface VisibleFamilyTree extends CanvasTreeTopology {
  visibleRootId: string | null;
  hasHiddenAncestors: boolean;
  hiddenPersonIds: Set<string>;
  visiblePersons: PersonDto[];
  allVisibleIds: Set<string>;
  visibleSpousesByPartner: Map<string, PersonDto[]>;
  visibleRoots: PersonDto[];
  minGeneration: number;
  maxGeneration: number;
  getVisibleChildren: (personId: string) => PersonDto[];
}

/**
 * 解析视口内人物的最小绝对世次（不低于世系起始世次）。
 */
export function resolveMinGeneration(
  persons: readonly PersonDto[],
  getGeneration: (personId: string) => number,
  baseGeneration: number,
): number {
  if (persons.length === 0) return baseGeneration;
  let min = Number.POSITIVE_INFINITY;
  for (const person of persons) {
    const gen = Math.max(1, getGeneration(person.id));
    if (gen < min) min = gen;
  }
  return Number.isFinite(min) ? min : baseGeneration;
}

/**
 * 按双端统一口径解析画布成员展示名，回退至 `member.displayName`。
 */
export function formatCanvasMemberName(
  member: PersonDto,
  isSpouse: boolean,
  clanSurname: string,
): string {
  const { displayName } = resolvePersonCardName(member, isSpouse, clanSurname);
  return displayName || member.displayName;
}

/**
 * 计算画布拓扑签名：结构未变时走 patchCanvasNodes 原地更新，避免重算布局与丢失拖拽位置。
 * 横向视图下选中人物会动态增删上下文快捷操作节点，因此纳入 selectedPersonId。
 */
export function computeCanvasSignature(
  persons: PersonDto[],
  options: CanvasSignatureOptions,
): string {
  const {
    viewDirection,
    collapsedNodeIds,
    visibleRootId = null,
    selectedPersonId = null,
    clanSurname = '',
    graphIndex,
    readOnly = false,
  } = options;

  const sortedPersons = [...persons].sort((a, b) => a.id.localeCompare(b.id));
  const personEntries = sortedPersons.map((p) => {
    const birthRange = getBirthComparableRange(p);
    const birthKey = birthRange ? `${birthRange.start}:${birthRange.end}` : '';
    const parentIdsKey = getParents(graphIndex, p.id)
      .map((e) => `${e.parentId}:${e.kind}:${e.isPrimary ? 1 : 0}`)
      .sort()
      .join(',');
    const spouseAnchorKey =
      resolveAttachedSpouseAnchorId(graphIndex, p.id) ?? '';
    const hasNoRelations =
      getParents(graphIndex, p.id).length === 0 && !spouseAnchorKey;
    const rootHasSurname = hasNoRelations
      ? p.surname?.trim()
        ? '1'
        : '0'
      : '';
    return [
      p.id,
      getPersonGeneration(p.id, graphIndex),
      parentIdsKey,
      spouseAnchorKey,
      getPersonSiblingSortOrder(p.id, graphIndex) ?? '',
      birthKey,
      rootHasSurname,
    ].join('|');
  });

  const collapsedKey = Array.from(collapsedNodeIds).sort().join(',');
  const hasClanSurname = clanSurname.trim() ? '1' : '0';
  const base = `${hasClanSurname}::${collapsedKey}::${personEntries.join(';')}`;

  const modeTag = readOnly ? 'ro' : 'rw';
  const rootTag = visibleRootId ?? '';
  return viewDirection === 'horizontal'
    ? `H|${modeTag}|${rootTag}|${selectedPersonId ?? ''}|${base}`
    : `V|${modeTag}|${rootTag}|${base}`;
}
