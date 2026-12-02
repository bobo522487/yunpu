import { createEntityId } from '../../../lib/id';
import { formatGenealogyDate } from '../../date-input';
import type { GenealogyDate } from '../../date-input/date.types';
import { formatGenealogyPlace } from '../../place-input';
import type { GenealogyPlace } from '../../place-input/place.types';
import type { PersonEventType, PersonLifeEvent, PersonRecord, VisibilityLevel } from '../types';
import { extractGregorianYear, extractYearDisplay } from './dateRange';
import { normalizeEventType, normalizePersonForSave } from './personNormalization';

/** 个人事件「+ 新增」弹窗可选类型（ADR-0038） */
export const PERSONAL_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PersonEventType;
  label: string;
}> = [
  { value: 'education', label: '教育' },
  { value: 'career', label: '职业' },
  { value: 'residence', label: '迁居' },
  { value: 'other', label: '其他' },
];

/** 个人事件「进阶生平」分组可选类型（ADR-0042 / GEDCOM 7.0） */
export const ADVANCED_PERSONAL_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PersonEventType;
  label: string;
}> = [
  { value: 'graduation', label: '毕业' },
  { value: 'retirement', label: '退休' },
  { value: 'adoption', label: '过继/收养' },
  { value: 'emigration', label: '迁出' },
  { value: 'immigration', label: '迁入' },
  { value: 'census', label: '户籍普查' },
  { value: 'will', label: '遗嘱' },
  { value: 'cremation', label: '火葬' },
];

/** 家庭单元配偶行婚离弹窗可选类型（ADR-0035） */
export const COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'marriage' | 'divorce';
  label: string;
}> = [
  { value: 'marriage', label: '结婚' },
  { value: 'divorce', label: '离婚' },
];

/** 夫妻事件「进阶」分组可选类型（ADR-0042 / GEDCOM 7.0） */
export const ADVANCED_COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'engagement' | 'annulment';
  label: string;
}> = [
  { value: 'engagement', label: '订婚' },
  { value: 'annulment', label: '婚姻无效' },
];

export const EVENT_TYPE_LABELS: Record<PersonEventType, string> = {
  birth: '出生',
  death: '去世',
  burial: '葬事',
  cremation: '火葬',
  adoption: '过继/收养',
  education: '教育',
  graduation: '毕业',
  career: '职业',
  retirement: '退休',
  residence: '迁居',
  emigration: '迁出',
  immigration: '迁入',
  census: '户籍普查',
  will: '遗嘱',
  engagement: '订婚',
  marriage: '结婚',
  divorce: '离婚',
  annulment: '婚姻无效',
  other: '其他',
};

export type EventModalScope = 'personal' | 'couple';
export type EventSourceKind = 'custom_event' | 'couple_event';

export interface UnifiedEventSubmitPayload {
  type: PersonEventType;
  subType?: string | null;
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  description: string;
  metadata?: Record<string, unknown> | null;
  visibility?: VisibilityLevel;
  relationId?: string | null;
}

export interface EventEditContext {
  mode: 'create' | 'edit';
  scope?: EventModalScope;
  sourceKind?: EventSourceKind;
  sourceId?: string;
  targetPersonId: string;
  spouseDisplayName?: string;
  initialEvent: UnifiedEventSubmitPayload;
  canDelete?: boolean;
}

export interface PersonalEventItem {
  id: string;
  eventType: PersonEventType;
  sourceId: string;
  targetPersonId: string;
  sortOrder: number;
  yearLabel: string;
  ageLabel?: string;
  title: string;
  dateText?: string;
  structuredDate: GenealogyDate | null;
  placeText?: string;
  structuredPlace: GenealogyPlace | null;
  subType?: string | null;
  visibility?: VisibilityLevel;
  metadata?: Record<string, unknown> | null;
  detailText?: string;
  description?: string;
}

const PERSONAL_REPEATABLE_TYPES = new Set<PersonEventType>([
  'education',
  'graduation',
  'career',
  'retirement',
  'residence',
  'emigration',
  'immigration',
  'adoption',
  'census',
  'will',
  'cremation',
  'other',
]);

const PERSONAL_TYPE_RANK: Record<PersonEventType, number> = {
  birth: 0,
  adoption: 5,
  education: 10,
  graduation: 15,
  career: 20,
  engagement: 25,
  marriage: 30,
  divorce: 35,
  annulment: 38,
  residence: 40,
  emigration: 42,
  immigration: 44,
  census: 46,
  retirement: 48,
  will: 49,
  other: 50,
  death: 80,
  burial: 90,
  cremation: 95,
};

function computeAgeLabel(
  birthYear: number | null,
  eventYear: number | null
): string | undefined {
  if (birthYear === null || eventYear === null) return undefined;
  const age = eventYear - birthYear;
  if (age < 0 || age > 130) return undefined;
  return `年龄 ${age}`;
}

/**
 * 构建人物详情抽屉「个人事件」列表（ADR-0038）：
 * 仅包含可重复的个人事件（教育 / 职业 / 迁居 / 其他），
 * 按「有公历年升序（同年按类型序与 sortOrder）→ 无公历年置后（按 sortOrder 与创建序）」确定性排序。
 */
export function buildPersonalEvents(person: PersonRecord): PersonalEventItem[] {
  const customEvents = person.events || [];
  const birthYear = extractGregorianYear(person.birth?.structuredDate);

  const entries: Array<{
    item: PersonalEventItem;
    undatedRank: 0 | 1;
    year: number;
    typeRank: number;
    order: number;
    seq: number;
  }> = [];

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

    entries.push({
      undatedRank: evYear !== null ? 0 : 1,
      year: evYear ?? 90400 + idx,
      typeRank: PERSONAL_TYPE_RANK[evType],
      order: ev.sortOrder ?? idx,
      seq: idx,
      item: {
        id: `pe-${ev.id}`,
        eventType: evType,
        sourceId: ev.id,
        targetPersonId: person.id,
        sortOrder: ev.sortOrder ?? idx,
        yearLabel:
          evYear !== null
            ? String(evYear)
            : extractYearDisplay(ev.structuredDate) || title,
        ageLabel: computeAgeLabel(birthYear, evYear),
        title,
        dateText: evDateText || undefined,
        structuredDate: ev.structuredDate ?? null,
        placeText: evPlaceText || undefined,
        structuredPlace: ev.structuredPlace ?? null,
        subType: ev.subType ?? null,
        visibility: ev.visibility,
        metadata: ev.metadata ?? null,
        detailText: desc,
        description: desc,
      },
    });
  });

  entries.sort((a, b) => {
    if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
    if (a.undatedRank === 0 && a.year !== b.year) return a.year - b.year;
    if (a.undatedRank === 0 && a.typeRank !== b.typeRank) {
      return a.typeRank - b.typeRank;
    }
    if (a.order !== b.order) return a.order - b.order;
    return a.seq - b.seq;
  });

  return entries.map((entry) => entry.item);
}

/**
 * 新增或编辑个人事件 / 夫妻婚离事件（单份权威记录；夫妻事件携带 relationId）。
 */
export function upsertPersonEvent(
  targetPerson: PersonRecord,
  allPersons: PersonRecord[],
  payload: UnifiedEventSubmitPayload,
  context: EventEditContext
): Partial<PersonRecord> {
  const desc = payload.description.trim();
  const normalizedType = normalizeEventType(payload.type);
  const existingEvents: PersonLifeEvent[] = [...(targetPerson.events || [])];
  const eventId =
    context.mode === 'edit' && context.sourceId
      ? context.sourceId
      : createEntityId('ev');
  const resolvedRelationId =
    payload.relationId ?? context.initialEvent.relationId ?? undefined;

  const nextLifeEvent: PersonLifeEvent = {
    id: eventId,
    type: normalizedType,
    ...(payload.subType?.trim() ? { subType: payload.subType.trim() } : {}),
    structuredDate: payload.structuredDate ?? undefined,
    structuredPlace: payload.structuredPlace ?? undefined,
    description: desc || undefined,
    ...(payload.metadata && Object.keys(payload.metadata).length > 0
      ? { metadata: payload.metadata }
      : {}),
    ...(payload.visibility ? { visibility: payload.visibility } : {}),
    ...(resolvedRelationId ? { relationId: resolvedRelationId } : {}),
  };

  const idx = existingEvents.findIndex((e) => e.id === eventId);
  const nextEvents =
    idx >= 0
      ? existingEvents.map((e, i) => (i === idx ? nextLifeEvent : e))
      : [...existingEvents, nextLifeEvent];

  const normalized = normalizePersonForSave(
    {
      ...targetPerson,
      events: nextEvents,
    },
    allPersons
  );
  return {
    ...normalized,
    events: nextEvents,
  };
}

/**
 * 删除个人事件或夫妻婚离事件。
 */
export function removePersonEvent(
  targetPerson: PersonRecord,
  allPersons: PersonRecord[],
  context: EventEditContext
): Partial<PersonRecord> | null {
  if (
    (context.sourceKind === 'custom_event' ||
      context.sourceKind === 'couple_event') &&
    context.sourceId
  ) {
    const nextEvents = (targetPerson.events || []).filter(
      (e) => e.id !== context.sourceId
    );
    const normalized = normalizePersonForSave(
      {
        ...targetPerson,
        events: nextEvents,
      },
      allPersons
    );
    return {
      ...normalized,
      events: nextEvents,
    };
  }

  return null;
}
