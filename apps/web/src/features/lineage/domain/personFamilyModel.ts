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
  fromPersonId: string;
  toPersonId: string;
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
      relationMeta: {
        relationId: spEdge.relation.id,
        kind: spEdge.relation.kind,
        role: 'spouse',
        isPrimary: spEdge.relation.isPrimary,
        sortOrder: spEdge.relation.sortOrder,
        note: spEdge.relation.note ?? null,
        fromPersonId: spEdge.relation.fromPersonId,
        toPersonId: spEdge.relation.toPersonId,
      },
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
          {
            relationId: cEdge.relation.id,
            kind: cEdge.relation.kind,
            role: 'child',
            isPrimary: cEdge.relation.isPrimary,
            sortOrder: cEdge.relation.sortOrder,
            note: cEdge.relation.note ?? null,
            fromPersonId: cEdge.relation.fromPersonId,
            toPersonId: cEdge.relation.toPersonId,
          },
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
        {
          relationId: cEdge.relation.id,
          kind: cEdge.relation.kind,
          role: 'child',
          isPrimary: cEdge.relation.isPrimary,
          sortOrder: cEdge.relation.sortOrder,
          note: cEdge.relation.note ?? null,
          fromPersonId: cEdge.relation.fromPersonId,
          toPersonId: cEdge.relation.toPersonId,
        },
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
      {
        relationId: topEdge.relation.id,
        kind: topEdge.relation.kind,
        role: 'parent',
        isPrimary: topEdge.relation.isPrimary,
        sortOrder: topEdge.relation.sortOrder,
        note: topEdge.relation.note ?? null,
        fromPersonId: topEdge.relation.fromPersonId,
        toPersonId: topEdge.relation.toPersonId,
      },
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
            {
              relationId: bottomEdge.relation.id,
              kind: bottomEdge.relation.kind,
              role: 'parent',
              isPrimary: bottomEdge.relation.isPrimary,
              sortOrder: bottomEdge.relation.sortOrder,
              note: bottomEdge.relation.note ?? null,
              fromPersonId: bottomEdge.relation.fromPersonId,
              toPersonId: bottomEdge.relation.toPersonId,
            },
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

  const hasSpouseOrChildren = coupleUnits.length > 0;
  const hasParentsOrSiblings = parentUnits.length > 0;
  const memberIds = new Set<string>();
  for (const unit of [...coupleUnits, ...parentUnits]) {
    if (!unit.topItem.isFocus) memberIds.add(unit.topItem.personId);
    if (unit.bottomItem && !unit.bottomItem.isFocus) {
      memberIds.add(unit.bottomItem.personId);
    }
    for (const child of unit.children) {
      if (!child.isFocus) memberIds.add(child.personId);
    }
  }

  return {
    coupleUnits,
    parentUnits,
    parentUnit: parentUnits[0] ?? null,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: hasSpouseOrChildren || hasParentsOrSiblings,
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
