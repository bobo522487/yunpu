import { describe, expect, it } from "vitest";
import { computeProjectStats } from "./stats-aggregator";

describe("computeProjectStats (ADR-0143)", () => {
  it("aggregates totals, sex ratio, completeness, lineage distribution, and sorted generations", () => {
    const result = computeProjectStats({
      persons: [
        {
          lineageId: "lin-1",
          sex: "male",
          isLiving: true,
          birthYear: 1990,
          biography: "生于桐梓",
          avatarAssetId: "asset-1",
        },
        {
          lineageId: "lin-1",
          sex: "female",
          isLiving: false,
          birthYear: 1935,
          biography: "   ",
          avatarAssetId: "asset-2",
        },
        {
          lineageId: "lin-2",
          sex: "unknown",
          isLiving: true,
          birthYear: null,
          biography: null,
          avatarAssetId: null,
        },
      ],
      lineages: [
        { id: "lin-2", name: "二房支系" },
        { id: "lin-1", name: "长房支系" },
        { id: "lin-3", name: "空支系" },
      ],
      generations: [
        { generation: 22, count: 1 },
        { generation: 20, count: 2 },
        { generation: 21, count: 0 },
      ],
      memberCount: 5,
      boundMemberCount: 3,
      pendingJoinRequestCount: 2,
      articleCount: 4,
      bookCount: 1,
    });

    expect(result.totalPersons).toBe(3);
    expect(result.livingCount).toBe(2);
    expect(result.deceasedCount).toBe(1);
    expect(result.lineageCount).toBe(3);
    expect(result.memberCount).toBe(5);
    expect(result.boundMemberCount).toBe(3);
    expect(result.pendingJoinRequestCount).toBe(2);
    expect(result.articleCount).toBe(4);
    expect(result.bookCount).toBe(1);
    expect(result.sexDistribution).toEqual({ male: 1, female: 1, unknown: 1 });
    expect(result.completeness).toEqual({
      withBirthYear: 2,
      withBiography: 1,
      withAvatar: 2,
    });
    expect(result.lineageDistribution).toEqual([
      { lineageId: "lin-1", name: "长房支系", count: 2 },
      { lineageId: "lin-2", name: "二房支系", count: 1 },
      { lineageId: "lin-3", name: "空支系", count: 0 },
    ]);
    expect(result.generationDistribution).toEqual([
      { generation: 20, count: 2 },
      { generation: 22, count: 1 },
    ]);
  });

  it("handles empty family gracefully", () => {
    const result = computeProjectStats({
      persons: [],
      lineages: [],
      generations: [],
      memberCount: 1,
      boundMemberCount: 0,
      pendingJoinRequestCount: 0,
      articleCount: 0,
      bookCount: 0,
    });

    expect(result.totalPersons).toBe(0);
    expect(result.lineageDistribution).toEqual([]);
    expect(result.generationDistribution).toEqual([]);
  });
});
