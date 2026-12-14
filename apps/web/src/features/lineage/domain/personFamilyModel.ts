import type { ApiRelationKind } from '@yunpu/shared';
import { formatGenealogyDate, type GenealogyDate } from '../../date-input';
import { formatGenealogyPlace, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
import { extractGregorianYear, extractYearLabel } from '../utils/dateRange';
import { resolvePersonCardName } from '../utils/nameUtils';
import {
  calculateAgeDisplay,
  getPersonAvatarUrl,
  getPersonGender,
  getPersonVitalEvent,
} from '../utils/personDisplay';
import {
  getChildren,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type IndexPersonEvent,
  type LineageGraphIndex,
  type ParentEdge,
  type SpouseEdge,
} from './lineageGraphIndex';
import {
  createTopologyLookups,
  getExtraRelationBadge,
  type ReadModelTopologyLookups,
} from './lineageTopology';

export type ParentChildRelationKind =
  | 'biological_parent'
  | 'adoptive_parent'
  | 'ritual_heir'
  | 'step_parent'
  | 'foster_parent';

export const PARENT_CHILD_RELATION_OPTIONS: ReadonlyArray<{
  label: string;
  kind: ParentChildRelationKind;
}> = [
  { label: '生子', kind: 'biological_parent' },
  { label: '出嗣', kind: 'ritual_heir' },
  { label: '承嗣', kind: 'ritual_heir' },
  { label: '出祧', kind: 'ritual_heir' },
  { label: '兼祧', kind: 'ritual_heir' },
  { label: '抚子', kind: 'foster_parent' },
  { label: '养子', kind: 'adoptive_parent' },
  { label: '继子', kind: 'step_parent' },
  { label: '赘子', kind: 'biological_parent' },
  { label: '义子', kind: 'adoptive_parent' },
  { label: '抱子', kind: 'adoptive_parent' },
  { label: '奉祀', kind: 'ritual_heir' },
  { label: '无', kind: 'biological_parent' },
];

export const PARENT_CHILD_RELATION_LABELS: Record<ParentChildRelationKind, string> = {
  biological_parent: '生子',
  adoptive_parent: '养子',
  ritual_heir: '承嗣',
  step_parent: '继子',
  foster_parent: '抚子',
};

function isParentChildRelationKind(
  kind: ApiRelationKind,
): kind is ParentChildRelationKind {
  return kind in PARENT_CHILD_RELATION_LABELS;
}

export function resolveParentChildRelationLabel(
  kind: ApiRelationKind,
  toRoleLabel?: string | null,
): string {
  const trimmed = toRoleLabel?.trim();
  if (trimmed) return trimmed;
  return isParentChildRelationKind(kind)
    ? PARENT_CHILD_RELATION_LABELS[kind]
    : '生子';
}

export interface FamilyTableRow {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: PersonGender;
  genderLabel: string;
  /** 表格「关系」列文案：父母/儿女为 13 项传统谱系词，兄妹为 兄长/弟弟/姐姐/妹妹/同胞，配偶仅离婚时显示「离婚」 */
  relationLabel: string;
  /** 仅父母与儿女行携带，用于悬停行内编辑关系类型 */
  editableRelation?: {
    relationId: string;
    kind: ParentChildRelationKind;
    toRoleLabel: string;
  };
  /** 父母/兄妹/儿女为生卒年份，配偶为结婚日期，未知则为空字符串 */
  lifespan: string;
}

export interface CoupleLifecycleEventSummary {
  id: string;
  relationId: string;
  type: 'marriage' | 'divorce';
  subType?: string | null;
  label: '结婚' | '离婚';
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  dateText: string;
  placeText: string;
  description: string;
  summaryText: string;
}

export interface CoupleLifecycleEvents {
  marriage?: CoupleLifecycleEventSummary;
  divorce?: CoupleLifecycleEventSummary;
  /** 按时间顺序排列的全部婚离事件（支持同对配偶先结后离、离异复婚，ADR-0035） */
  events?: CoupleLifecycleEventSummary[];
}

export type FamilyMemberRelationRole = 'spouse' | 'parent' | 'child';

export interface FamilyMemberRelationMeta {
  relationId: string;
  kind: ApiRelationKind;
  role: FamilyMemberRelationRole;
  isPrimary: boolean;
  sortOrder: number | null;
  note: string | null;
}

function toRelationMeta(
  relation: ParentEdge['relation'],
  role: FamilyMemberRelationRole,
): FamilyMemberRelationMeta {
  return {
    relationId: relation.id,
    kind: relation.kind,
    role,
    isPrimary: relation.isPrimary,
    sortOrder: relation.sortOrder,
    note: relation.note ?? null,
  };
}

export interface FamilyMemberDisplayItem {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: PersonGender;
  genderLabel: string;
  lifespan: string;
  badges: string[];
  isFocus: boolean;
  /** 仅直连的配偶 / 父母 / 子女携带关系元信息；本人与兄弟姐妹不携带 */
  relationMeta?: FamilyMemberRelationMeta;
}

export interface FamilyUnitModel {
  key: string;
  unitLabel?: string;
  relationId?: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  lifecycleEvents: CoupleLifecycleEvents;
  children: FamilyMemberDisplayItem[];
}

export interface PersonFamilyModel {
  /** ADR-0087 四组表格数据（顺序固定为：父母 → 兄妹 → 配偶 → 儿女） */
  parents: FamilyTableRow[];
  siblings: FamilyTableRow[];
  spouses: FamilyTableRow[];
  children: FamilyTableRow[];
  coupleUnits: FamilyUnitModel[];
  parentUnits: FamilyUnitModel[];
  /** Primary parent unit kept for backward-compatible callers; equals parentUnits[0] ?? null. */
  parentUnit: FamilyUnitModel | null;
  hasSpouseOrChildren: boolean;
  hasParentsOrSiblings: boolean;
  hasAnyFamily: boolean;
  /** 去重后的非本人家庭成员总数，供折叠态摘要展示 */
  totalMemberCount: number;
}

const PARENT_KIND_UNIT_LABELS: Partial<Record<ApiRelationKind, string>> = {
  adoptive_parent: '过继 / 养父母家庭',
  ritual_heir: '过继 / 嗣父母家庭',
  step_parent: '继父母家庭',
  foster_parent: '抚养家庭',
};

const CHILD_KIND_BADGES: Partial<Record<ApiRelationKind, string>> = {
  adoptive_parent: '养子/女',
  ritual_heir: '过继',
  step_parent: '继子/女',
  foster_parent: '抚养',
};

function formatLifespanYear(structuredDate?: GenealogyDate | null): string {
  return extractYearLabel(structuredDate).trim();
}

export function formatPersonLifespan(
  p: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthEv = getPersonVitalEvent(p, 'birth');
  const deathEv = getPersonVitalEvent(p, 'death');
  const birth =
    formatLifespanYear(birthEv?.structuredDate) ||
    (typeof p.birthYear === 'number' ? String(p.birthYear) : '');
  const death = p.isLiving
    ? '存'
    : formatLifespanYear(deathEv?.structuredDate) ||
      (typeof p.deathYear === 'number' ? String(p.deathYear) : '') ||
      '歿';

  let base: string;
  if (birth) {
    base = `${birth} – ${death}`;
  } else if (death !== '存' && death !== '歿') {
    base = `– ${death}`;
  } else {
    base = death;
  }

  const age = calculateAgeDisplay(p);
  return age !== null ? `${base} | ${age}` : base;
}

/**
 * 家庭表格「生卒」列紧凑年份文案：仅在至少具备生年或卒年时展示，未知则留空。
 */
export function formatFamilyTableLifespan(
  p: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthEv = getPersonVitalEvent(p, 'birth');
  const deathEv = getPersonVitalEvent(p, 'death');
  const birth =
    formatLifespanYear(birthEv?.structuredDate) ||
    (typeof p.birthYear === 'number' ? String(p.birthYear) : '');
  const deathYear =
    formatLifespanYear(deathEv?.structuredDate) ||
    (typeof p.deathYear === 'number' ? String(p.deathYear) : '');

  if (birth && deathYear) return `${birth}–${deathYear}`;
  if (birth) return `${birth}–${p.isLiving ? '存' : '歿'}`;
  if (deathYear) return `–${deathYear}`;
  return '';
}

function resolveBirthYearNumber(
  p: Pick<PersonDto, 'birthYear' | 'events'>,
): number | null {
  const birthEv = getPersonVitalEvent(p, 'birth');
  const fromEvent = extractGregorianYear(birthEv?.structuredDate ?? null);
  if (fromEvent !== null) return fromEvent;
  return typeof p.birthYear === 'number' ? p.birthYear : null;
}

function resolveSiblingRelationLabel(
  sibling: PersonDto,
  focus: PersonDto,
  siblingSortOrder: number | null,
  focusSortOrder: number | null,
): string {
  const sibBirth = resolveBirthYearNumber(sibling);
  const focusBirth = resolveBirthYearNumber(focus);
  let relationToFocus: 'elder' | 'younger' | null = null;

  if (sibBirth !== null && focusBirth !== null && sibBirth !== focusBirth) {
    relationToFocus = sibBirth < focusBirth ? 'elder' : 'younger';
  } else if (
    siblingSortOrder !== null &&
    focusSortOrder !== null &&
    siblingSortOrder !== focusSortOrder
  ) {
    relationToFocus = siblingSortOrder < focusSortOrder ? 'elder' : 'younger';
  }

  if (!relationToFocus) return '同胞';
  if (sibling.sex === 'male') {
    return relationToFocus === 'elder' ? '兄长' : '弟弟';
  }
  if (sibling.sex === 'female') {
    return relationToFocus === 'elder' ? '姐姐' : '妹妹';
  }
  return '同胞';
}

function formatGenderSrLabel(gender: PersonGender): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '性别不详';
}

function formatFullDisplayName(
  p: PersonDto,
  clanSurname: string,
  isSpouseNode: boolean,
): string {
  const { displayName } = resolvePersonCardName(p, isSpouseNode, clanSurname);
  return displayName || '未命名';
}

function toMemberDisplayItem(
  p: PersonDto,
  clanSurname: string,
  focusPersonId: string,
  graphIndex: LineageGraphIndex,
  lookups: Pick<ReadModelTopologyLookups, 'getRankLabel'>,
  extraBadges: string[] = [],
  projectId?: string,
  relationMeta?: FamilyMemberRelationMeta,
): FamilyMemberDisplayItem {
  const isSpouseNode = Boolean(resolveAttachedSpouseAnchorId(graphIndex, p.id));
  const rankLabel = isSpouseNode
    ? ''
    : p.relationTitle?.trim() && getParents(graphIndex, p.id).length === 0
      ? p.relationTitle.trim()
      : lookups.getRankLabel(p.id);
  const extraRel = getExtraRelationBadge(p, graphIndex);
  const badgeSet = new Set<string>();
  for (const b of [rankLabel, extraRel, ...extraBadges]) {
    if (b) badgeSet.add(b);
  }
  const gender = getPersonGender(p);

  return {
    key: p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname, isSpouseNode),
    avatarUrl: getPersonAvatarUrl(projectId, p),
    gender,
    genderLabel: formatGenderSrLabel(gender),
    lifespan: formatPersonLifespan(p),
    badges: [...badgeSet],
    isFocus: p.id === focusPersonId,
    ...(relationMeta && p.id !== focusPersonId ? { relationMeta } : {}),
  };
}

function toTableRow(
  p: PersonDto,
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  relationLabel: string,
  projectId?: string,
  editableRelation?: FamilyTableRow['editableRelation'],
  lifespanOverride?: string,
): FamilyTableRow {
  const isSpouseNode = Boolean(resolveAttachedSpouseAnchorId(graphIndex, p.id));
  const gender = getPersonGender(p);
  return {
    key: editableRelation ? `${p.id}-${editableRelation.relationId}` : p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname, isSpouseNode),
    avatarUrl: getPersonAvatarUrl(projectId, p),
    gender,
    genderLabel: formatGenderSrLabel(gender),
    relationLabel,
    ...(editableRelation ? { editableRelation } : {}),
    lifespan:
      lifespanOverride !== undefined
        ? lifespanOverride
        : formatFamilyTableLifespan(p),
  };
}

function resolveSpouseTableInfo(
  graphIndex: LineageGraphIndex,
  relationId: string | undefined,
): { marriageDate: string; relationLabel: string } {
  if (!relationId) return { marriageDate: '', relationLabel: '' };
  const relEvents = graphIndex.eventsByRelation.get(relationId) ?? [];
  if (relEvents.length === 0) return { marriageDate: '', relationLabel: '' };
  const sorted = relEvents
    .filter((e) => e.type === 'marriage' || e.type === 'divorce')
    .map((ev, idx) => {
      const sd = (ev.structuredDate as GenealogyDate | null) ?? null;
      const year = extractGregorianYear(sd);
      const parts = sd && sd.kind === 'date' ? sd.parts : undefined;
      const sortKey =
        year !== null
          ? year * 10000 +
            (parts && 'month' in parts ? (parts.month ?? 0) : 0) * 100 +
            (parts && 'day' in parts ? (parts.day ?? 0) : 0)
          : null;
      return { ev, sortKey, idx };
    })
    .sort((a, b) => {
      const aHas = a.sortKey !== null ? 0 : 1;
      const bHas = b.sortKey !== null ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      if (a.sortKey !== null && b.sortKey !== null && a.sortKey !== b.sortKey) {
        return a.sortKey - b.sortKey;
      }
      return (a.ev.sortOrder ?? a.idx) - (b.ev.sortOrder ?? b.idx);
    });

  let marriageDate = '';
  let lastMarriageIdx = -1;
  let lastDivorceIdx = -1;
  sorted.forEach(({ ev }, idx) => {
    if (ev.type === 'marriage') {
      lastMarriageIdx = idx;
      if (!marriageDate && ev.structuredDate) {
        marriageDate = formatGenealogyDate(
          ev.structuredDate as GenealogyDate,
        ).trim();
      }
    } else if (ev.type === 'divorce') {
      lastDivorceIdx = idx;
    }
  });

  const isDivorced =
    lastDivorceIdx !== -1 &&
    (lastMarriageIdx === -1 || lastDivorceIdx > lastMarriageIdx);
  return {
    marriageDate,
    relationLabel: isDivorced ? '离婚' : '',
  };
}

function buildRelationLifecycleSummary(
  relationId: string,
  ev: IndexPersonEvent,
): CoupleLifecycleEventSummary | undefined {
  if (ev.type !== 'marriage' && ev.type !== 'divorce') return undefined;
  const structuredDate = (ev.structuredDate as GenealogyDate | null) ?? null;
  const structuredPlace = (ev.structuredPlace as GenealogyPlace | null) ?? null;
  const dateText = structuredDate
    ? formatGenealogyDate(structuredDate).trim()
    : '';
  const placeText = structuredPlace
    ? formatGenealogyPlace(structuredPlace).trim()
    : '';
  const description = ev.description?.trim() || '';
  const parts = [
    dateText,
    placeText,
    !dateText && !placeText ? description : '',
  ].filter(Boolean);
  if (parts.length === 0) return undefined;
  return {
    id: ev.id,
    relationId: ev.relationId ?? relationId,
    type: ev.type,
    subType: ev.subType ?? null,
    label: ev.type === 'marriage' ? '结婚' : '离婚',
    structuredDate,
    structuredPlace,
    dateText,
    placeText,
    description,
    summaryText: parts.join(' · '),
  };
}

export function lifecycleEventsFromRelation(
  graphIndex: LineageGraphIndex,
  relationId: string | undefined,
): CoupleLifecycleEvents {
  if (!relationId) return {};
  const relEvents = graphIndex.eventsByRelation.get(relationId) ?? [];
  if (relEvents.length === 0) return {};
  const sorted = relEvents
    .filter((e) => e.type === 'marriage' || e.type === 'divorce')
    .map((ev, idx) => {
      const year = extractGregorianYear(
        (ev.structuredDate as GenealogyDate | null) ?? null,
      );
      return { ev, year, idx };
    })
    .sort((a, b) => {
      const aHas = a.year !== null ? 0 : 1;
      const bHas = b.year !== null ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      if (a.year !== null && b.year !== null && a.year !== b.year) {
        return a.year - b.year;
      }
      return (a.ev.sortOrder ?? a.idx) - (b.ev.sortOrder ?? b.idx);
    });

  const summaries = sorted
    .map(({ ev }) => buildRelationLifecycleSummary(relationId, ev))
    .filter((item): item is CoupleLifecycleEventSummary => Boolean(item));

  if (summaries.length === 0) return {};
  const marriage = summaries.find((e) => e.type === 'marriage');
  const divorce = summaries.find((e) => e.type === 'divorce');
  return {
    ...(marriage ? { marriage } : {}),
    ...(divorce ? { divorce } : {}),
    events: summaries,
  };
}

function sortBySortOrder<T extends { sortOrder: number | null }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

function deriveFromGraphIndex(
  person: PersonDto,
  livePersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  lookups?: Pick<ReadModelTopologyLookups, 'getRankLabel'>,
  projectId?: string,
): PersonFamilyModel {
  const resolvedLookups = lookups ?? createTopologyLookups(livePersons, graphIndex);
  const recordById = new Map(livePersons.map((p) => [p.id, p]));
  const focusItem = toMemberDisplayItem(
    person,
    clanSurname,
    person.id,
    graphIndex,
    resolvedLookups,
    [],
    projectId,
  );

  // 1. 配偶与子女（基于 LineageGraphIndex，无母亲/无共同配偶子女独立分组）
  const spouseEdges = sortBySortOrder(getSpouses(graphIndex, person.id));
  const childEdges = sortBySortOrder(getChildren(graphIndex, person.id));

  const seenChildIds = new Set<string>();
  const uniqueChildEdges: ParentEdge[] = [];
  for (const edge of childEdges) {
    if (!recordById.has(edge.childId) || seenChildIds.has(edge.childId)) {
      continue;
    }
    seenChildIds.add(edge.childId);
    uniqueChildEdges.push(edge);
  }

  const coupleUnits: FamilyUnitModel[] = [];
  const assignedChildIds = new Set<string>();

  // 合并显式配偶边 + 共同子女回退识别出的另一方父母（防止缺 spouse 边时选中妻子看不到男方）
  interface PartnerCandidate {
    key: string;
    partnerId: string;
    relationId?: string;
    relationMeta?: FamilyMemberRelationMeta;
    partnerRoleLabel: string | null;
    selfRoleLabel: string | null;
  }
  const partnerCandidates: PartnerCandidate[] = [];
  const seenPartnerIds = new Set<string>();

  for (const spEdge of spouseEdges) {
    if (!recordById.has(spEdge.spouseId) || seenPartnerIds.has(spEdge.spouseId)) {
      continue;
    }
    seenPartnerIds.add(spEdge.spouseId);
    const selfRoleLabel =
      spEdge.relation.fromPersonId === person.id
        ? spEdge.relation.fromRoleLabel
        : spEdge.relation.toRoleLabel;
    partnerCandidates.push({
      key: `couple-${spEdge.relation.id}`,
      partnerId: spEdge.spouseId,
      relationId: spEdge.relation.id,
      relationMeta: toRelationMeta(spEdge.relation, 'spouse'),
      partnerRoleLabel: spEdge.roleLabel,
      selfRoleLabel,
    });
  }

  for (const cEdge of uniqueChildEdges) {
    const childParents = getParents(graphIndex, cEdge.childId);
    for (const pe of childParents) {
      if (
        pe.parentId === person.id ||
        seenPartnerIds.has(pe.parentId) ||
        !recordById.has(pe.parentId)
      ) {
        continue;
      }
      seenPartnerIds.add(pe.parentId);
      partnerCandidates.push({
        key: `couple-coparent-${pe.parentId}`,
        partnerId: pe.parentId,
        relationId: undefined,
        partnerRoleLabel: null,
        selfRoleLabel: null,
      });
    }
  }

  for (const candidate of partnerCandidates) {
    const spRecord = recordById.get(candidate.partnerId);
    if (!spRecord) continue;

    const unitChildren: FamilyMemberDisplayItem[] = [];
    for (const cEdge of uniqueChildEdges) {
      const childParents = getParents(graphIndex, cEdge.childId);
      const sharesSpouse = childParents.some(
        (pe) => pe.parentId === candidate.partnerId,
      );
      if (!sharesSpouse) continue;
      assignedChildIds.add(cEdge.childId);
      const childRecord = recordById.get(cEdge.childId);
      if (!childRecord) continue;
      const relBadge =
        cEdge.kind !== 'biological_parent'
          ? CHILD_KIND_BADGES[cEdge.kind] ?? ''
          : '';
      unitChildren.push(
        toMemberDisplayItem(
          childRecord,
          clanSurname,
          person.id,
          graphIndex,
          resolvedLookups,
          relBadge ? [relBadge] : [],
          projectId,
          toRelationMeta(cEdge.relation, 'child'),
        ),
      );
    }

    const lifecycleEvents = lifecycleEventsFromRelation(
      graphIndex,
      candidate.relationId,
    );

    // 与横向谱系图一致：选中依附配偶（妻子）时，男方主脉置于顶层 L0，选中妻子置于 L1（高亮焦点），共同子女在 L2
    const partnerIsTop =
      resolveAttachedSpouseAnchorId(graphIndex, person.id) === spRecord.id ||
      (person.sex === 'female' && spRecord.sex === 'male');

    const topItem = partnerIsTop
      ? toMemberDisplayItem(
          spRecord,
          clanSurname,
          person.id,
          graphIndex,
          resolvedLookups,
          [],
          projectId,
          candidate.relationMeta,
        )
      : focusItem;
    const bottomItem = partnerIsTop
      ? toMemberDisplayItem(
          person,
          clanSurname,
          person.id,
          graphIndex,
          resolvedLookups,
          candidate.selfRoleLabel ? [candidate.selfRoleLabel] : [],
          projectId,
        )
      : toMemberDisplayItem(
          spRecord,
          clanSurname,
          person.id,
          graphIndex,
          resolvedLookups,
          candidate.partnerRoleLabel ? [candidate.partnerRoleLabel] : [],
          projectId,
          candidate.relationMeta,
        );

    coupleUnits.push({
      key: candidate.key,
      relationId: candidate.relationId,
      topItem,
      bottomItem,
      lifecycleEvents,
      children: unitChildren,
    });
  }

  // 无母亲 / 无共同配偶的子女独立成组，不再错误归入第一位配偶
  const unassignedChildren: FamilyMemberDisplayItem[] = [];
  for (const cEdge of uniqueChildEdges) {
    if (assignedChildIds.has(cEdge.childId)) continue;
    const childRecord = recordById.get(cEdge.childId);
    if (!childRecord) continue;
    const relBadge =
      cEdge.kind !== 'biological_parent'
        ? CHILD_KIND_BADGES[cEdge.kind] ?? ''
        : '';
    unassignedChildren.push(
      toMemberDisplayItem(
        childRecord,
        clanSurname,
        person.id,
        graphIndex,
        resolvedLookups,
        relBadge ? [relBadge] : [],
        projectId,
        toRelationMeta(cEdge.relation, 'child'),
      ),
    );
  }

  if (unassignedChildren.length > 0) {
    coupleUnits.push({
      key:
        partnerCandidates.length > 0
          ? 'couple-unassigned-children'
          : 'couple-primary-only',
      unitLabel:
        partnerCandidates.length > 0 ? '未关联另一方父母的子女' : undefined,
      topItem: focusItem,
      lifecycleEvents: {},
      children: unassignedChildren,
    });
  }

  // 2. 父母与兄弟姐妹（支持过继双父多卡片、配偶原生父母自然展示）
  const parentEdges = sortBySortOrder(getParents(graphIndex, person.id)).filter(
    (pe) => recordById.has(pe.parentId),
  );
  // 主线父母优先排前（biological_parent / isPrimary）
  parentEdges.sort((a, b) => {
    const aScore = (a.isPrimary ? 0 : 2) + (a.kind === 'biological_parent' ? 0 : 1);
    const bScore = (b.isPrimary ? 0 : 2) + (b.kind === 'biological_parent' ? 0 : 1);
    return aScore - bScore;
  });

  const parentUnits: FamilyUnitModel[] = [];
  const consumedParentIds = new Set<string>();

  for (const pEdge of parentEdges) {
    if (consumedParentIds.has(pEdge.parentId)) continue;
    consumedParentIds.add(pEdge.parentId);
    const firstParent = recordById.get(pEdge.parentId);
    if (!firstParent) continue;

    // 查找另一位父母是否与 firstParent 存在配偶关系且同属相同关系类别
    const firstSpouses: readonly SpouseEdge[] = getSpouses(
      graphIndex,
      firstParent.id,
    );
    let pairedEdge: ParentEdge | undefined;
    let spouseRelEdge: SpouseEdge | undefined;

    for (const candidate of parentEdges) {
      if (consumedParentIds.has(candidate.parentId)) continue;
      const foundSpouse = firstSpouses.find(
        (sp) => sp.spouseId === candidate.parentId,
      );
      if (foundSpouse) {
        pairedEdge = candidate;
        spouseRelEdge = foundSpouse;
        consumedParentIds.add(candidate.parentId);
        break;
      }
    }

    const secondParent = pairedEdge
      ? recordById.get(pairedEdge.parentId)
      : undefined;

    // 男性父母排上方（或主父母排上方）
    let topParent = firstParent;
    let topEdge = pEdge;
    let bottomParent = secondParent;
    let bottomEdge = pairedEdge;
    if (
      secondParent &&
      firstParent.sex === 'female' &&
      secondParent.sex === 'male'
    ) {
      topParent = secondParent;
      topEdge = pairedEdge!;
      bottomParent = firstParent;
      bottomEdge = pEdge;
    }

    const topItem = toMemberDisplayItem(
      topParent,
      clanSurname,
      person.id,
      graphIndex,
      resolvedLookups,
      topEdge.roleLabel ? [topEdge.roleLabel] : [],
      projectId,
      toRelationMeta(topEdge.relation, 'parent'),
    );
    const bottomItem =
      bottomParent && bottomEdge
        ? toMemberDisplayItem(
            bottomParent,
            clanSurname,
            person.id,
            graphIndex,
            resolvedLookups,
            bottomEdge.roleLabel ? [bottomEdge.roleLabel] : [],
            projectId,
            toRelationMeta(bottomEdge.relation, 'parent'),
          )
        : undefined;

    // 兄弟姐妹：取该父母单元下的子女集合，按边 sortOrder 排序
    const siblingIds = new Set<string>();
    const siblingSortMap = new Map<string, number>();
    for (const ce of getChildren(graphIndex, topParent.id)) {
      if (recordById.has(ce.childId)) {
        siblingIds.add(ce.childId);
        if (!siblingSortMap.has(ce.childId) && ce.sortOrder !== null) {
          siblingSortMap.set(ce.childId, ce.sortOrder);
        }
      }
    }
    if (bottomParent) {
      for (const ce of getChildren(graphIndex, bottomParent.id)) {
        if (recordById.has(ce.childId)) {
          siblingIds.add(ce.childId);
          if (!siblingSortMap.has(ce.childId) && ce.sortOrder !== null) {
            siblingSortMap.set(ce.childId, ce.sortOrder);
          }
        }
      }
    }
    siblingIds.add(person.id);

    const siblingItems = [...siblingIds]
      .map((id) => recordById.get(id))
      .filter((p): p is PersonDto => Boolean(p))
      .sort(
        (a, b) =>
          (siblingSortMap.get(a.id) ?? 0) - (siblingSortMap.get(b.id) ?? 0),
      )
      .map((sib) =>
        toMemberDisplayItem(
          sib,
          clanSurname,
          person.id,
          graphIndex,
          resolvedLookups,
          [],
          projectId,
        ),
      );

    const lifecycleEvents = lifecycleEventsFromRelation(
      graphIndex,
      spouseRelEdge?.relation.id,
    );

    const unitLabel =
      topEdge.kind !== 'biological_parent'
        ? PARENT_KIND_UNIT_LABELS[topEdge.kind]
        : parentEdges.some((pe) => pe.kind !== 'biological_parent')
          ? '原生家庭'
          : undefined;

    parentUnits.push({
      key: `parents-${topParent.id}-${bottomParent?.id ?? 'single'}-${topEdge.kind}`,
      unitLabel,
      relationId: spouseRelEdge?.relation.id,
      topItem,
      bottomItem,
      lifecycleEvents,
      children: siblingItems,
    });
  }

  // 3. ADR-0087 四组表格投影（父母 → 兄妹 → 配偶 → 儿女）
  const parents: FamilyTableRow[] = [];
  const seenParentIds = new Set<string>();
  for (const pEdge of parentEdges) {
    if (seenParentIds.has(pEdge.parentId)) continue;
    const parentRecord = recordById.get(pEdge.parentId);
    if (!parentRecord) continue;
    seenParentIds.add(pEdge.parentId);
    const kind: ParentChildRelationKind = isParentChildRelationKind(pEdge.kind)
      ? pEdge.kind
      : 'biological_parent';
    const toRoleLabel = resolveParentChildRelationLabel(
      kind,
      pEdge.relation.toRoleLabel,
    );
    parents.push(
      toTableRow(
        parentRecord,
        clanSurname,
        graphIndex,
        toRoleLabel,
        projectId,
        { relationId: pEdge.relation.id, kind, toRoleLabel },
      ),
    );
  }

  const allSiblingIds = new Set<string>();
  const globalSiblingSortMap = new Map<string, number>();
  let focusSiblingSortOrder: number | null = null;
  for (const pEdge of parentEdges) {
    for (const ce of getChildren(graphIndex, pEdge.parentId)) {
      if (!recordById.has(ce.childId)) continue;
      if (ce.childId === person.id) {
        if (focusSiblingSortOrder === null && ce.sortOrder !== null) {
          focusSiblingSortOrder = ce.sortOrder;
        }
        continue;
      }
      allSiblingIds.add(ce.childId);
      if (!globalSiblingSortMap.has(ce.childId) && ce.sortOrder !== null) {
        globalSiblingSortMap.set(ce.childId, ce.sortOrder);
      }
    }
  }
  const siblings: FamilyTableRow[] = [...allSiblingIds]
    .map((id) => recordById.get(id))
    .filter((p): p is PersonDto => Boolean(p))
    .sort((a, b) => {
      const aOrder = globalSiblingSortMap.get(a.id);
      const bOrder = globalSiblingSortMap.get(b.id);
      if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      const aBirth = resolveBirthYearNumber(a);
      const bBirth = resolveBirthYearNumber(b);
      if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
        return aBirth - bBirth;
      }
      return 0;
    })
    .map((sib) =>
      toTableRow(
        sib,
        clanSurname,
        graphIndex,
        resolveSiblingRelationLabel(
          sib,
          person,
          globalSiblingSortMap.get(sib.id) ?? null,
          focusSiblingSortOrder,
        ),
        projectId,
      ),
    );

  const spouses: FamilyTableRow[] = [];
  const seenSpouseRowIds = new Set<string>();
  for (const spEdge of spouseEdges) {
    if (seenSpouseRowIds.has(spEdge.spouseId)) continue;
    const spRecord = recordById.get(spEdge.spouseId);
    if (!spRecord) continue;
    seenSpouseRowIds.add(spEdge.spouseId);
    const spouseInfo = resolveSpouseTableInfo(graphIndex, spEdge.relation.id);
    spouses.push(
      toTableRow(
        spRecord,
        clanSurname,
        graphIndex,
        spouseInfo.relationLabel,
        projectId,
        undefined,
        spouseInfo.marriageDate,
      ),
    );
  }

  const children: FamilyTableRow[] = [];
  for (const cEdge of uniqueChildEdges) {
    const childRecord = recordById.get(cEdge.childId);
    if (!childRecord) continue;
    const kind: ParentChildRelationKind = isParentChildRelationKind(cEdge.kind)
      ? cEdge.kind
      : 'biological_parent';
    const toRoleLabel = resolveParentChildRelationLabel(
      kind,
      cEdge.relation.toRoleLabel,
    );
    children.push(
      toTableRow(
        childRecord,
        clanSurname,
        graphIndex,
        toRoleLabel,
        projectId,
        { relationId: cEdge.relation.id, kind, toRoleLabel },
      ),
    );
  }

  const hasSpouseOrChildren = coupleUnits.length > 0;
  const hasParentsOrSiblings = parentUnits.length > 0;
  const memberIds = new Set<string>();
  for (const row of [...parents, ...siblings, ...spouses, ...children]) {
    memberIds.add(row.personId);
  }

  return {
    parents,
    siblings,
    spouses,
    children,
    coupleUnits,
    parentUnits,
    parentUnit: parentUnits[0] ?? null,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: memberIds.size > 0,
    totalMemberCount: memberIds.size,
  };
}

export function derivePersonFamilyModel(
  person: PersonDto,
  allPersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  lookups?: Pick<ReadModelTopologyLookups, 'getRankLabel'>,
  projectId?: string,
): PersonFamilyModel {
  const exists = allPersons.some((p) => p.id === person.id);
  const livePersons = exists
    ? allPersons.map((p) => (p.id === person.id ? person : p))
    : [...allPersons, person];

  return deriveFromGraphIndex(
    person,
    livePersons,
    clanSurname,
    graphIndex,
    lookups,
    projectId,
  );
}
