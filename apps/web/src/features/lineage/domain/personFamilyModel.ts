import {
  isParentChildRelationKind,
  PARENT_CHILD_RELATION_LABELS,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveParentChildRelationLabel,
  resolveSiblingRankMap,
  resolveSpouseRowInfo,
  type CorePersonEvent,
  type ParentChildRelationKind,
} from '@yunpu/genealogy-core';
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
} from './lineageGraphIndex';

export {
  PARENT_CHILD_RELATION_LABELS,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveParentChildRelationLabel,
  type ParentChildRelationKind,
};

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

export interface FamilyTableRow {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: PersonGender;
  genderLabel: string;
  /** 表格「关系」列文案：父母/儿女为 13 项传统谱系词，兄妹为排行（长子/次子/长女…），配偶为「结婚」/「离婚」 */
  relationLabel: string;
  /** 仅父母与儿女行携带，用于悬停行内编辑关系类型 */
  editableRelation?: {
    relationId: string;
    kind: ParentChildRelationKind;
    toRoleLabel: string;
  };
  /** 仅配偶行携带：显式配偶关系 ID，供事件弹窗与夫妻时间线使用 */
  relationId?: string;
  /** 仅配偶行携带：按时间顺序排列的婚离事件摘要 */
  lifecycleEvents?: CoupleLifecycleEvents;
  /** 父母/兄妹/儿女为生卒年份与年龄，配偶为婚离年份（YYYY / YYYY - YYYY），未知则为空字符串 */
  lifespan: string;
}

export interface PersonFamilyModel {
  /** ADR-0087 四组表格数据（顺序固定为：父母 → 兄妹 → 配偶 → 儿女） */
  parents: FamilyTableRow[];
  siblings: FamilyTableRow[];
  spouses: FamilyTableRow[];
  children: FamilyTableRow[];
  hasAnyFamily: boolean;
  /** 去重后的非本人家庭成员总数，供折叠态摘要展示 */
  totalMemberCount: number;
}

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
  const deathYear = !p.isLiving
    ? formatLifespanYear(deathEv?.structuredDate) ||
      (typeof p.deathYear === 'number' ? String(p.deathYear) : '')
    : '';

  let base: string;
  if (birth && deathYear) {
    base = `${birth} - ${deathYear}`;
  } else if (birth) {
    base = p.isLiving ? birth : `${birth} - 歿`;
  } else if (deathYear) {
    base = `卒 ${deathYear}`;
  } else {
    base = p.isLiving ? '在世' : '已故';
  }

  const age = calculateAgeDisplay(p);
  return age !== null ? `${base} | ${age}` : base;
}

/**
 * 家庭表格「生卒」列紧凑年份文案（含年龄）：仅在至少具备生年或卒年时展示，未知则留空。
 */
export function formatFamilyTableLifespan(
  p: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthEv = getPersonVitalEvent(p, 'birth');
  const deathEv = getPersonVitalEvent(p, 'death');
  const birth =
    formatLifespanYear(birthEv?.structuredDate) ||
    (typeof p.birthYear === 'number' ? String(p.birthYear) : '');
  const deathYear = !p.isLiving
    ? formatLifespanYear(deathEv?.structuredDate) ||
      (typeof p.deathYear === 'number' ? String(p.deathYear) : '')
    : '';

  let base: string;
  if (birth && deathYear) {
    base = `${birth} - ${deathYear}`;
  } else if (birth) {
    base = p.isLiving ? birth : `${birth} - 歿`;
  } else if (deathYear) {
    base = `卒 ${deathYear}`;
  } else {
    return '';
  }

  const age = calculateAgeDisplay(p);
  return age !== null ? `${base} | ${age}` : base;
}

function resolveBirthYearNumber(
  p: Pick<PersonDto, 'birthYear' | 'events'>,
): number | null {
  const birthEv = getPersonVitalEvent(p, 'birth');
  const fromEvent = extractGregorianYear(birthEv?.structuredDate ?? null);
  if (fromEvent !== null) return fromEvent;
  return typeof p.birthYear === 'number' ? p.birthYear : null;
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

function toTableRow(
  p: PersonDto,
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  relationLabel: string,
  projectId?: string,
  options?: {
    editableRelation?: FamilyTableRow['editableRelation'];
    relationId?: string;
    lifecycleEvents?: CoupleLifecycleEvents;
    lifespanOverride?: string;
  },
): FamilyTableRow {
  const isSpouseNode = Boolean(resolveAttachedSpouseAnchorId(graphIndex, p.id));
  const gender = getPersonGender(p);
  const editableRelation = options?.editableRelation;
  return {
    key: editableRelation
      ? `${p.id}-${editableRelation.relationId}`
      : options?.relationId
        ? `${p.id}-${options.relationId}`
        : p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname, isSpouseNode),
    avatarUrl: getPersonAvatarUrl(projectId, p),
    gender,
    genderLabel: formatGenderSrLabel(gender),
    relationLabel,
    ...(editableRelation ? { editableRelation } : {}),
    ...(options?.relationId ? { relationId: options.relationId } : {}),
    ...(options?.lifecycleEvents
      ? { lifecycleEvents: options.lifecycleEvents }
      : {}),
    lifespan:
      options?.lifespanOverride !== undefined
        ? options.lifespanOverride
        : formatFamilyTableLifespan(p),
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
  projectId?: string,
): PersonFamilyModel {
  const recordById = new Map(livePersons.map((p) => [p.id, p]));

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

  const parentEdges = sortBySortOrder(getParents(graphIndex, person.id)).filter(
    (pe) => recordById.has(pe.parentId),
  );
  // 主线父母优先排前（biological_parent / isPrimary）
  parentEdges.sort((a, b) => {
    const aScore = (a.isPrimary ? 0 : 2) + (a.kind === 'biological_parent' ? 0 : 1);
    const bScore = (b.isPrimary ? 0 : 2) + (b.kind === 'biological_parent' ? 0 : 1);
    return aScore - bScore;
  });

  // 1. 父母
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
      toTableRow(parentRecord, clanSurname, graphIndex, toRoleLabel, projectId, {
        editableRelation: {
          relationId: pEdge.relation.id,
          kind,
          toRoleLabel,
        },
      }),
    );
  }

  // 2. 兄妹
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
  const allSiblingGroupIds = new Set<string>(allSiblingIds);
  if (allSiblingIds.size > 0) {
    allSiblingGroupIds.add(person.id);
  }
  const orderedSiblingGroup = [...allSiblingGroupIds]
    .map((id) => (id === person.id ? person : recordById.get(id)))
    .filter((p): p is PersonDto => Boolean(p))
    .sort((a, b) => {
      const aOrder =
        a.id === person.id
          ? (focusSiblingSortOrder ?? undefined)
          : globalSiblingSortMap.get(a.id);
      const bOrder =
        b.id === person.id
          ? (focusSiblingSortOrder ?? undefined)
          : globalSiblingSortMap.get(b.id);
      if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      const aBirth = resolveBirthYearNumber(a);
      const bBirth = resolveBirthYearNumber(b);
      if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
        return aBirth - bBirth;
      }
      return 0;
    });
  const siblingRankMap = resolveSiblingRankMap(orderedSiblingGroup);
  const siblings: FamilyTableRow[] = orderedSiblingGroup
    .filter((sib) => sib.id !== person.id)
    .map((sib) =>
      toTableRow(
        sib,
        clanSurname,
        graphIndex,
        siblingRankMap.get(sib.id) ?? '',
        projectId,
      ),
    );

  // 3. 配偶
  const spouses: FamilyTableRow[] = [];
  const seenSpouseRowIds = new Set<string>();
  const formatWebYear = (date: unknown): string =>
    date ? formatLifespanYear(date as GenealogyDate) : '';
  for (const spEdge of spouseEdges) {
    if (seenSpouseRowIds.has(spEdge.spouseId)) continue;
    const spRecord = recordById.get(spEdge.spouseId);
    if (!spRecord) continue;
    seenSpouseRowIds.add(spEdge.spouseId);
    const relEvents = (graphIndex.eventsByRelation.get(spEdge.relation.id) ??
      []) as unknown as CorePersonEvent[];
    const spouseInfo = resolveSpouseRowInfo(
      spEdge.relation.id,
      relEvents,
      formatWebYear,
    );
    const lifecycleEvents = lifecycleEventsFromRelation(
      graphIndex,
      spEdge.relation.id,
    );
    spouses.push(
      toTableRow(
        spRecord,
        clanSurname,
        graphIndex,
        spouseInfo.relationLabel,
        projectId,
        {
          relationId: spEdge.relation.id,
          lifecycleEvents,
          lifespanOverride: spouseInfo.marriageDate,
        },
      ),
    );
  }

  // 4. 儿女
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
      toTableRow(childRecord, clanSurname, graphIndex, toRoleLabel, projectId, {
        editableRelation: {
          relationId: cEdge.relation.id,
          kind,
          toRoleLabel,
        },
      }),
    );
  }

  const memberIds = new Set<string>();
  for (const row of [...parents, ...siblings, ...spouses, ...children]) {
    memberIds.add(row.personId);
  }

  return {
    parents,
    siblings,
    spouses,
    children,
    hasAnyFamily: memberIds.size > 0,
    totalMemberCount: memberIds.size,
  };
}

export function derivePersonFamilyModel(
  person: PersonDto,
  allPersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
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
    projectId,
  );
}
