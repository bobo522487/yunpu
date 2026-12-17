export interface ChildBirthOrderEntry {
  id: string;
  displayName?: string;
  birthYear: number | null | undefined;
}

export interface BirthYearOrderConflict {
  earlierInList: { id: string; displayName: string; birthYear: number };
  laterInList: { id: string; displayName: string; birthYear: number };
  message: string;
}

/**
 * 判断一组儿女/兄妹是否需要人工「调整排行」入口：
 * - 少于 2 人：不需要；
 * - 全员均有出生年份且互不相同：系统已按生年唯一确定长幼，隐藏入口；
 * - 存在至少一人无出生年份，或存在同年出生（如双胞胎）：允许人工调整排行。
 */
export function needsManualRankReorder(
  items: readonly Pick<ChildBirthOrderEntry, "birthYear">[],
): boolean {
  if (items.length < 2) return false;
  const seenYears = new Set<number>();
  for (const item of items) {
    if (
      typeof item.birthYear !== "number" ||
      !Number.isFinite(item.birthYear)
    ) {
      return true;
    }
    if (seenYears.has(item.birthYear)) {
      return true;
    }
    seenYears.add(item.birthYear);
  }
  return false;
}

/**
 * 校验给定顺序中，所有已记录出生年份的成员是否满足非递减（早生在前，同年可互换）。
 * 若存在「晚生排在早生之前」，返回首个冲突对及面向用户的中文提示。
 */
export function findBirthYearOrderConflict(
  orderedItems: readonly ChildBirthOrderEntry[],
): BirthYearOrderConflict | null {
  let maxSoFar: { id: string; displayName: string; birthYear: number } | null =
    null;
  for (const item of orderedItems) {
    if (
      typeof item.birthYear !== "number" ||
      !Number.isFinite(item.birthYear)
    ) {
      continue;
    }
    const name = item.displayName?.trim() || "该成员";
    if (maxSoFar && item.birthYear < maxSoFar.birthYear) {
      return {
        earlierInList: maxSoFar,
        laterInList: {
          id: item.id,
          displayName: name,
          birthYear: item.birthYear,
        },
        message: `${maxSoFar.displayName}（${maxSoFar.birthYear}年）出生晚于${name}（${item.birthYear}年），不能排在其前面；如需调整请先修改出生日期`,
      };
    }
    if (!maxSoFar || item.birthYear > maxSoFar.birthYear) {
      maxSoFar = {
        id: item.id,
        displayName: name,
        birthYear: item.birthYear,
      };
    }
  }
  return null;
}
