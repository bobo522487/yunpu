import { formatDetailPlaceText } from "./personDetailFormat";
import {
  type CorePersonEventType,
  type CoreStructuredPlace,
  DECEASED_ONLY_EVENT_TYPES,
  type DetailPlaceFormatter,
  resolveEventTitle,
  SINGLETON_LIFECYCLE_EVENT_TYPES,
} from "./personDetailTypes";

/**
 * 人物事件策略与地点口径单一真相源（ADR-0072 / ADR-0158）：
 * 零 DOM / React / wx / 数据库依赖，供 API 写入缝、Web 与小程序共用。
 */

export interface EventFieldVisibility {
  showCause: boolean;
  showAgency: boolean;
  showDescription: boolean;
}

const CAUSE_EVENT_TYPES: ReadonlySet<string> = new Set(["death", "divorce"]);
const AGENCY_EVENT_TYPES: ReadonlySet<string> = new Set([
  "adoption",
  "education",
  "graduation",
  "degree",
  "career",
  "military_service",
  "retirement",
  "other",
]);
const NO_DESCRIPTION_EVENT_TYPES: ReadonlySet<string> = new Set([
  "birth",
  "death",
]);

/** 13 类事件字段矩阵（ADR-0158）：决定原因/机构/说明三字段显隐。 */
export function getEventFieldVisibility(
  type: string | null | undefined,
): EventFieldVisibility {
  if (!type) {
    return { showCause: false, showAgency: false, showDescription: false };
  }
  return {
    showCause: CAUSE_EVENT_TYPES.has(type),
    showAgency: AGENCY_EVENT_TYPES.has(type),
    showDescription: !NO_DESCRIPTION_EVENT_TYPES.has(type),
  };
}

/**
 * 事件生命周期排序分段（ADR-0072）：
 * 0 = 出生，1 = 生前个人/夫妻事件，2 = 去世，3 = 火葬，4 = 安葬，5 = 迁葬。
 * 跨日期强制生效：即使未填写日期，也严格遵守「出生 → 生前事件 → 去世 → 火葬 → 安葬 → 迁葬」。
 */
export function getEventLifecycleBand(fact: {
  id?: string | null;
  eventType?: string | null;
}): 0 | 1 | 2 | 3 | 4 | 5 {
  if (fact.id === "fact-birth" || fact.eventType === "birth") return 0;
  if (fact.id === "fact-death" || fact.eventType === "death") return 2;
  if (fact.eventType === "cremation") return 3;
  if (fact.eventType === "burial") return 4;
  if (fact.eventType === "reburial") return 5;
  return 1;
}

export interface EventPlaceLike {
  place?: string | null;
  structuredPlace?: CoreStructuredPlace | null;
}

/**
 * 统一事件地点展示口径：
 * 优先消费非空扁平 `place`（ADR-0158 新写入），缺失时回退格式化 `structuredPlace`（兼容存量数据）。
 */
export function resolveEventPlaceText<
  TPlace extends CoreStructuredPlace = CoreStructuredPlace,
>(
  ev:
    | { place?: string | null; structuredPlace?: TPlace | null }
    | null
    | undefined,
  formatPlace: (
    place: TPlace | null | undefined,
  ) => string = formatDetailPlaceText,
): string {
  if (!ev) return "";
  const flat = typeof ev.place === "string" ? ev.place.trim() : "";
  if (flat) return flat;
  if (ev.structuredPlace) {
    return formatPlace(ev.structuredPlace).trim();
  }
  return "";
}

export interface EventPlaceWriteInput {
  place?: string | null;
  structuredPlace?: CoreStructuredPlace | null;
}

export interface NormalizedEventPlaceWrite<
  TStructuredPlace extends CoreStructuredPlace | null | undefined =
    | CoreStructuredPlace
    | null
    | undefined,
> {
  hasPlace: boolean;
  place: string | null | undefined;
  hasStructuredPlace: boolean;
  structuredPlace: TStructuredPlace;
}

/**
 * API 事件写入缝地点归一化：
 * - 若显式传入 `place`，规范化 trim（空串 → `null`）并保留；
 * - 若未传 `place` 但传入了 `structuredPlace`，自动派生扁平 `place`，避免双字段漂移导致小程序空白。
 */
export function normalizeEventWritePatch<
  TStructuredPlace extends CoreStructuredPlace | null | undefined,
>(
  input: {
    place?: string | null;
    structuredPlace?: TStructuredPlace;
  },
  formatPlace: DetailPlaceFormatter = formatDetailPlaceText,
): NormalizedEventPlaceWrite<TStructuredPlace> {
  const hasStructuredPlace = input.structuredPlace !== undefined;
  if (input.place !== undefined) {
    const trimmed =
      typeof input.place === "string" ? input.place.trim() || null : null;
    return {
      hasPlace: true,
      place: trimmed,
      hasStructuredPlace,
      structuredPlace: input.structuredPlace as TStructuredPlace,
    };
  }
  if (hasStructuredPlace) {
    const derived = input.structuredPlace
      ? formatPlace(input.structuredPlace).trim() || null
      : null;
    return {
      hasPlace: true,
      place: derived,
      hasStructuredPlace: true,
      structuredPlace: input.structuredPlace as TStructuredPlace,
    };
  }
  return {
    hasPlace: false,
    place: undefined,
    hasStructuredPlace: false,
    structuredPlace: undefined as TStructuredPlace,
  };
}

/** 规范的生卒核心事件集合（出生 / 去世）。 */
export const VITAL_EVENT_TYPES: ReadonlySet<CorePersonEventType> = new Set([
  "birth",
  "death",
]);

export const LIVING_DISALLOWED_EVENT_MESSAGE =
  "在世状态不可添加去世或安葬事件，请先在基本资料中将状态切换为「已故」";

/** 统一单条生命周期事件冲突文案（Web 与 API 共享，ADR-0233）。 */
export function formatSingletonEventConflictMessage(
  eventType: CorePersonEventType | string,
): string {
  if (eventType === "burial") {
    return "该族人已存在安葬记录，如需记录迁葬请使用「迁葬」事件";
  }
  return `该族人已存在「${resolveEventTitle(eventType)}」记录，每类仅可录入一条`;
}

export interface PersonEventPolicyRecord {
  id?: string | null;
  type?: string | null;
  relationId?: string | null;
}

/** 查找同族人已存在的同类单条生命周期事件（排除当前正在编辑的事件自身与夫妻关系事件）。 */
export function findDuplicateSingletonEventRecord<
  T extends PersonEventPolicyRecord,
>(
  events: readonly T[] | null | undefined,
  eventType: CorePersonEventType | string,
  excludeEventId?: string | null,
  normalizeType: (raw?: string | null) => string = (raw) =>
    (raw ?? "").trim().toLowerCase(),
): T | undefined {
  if (!SINGLETON_LIFECYCLE_EVENT_TYPES.has(eventType as CorePersonEventType)) {
    return undefined;
  }
  return (events ?? []).find(
    (ev) =>
      !ev.relationId &&
      normalizeType(ev.type) === eventType &&
      (!excludeEventId || ev.id !== excludeEventId),
  );
}

export interface PersonEventWriteValidationInput {
  mode: "create" | "edit";
  eventType: CorePersonEventType | string;
  isLiving?: boolean | null;
  existingEvents?: readonly PersonEventPolicyRecord[] | null;
  excludeEventId?: string | null;
  normalizeType?: (raw?: string | null) => string;
}

export type PersonEventWriteValidationResult =
  | { ok: true }
  | {
      ok: false;
      code: "living_disallowed" | "singleton_duplicate";
      message: string;
      duplicateId?: string;
    };

/**
 * 族人生平事件写入统一校验（ADR-0233）：
 * 1) 在世状态新增时禁止添加去世/安葬；
 * 2) 生/卒/葬每类每位族人最多录入一条（编辑自身除外，迁葬 reburial 独立可重复）。
 */
export function validatePersonEventWrite(
  input: PersonEventWriteValidationInput,
): PersonEventWriteValidationResult {
  const {
    mode,
    eventType,
    isLiving,
    existingEvents,
    excludeEventId,
    normalizeType,
  } = input;

  if (
    mode === "create" &&
    isLiving &&
    DECEASED_ONLY_EVENT_TYPES.has(eventType as CorePersonEventType)
  ) {
    return {
      ok: false,
      code: "living_disallowed",
      message: LIVING_DISALLOWED_EVENT_MESSAGE,
    };
  }

  const duplicate = findDuplicateSingletonEventRecord(
    existingEvents,
    eventType,
    mode === "edit" ? excludeEventId : undefined,
    normalizeType,
  );
  if (duplicate) {
    return {
      ok: false,
      code: "singleton_duplicate",
      message: formatSingletonEventConflictMessage(eventType),
      ...(duplicate.id ? { duplicateId: duplicate.id } : {}),
    };
  }

  return { ok: true };
}
