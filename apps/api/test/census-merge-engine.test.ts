import type { CensusExistingPersonSnapshot } from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  buildGenealogyDateFromCensusText,
  computeMemberMergePlan,
  extractYearFromCensusDateText,
  scoreDuplicateCandidates,
} from "../src/modules/census/merge-engine";

const baseExisting: CensusExistingPersonSnapshot = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "林明远",
  sex: "male",
  generationWord: "明",
  courtesyName: null,
  artName: null,
  isLiving: true,
  birthYear: 1986,
  deathYear: null,
  education: null,
  occupation: "工程师",
  currentResidence: null,
  biography: null,
  phoneMasked: "138****8888",
  idCardMasked: null,
  avatarAssetId: null,
};

describe("census merge-engine", () => {
  it("extracts years and builds structured genealogy dates", () => {
    expect(extractYearFromCensusDateText("1986-05-12")).toBe(1986);
    expect(extractYearFromCensusDateText("1986年5月")).toBe(1986);
    expect(extractYearFromCensusDateText("约清同治年间")).toBeNull();

    expect(buildGenealogyDateFromCensusText("1986-05-12")).toEqual({
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "day",
      parts: { year: 1986, month: 5, day: 12 },
      originalText: "1986-05-12",
    });
    expect(buildGenealogyDateFromCensusText("约 1920 年代")).toEqual({
      schemaVersion: 1,
      kind: "phrase",
      originalText: "约 1920 年代",
    });
  });

  it("scores duplicate candidates prioritizing exact same-lineage name and anchor proximity", () => {
    const candidates: CensusExistingPersonSnapshot[] = [
      baseExisting,
      {
        ...baseExisting,
        id: "00000000-0000-4000-8000-000000000002",
        displayName: "林明远",
        birthYear: 1990,
      },
      {
        ...baseExisting,
        id: "00000000-0000-4000-8000-000000000003",
        displayName: "林明华",
        birthYear: 1988,
      },
    ];

    const ranked = scoreDuplicateCandidates(
      {
        displayName: "林明远",
        sex: "male",
        generationWord: "明",
        birthDate: "1986-05-12",
      },
      candidates,
      {
        anchorNeighborIds: new Set(["00000000-0000-4000-8000-000000000002"]),
      },
    );

    expect(ranked).toHaveLength(2);
    // Anchor neighbor (+30) beats birthYear match (+20)
    expect(ranked[0]?.id).toBe("00000000-0000-4000-8000-000000000002");
    expect(ranked[0]?.matchReasons).toContain("同谱系图同名");
    expect(ranked[0]?.matchReasons).toContain("锚点邻近节点");
    expect(ranked[1]?.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(ranked[1]?.matchReasons).toContain("出生年份一致");
  });

  it("defaults to blank-fill first and preserves conflicting non-empty fields unless explicitly overridden", () => {
    const plan = computeMemberMergePlan(
      {
        displayName: "林明远（新）",
        sex: "male",
        generationWord: "德",
        courtesyName: "致远",
        artName: null,
        isLiving: true,
        birthDate: "1988-01-01",
        deathDate: null,
        education: "硕士",
        occupation: "架构师",
        currentResidence: "福建福州",
        biography: "热爱修谱",
        phone: "13900001111",
        idCard: "350100198605121234",
        avatarMediaId: "00000000-0000-4000-8000-000000000099",
      },
      baseExisting,
      [],
    );

    // Blank fields are auto-filled
    expect(plan.fieldDispositions.courtesyName).toBe("fill_blank");
    expect(plan.courtesyName).toBe("致远");
    expect(plan.fieldDispositions.education).toBe("fill_blank");
    expect(plan.fieldDispositions.currentResidence).toBe("fill_blank");
    expect(plan.currentResidence).toBe("福建福州");
    expect(plan.fieldDispositions.biography).toBe("fill_blank");
    expect(plan.corePatch.biography).toBe("热爱修谱");
    expect(plan.fieldDispositions.idCard).toBe("fill_blank");
    expect(plan.fieldDispositions.avatarMediaId).toBe("fill_blank");
    expect(plan.avatarMediaId).toBe("00000000-0000-4000-8000-000000000099");

    // Non-empty conflicting fields are preserved by default
    expect(plan.fieldDispositions.displayName).toBe("conflict_kept");
    expect(plan.primaryNameValue).toBeNull();
    expect(plan.fieldDispositions.generationWord).toBe("conflict_kept");
    expect(plan.corePatch.generationWord).toBeUndefined();
    expect(plan.fieldDispositions.occupation).toBe("conflict_kept");
    expect(plan.fieldDispositions.phone).toBe("conflict_kept");
    expect(plan.fieldDispositions.birthDate).toBe("conflict_kept");

    expect(plan.attributes).toEqual([
      { kind: "education_level", value: "硕士" },
      { kind: "id_card", value: "350100198605121234" },
    ]);
  });

  it("applies field-level checkbox overrides and enforces life-year consistency", () => {
    const plan = computeMemberMergePlan(
      {
        displayName: "林明远（修订）",
        sex: "male",
        generationWord: "德",
        isLiving: false,
        birthDate: "1985-03-01",
        deathDate: "2024-08-15",
        occupation: "架构师",
        phone: "13900001111",
      },
      baseExisting,
      ["displayName", "occupation", "phone", "birthDate"],
    );

    expect(plan.fieldDispositions.displayName).toBe("override");
    expect(plan.primaryNameValue).toBe("林明远（修订）");
    expect(plan.fieldDispositions.occupation).toBe("override");
    expect(plan.fieldDispositions.phone).toBe("override");
    expect(plan.fieldDispositions.birthDate).toBe("override");
    expect(plan.corePatch.birthYear).toBe(1985);
    // deathDate was blank -> fill_blank automatically sets deathYear and isLiving=false
    expect(plan.fieldDispositions.deathDate).toBe("fill_blank");
    expect(plan.corePatch.deathYear).toBe(2024);
    expect(plan.corePatch.isLiving).toBe(false);
    expect(plan.attributes).toEqual([
      { kind: "occupation", value: "架构师" },
      { kind: "phone", value: "13900001111" },
    ]);
  });
});
