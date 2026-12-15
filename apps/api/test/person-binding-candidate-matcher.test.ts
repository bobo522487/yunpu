import { describe, expect, it } from "vitest";
import {
  type RawCandidateRecord,
  rankBindingCandidates,
  scoreBindingCandidate,
} from "../src/modules/person-binding/candidate-matcher";

function makeRecord(overrides: Partial<RawCandidateRecord> = {}): RawCandidateRecord {
  return {
    personId: "11111111-1111-4111-8111-111111111111",
    lineageId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    lineageName: "大房支系",
    displayName: "陈伟",
    secondaryNames: [],
    sex: "male",
    isLiving: true,
    birthYear: 1990,
    deathYear: null,
    generationWord: "守",
    generation: 18,
    fatherName: "陈建国",
    motherName: "李秀兰",
    spouseNames: [],
    childrenCount: 0,
    isBound: false,
    ...overrides,
  };
}

describe("ADR-0094 person-binding candidate matcher", () => {
  it("ranks exact multi-field match across multiple lineages ahead of namesakes", () => {
    const records: RawCandidateRecord[] = [
      makeRecord({
        personId: "p-deceased",
        lineageId: "lin-1",
        lineageName: "大房支系",
        isLiving: false,
        birthYear: 1930,
        deathYear: 2005,
        fatherName: "陈德明",
      }),
      makeRecord({
        personId: "p-other-branch",
        lineageId: "lin-2",
        lineageName: "二房支系",
        birthYear: 1989, // ±1 year tolerance
        fatherName: "陈志强",
      }),
      makeRecord({
        personId: "p-exact",
        lineageId: "lin-3",
        lineageName: "迁川支系",
        birthYear: 1991, // within ±2 years of 1990
        fatherName: "陈建国",
      }),
      makeRecord({
        personId: "p-bound",
        lineageId: "lin-1",
        lineageName: "大房支系",
        birthYear: 1990,
        fatherName: "陈建国",
        isBound: true,
      }),
    ];

    const result = rankBindingCandidates(
      records,
      { q: "陈伟", sex: "male", birthYear: 1990, fatherName: "陈建国" },
      20,
    );

    expect(result.candidates.map((c) => c.personId)).toEqual([
      "p-exact",
      "p-other-branch",
      "p-bound",
      "p-deceased",
    ]);
    expect(result.candidates[0]?.matchReasons).toEqual([
      "姓名精确匹配",
      "父亲姓名一致",
      "出生年相近",
      "性别一致",
    ]);
    expect(result.lineages).toEqual([
      { id: "lin-1", name: "大房支系", count: 2 },
      { id: "lin-3", name: "迁川支系", count: 1 },
      { id: "lin-2", name: "二房支系", count: 1 },
    ]);
  });

  it("does not eliminate candidates when optional fields are missing in genealogy", () => {
    const sparse = makeRecord({
      birthYear: null,
      fatherName: null,
      sex: "unknown",
    });
    const scored = scoreBindingCandidate(sparse, {
      q: "陈伟",
      sex: "male",
      birthYear: 1992,
      fatherName: "陈建国",
    });
    expect(scored.score).toBe(160); // 100 living unbound + 60 exact name
    expect(scored.matchReasons).toEqual(["姓名精确匹配"]);
  });
});
