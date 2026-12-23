import type { CoreStructuredPlace, DetailPlaceFormatter } from "./personDetailTypes";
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
 * 0 = 出生，1 = 生前个人/夫妻事件，2 = 去世，3 = 埋葬/火葬。
 */
export declare function getEventLifecycleBand(fact: {
    id?: string | null;
    eventType?: string | null;
}): 0 | 1 | 2 | 3;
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
