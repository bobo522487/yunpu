import { describe, expect, it } from "vitest";
import {
  buildPersonDetailAttributes,
  buildPersonFamilyGroups,
  buildPersonTimelineFacts,
  buildTopology,
  formatDetailDateText,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveAttributeLabel,
  resolveEventTitle,
  resolveParentChildRelationLabel,
  resolveRelationKindFromChineseLabel,
  resolveSiblingLabel,
  resolveSpouseRowInfo,
} from "../src/index";

describe("genealogy-core personDetail", () => {
  it("maps all 13 traditional parent-child labels and historical aliases cleanly", () => {
    expect(PARENT_CHILD_RELATION_OPTIONS).toHaveLength(13);
    expect(resolveRelationKindFromChineseLabel("抱子")).toBe("adoptive_parent");
    expect(resolveRelationKindFromChineseLabel("兼祧")).toBe("ritual_heir");
    expect(resolveRelationKindFromChineseLabel("奉祀")).toBe("ritual_heir");
    expect(resolveRelationKindFromChineseLabel("抚子")).toBe("foster_parent");
    expect(resolveRelationKindFromChineseLabel("继子")).toBe("step_parent");
    expect(resolveRelationKindFromChineseLabel("无")).toBe("biological_parent");
    expect(resolveRelationKindFromChineseLabel("过继")).toBe("ritual_heir");
    expect(resolveRelationKindFromChineseLabel("妻子")).toBe("spouse");
    expect(resolveParentChildRelationLabel("ritual_heir", "出祧")).toBe("出祧");
    expect(resolveParentChildRelationLabel("ritual_heir", "")).toBe("承嗣");
  });

  it("derives 4 family groups with 2-char sibling labels, spouse marriage date/divorce, and custom formatDate adapter", () => {
    const persons = [
      { id: "p-dad", displayName: "张父", surname: "张", sex: "male" as const, birthYear: 1930, deathYear: 2010, isLiving: false },
      { id: "p-bro", displayName: "张兄", surname: "张", sex: "male" as const, birthYear: 1958, isLiving: true },
      { id: "p-me", displayName: "张明", surname: "张", sex: "male" as const, birthYear: 1962, isLiving: true },
      { id: "p-wife", displayName: "李氏", surname: "李", sex: "female" as const, birthYear: 1964, isLiving: true },
      { id: "p-son", displayName: "张子", surname: "张", sex: "male" as const, birthYear: 1990, isLiving: true },
    ];
    const relations = [
      { id: "r1", fromPersonId: "p-dad", toPersonId: "p-bro", kind: "biological_parent" as const, sortOrder: 1 },
      { id: "r2", fromPersonId: "p-dad", toPersonId: "p-me", kind: "biological_parent" as const, sortOrder: 2, toRoleLabel: "出嗣" },
      { id: "r3", fromPersonId: "p-me", toPersonId: "p-wife", kind: "spouse" as const, sortOrder: 1 },
      { id: "r4", fromPersonId: "p-me", toPersonId: "p-son", kind: "adoptive_parent" as const, sortOrder: 1, toRoleLabel: "抱子" },
    ];
    const topology = buildTopology({ persons, relations });
    const events = [
      {
        id: "e-mar",
        relationId: "r3",
        type: "marriage",
        structuredDate: { kind: "date", calendar: "gregorian", parts: { year: 1988, month: 5, day: 1 } },
      },
      {
        id: "e-div",
        relationId: "r3",
        type: "divorce",
        structuredDate: { kind: "date", calendar: "gregorian", parts: { year: 1999 } },
      },
    ];

    const groups = buildPersonFamilyGroups("p-me", topology, "张", events, relations);
    expect(groups.parents[0]?.relationLabel).toBe("出嗣");
    expect(groups.siblings[0]?.relationLabel).toBe("兄长");
    expect(groups.spouses[0]).toMatchObject({
      id: "p-wife",
      lifespan: "1988年5月1日",
      relationLabel: "离婚",
      relationId: "r3",
    });
    expect(groups.children[0]?.relationLabel).toBe("抱子");

    // Verify custom formatDate adapter seam (e.g., Web's formatGenealogyDate)
    const customGroups = buildPersonFamilyGroups(
      "p-me",
      topology,
      "张",
      events,
      relations,
      { formatDate: () => "CUSTOM-1988" },
    );
    expect(customGroups.spouses[0]?.lifespan).toBe("CUSTOM-1988");

    // Current marriage leaves relationLabel empty
    expect(
      resolveSpouseRowInfo("r3", [events[0]], formatDetailDateText),
    ).toEqual({ marriageDate: "1988年5月1日", relationLabel: "" });
    expect(
      resolveSiblingLabel({ birthYear: 1965, sex: "female" }, { birthYear: 1962 }, null, null),
    ).toBe("妹妹");
  });

  it("builds sorted timeline facts and 7-kind attributes cleanly", () => {
    const person = {
      id: "p1",
      displayName: "张三丰",
      sex: "male" as const,
      birthYear: 1920,
      deathYear: 2000,
      isLiving: false,
      events: [
        {
          id: "e-burial",
          type: "burial",
          structuredDate: { kind: "date", calendar: "gregorian", parts: { year: 2000, month: 12 } },
        },
        {
          id: "e-edu",
          type: "education",
          structuredDate: { kind: "date", calendar: "gregorian", parts: { year: 1938 } },
          structuredPlace: { kind: "structured", province: "湖北", city: "十堰" },
          description: "武当山求学",
        },
        {
          id: "e-other",
          type: "other",
          subType: "授徒",
          description: "收徒七人",
        },
      ],
      attributes: [
        { id: "a1", kind: "occupation", valuePlain: "道士" },
        { id: "a2", kind: "custom", label: "特长", valuePlain: "太极" },
      ],
    };

    const facts = buildPersonTimelineFacts(person, { persons: [person] });
    expect(facts.map((f) => f.eventType)).toEqual([
      "birth",
      "education",
      "other",
      "death",
      "burial",
    ]);
    expect(facts[1]).toMatchObject({
      title: "求学",
      ageLabel: "18岁",
      placeText: "湖北十堰",
    });
    expect(facts[2]?.title).toBe("授徒");
    expect(resolveEventTitle("other", "修谱")).toBe("修谱");
    expect(resolveAttributeLabel("address", "")).toBe("地址");

    const attrs = buildPersonDetailAttributes(person);
    expect(attrs).toEqual({
      totalCount: 2,
      rows: [
        { id: "a1", kind: "occupation", label: "职业", value: "道士" },
        { id: "a2", kind: "custom", label: "特长", value: "太极" },
      ],
    });
  });
});
