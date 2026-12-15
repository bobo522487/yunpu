import type { PersonAttributeDto } from '../api';
import type {
  CoupleLifecycleEventSummary,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import type { PersonAliasRecord, PersonEventType } from '../types';
import { extractGregorianYear } from '../utils/dateRange';
import { formatAliasItemDisplayName } from '../utils/personAliases';
import { resolveAttributeDisplayLabel } from '../utils/personAttributes';
import {
  getFactComparableDateKey,
  PERSONAL_TYPE_RANK,
  sortUnifiedFacts,
  type PersonalEventItem,
} from '../utils/personEvents';

const VITAL_EVENT_TYPES = new Set<PersonEventType>([
  'birth',
  'death',
  'burial',
]);

export interface OtherInfoAliasItem {
  id: string;
  index: number;
  typeLabel: string;
  displayValue: string;
  raw: PersonAliasRecord;
}

export interface OtherInfoEventItem {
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
  ageLabel?: string;
  personalEvent?: PersonalEventItem;
  coupleEvent?: {
    summary: CoupleLifecycleEventSummary;
    spouseDisplayName: string;
  };
}

export interface OtherInfoAttributeItem {
  id: string;
  label: string;
  value: string;
  raw: PersonAttributeDto;
}

export interface OtherInfoGroups {
  aliases: OtherInfoAliasItem[];
  events: OtherInfoEventItem[];
  attributes: OtherInfoAttributeItem[];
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
 * 纯数据投影接缝（ADR-0089）：
 * 将人物的「名号」「非生卒葬事件（含夫妻事件与个人生平）」「属性」聚合为 [其他资料] 三组数据，
 * 严格过滤已提升至 [重要资料] 的 birth / death / burial，避免重复展示。
 */
export function buildOtherInfoGroups(params: {
  aliases: readonly PersonAliasRecord[];
  personalEvents: readonly PersonalEventItem[];
  familyModel: PersonFamilyModel | null;
  attributes: readonly PersonAttributeDto[];
  personBirthYear?: number | null;
}): OtherInfoGroups {
  const {
    aliases,
    personalEvents,
    familyModel,
    attributes,
    personBirthYear = null,
  } = params;

  const aliasItems: OtherInfoAliasItem[] = aliases.map((raw, index) => ({
    id: raw.id || `alias-${index}`,
    index,
    typeLabel: raw.type || '名号',
    displayValue: formatAliasItemDisplayName(raw),
    raw,
  }));

  const rawEvents: OtherInfoEventItem[] = [];

  // 1. 夫妻生命周期事件（订婚 / 结婚 / 离婚 / 婚姻无效）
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
          detailText: ev.description?.trim() || undefined,
          ageLabel: age,
          coupleEvent: {
            summary: ev,
            spouseDisplayName: spouseName,
          },
        });
      }
    }
  }

  // 2. 个人生平事件（严格过滤 birth / death / burial）
  for (const ev of personalEvents) {
    if (VITAL_EVENT_TYPES.has(ev.eventType)) continue;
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
      ageLabel: cleanAge ? `${cleanAge}岁` : undefined,
      personalEvent: ev,
    });
  }

  const sortedEvents = sortUnifiedFacts(rawEvents);

  const attributeItems: OtherInfoAttributeItem[] = attributes.map((raw) => ({
    id: raw.id,
    label: resolveAttributeDisplayLabel(raw.kind, raw.label),
    value: raw.valuePlain ?? '',
    raw,
  }));

  return {
    aliases: aliasItems,
    events: sortedEvents,
    attributes: attributeItems,
    totalCount:
      aliasItems.length + sortedEvents.length + attributeItems.length,
  };
}
