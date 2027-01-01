import { type CorePersonEventType, type CoreStructuredPlace, type DetailPlaceFormatter } from "./personDetailTypes";
/**
 * 人物事件策略与地点口径单一真相源（ADR-0072 / ADR-0158）：
 * 零 DOM / React / wx / 数据库依赖，供 API 写入缝、Web 与小程序共用。
 */
export interface EventFieldVisibility {
    showCause: boolean;
    showAgency: boolean;
    showDescription: boolean;
}
/** 13 类事件字段矩阵（ADR-0158）：决定原因/机构/说明三字段显隐。 */
export declare function getEventFieldVisibility(type: string | null | undefined): EventFieldVisibility;
/**
 * 事件生命周期排序分段（ADR-0072）：
 * 0 = 出生，1 = 生前个人/夫妻事件，2 = 去世，3 = 火葬，4 = 安葬，5 = 迁葬。
 * 跨日期强制生效：即使未填写日期，也严格遵守「出生 → 生前事件 → 去世 → 火葬 → 安葬 → 迁葬」。
 */
export declare function getEventLifecycleBand(fact: {
    id?: string | null;
    eventType?: string | null;
}): 0 | 1 | 2 | 3 | 4 | 5;
export interface EventPlaceLike {
    place?: string | null;
    structuredPlace?: CoreStructuredPlace | null;
}
/**
 * 统一事件地点展示口径：
 * 优先消费非空扁平 `place`（ADR-0158 新写入），缺失时回退格式化 `structuredPlace`（兼容存量数据）。
 */
export declare function resolveEventPlaceText<TPlace extends CoreStructuredPlace = CoreStructuredPlace>(ev: {
    place?: string | null;
    structuredPlace?: TPlace | null;
} | null | undefined, formatPlace?: (place: TPlace | null | undefined) => string): string;
export interface EventPlaceWriteInput {
    place?: string | null;
    structuredPlace?: CoreStructuredPlace | null;
}
export interface NormalizedEventPlaceWrite<TStructuredPlace extends CoreStructuredPlace | null | undefined = CoreStructuredPlace | null | undefined> {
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
export declare function normalizeEventWritePatch<TStructuredPlace extends CoreStructuredPlace | null | undefined>(input: {
    place?: string | null;
    structuredPlace?: TStructuredPlace;
}, formatPlace?: DetailPlaceFormatter): NormalizedEventPlaceWrite<TStructuredPlace>;
/** 规范的生卒核心事件集合（出生 / 去世）。 */
export declare const VITAL_EVENT_TYPES: ReadonlySet<CorePersonEventType>;
export declare const LIVING_DISALLOWED_EVENT_MESSAGE = "\u5728\u4E16\u72B6\u6001\u4E0D\u53EF\u6DFB\u52A0\u53BB\u4E16\u6216\u5B89\u846C\u4E8B\u4EF6\uFF0C\u8BF7\u5148\u5728\u57FA\u672C\u8D44\u6599\u4E2D\u5C06\u72B6\u6001\u5207\u6362\u4E3A\u300C\u5DF2\u6545\u300D";
/** 统一单条生命周期事件冲突文案（Web 与 API 共享，ADR-0233）。 */
export declare function formatSingletonEventConflictMessage(eventType: CorePersonEventType | string): string;
export interface PersonEventPolicyRecord {
    id?: string | null;
    type?: string | null;
    relationId?: string | null;
}
/** 查找同族人已存在的同类单条生命周期事件（排除当前正在编辑的事件自身与夫妻关系事件）。 */
export declare function findDuplicateSingletonEventRecord<T extends PersonEventPolicyRecord>(events: readonly T[] | null | undefined, eventType: CorePersonEventType | string, excludeEventId?: string | null, normalizeType?: (raw?: string | null) => string): T | undefined;
export interface PersonEventWriteValidationInput {
    mode: "create" | "edit";
    eventType: CorePersonEventType | string;
    isLiving?: boolean | null;
    existingEvents?: readonly PersonEventPolicyRecord[] | null;
    excludeEventId?: string | null;
    normalizeType?: (raw?: string | null) => string;
}
export type PersonEventWriteValidationResult = {
    ok: true;
} | {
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
export declare function validatePersonEventWrite(input: PersonEventWriteValidationInput): PersonEventWriteValidationResult;
