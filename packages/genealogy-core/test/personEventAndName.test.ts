import { describe, expect, it } from "vitest";
import {
  buildInlinePersonAggregateCommand,
  buildPersonTimelineFacts,
  getEventFieldVisibility,
  getEventLifecycleBand,
  normalizeEventWritePatch,
  resolveEventPlaceText,
  resolvePersonNameKind,
  resolvePersonNameLabel,
  resolvePersonNameSemantics,
  SECONDARY_NAME_LABELS,
} from "../src/index";

describe("personEventModel & personNameTaxonomy (Candidate 07)", () => {
  it("prefers flat place over structuredPlace and falls back when flat place is absent", () => {
    expect(
      resolveEventPlaceText({
        place: " 北京市海淀区 ",
        structuredPlace: { province: "河北省", city: "保定市" },
      }),
    ).toBe("北京市海淀区");
    expect(
      resolveEventPlaceText({
        place: null,
        structuredPlace: { province: "四川省", city: "成都市" },
      }),
    ).toBe("四川省成都市");
    expect(resolveEventPlaceText({ place: "", structuredPlace: null })).toBe(
      "",
    );
  });

  it("normalizes API event place writes so structuredPlace-only writes populate place", () => {
    const fromStructured = normalizeEventWritePatch({
      structuredPlace: { province: "浙江省", city: "杭州市" },
    });
    expect(fromStructured.hasPlace).toBe(true);
    expect(fromStructured.place).toBe("浙江省杭州市");

    const fromFlat = normalizeEventWritePatch({
      place: "  上海  ",
      structuredPlace: null,
    });
    expect(fromFlat.hasPlace).toBe(true);
    expect(fromFlat.place).toBe("上海");
    expect(fromFlat.hasStructuredPlace).toBe(true);
    expect(fromFlat.structuredPlace).toBeNull();
  });

  it("renders Web-edited flat place in buildPersonTimelineFacts when structuredPlace is null", () => {
    const rows = buildPersonTimelineFacts({
      id: "p1",
      displayName: "张明",
      sex: "male",
      isLiving: false,
      birthYear: 1920,
      deathYear: 1990,
      events: [
        {
          id: "e-birth",
          type: "birth",
          place: "杭州",
          structuredPlace: null,
        },
        {
          id: "e-career",
          type: "career",
          place: "南京",
          structuredPlace: null,
          description: "任职",
        },
        {
          id: "e-death",
          type: "death",
          place: "北京",
          structuredPlace: null,
        },
      ],
    });
    expect(rows.find((r) => r.eventType === "birth")?.placeText).toBe("杭州");
    expect(rows.find((r) => r.eventType === "career")?.placeText).toBe("南京");
    expect(rows.find((r) => r.eventType === "death")?.placeText).toBe("北京");
  });

  it("enforces ADR-0158 field visibility matrix", () => {
    expect(getEventFieldVisibility("birth")).toEqual({
      showCause: false,
      showAgency: false,
      showDescription: false,
    });
    expect(getEventFieldVisibility("death")).toEqual({
      showCause: true,
      showAgency: false,
      showDescription: false,
    });
    expect(getEventFieldVisibility("divorce")).toEqual({
      showCause: true,
      showAgency: false,
      showDescription: true,
    });
    expect(getEventFieldVisibility("career")).toEqual({
      showCause: false,
      showAgency: true,
      showDescription: true,
    });
  });

  it("unifies PersonName kind/label taxonomy including common→又名, title and custom labels", () => {
    expect(SECONDARY_NAME_LABELS.common).toBe("又名");
    expect(SECONDARY_NAME_LABELS.title).toBe("头衔");
    expect(resolvePersonNameKind("又名")).toBe("common");
    expect(resolvePersonNameKind("常用名")).toBe("common");
    expect(resolvePersonNameKind("别名")).toBe("aka");
    expect(resolvePersonNameKind("封爵")).toBe("title");
    expect(resolvePersonNameKind("小字")).toBe("milk");
    expect(resolvePersonNameLabel("common", null)).toBe("又名");
    expect(resolvePersonNameLabel("common", "常用名")).toBe("又名");
    expect(resolvePersonNameLabel("title", null)).toBe("头衔");
    expect(resolvePersonNameLabel("title", "封号")).toBe("头衔");
    expect(resolvePersonNameLabel("other", "庙号")).toBe("庙号");

    expect(
      resolvePersonNameSemantics({ kind: "other", label: "庙号", value: "太祖" }),
    ).toMatchObject({
      bioSlot: "temple",
      strippedValue: "庙号太祖",
    });
    expect(
      resolvePersonNameSemantics({ kind: "posthumous", value: "谥文正" }),
    ).toMatchObject({
      bioSlot: "posthumous",
      strippedValue: "文正",
    });
  });

  it("forwards custom label on inline name create/update commands", () => {
    const created = buildInlinePersonAggregateCommand(
      { id: "p1", version: 2 },
      "basicInfo",
      { group: "name", code: "other", customLabel: "庙号", value: "太祖" },
    );
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.payload?.names?.create?.[0]).toEqual({
        kind: "other",
        value: "太祖",
        label: "庙号",
        isPrimary: false,
      });
    }

    const updated = buildInlinePersonAggregateCommand(
      { id: "p1", version: 2 },
      "basicInfo",
      {
        rawId: "n1",
        group: "name",
        code: "other",
        customLabel: "尊号",
        value: "圣祖",
      },
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.payload?.names?.update?.[0]).toEqual({
        id: "n1",
        kind: "other",
        value: "圣祖",
        label: "尊号",
      });
    }
  });

  it("enforces 6-band lifecycle order even when birth/death/cremation/burial are undated", () => {
    expect(getEventLifecycleBand({ eventType: "birth" })).toBe(0);
    expect(getEventLifecycleBand({ eventType: "education" })).toBe(1);
    expect(getEventLifecycleBand({ eventType: "career" })).toBe(1);
    expect(getEventLifecycleBand({ eventType: "death" })).toBe(2);
    expect(getEventLifecycleBand({ eventType: "cremation" })).toBe(3);
    expect(getEventLifecycleBand({ eventType: "burial" })).toBe(4);
    expect(getEventLifecycleBand({ eventType: "reburial" })).toBe(5);

    const rows = buildPersonTimelineFacts({
      id: "p-order",
      displayName: "陈公",
      sex: "male",
      isLiving: false,
      events: [
        {
          id: "e-reburial",
          type: "reburial",
          structuredDate: {
            calendar: "gregorian",
            precision: "exact",
            date: "2020-04-05",
            parts: { year: 2020, month: 4, day: 5 },
          },
          place: "新山公墓",
        },
        {
          id: "e-burial",
          type: "burial",
          place: "祖茔",
        },
        {
          id: "e-cremation",
          type: "cremation",
          place: "殡仪馆",
        },
        {
          id: "e-career",
          type: "career",
          description: "从商",
        },
        {
          id: "e-edu",
          type: "education",
          description: "私塾",
        },
      ],
    });

    expect(rows.map((r) => r.eventType)).toEqual([
      "birth",
      "education",
      "career",
      "death",
      "cremation",
      "burial",
      "reburial",
    ]);
  });
});
