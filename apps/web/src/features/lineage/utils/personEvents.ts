import {
  buildCoreEventTypeGroups,
  COUPLE_EVENT_TYPE_SET,
  DECEASED_ONLY_EVENT_TYPES,
  EVENT_TYPE_LABELS as CORE_EVENT_TYPE_LABELS,
  findDuplicateSingletonEventRecord,
  SINGLETON_LIFECYCLE_EVENT_TYPES,
  validatePersonEventWrite as coreValidatePersonEventWrite,
  VITAL_EVENT_TYPES,
  getEventFieldVisibility as coreGetEventFieldVisibility,
  getEventLifecycleBand as coreGetEventLifecycleBand,
  PERSONAL_TYPE_RANK as CORE_PERSONAL_TYPE_RANK,
  resolveEventPlaceText as coreResolveEventPlaceText,
  resolveEventTitle,
} from '@yunpu/genealogy-core';
import {
  type GenealogyDateInput,
  type PersonEventType,
  type UpdatePersonAggregateInput,
  type VisibilityLevel,
} from '@yunpu/shared';
import { formatGenealogyDate, type GenealogyDate } from '../../date-input';
import { formatGenealogyPlace, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import {
  extractGregorianYear,
  extractYearDisplay,
  getComparableDateRange,
} from './dateRange';
import {
  getPersonVitalEvent,
  nonEmptyOrNull,
  nonEmptyOrUndefined,
  normalizeEventType,
} from './personDisplay';

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export interface EventTypeOption {
  value: PersonEventType;
  label: string;
  disabled?: boolean;
}

export interface EventTypeGroup {
  label: string;
  options: ReadonlyArray<EventTypeOption>;
}

/** 生命周期事件（含生卒，其中出生/去世统一在「重要资料」维护，事件选择器仅列出安葬/火葬/收养） */
export const LIFE_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'birth', label: '出生' },
  { value: 'death', label: '去世' },
  { value: 'burial', label: '安葬' },
  { value: 'reburial', label: '迁葬' },
  { value: 'cremation', label: '火葬' },
  { value: 'adoption', label: '收养' },
];

/** 家庭事件分组（夫妻共享事件） */
export const FAMILY_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'engagement' | 'marriage' | 'divorce';
  label: string;
}> = [
  { value: 'engagement', label: '订婚' },
  { value: 'marriage', label: '结婚' },
  { value: 'divorce', label: '离婚' },
];

/** 兼容导出：教育事件词表 */
export const EDUCATION_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'education', label: '教育' },
  { value: 'graduation', label: '毕业' },
  { value: 'degree', label: '学位' },
];

/** 兼容导出：职业事件词表 */
export const CAREER_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'career', label: '职业' },
  { value: 'military_service', label: '兵役' },
  { value: 'retirement', label: '退休' },
];

/** 兼容导出：居住事件词表 */
export const RESIDENCE_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'residence', label: '迁居' },
  { value: 'emigration', label: '迁出' },
  { value: 'immigration', label: '迁入' },
];

/** 兼容导出：其他分组（支持用户输入自定义类型名称） */
export const OTHER_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'other', label: '其他' },
];

/** 兼容导出：个人常用事件词表 */
export const PERSONAL_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'education', label: '教育' },
  { value: 'career', label: '职业' },
  { value: 'residence', label: '迁居' },
  { value: 'other', label: '其他' },
];

/** 兼容导出：家庭常用事件词表（结婚 / 离婚） */
export const COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'marriage' | 'divorce';
  label: string;
}> = [
  { value: 'marriage', label: '结婚' },
  { value: 'divorce', label: '离婚' },
];

/** 兼容导出：家庭进阶事件词表（订婚） */
export const ADVANCED_COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'engagement';
  label: string;
}> = [
  { value: 'engagement', label: '订婚' },
];

/**
 * 构建事件类型三大分类（生命周期 / 个人经历 / 家庭事件），
 * 复用 @yunpu/genealogy-core 单一真相源（ADR-0148）。
 */
export {
  COUPLE_EVENT_TYPE_SET,
  DECEASED_ONLY_EVENT_TYPES,
  SINGLETON_LIFECYCLE_EVENT_TYPES,
  VITAL_EVENT_TYPES,
};

/** 收集族人已录入的单条生命周期事件类型（birth / death / burial），用于新增选择器禁用与保存前查重。 */
export function collectExistingSingletonEventTypes(
  person: PersonDto | null | undefined,
): Set<PersonEventType> {
  const result = new Set<PersonEventType>();
  for (const ev of person?.events ?? []) {
    if (ev.relationId) continue;
    const evType = normalizeEventType(ev.type);
    if (SINGLETON_LIFECYCLE_EVENT_TYPES.has(evType)) {
      result.add(evType);
    }
  }
  return result;
}

/** 保存前查重：返回同族人已存在的同类单条生命周期事件（排除当前正在编辑的事件自身）。 */
export function findDuplicateSingletonEvent(
  person: PersonDto | null | undefined,
  type: PersonEventType,
  editingEventId?: string | null,
) {
  return findDuplicateSingletonEventRecord(
    person?.events,
    type,
    editingEventId,
    normalizeEventType,
  );
}

/** 统一校验族人生平事件写入（在世禁写 + 生/卒/葬单条查重），复用 genealogy-core 单一真相源。 */
export function validatePersonEventWriteForPerson(params: {
  person: PersonDto | null | undefined;
  mode: 'create' | 'edit';
  eventType: PersonEventType;
  excludeEventId?: string | null;
}) {
  return coreValidatePersonEventWrite({
    mode: params.mode,
    eventType: params.eventType,
    isLiving: Boolean(params.person?.isLiving),
    existingEvents: params.person?.events,
    excludeEventId: params.excludeEventId,
    normalizeType: normalizeEventType,
  });
}

export type LifecycleSlotType = 'birth' | 'death' | 'burial';

/** 统一装配生/卒/葬事件编辑上下文（在世状态拦截图解去世与安葬，存在记录则自动切入编辑态）。 */
export function buildLifecycleEventEditContext(
  person: PersonDto,
  type: LifecycleSlotType,
): EventEditContext | null {
  if (DECEASED_ONLY_EVENT_TYPES.has(type) && person.isLiving) {
    return null;
  }
  const ev = getPersonVitalEvent(person, type);
  const hasExisting =
    type === 'death'
      ? Boolean(ev)
      : type === 'burial'
        ? Boolean(
            ev?.structuredDate ||
              ev?.place ||
              ev?.structuredPlace ||
              ev?.source ||
              ev?.description,
          )
        : Boolean(
            ev?.structuredDate ||
              ev?.place ||
              ev?.structuredPlace ||
              ev?.description,
          );

  return {
    mode: hasExisting ? 'edit' : 'create',
    scope: 'personal',
    sourceKind: 'custom_event',
    sourceId: ev?.id,
    targetPersonId: person.id,
    ...(type === 'death' ? { initialIsLiving: Boolean(person.isLiving) } : {}),
    canDelete: hasExisting,
    initialEvent: {
      type,
      structuredDate: ev?.structuredDate ?? null,
      place: ev?.place ?? null,
      structuredPlace: ev?.structuredPlace ?? null,
      ...(type === 'death' ? { cause: ev?.cause ?? null } : {}),
      source: ev?.source ?? null,
      description: ev?.description ?? '',
    },
  };
}

export function buildEventTypeGroups(params: {
  mode: 'create' | 'edit';
  isEditingCouple: boolean;
  hasSpouses: boolean;
  includeVitals?: boolean;
  isLiving?: boolean;
  existingSingletonTypes?:
    | ReadonlyArray<PersonEventType>
    | ReadonlySet<PersonEventType>;
  currentType?: PersonEventType | '';
}): EventTypeGroup[] {
  return buildCoreEventTypeGroups({
    mode: params.mode,
    isEditingCouple: params.isEditingCouple,
    hasSpouses: params.hasSpouses,
    includeCouple: true,
    includeVitals: params.includeVitals ?? true,
    isLiving: params.isLiving ?? false,
    existingSingletonTypes: params.existingSingletonTypes,
    currentType: params.currentType,
  });
}

export const EVENT_TYPE_LABELS: Readonly<Record<PersonEventType, string>> =
  CORE_EVENT_TYPE_LABELS;

/**
 * 解析事件的前端展示标题：
 * 当类型为 `other` 且存在非空 `subType` 时，直接展示自定义类型名称；否则回退到标准 2 字标签。
 */
export function resolveEventDisplayTitle(
  type: PersonEventType,
  subType?: string | null,
): string {
  return resolveEventTitle(type, subType);
}

export type EventModalScope = 'personal' | 'couple';
export type EventSourceKind = 'custom_event' | 'couple_event';

export interface EventFieldVisibility {
  showCause: boolean;
  showAgency: boolean;
  showDescription: boolean;
}

/**
 * 13 类事件字段矩阵（ADR-0158）：
 * 复用 @yunpu/genealogy-core 单一真相源。
 */
export function getEventFieldVisibility(
  type: PersonEventType | '',
): EventFieldVisibility {
  return coreGetEventFieldVisibility(type);
}

export interface UnifiedEventSubmitPayload {
  type: PersonEventType;
  subType?: string | null;
  structuredDate: GenealogyDate | null;
  place?: string | null;
  structuredPlace: GenealogyPlace | null;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  description: string;
  visibility?: VisibilityLevel;
  relationId?: string | null;
  /** 仅在「状态/去世」弹窗中提交：true 切回在世并清除去世事件，false 标记已故 */
  isLiving?: boolean;
}

export type EventEditInitialPayload = Omit<UnifiedEventSubmitPayload, 'type'> & {
  type: PersonEventType | '';
};

export interface EventEditContext {
  mode: 'create' | 'edit';
  scope?: EventModalScope;
  sourceKind?: EventSourceKind;
  sourceId?: string;
  targetPersonId: string;
  spouseDisplayName?: string;
  initialEvent: EventEditInitialPayload;
  /** 打开「状态/去世」弹窗时的初始在世状态 */
  initialIsLiving?: boolean;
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
  place?: string | null;
  placeText?: string;
  structuredPlace: GenealogyPlace | null;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  subType?: string | null;
  visibility?: VisibilityLevel;
  detailText?: string;
  description?: string;
}

const PERSONAL_REPEATABLE_TYPES = new Set<PersonEventType>([
  'birth',
  'death',
  'adoption',
  'education',
  'graduation',
  'degree',
  'career',
  'military_service',
  'retirement',
  'residence',
  'emigration',
  'immigration',
  'burial',
  'reburial',
  'cremation',
  'other',
]);

export const PERSONAL_TYPE_RANK: Readonly<Record<PersonEventType, number>> =
  CORE_PERSONAL_TYPE_RANK;

function computeAgeLabel(
  birthYear: number | null,
  eventYear: number | null,
): string | undefined {
  if (birthYear === null || eventYear === null) return undefined;
  const age = eventYear - birthYear;
  if (age < 0 || age > 130) return undefined;
  return `年龄 ${age}`;
}

/**
 * 构建人物详情抽屉「个人事件」列表（ADR-0038 / ADR-0052）：
 * 过滤生卒与夫妻事件，保留全部个人生平事件（含埋葬、洗礼、学位、兵役及自定义类型），
 * 按「有公历年升序（同年按类型序与 sortOrder）→ 无公历年置后（按 sortOrder 与创建序）」确定性排序。
 */
export function buildPersonalEvents(person: PersonDto): PersonalEventItem[] {
  const customEvents = person.events || [];
  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthYear =
    extractGregorianYear(birthEv?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);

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
    const evPlaceText = coreResolveEventPlaceText(ev, formatGenealogyPlace);
    const evYear = extractGregorianYear(ev.structuredDate);
    const title = resolveEventDisplayTitle(evType, ev.subType);
    const cause = ev.cause?.trim() || undefined;
    const agency = ev.agency?.trim() || undefined;
    const source = ev.source?.trim() || undefined;
    const desc = ev.description?.trim() || undefined;
    const detailText =
      [agency, cause, desc].filter(Boolean).join(' · ') || undefined;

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
        ageLabel: evType === 'birth' ? undefined : computeAgeLabel(birthYear, evYear),
        title,
        dateText: evDateText || undefined,
        structuredDate: ev.structuredDate ?? null,
        place: ev.place ?? null,
        placeText: evPlaceText || undefined,
        structuredPlace: ev.structuredPlace ?? null,
        cause: cause ?? null,
        agency: agency ?? null,
        source: source ?? null,
        subType: ev.subType ?? null,
        visibility: ev.visibility,
        detailText,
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
 * 构建显式意图的事件保存聚合作业：
 * 仅提交弹窗编辑过的字段，绝不覆盖未修改的 `subType`、`sortDate`、`metadata`、`visibility`、`origin` 或 `extras`。
 */
export function buildEventSaveMutation(
  targetPerson: PersonDto,
  payload: UnifiedEventSubmitPayload,
  context: EventEditContext,
): PersonAggregateMutation {
  const normalizedType = normalizeEventType(payload.type);
  const descNull = nonEmptyOrNull(payload.description);
  const descOpt = nonEmptyOrUndefined(payload.description);
  const structuredDate = (payload.structuredDate ?? null) as GenealogyDateInput | null;
  const placeNull = nonEmptyOrNull(payload.place);
  const placeOpt = nonEmptyOrUndefined(payload.place);
  const structuredPlace = payload.structuredPlace ?? null;
  const causeNull = nonEmptyOrNull(payload.cause);
  const causeOpt = nonEmptyOrUndefined(payload.cause);
  const agencyNull = nonEmptyOrNull(payload.agency);
  const agencyOpt = nonEmptyOrUndefined(payload.agency);
  const sourceNull = nonEmptyOrNull(payload.source);
  const sourceOpt = nonEmptyOrUndefined(payload.source);
  const relationId = nonEmptyOrUndefined(
    payload.relationId ?? context.initialEvent.relationId,
  );
  const existingBySingleton =
    normalizedType === 'birth' ||
    normalizedType === 'death' ||
    normalizedType === 'burial'
      ? getPersonVitalEvent(targetPerson, normalizedType)
      : undefined;
  const targetEventId =
    context.mode === 'edit'
      ? (context.sourceId ?? existingBySingleton?.id)
      : existingBySingleton?.id;

  // 状态弹窗切回「在世」：原子置回 isLiving=true、清空 deathYear 并删除去世事件
  if (normalizedType === 'death' && payload.isLiving === true) {
    return {
      person: { isLiving: true, deathYear: null },
      ...(targetEventId ? { events: { deleteIds: [targetEventId] } } : {}),
    };
  }

  const markDeceased =
    normalizedType === 'death' &&
    (targetPerson.isLiving || payload.isLiving === false);

  // 仅标记「已故」但尚未填写任何去世时间/地点/原因/备注，且原本无去世事件时，仅更新状态不创建空事件
  if (
    normalizedType === 'death' &&
    !targetEventId &&
    structuredDate === null &&
    !placeOpt &&
    structuredPlace === null &&
    !causeOpt &&
    !agencyOpt &&
    !sourceOpt &&
    !descOpt
  ) {
    return {
      person: { isLiving: false },
    };
  }

  const existing = targetEventId
    ? targetPerson.events?.find((ev) => ev.id === targetEventId)
    : undefined;

  if (targetEventId) {
    const subTypeChanged =
      payload.subType !== undefined &&
      nonEmptyOrNull(payload.subType) !== (existing?.subType ?? null);
    const updateItem = {
      id: targetEventId,
      type: normalizedType,
      ...(subTypeChanged ? { subType: nonEmptyOrNull(payload.subType) } : {}),
      structuredDate,
      ...(payload.place !== undefined ? { place: placeNull } : {}),
      structuredPlace,
      ...(payload.cause !== undefined ? { cause: causeNull } : {}),
      ...(payload.agency !== undefined ? { agency: agencyNull } : {}),
      ...(payload.source !== undefined ? { source: sourceNull } : {}),
      description: descNull,
      ...(payload.visibility !== undefined ? { visibility: payload.visibility } : {}),
      ...(relationId ? { relationId } : {}),
    };
    return {
      ...(markDeceased ? { person: { isLiving: false } } : {}),
      events: { update: [updateItem] },
    };
  }

  return {
    ...(markDeceased ? { person: { isLiving: false } } : {}),
    events: {
      create: [
        {
          type: normalizedType,
          ...(nonEmptyOrUndefined(payload.subType)
            ? { subType: payload.subType!.trim() }
            : {}),
          structuredDate,
          ...(placeOpt ? { place: placeOpt } : {}),
          structuredPlace,
          ...(causeOpt ? { cause: causeOpt } : {}),
          ...(agencyOpt ? { agency: agencyOpt } : {}),
          ...(sourceOpt ? { source: sourceOpt } : {}),
          ...(descOpt ? { description: descOpt } : {}),
          ...(payload.visibility ? { visibility: payload.visibility } : {}),
          ...(relationId ? { relationId } : {}),
          sortOrder: targetPerson.events?.length ?? 0,
        },
      ],
    },
  };
}

/**
 * 构建显式意图的事件删除聚合作业；删除死亡事件时原子切回在世状态并清空 deathYear。
 */
export function buildEventDeleteMutation(
  targetPerson: PersonDto,
  context: EventEditContext,
): PersonAggregateMutation | null {
  if (context.initialEvent.type === 'birth') {
    const birthId =
      context.sourceId ?? getPersonVitalEvent(targetPerson, 'birth')?.id;
    return birthId ? { events: { deleteIds: [birthId] } } : null;
  }

  if (context.initialEvent.type === 'death') {
    const deathId =
      context.sourceId ?? getPersonVitalEvent(targetPerson, 'death')?.id;
    return {
      person: { isLiving: true, deathYear: null },
      ...(deathId ? { events: { deleteIds: [deathId] } } : {}),
    };
  }

  if (
    (context.sourceKind === 'custom_event' ||
      context.sourceKind === 'couple_event') &&
    context.sourceId
  ) {
    return {
      events: { deleteIds: [context.sourceId] },
    };
  }

  return null;
}

export interface SortableUnifiedFact {
  id: string;
  eventType?: PersonEventType;
  undatedRank: 0 | 1;
  sortDateKey: number;
  typeRank: number;
  order?: number;
}

/**
 * Extracts an exact YYYYMMDD comparable integer key from a GenealogyDate for
 * intra-year chronological sorting (falling back to year * 10000 when only year
 * is known).
 */
export function getFactComparableDateKey(
  structuredDate?: GenealogyDate | null,
): number | null {
  const range = getComparableDateRange(structuredDate);
  if (range) return range.start;
  const year = extractGregorianYear(structuredDate);
  return year !== null ? year * 10000 : null;
}

export function sortUnifiedFacts<T extends SortableUnifiedFact>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const bandA = coreGetEventLifecycleBand(a);
    const bandB = coreGetEventLifecycleBand(b);
    if (bandA !== bandB) return bandA - bandB;
    if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
    if (a.sortDateKey !== b.sortDateKey) return a.sortDateKey - b.sortDateKey;
    if (a.typeRank !== b.typeRank) return a.typeRank - b.typeRank;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}
