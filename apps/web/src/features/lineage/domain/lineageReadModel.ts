import type { PersonAttributeDto, PersonDto } from '../api';
import type { PersonAliasRecord, PersonEventType } from '../types';
import { extractGregorianYear } from '../utils/dateRange';
import {
  formatAliasItemDisplayName,
  formatPersonAliases,
  getPersonAliasItems,
} from '../utils/personAliases';
import { resolveAttributeDisplayLabel } from '../utils/personAttributes';
import {
  getPersonDateDisplay,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonPrimaryTitle,
  getPersonSiblingSortOrder,
  getPersonVitalEvent,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
} from '../utils/personDisplay';
import {
  buildPersonalEvents,
  getFactComparableDateKey,
  PERSONAL_TYPE_RANK,
  sortUnifiedFacts,
  type PersonalEventItem,
} from '../utils/personEvents';
import {
  createTopologyLookups,
  getChildren,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
} from './lineageGraphIndex';
import {
  derivePersonFamilyModel,
  type CoupleLifecycleEventSummary,
  type PersonFamilyModel,
} from './personFamilyModel';

export interface PersonDisplayView {
  displayName: string;
  relationshipSubtitle: string;
  aliasItems: PersonAliasRecord[];
  aliasesText: string;
}

export interface PersonSummaryOptions {
  rankOverride?: string;
  childrenNamesOverride?: string[];
}

export interface LineageReadModel {
  readonly graphIndex: LineageGraphIndex;
  readonly clanSurname: string;
  readonly personById: ReadonlyMap<string, PersonDto>;
  getPerson: (personId: string) => PersonDto | null;
  isAttachedSpouse: (personId: string) => boolean;
  getSpouseAnchorId: (personId: string) => string | null;
  getChildren: (parentId: string) => PersonDto[];
  getSpouses: (partnerId: string) => PersonDto[];
  getSpouseOrderIndex: (personId: string) => number;
  getDescendantExclusionSet: (personId: string) => Set<string>;
  getRankLabel: (personId: string) => string;
  getAliasesText: (personId: string) => string;
  getDisplay: (personId: string) => PersonDisplayView;
  getFamilyUnits: (personId: string) => PersonFamilyModel | null;
  getPersonalEvents: (personId: string) => PersonalEventItem[];
  getSummary: (personId: string, options?: PersonSummaryOptions) => string;
  getDetailSections: (
    personId: string,
    attributes?: readonly PersonAttributeDto[],
  ) => PersonDetailSections;
}

const VITAL_EVENT_TYPES = new Set<PersonEventType>([
  'birth',
  'death',
]);

export interface BasicInfoAliasItem {
  id: string;
  index: number;
  typeLabel: string;
  displayValue: string;
  raw: PersonAliasRecord;
}

export interface PersonDetailEventItem {
  id: string;
  kind: 'personal' | 'couple';
  eventType?: PersonEventType;
  yearText: string;
  sortDateKey: number;
  undatedRank: 0 | 1;
  typeRank: number;
  order?: number;
  title: string;
  subLabel?: string;
  dateText?: string;
  placeText?: string;
  detailText?: string;
  sourceText?: string;
  ageLabel?: string;
  personalEvent?: PersonalEventItem;
  coupleEvent?: {
    summary: CoupleLifecycleEventSummary;
    spouseDisplayName: string;
  };
}

export interface BasicInfoAttributeItem {
  id: string;
  label: string;
  value: string;
  raw: PersonAttributeDto;
}

export interface PersonDetailSections {
  aliases: BasicInfoAliasItem[];
  events: PersonDetailEventItem[];
  attributes: BasicInfoAttributeItem[];
  basicInfoCount: number;
  totalCount: number;
}

function dedupeYearOnlyDate(
  yearText: string,
  dateText?: string,
): string | undefined {
  if (!dateText) return undefined;
  if (
    yearText !== '—' &&
    (dateText === yearText || dateText === `${yearText}年`)
  ) {
    return undefined;
  }
  return dateText;
}

/**
 * 人物详情 [基本资料]（名号 + 属性）与 [事件]（非生卒葬个人与夫妻事件）数据投影（ADR-0091）：
 * 严格过滤已提升至 [重要资料] 的 birth / death / burial，避免重复展示。
 */
export function buildPersonDetailSections(params: {
  aliases: readonly PersonAliasRecord[];
  personalEvents: readonly PersonalEventItem[];
  familyModel: PersonFamilyModel | null;
  attributes: readonly PersonAttributeDto[];
  personBirthYear?: number | null;
  primaryBurialEventId?: string | null;
}): PersonDetailSections {
  const {
    aliases,
    personalEvents,
    familyModel,
    attributes,
    personBirthYear = null,
    primaryBurialEventId,
  } = params;

  const aliasItems: BasicInfoAliasItem[] = aliases.map((raw, index) => ({
    id: raw.id || `alias-${index}`,
    index,
    typeLabel: raw.type || '称谓',
    displayValue: formatAliasItemDisplayName(raw),
    raw,
  }));

  const rawEvents: PersonDetailEventItem[] = [];

  if (familyModel) {
    for (const spouse of familyModel.spouses) {
      const spouseName = spouse.displayName;
      const lifecycle = spouse.lifecycleEvents;
      const evList =
        lifecycle?.events && lifecycle.events.length > 0
          ? lifecycle.events
          : [lifecycle?.marriage, lifecycle?.divorce].filter(
              (ev): ev is CoupleLifecycleEventSummary => Boolean(ev),
            );

      for (const ev of evList) {
        if (VITAL_EVENT_TYPES.has(ev.type)) continue;
        const evYear = extractGregorianYear(ev.structuredDate);
        const evYearText = evYear !== null ? String(evYear) : '—';
        const age =
          personBirthYear !== null &&
          evYear !== null &&
          evYear - personBirthYear >= 0 &&
          evYear - personBirthYear <= 130
            ? `${evYear - personBirthYear}岁`
            : undefined;
        const evDateKey = getFactComparableDateKey(ev.structuredDate);
        rawEvents.push({
          id: `couple-${ev.id}`,
          kind: 'couple',
          eventType: ev.type,
          yearText: evYearText,
          sortDateKey: evDateKey ?? 902000000,
          undatedRank: evDateKey !== null ? 0 : 1,
          typeRank: PERSONAL_TYPE_RANK[ev.type] ?? 30,
          title: ev.label,
          subLabel: spouseName || undefined,
          dateText: dedupeYearOnlyDate(evYearText, ev.dateText || undefined),
          placeText: ev.placeText || undefined,
          detailText:
            [ev.cause?.trim(), ev.description?.trim()]
              .filter(Boolean)
              .join(' · ') || undefined,
          sourceText: ev.source?.trim() || undefined,
          ageLabel: age,
          coupleEvent: {
            summary: ev,
            spouseDisplayName: spouseName,
          },
        });
      }
    }
  }

  let skippedImplicitPrimaryBurial = false;
  for (const ev of personalEvents) {
    if (VITAL_EVENT_TYPES.has(ev.eventType)) continue;
    if (ev.eventType === 'burial') {
      if (primaryBurialEventId !== undefined) {
        if (
          primaryBurialEventId &&
          (ev.sourceId === primaryBurialEventId || ev.id === primaryBurialEventId)
        ) {
          continue;
        }
      } else if (!skippedImplicitPrimaryBurial) {
        skippedImplicitPrimaryBurial = true;
        continue;
      }
    }
    const evYear = extractGregorianYear(ev.structuredDate);
    const evYearText = evYear !== null ? String(evYear) : '—';
    const evDateKey = getFactComparableDateKey(ev.structuredDate);
    const cleanAge = ev.ageLabel?.replace(/^年龄\s*/, '').trim();
    rawEvents.push({
      id: ev.id,
      kind: 'personal',
      eventType: ev.eventType,
      yearText: evYearText,
      sortDateKey: evDateKey ?? 904000000 + ev.sortOrder,
      undatedRank: evDateKey !== null ? 0 : 1,
      typeRank: PERSONAL_TYPE_RANK[ev.eventType] ?? 50,
      order: ev.sortOrder,
      title: ev.title,
      subLabel:
        ev.eventType === 'other' ? undefined : (ev.subType ?? undefined),
      dateText: dedupeYearOnlyDate(evYearText, ev.dateText),
      placeText: ev.placeText,
      detailText: ev.detailText,
      sourceText: ev.source?.trim() || undefined,
      ageLabel: cleanAge ? `${cleanAge}岁` : undefined,
      personalEvent: ev,
    });
  }

  const sortedEvents = sortUnifiedFacts(rawEvents);

  const attributeItems: BasicInfoAttributeItem[] = attributes.map((raw) => ({
    id: raw.id,
    label: resolveAttributeDisplayLabel(raw.kind, raw.label),
    value: raw.valuePlain ?? '',
    raw,
  }));

  const basicInfoCount = aliasItems.length + attributeItems.length;
  return {
    aliases: aliasItems,
    events: sortedEvents,
    attributes: attributeItems,
    basicInfoCount,
    totalCount: basicInfoCount + sortedEvents.length,
  };
}

const EMPTY_DISPLAY: PersonDisplayView = {
  displayName: '',
  relationshipSubtitle: '',
  aliasItems: [],
  aliasesText: '',
};

/**
 * Deep in-process read model indexed once per (persons, graphIndex, clanSurname).
 * Concentrates topology-dependent display, rank, family, timeline, biography, and summary derivations.
 */
export function createLineageReadModel(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex,
  clanSurname = '',
  projectId?: string,
): LineageReadModel {
  const personById = new Map<string, PersonDto>(
    persons.map((person) => [person.id, person]),
  );
  const topologyLookups: ReadModelTopologyLookups = createTopologyLookups(
    persons,
    graphIndex,
  );
  const {
    getChildren: deriveChildren,
    getSpouses: deriveSpouses,
    getRankLabel,
  } = topologyLookups;

  const getPerson = (personId: string): PersonDto | null =>
    personById.get(personId) ?? null;

  const isAttachedSpouse = (personId: string): boolean =>
    Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId));

  const getSpouseAnchorId = (personId: string): string | null =>
    resolveAttachedSpouseAnchorId(graphIndex, personId);

  const getSpouseOrderIndex = (personId: string): number => {
    const person = personById.get(personId);
    if (!person) return 1;
    if (!isAttachedSpouse(personId)) {
      const sortOrder = getPersonSiblingSortOrder(personId, graphIndex);
      return sortOrder !== null ? sortOrder + 1 : 1;
    }
    const anchorId = getSpouseAnchorId(personId);
    if (!anchorId) return 1;
    const spouses = deriveSpouses(anchorId);
    const idx = spouses.findIndex((spouse) => spouse.id === personId);
    return idx >= 0 ? idx + 1 : 1;
  };

  const getDescendantExclusionSet = (personId: string): Set<string> => {
    const excluded = new Set<string>([personId]);
    const queue: string[] = [personId];
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const edge of getChildren(graphIndex, currentId)) {
        if (!excluded.has(edge.childId)) {
          excluded.add(edge.childId);
          queue.push(edge.childId);
        }
      }
    }
    return excluded;
  };

  const getAliasesText = (personId: string): string => {
    const person = personById.get(personId);
    return person ? formatPersonAliases(person) : '';
  };

  const getDisplay = (personId: string): PersonDisplayView => {
    const person = personById.get(personId);
    if (!person) return EMPTY_DISPLAY;
    return {
      displayName: resolvePersonDisplayName(person, clanSurname, graphIndex),
      relationshipSubtitle: resolvePersonRelationshipHeader(
        person,
        persons,
        graphIndex,
        topologyLookups,
      ),
      aliasItems: getPersonAliasItems(person),
      aliasesText: formatPersonAliases(person),
    };
  };

  const getFamilyUnits = (personId: string): PersonFamilyModel | null => {
    const person = personById.get(personId);
    if (!person) return null;
    return derivePersonFamilyModel(
      person,
      persons,
      clanSurname,
      graphIndex,
      projectId,
    );
  };

  const getPersonalEvents = (personId: string): PersonalEventItem[] => {
    const person = personById.get(personId);
    if (!person) return [];
    return buildPersonalEvents(person);
  };

  const getSummary = (
    personId: string,
    options?: PersonSummaryOptions,
  ): string => {
    const person = personById.get(personId);
    if (!person) return '谱系谱名录存录，待补传记。';
    const parts: string[] = [];
    const aliasText = formatPersonAliases(person);
    if (aliasText) parts.push(`别名 ${aliasText}`);
    const rank =
      options?.rankOverride !== undefined
        ? options.rankOverride
        : getRankLabel(personId);
    if (rank) parts.push(rank);
    const birthDisplay = getPersonDateDisplay(person, 'birth');
    if (birthDisplay) parts.push(`生于${birthDisplay}`);
    const primaryTitle = getPersonPrimaryTitle(person);
    if (primaryTitle) parts.push(primaryTitle);

    const spouses = deriveSpouses(personId);
    if (spouses.length > 0) {
      const spText = spouses
        .map((s) => {
          const rel = getRankLabel(s.id) || '配';
          const fullName =
            s.surname?.trim() && !s.displayName.startsWith(s.surname.trim())
              ? `${s.surname.trim()}${s.displayName}`
              : s.displayName;
          const origin = s.notes?.trim() ? `（${s.notes.trim()}）` : '';
          return `${rel}${fullName}${origin}`;
        })
        .join('；');
      parts.push(spText);
    }

    const deathDisplay = getPersonDateDisplay(person, 'death');
    if (deathDisplay) parts.push(`卒于${deathDisplay}`);
    const burialPlaceText = getPersonPlaceDisplay(person, 'burial').trim();
    if (burialPlaceText) parts.push(`葬${burialPlaceText}`);
    if (person.biography) parts.push(person.biography);

    const childrenNames =
      options?.childrenNamesOverride ??
      deriveChildren(personId)
        .map((c) => getPersonGivenName(c))
        .filter(Boolean);
    if (childrenNames.length > 0) {
      parts.push(`子：${childrenNames.join('、')}`);
    }
    return parts.filter(Boolean).join('。') || '谱系谱名录存录，待补传记。';
  };

  return {
    graphIndex,
    clanSurname,
    personById,
    getPerson,
    isAttachedSpouse,
    getSpouseAnchorId,
    getChildren: deriveChildren,
    getSpouses: deriveSpouses,
    getSpouseOrderIndex,
    getDescendantExclusionSet,
    getRankLabel,
    getAliasesText,
    getDisplay,
    getFamilyUnits,
    getPersonalEvents,
    getSummary,
    getDetailSections: (
      personId: string,
      attributes: readonly PersonAttributeDto[] = [],
    ): PersonDetailSections => {
      const person = personById.get(personId);
      if (!person) {
        return {
          aliases: [],
          events: [],
          attributes: [],
          basicInfoCount: 0,
          totalCount: 0,
        };
      }
      const birthEv = getPersonVitalEvent(person, 'birth');
      const personBirthYear =
        extractGregorianYear(birthEv?.structuredDate) ??
        (typeof person.birthYear === 'number' ? person.birthYear : null);
      const primaryBurialEventId = getPersonVitalEvent(person, 'burial')?.id ?? null;
      return buildPersonDetailSections({
        aliases: getPersonAliasItems(person),
        personalEvents: getPersonalEvents(personId),
        familyModel: getFamilyUnits(personId),
        attributes,
        personBirthYear,
        primaryBurialEventId,
      });
    },
  };
}
