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
  applyCoupleMarriageEvent,
  applyUnifiedEventToPerson,
  removeUnifiedEventFromPerson,
  type EventEditContext,
  type UnifiedEventSubmitPayload,
} from './personEventMutations';

export const EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PersonEventType;
  label: string;
}> = [
  { value: 'birth', label: '出生' },
  { value: 'education', label: '求学' },
  { value: 'career', label: '任职' },
  { value: 'marriage', label: '婚姻' },
  { value: 'divorce', label: '离婚' },
  { value: 'residence', label: '迁居' },
  { value: 'death', label: '卒葬' },
  { value: 'burial', label: '葬事' },
  { value: 'other', label: '其他' },
];

export const EVENT_TYPE_LABELS: Record<PersonEventType, string> = {
  birth: '出生',
  education: '求学',
  career: '任职',
  marriage: '婚姻',
  divorce: '离婚',
  residence: '迁居',
  death: '卒葬',
  burial: '葬事',
  other: '其他',
};

export type TimelineSectionTarget = 'vital' | 'other' | 'family' | 'biography';

export type TimelineSourceKind =
  | 'birth'
  | 'death'
  | 'burial'
  | 'marriage_node'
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
}

export function buildPersonTimelineEvents(
  person: PersonRecord,
  allPersons: PersonRecord[],
  clanSurname: string = '',
  graphIndex: LineageGraphIndex
): PersonTimelineEvent[] {
  const personById = new Map(allPersons.map((item) => [item.id, item]));
  const events: PersonTimelineEvent[] = [];
  const birthYear = extractGregorianYear(person.birth?.structuredDate);

  const computeAgeAt = (year: number | null): string | undefined => {
    if (birthYear === null || year === null) return undefined;
    const age = year - birthYear;
    if (age < 0 || age > 130) return undefined;
    return `年龄 ${age}`;
  };

  // 1. Birth
  const birthDateText = getPersonDateDisplay(person, 'birth').trim();
  const birthPlaceText = getPersonPlaceDisplay(person, 'birth').trim();
  if (birthDateText || birthPlaceText || person.birth?.summary?.trim()) {
    events.push({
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
    });
  }

  // 2. Marriage / divorce events are derived from spouse relations and real relation events.
  const customEvents = person.events || [];
  const consumedMarriageEventIds = new Set<string>();

  getSpouses(graphIndex, person.id).forEach((spEdge, idx) => {
    const sp = personById.get(spEdge.spouseId);
    if (!sp) return;
    const name = resolvePersonDisplayName(sp, clanSurname, graphIndex);
    const relEvents = graphIndex.eventsByRelation.get(spEdge.relation.id) ?? [];
    const marriageEv = relEvents.find((e) => e.type === 'marriage');
    if (marriageEv) consumedMarriageEventIds.add(marriageEv.id);
    const mStructuredDate =
      (marriageEv?.structuredDate as GenealogyDate | null) ?? null;
    const mStructuredPlace =
      (marriageEv?.structuredPlace as GenealogyPlace | null) ?? null;
    const mDateText = mStructuredDate
      ? formatGenealogyDate(mStructuredDate).trim()
      : '';
    const mPlaceText = mStructuredPlace
      ? formatGenealogyPlace(mStructuredPlace).trim()
      : '';
    const mYear = extractGregorianYear(mStructuredDate);

    events.push({
      id: `tl-marriage-${spEdge.relation.id}`,
      eventType: 'marriage',
      sourceKind: 'marriage_node',
      sourceId: marriageEv?.id || spEdge.relation.id,
      relationId: marriageEv?.relationId ?? spEdge.relation.id,
      targetPersonId: person.id,
      sortYear:
        mYear ?? (birthYear !== null ? birthYear + 25 + idx : 90200 + idx),
      sortOrder: 40 + idx,
      yearLabel:
        mYear !== null
          ? String(mYear)
          : extractYearDisplay(mStructuredDate) || '婚姻',
      ageLabel: computeAgeAt(mYear),
      title: '婚姻',
      dateText: mDateText || undefined,
      structuredDate: mStructuredDate,
      placeText: mPlaceText || undefined,
      structuredPlace: mStructuredPlace,
      detailText: marriageEv?.description?.trim() || undefined,
      description: marriageEv?.description?.trim() || undefined,
      relatedPerson: {
        personId: sp.id,
        displayName: name,
        avatarUrl: sp.avatarUrl,
        gender: sp.gender,
      },
      editTargetSection: 'family',
      jumpPersonId: sp.id,
    });

    const divorceEv = relEvents.find((e) => e.type === 'divorce');
    if (divorceEv) {
      consumedMarriageEventIds.add(divorceEv.id);
      const dStructuredDate =
        (divorceEv.structuredDate as GenealogyDate | null) ?? null;
      const dStructuredPlace =
        (divorceEv.structuredPlace as GenealogyPlace | null) ?? null;
      const dDateText = dStructuredDate
        ? formatGenealogyDate(dStructuredDate).trim()
        : '';
      const dPlaceText = dStructuredPlace
        ? formatGenealogyPlace(dStructuredPlace).trim()
        : '';
      const dYear = extractGregorianYear(dStructuredDate);
      events.push({
        id: `tl-divorce-${spEdge.relation.id}`,
        eventType: 'divorce',
        sourceKind: 'custom_event',
        sourceId: divorceEv.id,
        relationId: divorceEv.relationId ?? spEdge.relation.id,
        targetPersonId: person.id,
        sortYear: dYear ?? (mYear !== null ? mYear + 1 : 90250 + idx),
        sortOrder: 45 + idx,
        yearLabel:
          dYear !== null
            ? String(dYear)
            : extractYearDisplay(dStructuredDate) || '离婚',
        ageLabel: computeAgeAt(dYear),
        title: '离婚',
        dateText: dDateText || undefined,
        structuredDate: dStructuredDate,
        placeText: dPlaceText || undefined,
        structuredPlace: dStructuredPlace,
        detailText: divorceEv.description?.trim() || undefined,
        description: divorceEv.description?.trim() || undefined,
        relatedPerson: {
          personId: sp.id,
          displayName: name,
          avatarUrl: sp.avatarUrl,
          gender: sp.gender,
        },
        editTargetSection: 'family',
        jumpPersonId: sp.id,
      });
    }
  });

  // 3. Children Births
  const derivedChildren = getChildren(graphIndex, person.id)
    .map((ce) => personById.get(ce.childId))
    .filter((child): child is PersonRecord => Boolean(child));

  derivedChildren.forEach((child, idx) => {
    const cDateText = getPersonDateDisplay(child, 'birth').trim();
    const cPlaceText = getPersonPlaceDisplay(child, 'birth').trim();
    const cYear = extractGregorianYear(child.birth?.structuredDate);
    events.push({
      id: `tl-child-${child.id}`,
      eventType: 'birth',
      sourceKind: 'child_birth',
      sourceId: child.id,
      targetPersonId: child.id,
      sortYear:
        cYear ?? (birthYear !== null ? birthYear + 27 + idx : 90300 + idx),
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
    });
  });

  // 4. Unified Life Events (from person.events[])
  const FALLBACK_OFFSET_BY_TYPE: Record<PersonEventType, number> = {
    birth: -99990,
    education: 18,
    career: 24,
    marriage: 25,
    divorce: 28,
    residence: 30,
    death: 99050,
    burial: 99060,
    other: 35,
  };

  customEvents.forEach((ev, idx) => {
    if (consumedMarriageEventIds.has(ev.id)) return;
    const evType = normalizeEventType(ev.type);
    const evDateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate).trim()
      : '';
    const evPlaceText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const evYear = extractGregorianYear(ev.structuredDate);
    const title = EVENT_TYPE_LABELS[evType] || '其他';
    const desc = ev.description?.trim() || undefined;

    const fallbackSortYear =
      evType === 'birth'
        ? -99990
        : evType === 'death'
          ? 99050
          : birthYear !== null
            ? birthYear + FALLBACK_OFFSET_BY_TYPE[evType] + idx * 0.01
            : 90400 + idx;

    events.push({
      id: `tl-ev-${ev.id}`,
      eventType: evType,
      sourceKind: 'custom_event',
      sourceId: ev.id,
      relationId: ev.relationId ?? undefined,
      targetPersonId: person.id,
      sortYear: evYear ?? fallbackSortYear,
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
    });
  });

  // 5. Death & Burial (when deceased)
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
      events.push({
        id: `tl-death-${person.id}`,
        eventType: 'death',
        sourceKind: 'death',
        targetPersonId: person.id,
        sortYear: deathYear ?? 99000,
        sortOrder: 80,
        yearLabel:
          deathYear !== null
            ? String(deathYear)
            : extractYearDisplay(person.death?.structuredDate) || '卒葬',
        ageLabel:
          typeof deathAgeVal === 'number' && deathAgeVal >= 0
            ? `享寿 ${deathAgeVal}`
            : undefined,
        title: '卒葬',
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
      });
    }

    const burialDateText = getPersonDateDisplay(person, 'burial').trim();
    const burialPlaceText = getPersonPlaceDisplay(person, 'burial').trim();
    const burialYear = extractGregorianYear(person.death?.structuredBurialDate);

    if (burialDateText || burialPlaceText) {
      events.push({
        id: `tl-burial-${person.id}`,
        eventType: 'death',
        sourceKind: 'burial',
        targetPersonId: person.id,
        sortYear: burialYear ?? (deathYear !== null ? deathYear : 99100),
        sortOrder: 90,
        yearLabel:
          burialYear !== null
            ? String(burialYear)
            : extractYearDisplay(person.death?.structuredBurialDate) || '卒葬',
        ageLabel: computeAgeAt(burialYear),
        title: '卒葬（安葬）',
        dateText: burialDateText || undefined,
        structuredDate: person.death?.structuredBurialDate ?? null,
        placeText: burialPlaceText || undefined,
        structuredPlace: person.death?.structuredBurialPlace ?? null,
        editTargetSection: 'vital',
      });
    }
  }

  return events.sort((a, b) => {
    if (a.sortYear !== b.sortYear) return a.sortYear - b.sortYear;
    return a.sortOrder - b.sortOrder;
  });
}
