import { describe, expect, it } from "vitest";
import {
  buildDetailLifeSummary,
  buildDetailPhotoRows,
  buildDetailVitals,
  buildUnifiedBasicInfoRows,
  COUPLE_EVENT_TYPE_SET,
  emptyAddForm,
  emptyEditForm,
  enrichEditorTimelineFacts,
  extractEditorDateText,
  extractEditorPlaceText,
  isUnauthorizedApiError,
  isVersionConflictApiError,
  resolveEditorMediaUrl,
  toEditForm,
} from "../src/personEditor";

describe("genealogy-core personEditor pure helpers", () => {
  it("extracts structured date/place text and formats vitals + life summary with age bounds", () => {
    expect(
      extractEditorDateText({
        structuredDate: { parts: { year: 1920, month: 3, day: 5 } },
      }),
    ).toBe("1920-03-05");
    expect(
      extractEditorPlaceText({
        structuredPlace: { province: "贵州", city: "遵义", district: "桐梓" },
      }),
    ).toBe("贵州遵义桐梓");

    const vitals = buildDetailVitals(
      { id: "p1", displayName: "陈甲", birthYear: 1900, deathYear: 1980 },
      {
        id: "p1",
        displayName: "陈甲",
        sex: "male",
        isLiving: false,
        generationWord: "兴",
        birthYear: 1900,
        deathYear: 1980,
        events: [
          {
            id: "ev-birth",
            type: "birth",
            structuredDate: { originalText: "1900-02-01" },
            structuredPlace: { originalText: "桐梓" },
          },
        ],
      },
    );
    expect(vitals.generationWordText).toBe("兴字辈");
    expect(vitals.birth.hasValue).toBe(true);
    expect(vitals.death.dateText).toBe("1980年");

    const normalSummary = buildDetailLifeSummary({
      sex: "male",
      birthYear: 1900,
      deathYear: 1980,
    });
    expect(normalSummary.detailAgeLabel).toBe("享年 80 岁");
    expect(normalSummary.detailLifeText).toBe("1900年生 · 1980年卒 · 享年 80 岁");

    const invalidAge = buildDetailLifeSummary({
      sex: "unknown",
      birthYear: 1800,
      deathYear: 2020,
    });
    expect(invalidAge.detailAgeLabel).toBe("");
  });

  it("builds basic info, photo URLs, enriched timeline facts, and edit/add forms", () => {
    const basicRows = buildUnifiedBasicInfoRows(
      {
        names: [
          { id: "n1", isPrimary: true, kind: "common", value: "主名" },
          { id: "n2", isPrimary: false, kind: "zi", value: "子修" },
        ],
        attributes: [{ id: "a1", kind: "occupation", label: "职业" }],
      },
      [{ id: "a1", kind: "occupation", label: "职业", value: "教师" }],
    );
    expect(basicRows.map((r) => [r.kind, r.label, r.value])).toEqual([
      ["name", "字", "子修"],
      ["attribute", "职业", "教师"],
    ]);

    expect(
      resolveEditorMediaUrl("/uploads/a.jpg", "https://cdn.example.com/media"),
    ).toBe("https://cdn.example.com/uploads/a.jpg");
    expect(resolveEditorMediaUrl("javascript:alert(1)", "https://cdn.example.com")).toBe("");
    const photos = buildDetailPhotoRows(
      null,
      [{ id: "m1", objectKey: "dir/照 片.jpg", caption: "合影" }],
      "https://cdn.example.com/media/",
    );
    expect(photos).toEqual([
      {
        id: "m1",
        url: "https://cdn.example.com/media/%E7%85%A7%20%E7%89%87.jpg",
        caption: "合影",
      },
    ]);

    expect(COUPLE_EVENT_TYPE_SET.has("marriage")).toBe(true);
    const enriched = enrichEditorTimelineFacts(
      [{ id: "e1" }, { id: "e2" }],
      [
        { id: "e1", type: "career" },
        { id: "e2", type: "marriage" },
      ],
    );
    expect(enriched).toEqual([
      { id: "e1", editable: true, rawType: "career" },
      { id: "e2", editable: false, rawType: "marriage" },
    ]);

    expect(emptyEditForm().sex).toBe("unknown");
    expect(emptyAddForm().sex).toBe("male");
    expect(toEditForm({ displayName: "陈甲", birthYear: 1990 })).toMatchObject({
      displayName: "陈甲",
      birthYear: "1990",
      isLiving: true,
    });
  });

  it("classifies 401 UNAUTHORIZED and 409 VERSION_CONFLICT errors consistently", () => {
    expect(isUnauthorizedApiError({ code: "UNAUTHORIZED" })).toBe(true);
    expect(isUnauthorizedApiError({ statusCode: 401 })).toBe(true);
    expect(isUnauthorizedApiError({ statusCode: 500 })).toBe(false);

    expect(isVersionConflictApiError({ code: "VERSION_CONFLICT" })).toBe(true);
    expect(isVersionConflictApiError({ statusCode: 409 })).toBe(true);
    expect(isVersionConflictApiError({ code: "BAD_REQUEST", statusCode: 400 })).toBe(false);
  });
});
