import type {
  GenealogyDateInput,
  PersonEventType,
  UpdatePersonAggregateInput,
  VisibilityLevel,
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

/** 人生分组（含生卒，新建个人事实可用；编辑非生卒事实时过滤出生/去世） */
export const LIFE_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'birth', label: '出生' },
  { value: 'death', label: '去世' },
  { value: 'burial', label: '埋葬' },
  { value: 'cremation', label: '火葬' },
  { value: 'adoption', label: '收养' },
  { value: 'baptism', label: '洗礼' },
  { value: 'will', label: '遗嘱' },
];

/** 家庭分组（夫妻共享事件） */
export const FAMILY_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'engagement' | 'marriage' | 'divorce' | 'annulment';
  label: string;
}> = [
  { value: 'engagement', label: '订婚' },
  { value: 'marriage', label: '结婚' },
  { value: 'divorce', label: '离婚' },
  { value: 'annulment', label: '无效' },
];

/** 教育分组 */
export const EDUCATION_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'education', label: '求学' },
  { value: 'graduation', label: '毕业' },
  { value: 'degree', label: '学位' },
];

/** 职业分组 */
export const CAREER_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'career', label: '职业' },
  { value: 'military_service', label: '兵役' },
  { value: 'retirement', label: '退休' },
];

/** 户籍分组 */
export const RESIDENCE_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'residence', label: '迁居' },
  { value: 'emigration', label: '迁出' },
  { value: 'immigration', label: '迁入' },
  { value: 'census', label: '普查' },
];

/** 其他分组（支持用户输入自定义类型名称） */
export const OTHER_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'other', label: '其他' },
];

/** 兼容导出：个人常用事件词表 */
export const PERSONAL_EVENT_TYPE_OPTIONS: ReadonlyArray<EventTypeOption> = [
  { value: 'education', label: '求学' },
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

/** 兼容导出：家庭进阶事件词表（订婚 / 无效） */
export const ADVANCED_COUPLE_EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: 'engagement' | 'annulment';
  label: string;
}> = [
  { value: 'engagement', label: '订婚' },
  { value: 'annulment', label: '无效' },
];

/**
 * 构建事件类型分组选项（ADR-0052）：
 * 全部分组名与类型名严格 2 字，无冗余括注。
 */
export function buildEventTypeGroups(params: {
  mode: 'create' | 'edit';
  isEditingCouple: boolean;
  hasSpouses: boolean;
}): EventTypeGroup[] {
  const { mode, isEditingCouple, hasSpouses } = params;

  if (isEditingCouple) {
    return [{ label: '家庭', options: FAMILY_EVENT_TYPE_OPTIONS }];
  }

  const lifeOptions =
    mode === 'create'
      ? LIFE_EVENT_TYPE_OPTIONS
      : LIFE_EVENT_TYPE_OPTIONS.filter(
          (opt) => opt.value !== 'birth' && opt.value !== 'death',
        );

  const groups: EventTypeGroup[] = [{ label: '人生', options: lifeOptions }];

  if (mode === 'create') {
    groups.push({
      label: '家庭',
      options: FAMILY_EVENT_TYPE_OPTIONS.map((opt) => ({
        ...opt,
        disabled: !hasSpouses,
      })),
    });
  }

  groups.push(
    { label: '教育', options: EDUCATION_EVENT_TYPE_OPTIONS },
    { label: '职业', options: CAREER_EVENT_TYPE_OPTIONS },
    { label: '户籍', options: RESIDENCE_EVENT_TYPE_OPTIONS },
    { label: '其他', options: OTHER_EVENT_TYPE_OPTIONS },
  );

  return groups;
}

export const EVENT_TYPE_LABELS: Record<PersonEventType, string> = {
  birth: '出生',
  death: '去世',
  burial: '埋葬',
  cremation: '火葬',
  adoption: '收养',
  baptism: '洗礼',
  education: '求学',
  graduation: '毕业',
  degree: '学位',
  career: '职业',
  military_service: '兵役',
  retirement: '退休',
  residence: '迁居',
  emigration: '迁出',
  immigration: '迁入',
  census: '普查',
  will: '遗嘱',
  engagement: '订婚',
  marriage: '结婚',
  divorce: '离婚',
  annulment: '无效',
  other: '其他',
};

/**
 * 解析事件的前端展示标题：
 * 当类型为 `other` 且存在非空 `subType` 时，直接展示自定义类型名称；否则回退到标准 2 字标签。
 */
export function resolveEventDisplayTitle(
  type: PersonEventType,
  subType?: string | null,
): string {
  if (type === 'other') {
    const customLabel = subType?.trim();
    if (customLabel) return customLabel;
  }
  return EVENT_TYPE_LABELS[type] || '其他';
}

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
  'baptism',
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
  'census',
  'will',
  'burial',
  'cremation',
  'other',
]);

export const PERSONAL_TYPE_RANK: Record<PersonEventType, number> = {
  birth: 0,
  baptism: 3,
  adoption: 5,
  education: 10,
  graduation: 15,
  degree: 17,
  career: 20,
  military_service: 23,
  engagement: 26,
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
    const evPlaceText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const evYear = extractGregorianYear(ev.structuredDate);
    const title = resolveEventDisplayTitle(evType, ev.subType);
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
  const structuredPlace = payload.structuredPlace ?? null;
  const relationId = nonEmptyOrUndefined(
    payload.relationId ?? context.initialEvent.relationId,
  );
  const markDeceased = normalizedType === 'death' && targetPerson.isLiving;

  const existingByVital =
    normalizedType === 'birth' || normalizedType === 'death'
      ? getPersonVitalEvent(targetPerson, normalizedType)
      : undefined;
  const targetEventId =
    context.mode === 'edit'
      ? (context.sourceId ?? existingByVital?.id)
      : existingByVital?.id;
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
      structuredPlace,
      description: descNull,
      ...(payload.metadata !== undefined ? { metadata: payload.metadata } : {}),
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
          structuredPlace,
          ...(descOpt ? { description: descOpt } : {}),
          ...(payload.metadata ? { metadata: payload.metadata } : {}),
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

function getFactLifecycleBand(fact: Pick<SortableUnifiedFact, 'id' | 'eventType'>): number {
  if (fact.id === 'fact-birth' || fact.eventType === 'birth') return 0;
  if (fact.id === 'fact-death' || fact.eventType === 'death') return 2;
  if (fact.eventType === 'burial' || fact.eventType === 'cremation') return 3;
  return 1;
}

/**
 * Sorts unified person facts in strict lifecycle + chronological order (ADR-0072):
 * 1. Birth always first (band 0)
 * 2. Pre-death life & family events (band 1): dated YYYYMMDD asc -> undated -> typeRank -> order
 * 3. Death (band 2)
 * 4. Post-mortem events (burial / cremation, band 3): dated YYYYMMDD asc -> undated -> typeRank -> order
 */
export function sortUnifiedFacts<T extends SortableUnifiedFact>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const bandA = getFactLifecycleBand(a);
    const bandB = getFactLifecycleBand(b);
    if (bandA !== bandB) return bandA - bandB;
    if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
    if (a.sortDateKey !== b.sortDateKey) return a.sortDateKey - b.sortDateKey;
    if (a.typeRank !== b.typeRank) return a.typeRank - b.typeRank;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}
