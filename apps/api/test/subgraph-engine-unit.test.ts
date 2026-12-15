import { describe, expect, it } from "vitest";
import {
  applyPrimaryDisplayNames,
  type PersonRawRow,
  resolvePersonDisplayName,
} from "../src/modules/person/person-views";
import { resolveSubgraphDisplayName } from "../src/modules/person/subgraph-engine";

function makeRawRow(overrides: Partial<PersonRawRow>): PersonRawRow {
  return {
    id: "p-1",
    projectId: "proj-1",
    lineageId: "lin-1",
    sex: "male",
    surname: "陈",
    displayName: "",
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    biographyManual: false,
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
    privacyLevel: "clan",
    mergedIntoId: null,
    extras: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("person displayName resolution seam", () => {
  it("prefers primary person_name value over stored displayName and surname", () => {
    expect(resolvePersonDisplayName("陈兴恕", "陈", "陈")).toBe("陈兴恕");
    expect(resolveSubgraphDisplayName("陈兴恕", "陈", "陈")).toBe("陈兴恕");
  });

  it("falls back to stored person.displayName when primary person_name is absent", () => {
    expect(resolvePersonDisplayName(undefined, "陈兴恕", "陈")).toBe("陈兴恕");
    expect(resolvePersonDisplayName("   ", "陈兴恕", "陈")).toBe("陈兴恕");
  });

  it("falls back to surname and then empty string when both name sources are blank", () => {
    expect(resolvePersonDisplayName(null, "", "陈")).toBe("陈");
    expect(resolvePersonDisplayName(null, null, null)).toBe("");
  });

  it("applies primary names across base rows without clobbering stored displayName", () => {
    const rows: PersonRawRow[] = [
      makeRawRow({ id: "p-1", displayName: "旧名", surname: "陈" }),
      makeRawRow({ id: "p-2", displayName: "陈仲谋", surname: "陈" }),
      makeRawRow({ id: "p-3", displayName: "", surname: "林" }),
    ];
    const primaryNames = new Map<string, string>([["p-1", "陈兴恕"]]);
    const resolved = applyPrimaryDisplayNames(rows, primaryNames);

    expect(resolved.map((p) => p.displayName)).toEqual([
      "陈兴恕",
      "陈仲谋",
      "林",
    ]);
  });
});
