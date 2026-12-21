/**
 * 生卒与年份文案：两端统一的卡片生卒年与虚岁/周岁展示口径（ADR-0149）。
 */
import type { CorePerson } from "./types";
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
