import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  toChineseGeneration,
  getPersonSealChar,
  getPersonTone,
  buildTreeLayout,
  computeSimpleKinshipLabel,
  formatPersonBiography,
} = require("../../apps/miniprogram/lib/tree-layout.js") as {
  toChineseGeneration: (gen: number) => string;
  getPersonSealChar: (name: string) => string;
  getPersonTone: (person: Record<string, unknown>) => string;
  buildTreeLayout: (
    persons: Array<Record<string, unknown>>,
    relations: Array<Record<string, unknown>>,
    options?: Record<string, unknown>,
  ) => {
    units: Array<{
      id: string;
      generation: number;
      members: Array<{ id: string; displayName: string; tone: string }>;
      x: number;
      y: number;
      width: number;
    }>;
    connectors: Array<{ x: number; y: number; width: number; height: number }>;
    generationRuler: Array<{ generation: number; label: string; y: number }>;
    width: number;
    height: number;
    focusPoint: { x: number; y: number };
  };
  computeSimpleKinshipLabel: (
    fromId: string,
    toId: string,
    persons: Array<Record<string, unknown>>,
    relations: Array<Record<string, unknown>>,
  ) => string;
  formatPersonBiography: (
    person: Record<string, unknown>,
    genLabel?: string,
  ) => string;
};

describe("miniprogram tree-layout", () => {
  const samplePersons = [
    {
      id: "p1",
      displayName: "张三丰",
      sex: "male",
      isLiving: false,
      birthYear: 1373,
    },
    {
      id: "p2",
      displayName: "张老大",
      sex: "male",
      isLiving: true,
      relationTitle: "长子",
    },
    {
      id: "p3",
      displayName: "张翠山",
      sex: "male",
      isLiving: true,
      relationTitle: "次子",
    },
    {
      id: "p4",
      displayName: "殷素素",
      sex: "female",
      isLiving: true,
      birthYear: 1399,
    },
  ];
  const sampleRelations = [
    { fromPersonId: "p1", toPersonId: "p2", kind: "biological_parent" },
    { fromPersonId: "p1", toPersonId: "p3", kind: "biological_parent" },
    { fromPersonId: "p3", toPersonId: "p4", kind: "spouse" },
  ];

  it("formats Chinese generation labels, seal char, and 3-color tones", () => {
    expect(toChineseGeneration(1)).toBe("第一世");
    expect(toChineseGeneration(10)).toBe("第十世");
    expect(toChineseGeneration(24)).toBe("第二十四世");
    expect(getPersonSealChar("张翠山")).toBe("山");
    expect(getPersonTone({ sex: "male", isLiving: true })).toBe("male");
    expect(getPersonTone({ sex: "female", isLiving: true })).toBe("female");
    expect(getPersonTone({ sex: "male", isLiving: false })).toBe("deceased");
  });

  it("groups spouses into a couple unit, computes generation ruler and orthogonal connectors", () => {
    const layout = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 4,
      focusPersonId: "p3",
    });

    expect(layout.units).toHaveLength(3);
    const coupleUnit = layout.units.find((u) => u.members.length === 2);
    expect(coupleUnit).toBeDefined();
    expect(coupleUnit?.members.map((m) => m.displayName)).toEqual([
      "张翠山",
      "殷素素",
    ]);
    expect(coupleUnit?.generation).toBe(5);
    expect(layout.generationRuler.map((r) => r.label)).toEqual([
      "第四世",
      "第五世",
    ]);
    expect(layout.connectors.length).toBeGreaterThanOrEqual(4);
    expect(layout.width).toBeGreaterThanOrEqual(375);
  });

  it("computes simple Chinese kinship labels across parent, child, spouse, and sibling paths", () => {
    expect(
      computeSimpleKinshipLabel("p3", "p3", samplePersons, sampleRelations),
    ).toBe("本人");
    expect(
      computeSimpleKinshipLabel("p3", "p1", samplePersons, sampleRelations),
    ).toBe("父亲");
    expect(
      computeSimpleKinshipLabel("p3", "p4", samplePersons, sampleRelations),
    ).toBe("妻子");
    expect(
      computeSimpleKinshipLabel("p3", "p2", samplePersons, sampleRelations),
    ).toBe("兄弟");
    expect(
      computeSimpleKinshipLabel("p1", "p3", samplePersons, sampleRelations),
    ).toBe("儿子");
  });

  it("prefers explicit biography and falls back to structured summary", () => {
    expect(
      formatPersonBiography({ displayName: "张翠山", biography: "武当五侠。" }),
    ).toBe("武当五侠。");
    expect(
      formatPersonBiography(
        {
          displayName: "张翠山",
          generationWord: "翠",
          birthYear: 1396,
          isLiving: true,
        },
        "第五世",
      ),
    ).toContain("第五世 张翠山");
  });
});
