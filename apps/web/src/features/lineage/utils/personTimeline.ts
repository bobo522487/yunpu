import { formatGenealogyDate, getPersonDateDisplay } from '../../date-input';
import type { GenealogyDate } from '../../date-input/date.types';
import { formatGenealogyPlace, getPersonPlaceDisplay } from '../../place-input';
import type { GenealogyPlace } from '../../place-input/place.types';
import {
  getChildren,
  getSpouses,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonEventType, PersonRecord } from '../types';
import {
  extractGregorianYear,
  extractYearDisplay,
  extractYearLabel,
} from './dateRange';
import { resolvePersonDisplayName } from './personDisplay';
import { normalizeEventType } from './personNormalization';

export { extractGregorianYear, extractYearDisplay, extractYearLabel };
export {
  buildImmediateFamilyGroups,
  calculateAgeDisplay,
  formatHeaderBirthLine,
  formatPersonGregorianLifespan,
  formatPersonYearsSummary,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
  resolveRomanizedDisplayName,
  type FamilyMemberRow,
  type ImmediateFamilyGroups,
} from './personDisplay';
export {
  applyUnifiedEventToPerson,
  removeUnifiedEventFromPerson,
  type EventEditContext,
  type UnifiedEventSubmitPayload,
} from './personEventMutations';

/** 个人事件「+ 新增」弹窗仅允许新增可重复个人事件（ADR-0038） */
export const PERSONAL_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PersonEventType;
  label: string;
}> = [
  { value: 'education', label: '教育' },
  { value: 'career', label: '职业' },
  { value: 'residence', label: '迁居' },
  { value: 'other', label: '其他' },
];

/** 家庭单元配偶行婚离弹窗仅允许结婚 / 离婚（ADR-0035） */
export const COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'marriage' | 'divorce';
  label: string;
}> = [
  { value: 'marriage', label: '结婚' },
  { value: 'divorce', label: '离婚' },
];

export const EVENT_TYPE_LABELS: Record<PersonEventType, string> = {
  birth: '出生',
  education: '教育',
  career: '职业',
  marriage: '结婚',
  divorce: '离婚',
  residence: '迁居',
  death: '去世',
  burial: '葬事',
  other: '其他',
};

export type TimelineSectionTarget = 'vital' | 'other' | 'family' | 'biography';

export type TimelineSourceKind =
  | 'birth'
  | 'death'
  | 'burial'
  | 'couple_event'
  | 'child_birth'
  | 'custom_event';

export interface TimelineRelatedPerson {
  personId?: string;
  displayName: string;
  avatarUrl?: string;
  gender: 'male' | 'female' | 'unknown';
}

export interface PersonTimelineEvent {
  id: string;
  eventType: PersonEventType;
  sourceKind: TimelineSourceKind;
  sourceId?: string;
  targetPersonId: string;
  sortYear: number;
  sortOrder: number;
  yearLabel: string;
  ageLabel?: string;
  title: string;
  dateText?: string;
  structuredDate?: GenealogyDate | null;
  placeText?: string;
  structuredPlace?: GenealogyPlace | null;
  detailText?: string;
  description?: string;
  relatedPerson?: TimelineRelatedPerson;
  editTargetSection: TimelineSectionTarget;
  jumpPersonId?: string;
  relationId?: string;
  /** 衍生事件（如子女出生）在当前人物时间线上只读展示，点击跳转原属人物 */
  isReadOnly?: boolean;
}

type SortableTimelineEntry = {
  event: PersonTimelineEvent;
  /** 0 = 出生置顶, 1 = 中间事件, 2 = 去世, 3 = 葬事置底 */
  anchorRank: 0 | 1 | 2 | 3;
  /** 中间事件中：0 = 有可解析公历年, 1 = 无公历年 */
  undatedRank: 0 | 1;
  year: number;
  typeRank: number;
  order: number;
  seq: number;
};

const MIDDLE_TYPE_RANK: Record<PersonEventType, number> = {
  birth: 0,
  education: 10,
  career: 20,
  marriage: 30,
  divorce: 35,
  residence: 40,
  other: 50,
  death: 80,
  burial: 90,
};

const SINGLETON_VITAL_TYPES = new Set<PersonEventType>([
  'birth',
  'death',
  'burial',
]);

export function buildPersonTimelineEvents(
  person: PersonRecord,
  allPersons: PersonRecord[],
  clanSurname: string = '',
  graphIndex: LineageGraphIndex
): PersonTimelineEvent[] {
  const personById = new Map(allPersons.map((item) => [item.id, item]));
  const entries: SortableTimelineEntry[] = [];
  const birthYear = extractGregorianYear(person.birth?.structuredDate);

  const computeAgeAt = (year: number | null): string | undefined => {
    if (birthYear === null || year === null) return undefined;
    const age = year - birthYear;
    if (age < 0 || age > 130) return undefined;
    return `年龄 ${age}`;
  };

  let seqCounter = 0;

  // 1. 出生（锚点置顶）
  const birthDateText = getPersonDateDisplay(person, 'birth').trim();
  const birthPlaceText = getPersonPlaceDisplay(person, 'birth').trim();
  if (birthDateText || birthPlaceText || person.birth?.summary?.trim()) {
    entries.push({
      anchorRank: 0,
      undatedRank: birthYear !== null ? 0 : 1,
      year: birthYear ?? -99999,
      typeRank: 0,
      order: 0,
      seq: seqCounter++,
      event: {
        id: `tl-birth-${person.id}`,
        eventType: 'birth',
        sourceKind: 'birth',
        targetPersonId: person.id,
        sortYear: birthYear ?? -99999,
        sortOrder: 10,
        yearLabel:
          birthYear !== null
            ? String(birthYear)
            : extractYearDisplay(person.birth?.structuredDate) || '出生',
        title: '出生',
        dateText: birthDateText || undefined,
        structuredDate: person.birth?.structuredDate ?? null,
        placeText: birthPlaceText || undefined,
        structuredPlace: person.birth?.structuredPlace ?? null,
        detailText: person.birth?.summary?.trim() || undefined,
        description: person.birth?.summary?.trim() || undefined,
        editTargetSection: 'vital',
      },
    });
  }

  // 2. 夫妻事件（每对配偶的所有结婚 / 离婚权威记录，无记录时不生成空壳）
  const customEvents = person.events || [];
  const consumedRelationEventIds = new Set<string>();

  getSpouses(graphIndex, person.id).forEach((spEdge) => {
    const sp = personById.get(spEdge.spouseId);
    if (!sp) return;
    const name = resolvePersonDisplayName(sp, clanSurname, graphIndex);
    const relEvents = graphIndex.eventsByRelation.get(spEdge.relation.id) ?? [];

    relEvents.forEach((ev, evIdx) => {
      if (ev.type !== 'marriage' && ev.type !== 'divorce') return;
      consumedRelationEventIds.add(ev.id);
      const evType = ev.type;
      const structuredDate = (ev.structuredDate as GenealogyDate | null) ?? null;
      const structuredPlace =
        (ev.structuredPlace as GenealogyPlace | null) ?? null;
      const dateText = structuredDate
        ? formatGenealogyDate(structuredDate).trim()
        : '';
      const placeText = structuredPlace
        ? formatGenealogyPlace(structuredPlace).trim()
        : '';
      const year = extractGregorianYear(structuredDate);
      const label = EVENT_TYPE_LABELS[evType];

      entries.push({
        anchorRank: 1,
        undatedRank: year !== null ? 0 : 1,
        year: year ?? 90200 + evIdx,
        typeRank: MIDDLE_TYPE_RANK[evType],
        order: ev.sortOrder ?? evIdx,
        seq: seqCounter++,
        event: {
          id: `tl-couple-${ev.id}`,
          eventType: evType,
          sourceKind: 'couple_event',
          sourceId: ev.id,
          relationId: ev.relationId ?? spEdge.relation.id,
          targetPersonId: person.id,
          sortYear: year ?? 90200 + evIdx,
          sortOrder: 40 + evIdx,
          yearLabel:
            year !== null
              ? String(year)
              : extractYearDisplay(structuredDate) || label,
          ageLabel: computeAgeAt(year),
          title: label,
          dateText: dateText || undefined,
          structuredDate,
          placeText: placeText || undefined,
          structuredPlace,
          detailText: ev.description?.trim() || undefined,
          description: ev.description?.trim() || undefined,
          relatedPerson: {
            personId: sp.id,
            displayName: name,
            avatarUrl: sp.avatarUrl,
            gender: sp.gender,
          },
          editTargetSection: 'family',
          jumpPersonId: sp.id,
        },
      });
    });
  });

  // 3. 子女出生（衍生事件，只读展示 + 点击跳转子女详情）
  const derivedChildren = getChildren(graphIndex, person.id)
    .map((ce) => personById.get(ce.childId))
    .filter((child): child is PersonRecord => Boolean(child));

  derivedChildren.forEach((child, idx) => {
    const cDateText = getPersonDateDisplay(child, 'birth').trim();
    const cPlaceText = getPersonPlaceDisplay(child, 'birth').trim();
    const cYear = extractGregorianYear(child.birth?.structuredDate);
    entries.push({
      anchorRank: 1,
      undatedRank: cYear !== null ? 0 : 1,
      year: cYear ?? 90300 + idx,
      typeRank: 32,
      order: idx,
      seq: seqCounter++,
      event: {
        id: `tl-child-${child.id}`,
        eventType: 'birth',
        sourceKind: 'child_birth',
        sourceId: child.id,
        targetPersonId: child.id,
        sortYear: cYear ?? 90300 + idx,
        sortOrder: 50 + idx,
        yearLabel:
          cYear !== null
            ? String(cYear)
            : extractYearDisplay(child.birth?.structuredDate) || '子嗣',
        ageLabel: computeAgeAt(cYear),
        title: child.gender === 'female' ? '女儿出生' : '儿子出生',
        dateText: cDateText || undefined,
        structuredDate: child.birth?.structuredDate ?? null,
        placeText: cPlaceText || undefined,
        structuredPlace: child.birth?.structuredPlace ?? null,
        detailText: child.birth?.summary?.trim() || undefined,
        description: child.birth?.summary?.trim() || undefined,
        relatedPerson: {
          personId: child.id,
          displayName: resolvePersonDisplayName(child, clanSurname, graphIndex),
          avatarUrl: child.avatarUrl,
          gender: child.gender,
        },
        editTargetSection: 'family',
        jumpPersonId: child.id,
        isReadOnly: true,
      },
    });
  });

  // 4. 个人事件（教育 / 职业 / 迁居 / 其他）
  customEvents.forEach((ev, idx) => {
    if (consumedRelationEventIds.has(ev.id)) return;
    if (ev.relationId) return;
    const evType = normalizeEventType(ev.type);
    if (SINGLETON_VITAL_TYPES.has(evType)) return;

    const evDateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate).trim()
      : '';
    const evPlaceText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const evYear = extractGregorianYear(ev.structuredDate);
    const title = EVENT_TYPE_LABELS[evType] || '其他';
    const desc = ev.description?.trim() || undefined;

    entries.push({
      anchorRank: 1,
      undatedRank: evYear !== null ? 0 : 1,
      year: evYear ?? 90400 + idx,
      typeRank: MIDDLE_TYPE_RANK[evType],
      order: ev.sortOrder ?? idx,
      seq: seqCounter++,
      event: {
        id: `tl-ev-${ev.id}`,
        eventType: evType,
        sourceKind: 'custom_event',
        sourceId: ev.id,
        targetPersonId: person.id,
        sortYear: evYear ?? 90400 + idx,
        sortOrder: 60 + idx,
        yearLabel:
          evYear !== null
            ? String(evYear)
            : extractYearDisplay(ev.structuredDate) || title,
        ageLabel: computeAgeAt(evYear),
        title,
        dateText: evDateText || undefined,
        structuredDate: ev.structuredDate ?? null,
        placeText: evPlaceText || undefined,
        structuredPlace: ev.structuredPlace ?? null,
        detailText: desc,
        description: desc,
        editTargetSection: 'other',
      },
    });
  });

  // 5. 去世与葬事（已故时展示，去世次底、葬事置底）
  if (person.status === 'deceased') {
    const deathDateText = getPersonDateDisplay(person, 'death').trim();
    const deathPlaceText = getPersonPlaceDisplay(person, 'death').trim();
    const deathCauseText = person.death?.cause?.trim() || '';
    const deathYear = extractGregorianYear(person.death?.structuredDate);
    const deathAgeVal =
      person.death?.manualAge ??
      (deathYear !== null && birthYear !== null ? deathYear - birthYear : null);

    if (
      deathDateText ||
      deathPlaceText ||
      deathCauseText ||
      person.death?.summary?.trim()
    ) {
      entries.push({
        anchorRank: 2,
        undatedRank: deathYear !== null ? 0 : 1,
        year: deathYear ?? 99000,
        typeRank: 80,
        order: 0,
        seq: seqCounter++,
        event: {
          id: `tl-death-${person.id}`,
          eventType: 'death',
          sourceKind: 'death',
          targetPersonId: person.id,
          sortYear: deathYear ?? 99000,
          sortOrder: 80,
          yearLabel:
            deathYear !== null
              ? String(deathYear)
              : extractYearDisplay(person.death?.structuredDate) || '去世',
          ageLabel:
            typeof deathAgeVal === 'number' && deathAgeVal >= 0
              ? `享寿 ${deathAgeVal}`
              : undefined,
          title: '去世',
          dateText: deathDateText || undefined,
          structuredDate: person.death?.structuredDate ?? null,
          placeText: deathPlaceText || undefined,
          structuredPlace: person.death?.structuredPlace ?? null,
          detailText:
            [
              deathCauseText ? `死因：${deathCauseText}` : '',
              person.death?.summary?.trim() || '',
            ]
              .filter(Boolean)
              .join(' · ') || undefined,
          description: person.death?.summary?.trim() || undefined,
          editTargetSection: 'vital',
        },
      });
    }

    const burialDateText = getPersonDateDisplay(person, 'burial').trim();
    const burialPlaceText = getPersonPlaceDisplay(person, 'burial').trim();
    const burialYear = extractGregorianYear(person.death?.structuredBurialDate);

    if (burialDateText || burialPlaceText) {
      entries.push({
        anchorRank: 3,
        undatedRank: burialYear !== null ? 0 : 1,
        year: burialYear ?? (deathYear !== null ? deathYear : 99100),
        typeRank: 90,
        order: 0,
        seq: seqCounter++,
        event: {
          id: `tl-burial-${person.id}`,
          eventType: 'burial',
          sourceKind: 'burial',
          targetPersonId: person.id,
          sortYear: burialYear ?? (deathYear !== null ? deathYear : 99100),
          sortOrder: 90,
          yearLabel:
            burialYear !== null
              ? String(burialYear)
              : extractYearDisplay(person.death?.structuredBurialDate) || '葬事',
          ageLabel: computeAgeAt(burialYear),
          title: '葬事',
          dateText: burialDateText || undefined,
          structuredDate: person.death?.structuredBurialDate ?? null,
          placeText: burialPlaceText || undefined,
          structuredPlace: person.death?.structuredBurialPlace ?? null,
          editTargetSection: 'vital',
        },
      });
    }
  }

  return entries
    .sort((a, b) => {
      if (a.anchorRank !== b.anchorRank) return a.anchorRank - b.anchorRank;
      if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
      if (a.undatedRank === 0 && a.year !== b.year) return a.year - b.year;
      if (a.undatedRank === 0 && a.typeRank !== b.typeRank) {
        return a.typeRank - b.typeRank;
      }
      if (a.order !== b.order) return a.order - b.order;
      return a.seq - b.seq;
    })
    .map((entry) => entry.event);
}

const PERSONAL_REPEATABLE_TYPES = new Set<PersonEventType>([
  'education',
  'career',
  'residence',
  'other',
]);

/**
 * 构建人物详情抽屉「个人事件」列表（ADR-0038）：
 * 仅包含可重复的个人事件（教育 / 职业 / 迁居 / 其他），
 * 按「有公历年升序（同年按类型序与 sortOrder）→ 无公历年置后（按 sortOrder 与创建序）」确定性排序。
 */
export function buildPersonalEvents(person: PersonRecord): PersonTimelineEvent[] {
  const customEvents = person.events || [];
  const birthYear = extractGregorianYear(person.birth?.structuredDate);
  const entries: SortableTimelineEntry[] = [];

  customEvents.forEach((ev, idx) => {
    if (ev.relationId) return;
    const evType = normalizeEventType(ev.type);
    if (!PERSONAL_REPEATABLE_TYPES.has(evType)) return;

    const evDateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate).trim()
      : '';
    const evPlaceText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const evYear = extractGregorianYear(ev.structuredDate);
    const title = EVENT_TYPE_LABELS[evType] || '其他';
    const desc = ev.description?.trim() || undefined;
    const age =
      birthYear !== null && evYear !== null && evYear - birthYear >= 0 && evYear - birthYear <= 130
        ? `年龄 ${evYear - birthYear}`
        : undefined;

    entries.push({
      anchorRank: 1,
      undatedRank: evYear !== null ? 0 : 1,
      year: evYear ?? 90400 + idx,
      typeRank: MIDDLE_TYPE_RANK[evType],
      order: ev.sortOrder ?? idx,
      seq: idx,
      event: {
        id: `pe-${ev.id}`,
        eventType: evType,
        sourceKind: 'custom_event',
        sourceId: ev.id,
        targetPersonId: person.id,
        sortYear: evYear ?? 90400 + idx,
        sortOrder: ev.sortOrder ?? idx,
        yearLabel:
          evYear !== null
            ? String(evYear)
            : extractYearDisplay(ev.structuredDate) || title,
        ageLabel: age,
        title,
        dateText: evDateText || undefined,
        structuredDate: ev.structuredDate ?? null,
        placeText: evPlaceText || undefined,
        structuredPlace: ev.structuredPlace ?? null,
        detailText: desc,
        description: desc,
        editTargetSection: 'other',
      },
    });
  });

  entries.sort((a, b) => {
    if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
    if (a.undatedRank === 0 && a.year !== b.year) return a.year - b.year;
    if (a.undatedRank === 0 && a.typeRank !== b.typeRank) return a.typeRank - b.typeRank;
    if (a.order !== b.order) return a.order - b.order;
    return a.seq - b.seq;
  });

  return entries.map((item) => item.event);
}
