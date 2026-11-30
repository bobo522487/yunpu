import type { ApiRelationKind } from '@yunpu/shared';
import { formatGenealogyDate } from '../../date-input';
import type { GenealogyDate } from '../../date-input/date.types';
import { formatGenealogyPlace } from '../../place-input';
import type { GenealogyPlace } from '../../place-input/place.types';
import type { PersonRecord } from '../types';
import { extractYearLabel } from '../utils/dateRange';
import { formatGivenName } from '../utils/nameUtils';
import {
  computeAutoRankLabel,
  getDerivedChildren,
  getDerivedSpouses,
  getExtraRelationBadge,
} from '../utils/personHelpers';
import {
  type CoupleLifecycleEventSummary,
  type CoupleLifecycleEvents,
  findCoupleLifecycleEvents,
} from '../utils/personMarriageEvents';
import {
  getChildren,
  getParents,
  getSpouses,
  type IndexPersonEvent,
  type LineageGraphIndex,
  type ParentEdge,
  type SpouseEdge,
} from './lineageGraphIndex';

export interface FamilyMemberDisplayItem {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: 'male' | 'female' | 'unknown';
  genderLabel: string;
  lifespan: string;
  badges: string[];
  isFocus: boolean;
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
  const label = extractYearLabel(structuredDate).trim();
  if (!label) return '';
  return /^-?\d+$/.test(label) ? `${label}年` : label;
}

function formatLifespan(p: PersonRecord): string {
  const birth = formatLifespanYear(p.birth?.structuredDate);
  const death =
    p.status === 'living'
      ? '存'
      : formatLifespanYear(p.death?.structuredDate) || '歿';

  if (birth) return `${birth}–${death}`;
  if (death !== '存' && death !== '歿') return `–${death}`;
  return death;
}

function formatGenderSrLabel(gender: 'male' | 'female' | 'unknown'): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '性别不详';
}

function formatFullDisplayName(p: PersonRecord, clanSurname: string): string {
  const isSpouse = Boolean(p.spouseOfId);
  const effectiveSurname = isSpouse
    ? p.surname?.trim() || ''
    : p.surname?.trim() || clanSurname;
  const baseName = isSpouse
    ? [
        effectiveSurname && !p.name.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        p.name,
      ].join('') || '配偶'
    : formatGivenName(p.name, effectiveSurname);
  return [baseName, p.nameSuffix?.trim() || ''].join('') || '未命名';
}

function toMemberDisplayItem(
  p: PersonRecord,
  livePersons: PersonRecord[],
  clanSurname: string,
  focusPersonId: string,
  extraBadges: string[] = []
): FamilyMemberDisplayItem {
  const rankLabel = p.spouseOfId
    ? ''
    : !p.fatherId && p.relationTitle?.trim()
      ? p.relationTitle.trim()
      : computeAutoRankLabel(p, livePersons);
  const extraRel = getExtraRelationBadge(p);
  const badgeSet = new Set<string>();
  for (const b of [rankLabel, extraRel, ...extraBadges]) {
    if (b) badgeSet.add(b);
  }

  return {
    key: p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname),
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    genderLabel: formatGenderSrLabel(p.gender),
    lifespan: formatLifespan(p),
    badges: [...badgeSet],
    isFocus: p.id === focusPersonId,
  };
}

function buildRelationLifecycleSummary(
  type: 'marriage' | 'divorce',
  ev: IndexPersonEvent | undefined
): CoupleLifecycleEventSummary | undefined {
  if (!ev) return undefined;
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
    type,
    label: type === 'marriage' ? '结婚' : '离婚',
    dateText,
    placeText,
    description,
    summaryText: parts.join(' · '),
  };
}

function lifecycleEventsFromRelation(
  graphIndex: LineageGraphIndex,
  relationId: string | undefined
): CoupleLifecycleEvents {
  if (!relationId) return {};
  const relEvents = graphIndex.eventsByRelation.get(relationId) ?? [];
  if (relEvents.length === 0) return {};
  const marriageEv = relEvents.find((e) => e.type === 'marriage');
  const divorceEv = relEvents.find((e) => e.type === 'divorce');
  const marriage = buildRelationLifecycleSummary('marriage', marriageEv);
  const divorce = buildRelationLifecycleSummary('divorce', divorceEv);
  return {
    ...(marriage ? { marriage } : {}),
    ...(divorce ? { divorce } : {}),
  };
}

function sortBySortOrder<T extends { sortOrder: number | null }>(
  items: readonly T[]
): T[] {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

function deriveFromGraphIndex(
  person: PersonRecord,
  livePersons: PersonRecord[],
  clanSurname: string,
  graphIndex: LineageGraphIndex
): PersonFamilyModel {
  const recordById = new Map(livePersons.map((p) => [p.id, p]));
  const focusItem = toMemberDisplayItem(
    person,
    livePersons,
    clanSurname,
    person.id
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

  for (const spEdge of spouseEdges) {
    const spRecord = recordById.get(spEdge.spouseId);
    if (!spRecord) continue;

    const unitChildren: FamilyMemberDisplayItem[] = [];
    for (const cEdge of uniqueChildEdges) {
      const childParents = getParents(graphIndex, cEdge.childId);
      const sharesSpouse = childParents.some(
        (pe) => pe.parentId === spEdge.spouseId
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
          livePersons,
          clanSurname,
          person.id,
          relBadge ? [relBadge] : []
        )
      );
    }

    const lifecycleEvents = lifecycleEventsFromRelation(
      graphIndex,
      spEdge.relation.id
    );

    coupleUnits.push({
      key: `couple-${spEdge.relation.id}`,
      relationId: spEdge.relation.id,
      topItem: focusItem,
      bottomItem: toMemberDisplayItem(
        spRecord,
        livePersons,
        clanSurname,
        person.id,
        spEdge.roleLabel ? [spEdge.roleLabel] : []
      ),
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
        livePersons,
        clanSurname,
        person.id,
        relBadge ? [relBadge] : []
      )
    );
  }

  if (unassignedChildren.length > 0) {
    coupleUnits.push({
      key:
        spouseEdges.length > 0
          ? 'couple-unassigned-children'
          : 'couple-primary-only',
      unitLabel: spouseEdges.length > 0 ? '未关联另一方父母的子女' : undefined,
      topItem: focusItem,
      lifecycleEvents: {},
      children: unassignedChildren,
    });
  }

  // 2. 父母与兄弟姐妹（支持过继双父多卡片、配偶原生父母自然展示）
  const parentEdges = sortBySortOrder(getParents(graphIndex, person.id)).filter(
    (pe) => recordById.has(pe.parentId)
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
      firstParent.id
    );
    let pairedEdge: ParentEdge | undefined;
    let spouseRelEdge: SpouseEdge | undefined;

    for (const candidate of parentEdges) {
      if (consumedParentIds.has(candidate.parentId)) continue;
      const foundSpouse = firstSpouses.find(
        (sp) => sp.spouseId === candidate.parentId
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
      firstParent.gender === 'female' &&
      secondParent.gender === 'male'
    ) {
      topParent = secondParent;
      topEdge = pairedEdge!;
      bottomParent = firstParent;
      bottomEdge = pEdge;
    }

    const topItem = toMemberDisplayItem(
      topParent,
      livePersons,
      clanSurname,
      person.id,
      topEdge.roleLabel ? [topEdge.roleLabel] : []
    );
    const bottomItem = bottomParent
      ? toMemberDisplayItem(
          bottomParent,
          livePersons,
          clanSurname,
          person.id,
          bottomEdge?.roleLabel ? [bottomEdge.roleLabel] : []
        )
      : undefined;

    // 兄弟姐妹：取该父母单元下的子女集合
    const siblingIds = new Set<string>();
    for (const ce of getChildren(graphIndex, topParent.id)) {
      if (recordById.has(ce.childId)) siblingIds.add(ce.childId);
    }
    if (bottomParent) {
      for (const ce of getChildren(graphIndex, bottomParent.id)) {
        if (recordById.has(ce.childId)) siblingIds.add(ce.childId);
      }
    }
    siblingIds.add(person.id);

    const siblingItems = [...siblingIds]
      .map((id) => recordById.get(id))
      .filter((p): p is PersonRecord => Boolean(p))
      .sort((a, b) => (a.siblingOrder ?? 0) - (b.siblingOrder ?? 0))
      .map((sib) =>
        toMemberDisplayItem(sib, livePersons, clanSurname, person.id)
      );

    const lifecycleEvents = lifecycleEventsFromRelation(
      graphIndex,
      spouseRelEdge?.relation.id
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

  return {
    coupleUnits,
    parentUnits,
    parentUnit: parentUnits[0] ?? null,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: hasSpouseOrChildren || hasParentsOrSiblings,
  };
}

export function derivePersonFamilyModel(
  person: PersonRecord,
  allPersons: PersonRecord[],
  clanSurname: string = '',
  graphIndex?: LineageGraphIndex
): PersonFamilyModel {
  const exists = allPersons.some((p) => p.id === person.id);
  const livePersons = exists
    ? allPersons.map((p) => (p.id === person.id ? person : p))
    : [...allPersons, person];

  if (graphIndex && graphIndex.personById.has(person.id)) {
    return deriveFromGraphIndex(person, livePersons, clanSurname, graphIndex);
  }

  // Legacy fallback when graphIndex is not yet supplied (removed in P2-T4 / #33)
  const primaryId = person.spouseOfId || person.id;
  const primaryPerson =
    livePersons.find((p) => p.id === primaryId) || person;

  const spouseRecords = getDerivedSpouses(livePersons, primaryPerson.id);
  const ownChildrenRecords = getDerivedChildren(livePersons, primaryPerson.id);

  const primaryItem = toMemberDisplayItem(
    primaryPerson,
    livePersons,
    clanSurname,
    person.id
  );

  let coupleUnits: FamilyUnitModel[] = [];
  if (spouseRecords.length > 0) {
    const buckets: PersonRecord[][] = spouseRecords.map(() => []);
    ownChildrenRecords.forEach((child) => {
      let matchedIndex = -1;
      if (child.motherId) {
        matchedIndex = spouseRecords.findIndex((sp) => sp.id === child.motherId);
      }
      if (matchedIndex === -1) {
        matchedIndex = 0;
      }
      buckets[matchedIndex].push(child);
    });

    coupleUnits = spouseRecords.map((sp, idx) => ({
      key: `couple-${sp.id}`,
      topItem: primaryItem,
      bottomItem: toMemberDisplayItem(sp, livePersons, clanSurname, person.id),
      lifecycleEvents: findCoupleLifecycleEvents(
        primaryPerson,
        sp,
        spouseRecords.length,
        clanSurname
      ),
      children: buckets[idx].map((child) =>
        toMemberDisplayItem(child, livePersons, clanSurname, person.id)
      ),
    }));
  } else if (ownChildrenRecords.length > 0) {
    coupleUnits = [
      {
        key: 'couple-primary-only',
        topItem: primaryItem,
        lifecycleEvents: {},
        children: ownChildrenRecords.map((child) =>
          toMemberDisplayItem(child, livePersons, clanSurname, person.id)
        ),
      },
    ];
  }

  const fatherRecord = person.fatherId
    ? livePersons.find((p) => p.id === person.fatherId) || null
    : null;
  const parentSpouses = fatherRecord
    ? getDerivedSpouses(livePersons, fatherRecord.id)
    : [];
  const matchedMotherRecord = person.motherId
    ? parentSpouses.find((m) => m.id === person.motherId) ||
      livePersons.find((m) => m.id === person.motherId) ||
      null
    : parentSpouses[0] || null;

  const fatherItem = fatherRecord
    ? toMemberDisplayItem(fatherRecord, livePersons, clanSurname, person.id)
    : null;
  const motherItem = matchedMotherRecord
    ? toMemberDisplayItem(
        matchedMotherRecord,
        livePersons,
        clanSurname,
        person.id
      )
    : null;

  const siblingRecords = fatherRecord
    ? getDerivedChildren(livePersons, fatherRecord.id)
    : matchedMotherRecord
      ? livePersons.filter(
          (p) => !p.spouseOfId && p.motherId === matchedMotherRecord.id
        )
      : [];

  const siblingItems = siblingRecords.map((sib) =>
    toMemberDisplayItem(sib, livePersons, clanSurname, person.id)
  );

  const parentLifecycleEvents: CoupleLifecycleEvents =
    fatherRecord &&
    matchedMotherRecord &&
    matchedMotherRecord.spouseOfId === fatherRecord.id
      ? findCoupleLifecycleEvents(
          fatherRecord,
          matchedMotherRecord,
          Math.max(1, parentSpouses.length),
          clanSurname
        )
      : {};

  const topParent = fatherItem || motherItem;
  const bottomParent = fatherItem && motherItem ? motherItem : undefined;

  const parentUnit: FamilyUnitModel | null = topParent
    ? {
        key: `parents-${topParent.personId}-${bottomParent?.personId ?? 'single'}`,
        topItem: topParent,
        bottomItem: bottomParent,
        lifecycleEvents: parentLifecycleEvents,
        children: siblingItems,
      }
    : null;

  const parentUnits = parentUnit ? [parentUnit] : [];
  const hasSpouseOrChildren = coupleUnits.length > 0;
  const hasParentsOrSiblings = parentUnits.length > 0;

  return {
    coupleUnits,
    parentUnits,
    parentUnit,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: hasSpouseOrChildren || hasParentsOrSiblings,
  };
}
