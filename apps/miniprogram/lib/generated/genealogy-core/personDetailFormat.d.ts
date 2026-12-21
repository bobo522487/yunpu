import type { CoreStructuredDate, CoreStructuredPlace } from "./personDetailTypes";
/** 结构化日期 → 公历年（v2 支持公历与带公历坐标的农历；v1 仅公历可信）。 */
export declare function extractDetailDateYear(date: CoreStructuredDate | null | undefined): number | null;
/** 结构化日期 → 轻量展示文案（随录入历法：公历显公历、农历显 phrase 原文）。 */
export declare function formatDetailDateText(date: CoreStructuredDate | null | undefined): string;
/** 结构化日期 → 紧凑年份文案（用于配偶婚离列与生卒年份列对齐）。 */
export declare function formatDetailDateYear(date: CoreStructuredDate | null | undefined): string;
/** 结构化地点 → 展示文案（行政区自上而下拼接，语句式原样）。 */
export declare function formatDetailPlaceText(place: CoreStructuredPlace | null | undefined): string;
/** 精确到日的可比较键；优先读 v2 `date` 公历坐标，仅知年份时回退 `年 × 10000`。 */
export declare function getDetailDateSortKey(date: CoreStructuredDate | null | undefined): number | null;
