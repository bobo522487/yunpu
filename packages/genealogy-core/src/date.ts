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
 * 计算生卒年展示用年龄：
 * - 已故且有生卒年：按传统谱学虚岁享年 `deathYear - birthYear + 1`（上限 131）
 * - 在世且有生年：按周岁 `referenceYear - birthYear`（上限 120）
 */
function resolveCoreLifespanAge(
  person: LifespanInput,
  referenceYear: number,
): number | null {
  const birth =
    typeof person.birthYear === "number" && Number.isFinite(person.birthYear)
      ? person.birthYear
      : null;
  if (birth === null) return null;

  const death =
    typeof person.deathYear === "number" && Number.isFinite(person.deathYear)
      ? person.deathYear
      : null;

  if (person.isLiving === false || death !== null) {
    if (death === null) return null;
    const age = death - birth + 1;
    return death >= birth && age <= 131 ? age : null;
  }

  const age = referenceYear - birth;
  return age >= 0 && age <= 120 ? age : null;
}

/**
 * 卡片公历生卒年与年龄：
 * - 已故双年：`1917 - 1997 | 81`（传统虚岁享年 `deathYear - birthYear + 1`）
 * - 在世生年：`1973 | 53`（周岁，不带 `- 存`；超 120 岁省略年龄仅显 `1850`）
 * - 已故仅生年：`1917 - 歿`；仅卒年：`卒 1997`；无年份已故：`歿`；无年份在世：空串。
 */
export function formatLifespan(
  person: LifespanInput | null | undefined,
  referenceYear: number = new Date().getFullYear(),
): string {
  if (!person) return "";
  const birth = formatYear(person.birthYear);
  const isDeceased =
    person.isLiving === false ||
    (typeof person.deathYear === "number" && Number.isFinite(person.deathYear));
  const death = isDeceased ? formatYear(person.deathYear) : "";

  let base = "";
  if (birth && death) {
    base = `${birth} - ${death}`;
  } else if (birth) {
    base = isDeceased ? `${birth} - 歿` : birth;
  } else if (death) {
    base = `卒 ${death}`;
  } else if (isDeceased) {
    base = "歿";
  } else {
    return "";
  }

  const age = resolveCoreLifespanAge(person, referenceYear);
  return age !== null ? `${base} | ${age}` : base;
}
