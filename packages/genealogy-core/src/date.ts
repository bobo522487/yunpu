/**
 * 生卒与年份文案：两端统一的「公历生卒年 / 1949-10-01 分界」口径。
 *
 * 说明：完整的中农历、年号、干支换算文案依赖 `date-input` 的历法适配层，
 * 与 Web 端 `formatGenealogyDate` 的迁移一并在画布接线阶段完成（ADR-0085）。
 */
import type { CorePerson } from "./types";

/** 现代/传统展示分界：此日（含）之后仅展示公历。 */
export const MODERN_DATE_CUTOFF = "1949-10-01";

/** 判断公历年月日是否落在 1949-10-01（含）之后。 */
export function isOnOrAfterModernCutoff(
  year: number,
  month: number | null = 1,
  day: number | null = 1,
): boolean {
  if (year > 1949) return true;
  if (year < 1949) return false;
  const m = month ?? 1;
  if (m > 10) return true;
  if (m < 10) return false;
  return (day ?? 1) >= 1;
}

/** 年份文案：负数按「公元前」展示。 */
export function formatYear(year?: number | null): string {
  if (typeof year !== "number" || !Number.isFinite(year)) return "";
  return year < 0 ? `公元前${Math.abs(year)}` : String(year);
}

export type LifespanInput = Pick<
  CorePerson,
  "birthYear" | "deathYear" | "isLiving"
>;

/**
 * 卡片公历生卒年：`1950–2020` / `1985–` / `–2010` / 仅已故无年份时 `歿`，否则空串。
 */
export function formatLifespan(
  person: LifespanInput | null | undefined,
): string {
  if (!person) return "";
  const birth = formatYear(person.birthYear);
  const death = formatYear(person.deathYear);
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `${birth}–`;
  if (death) return `–${death}`;
  if (person.isLiving === false) return "歿";
  return "";
}
