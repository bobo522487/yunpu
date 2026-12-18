/**
 * 生卒与年份文案：两端统一的「公历生卒年 / 1949-10-01 分界」口径。
 *
 * 说明：完整的中农历、年号、干支换算文案依赖 `date-input` 的历法适配层，
 * 与 Web 端 `formatGenealogyDate` 的迁移一并在画布接线阶段完成（ADR-0085）。
 */
import type { CorePerson } from "./types";
/** 现代/传统展示分界：此日（含）之后仅展示公历。 */
export declare const MODERN_DATE_CUTOFF = "1949-10-01";
/** 判断公历年月日是否落在 1949-10-01（含）之后。 */
export declare function isOnOrAfterModernCutoff(year: number, month?: number | null, day?: number | null): boolean;
/** 年份文案：负数按「公元前」展示。 */
export declare function formatYear(year?: number | null): string;
export type LifespanInput = Pick<CorePerson, "birthYear" | "deathYear" | "isLiving">;
export type LifespanEmptyFallback = "status" | "deceased-only" | "blank";
export interface LifespanTextParts {
    birthLabel: string;
    deathLabel: string;
    isDeceased: boolean;
    age: number | null;
    emptyFallback?: LifespanEmptyFallback;
}
/**
 * 统一生卒年与年龄格式化核心（Web 与小程序共享）：
 * - 双年：`1917 - 1997 | 81`
 * - 仅生年：已故 `1917 - 歿`，在世 `1973 | 53`
 * - 仅卒年：`卒 1997`
 * - 无年份按 `emptyFallback` 决定回退：
 *   - `'deceased-only'`（默认，卡片口径）：已故 `歿`，在世空串
 *   - `'status'`（详情/弹窗口径）：已故 `已故`，在世 `在世`
 *   - `'blank'`（家庭表格紧凑口径）：空串
 */
export declare function formatLifespanText({ birthLabel, deathLabel, isDeceased, age, emptyFallback, }: LifespanTextParts): string;
/**
 * 卡片公历生卒年与年龄：
 * - 已故双年：`1917 - 1997 | 81`（传统虚岁享年 `deathYear - birthYear + 1`）
 * - 在世生年：`1973 | 53`（周岁，不带 `- 存`；超 120 岁省略年龄仅显 `1850`）
 * - 已故仅生年：`1917 - 歿`；仅卒年：`卒 1997`；无年份已故：`歿`；无年份在世：空串。
 */
export declare function formatLifespan(person: LifespanInput | null | undefined, referenceYear?: number): string;
