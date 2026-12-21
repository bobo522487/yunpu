import type { ProjectStats } from "@yunpu/shared";

export interface RawPersonStatRow {
  lineageId: string;
  sex: string;
  isLiving: boolean;
  birthYear: number | null;
  biography: string | null;
  avatarAssetId: string | null;
}

export interface RawLineageRow {
  id: string;
  name: string;
}

export interface RawGenerationRow {
  generation: number;
  count: number;
}

/**
 * 纯函数聚合全家族统计口径（ADR-0143 §3），零外部依赖以便单元测试覆盖边界。
 */
export function computeProjectStats(input: {
  persons: readonly RawPersonStatRow[];
  lineages: readonly RawLineageRow[];
  generations: readonly RawGenerationRow[];
  memberCount: number;
  boundMemberCount: number;
  pendingJoinRequestCount: number;
  articleCount: number;
  bookCount: number;
}): ProjectStats {
  let livingCount = 0;
  let deceasedCount = 0;
  let male = 0;
  let female = 0;
  let unknown = 0;
  let withBirthYear = 0;
  let withBiography = 0;
  let withAvatar = 0;

  const lineageCountMap = new Map<string, number>();
  for (const row of input.persons) {
    if (row.isLiving) livingCount += 1;
    else deceasedCount += 1;

    if (row.sex === "male") male += 1;
    else if (row.sex === "female") female += 1;
    else unknown += 1;

    if (typeof row.birthYear === "number") withBirthYear += 1;
    if (row.biography && row.biography.trim().length > 0) withBiography += 1;
    if (row.avatarAssetId) withAvatar += 1;

    lineageCountMap.set(
      row.lineageId,
      (lineageCountMap.get(row.lineageId) ?? 0) + 1,
    );
  }

  const lineageDistribution = input.lineages
    .map((item) => ({
      lineageId: item.id,
      name: item.name,
      count: lineageCountMap.get(item.id) ?? 0,
    }))
    .sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hans-CN"),
    );

  const generationDistribution = input.generations
    .filter((g) => Number.isFinite(g.generation) && g.count > 0)
    .map((g) => ({
      generation: Number(g.generation),
      count: Number(g.count),
    }))
    .sort((a, b) => a.generation - b.generation);

  return {
    totalPersons: input.persons.length,
    livingCount,
    deceasedCount,
    lineageCount: input.lineages.length,
    memberCount: input.memberCount,
    boundMemberCount: input.boundMemberCount,
    pendingJoinRequestCount: input.pendingJoinRequestCount,
    articleCount: input.articleCount,
    bookCount: input.bookCount,
    sexDistribution: { male, female, unknown },
    completeness: { withBirthYear, withBiography, withAvatar },
    lineageDistribution,
    generationDistribution,
  };
}
