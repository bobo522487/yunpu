import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { formatLifespan as coreFormatLifespan } from "../../packages/genealogy-core/src/date";
import { resolveCardName as coreResolveCardName } from "../../packages/genealogy-core/src/display";
import { formatGenerationLabel as coreFormatGenerationLabel } from "../../packages/genealogy-core/src/generation";

const require = createRequire(import.meta.url);
const {
  buildPersonFamilyGroups,
  computeKinshipTitle,
  formatGenerationLabel: toChineseGeneration,
  formatLifespan: formatGregorianLifespan,
  isAttachedSpouseNode,
  resolveCardName,
  resolvePersonTone,
  resolveSealChar: getPersonSealChar,
} = require("../../apps/miniprogram/lib/generated/genealogy-core") as {
  buildPersonFamilyGroups: (
    personId: string,
    topology: Record<string, unknown> | null,
    clanSurname?: string,
    personEvents?: Array<Record<string, unknown>>,
    relations?: Array<Record<string, unknown>>,
  ) => {
    parents: Array<{
      id: string;
      displayName: string;
      tone: string;
      lifespan: string;
      relationLabel: string;
    }>;
    siblings: Array<{
      id: string;
      displayName: string;
      tone: string;
      lifespan: string;
      relationLabel: string;
    }>;
    spouses: Array<{
      id: string;
      displayName: string;
      tone: string;
      lifespan: string;
      relationLabel: string;
    }>;
    children: Array<{
      id: string;
      displayName: string;
      tone: string;
      lifespan: string;
      relationLabel: string;
    }>;
  };
  formatGenerationLabel: (gen: number) => string;
  formatLifespan: (person: Record<string, unknown>) => string;
  isAttachedSpouseNode: (
    topology: Record<string, unknown>,
    personId: string,
  ) => boolean;
  resolveCardName: (
    person: Record<string, unknown>,
    isAttachedSpouse: boolean,
    clanSurname?: string,
  ) => { effectiveSurname: string; displayName: string };
  resolvePersonTone: (sex: unknown) => string;
  resolveSealChar: (name: string) => string;
};
const getPersonTone = (person: Record<string, unknown>): string =>
  resolvePersonTone(person ? person.sex : null);
const treeLayoutModule =
  require("../../apps/miniprogram/lib/tree-layout.js") as Record<
    string,
    unknown
  >;
const {
  buildTreeLayout,
  resolveMediaUrl,
  buildHorizontalTreeLayout,
  resolveOrientationViewMode,
  formatPersonBiography,
  computeFloatingRulerItems,
  computeHorizontalRulerItems,
  computeZoomControlState,
} = treeLayoutModule as unknown as {
  buildTreeLayout: (
    persons: Array<Record<string, unknown>>,
    relations: Array<Record<string, unknown>>,
    options?: Record<string, unknown>,
  ) => {
    units: Array<{
      id: string;
      generation: number;
      members: Array<{
        id: string;
        displayName: string;
        tone: string;
        lifespan: string;
        isFirstAncestor: boolean;
        isBound: boolean;
      }>;
      x: number;
      y: number;
      width: number;
    }>;
    connectors: Array<{ x: number; y: number; width: number; height: number }>;
    generationRuler: Array<{ generation: number; label: string; y: number }>;
    width: number;
    height: number;
    focusPoint: { x: number; y: number };
    topology: Record<string, unknown> & {
      personById: ReadonlyMap<string, Record<string, unknown>>;
    };
  };
  buildHorizontalTreeLayout: (
    persons: Array<Record<string, unknown>>,
    relations: Array<Record<string, unknown>>,
    options?: Record<string, unknown>,
  ) => {
    rows: Array<{
      id: string;
      displayName: string;
      tone: string;
      lifespan: string;
      isSpouse: boolean;
      isFirstAncestor: boolean;
      isBound: boolean;
      badge: string;
      badgeKind: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }>;
    connectors: Array<{ x: number; y: number; width: number; height: number }>;
    generationRuler: Array<{
      generation: number;
      label: string;
      x: number;
      width: number;
      count: number;
    }>;
    width: number;
    height: number;
    focusPoint: { x: number; y: number };
  };
  canLocateSelfInLineage: (
    boundPerson: Record<string, unknown> | null,
    activeLineage: Record<string, unknown> | null,
  ) => boolean;
  resolveOrientationViewMode: (
    windowWidth: number,
    windowHeight: number,
  ) => "vertical" | "horizontal";
  computeKinshipTitle: (params: {
    graphIndex: Record<string, unknown>;
    personsById: ReadonlyMap<string, Record<string, unknown>>;
    selfPersonId: string;
    targetPersonId: string;
  }) => { title: string; isExact: boolean } | null;
  formatPersonBiography: (
    person: Record<string, unknown>,
    genLabel?: string,
  ) => string;
  computeFloatingRulerItems: (
    generationRuler: Array<{
      generation: number;
      label: string;
      y: number;
      height: number;
    }>,
    viewY: number,
    scale: number,
  ) => Array<{
    generation: number;
    label: string;
    topPx: number;
    heightPx: number;
  }>;
  computeHorizontalRulerItems: (
    generationRuler: Array<{
      generation: number;
      label: string;
      x: number;
      width: number;
      count: number;
    }>,
    viewX: number,
    scale: number,
    activeGeneration?: number | null,
    viewportExtentPx?: number,
  ) => Array<{
    generation: number;
    label: string;
    count: number;
    isActive: boolean;
    leftPx: number;
    widthPx: number;
  }>;
  computeZoomControlState: (
    scale: number,
    minScale?: number,
    maxScale?: number,
  ) => {
    zoomPercent: number;
    canZoomIn: boolean;
    canZoomOut: boolean;
  };
  canEditPerson: (
    myRole: string,
    boundPerson: Record<string, unknown> | null,
    personId: string,
  ) => boolean;
  canAddRelative: (myRole: string) => boolean;
  buildEditPersonAggregatePayload: (
    personDetail: Record<string, unknown>,
    form: Record<string, unknown>,
  ) => Record<string, unknown>;
  buildCreateRelativePayload: (
    anchorPersonId: string,
    relationRole: string,
    form: Record<string, unknown>,
    lineageId?: string,
  ) => Record<string, unknown>;
};

describe("miniprogram tree-layout", () => {
  const { canLocateSelfInLineage, canEditPerson, canAddRelative } =
    require("../../apps/miniprogram/lib/lineage-session.js") as {
      canLocateSelfInLineage: (
        boundPerson: Record<string, unknown> | null,
        activeLineage: Record<string, unknown> | null,
      ) => boolean;
      canEditPerson: (
        myRole: string,
        boundPerson: Record<string, unknown> | null,
        personId: string,
      ) => boolean;
      canAddRelative: (myRole: string) => boolean;
      buildEditPersonAggregatePayload: (
        detail: Record<string, unknown>,
        form: Record<string, unknown>,
      ) => Record<string, unknown>;
      buildCreateRelativePayload: (
        anchorPersonId: string,
        role: string,
        form: Record<string, unknown>,
        lineageId?: string,
      ) => Record<string, unknown>;
    };

  const samplePersons = [
    {
      id: "p1",
      displayName: "张三丰",
      sex: "male",
      isLiving: false,
      birthYear: 1373,
      deathYear: 1458,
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
      birthYear: 1396,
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

  it("formats canonical Arabic generation labels, seal char, Web-aligned gender tones (no deceased greying), and Gregorian lifespan", () => {
    expect(toChineseGeneration(1)).toBe("1世");
    expect(toChineseGeneration(10)).toBe("10世");
    expect(toChineseGeneration(24)).toBe("24世");
    expect(getPersonSealChar("张翠山")).toBe("山");

    // Deceased clan members preserve their gender tone instead of greying out
    expect(getPersonTone({ sex: "male", isLiving: true })).toBe("male");
    expect(getPersonTone({ sex: "male", isLiving: false })).toBe("male");
    expect(getPersonTone({ sex: "female", isLiving: false })).toBe("female");
    expect(getPersonTone({ sex: "unknown", isLiving: true })).toBe("unknown");

    expect(formatGregorianLifespan({ birthYear: 1950, deathYear: 2020 })).toBe(
      "1950 - 2020 | 71",
    );
    expect(formatGregorianLifespan({ birthYear: 1985, isLiving: true })).toBe(
      `1985 | ${new Date().getFullYear() - 1985}`,
    );
    expect(formatGregorianLifespan({ deathYear: 2010, isLiving: false })).toBe(
      "卒 2010",
    );
    expect(formatGregorianLifespan({ isLiving: false })).toBe("歿");
    expect(formatGregorianLifespan({ isLiving: true })).toBe("");
  });

  it("keeps card name / lifespan / generation copy byte-for-byte aligned with @yunpu/genealogy-core (drift guard)", () => {
    const nameCases: Array<[Record<string, unknown>, boolean, string]> = [
      [{ displayName: "陈元英", surname: "陈" }, false, "陈"],
      [{ displayName: "元英" }, false, "陈"],
      [{ displayName: "王明", surname: "王" }, false, "林"],
      [{ displayName: "陈芳", surname: "陈" }, true, "林"],
      [{ displayName: "王氏" }, true, "林"],
      [{ displayName: "陈元英" }, false, ""],
      [{ displayName: "" }, true, "林"],
    ];
    for (const [person, isSpouse, clan] of nameCases) {
      expect(resolveCardName(person, isSpouse, clan)).toEqual(
        coreResolveCardName(person as never, isSpouse, clan),
      );
    }

    const lifespanCases: Array<Record<string, unknown>> = [
      { birthYear: 1950, deathYear: 2020 },
      { birthYear: 1985, isLiving: true },
      { deathYear: 2010, isLiving: false },
      { isLiving: false },
      { isLiving: true },
      { birthYear: -100, deathYear: 50 },
    ];
    for (const person of lifespanCases) {
      expect(formatGregorianLifespan(person)).toBe(
        coreFormatLifespan(person as never),
      );
    }

    for (let gen = 1; gen <= 120; gen += 1) {
      expect(toChineseGeneration(gen)).toBe(coreFormatGenerationLabel(gen));
    }
  });

  it("strips clan surname on vertical/horizontal cards and applies Web badge priority", () => {
    const vertical = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      clanSurname: "张",
    });
    const rootUnit = vertical.units.find((u) => u.generation === 1);
    expect(rootUnit?.members[0]?.displayName).toBe("三丰");
    const coupleUnit = vertical.units.find((u) => u.members.length === 2);
    expect(coupleUnit?.members.map((m) => m.displayName)).toEqual([
      "翠山",
      "殷素素",
    ]);

    expect(isAttachedSpouseNode(vertical.topology, "p4")).toBe(true);
    expect(isAttachedSpouseNode(vertical.topology, "p3")).toBe(false);

    const horizontal = buildHorizontalTreeLayout(
      samplePersons,
      sampleRelations,
      {
        startGeneration: 1,
        clanSurname: "张",
        boundPersonId: "p4",
      },
    );
    const rootRow = horizontal.rows.find((r) => r.id === "p1");
    const childRow = horizontal.rows.find((r) => r.id === "p3");
    const spouseRow = horizontal.rows.find((r) => r.id === "p4");

    expect(rootRow?.displayName).toBe("三丰");
    expect(rootRow?.badge).toBe("始祖");
    expect(rootRow?.badgeKind).toBe("progenitor");
    expect(childRow?.badge).toBe("次子");
    expect(childRow?.badgeKind).toBe("rank");
    // 依附配偶「我」优先，且不再同时出现「始祖 / 配」
    expect(spouseRow?.badge).toBe("我");
    expect(spouseRow?.badgeKind).toBe("me");
    // 横排列距按世次、配偶与主脉卡片齐头左对齐（0px 缩进，与 Web 一致）
    expect(childRow && rootRow && childRow.x - rootRow.x).toBe(180);
    expect(spouseRow && childRow && spouseRow.x - childRow.x).toBe(0);
  });

  it("groups spouses into a couple unit, flags gen-1 progenitor, and computes orthogonal connectors", () => {
    const layout = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      focusPersonId: "p3",
      boundPersonId: "p3",
    });

    expect(layout.units).toHaveLength(3);
    const rootUnit = layout.units.find((u) => u.generation === 1);
    expect(rootUnit?.members[0]?.isFirstAncestor).toBe(true);
    expect(rootUnit?.members[0]?.tone).toBe("male");
    expect(rootUnit?.members[0]?.lifespan).toBe("1373 - 1458 | 86");

    const coupleUnit = layout.units.find((u) => u.members.length === 2);
    expect(coupleUnit).toBeDefined();
    expect(coupleUnit?.members.map((m) => m.displayName)).toEqual([
      "张翠山",
      "殷素素",
    ]);
    expect(coupleUnit?.generation).toBe(2);
    expect(coupleUnit?.members.find((m) => m.id === "p3")?.isBound).toBe(true);
    expect(coupleUnit?.members.find((m) => m.id === "p4")?.isBound).toBe(false);

    const windowed = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      hasMoreAncestors: true,
    });
    expect(
      windowed.units.every((u) => u.members.every((m) => !m.isFirstAncestor)),
    ).toBe(true);
    expect(layout.generationRuler.map((r) => r.label)).toEqual(["1世", "2世"]);
    expect(layout.connectors.length).toBeGreaterThanOrEqual(4);
    expect(layout.width).toBeGreaterThanOrEqual(375);
  });

  it("builds horizontal outline/tree layout for landscape orientation with indented rows and connectors", () => {
    const hLayout = buildHorizontalTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      focusPersonId: "p3",
      boundPersonId: "p3",
    });

    expect(hLayout.rows).toHaveLength(4);
    const rootRow = hLayout.rows.find((r) => r.id === "p1");
    const childRow = hLayout.rows.find((r) => r.id === "p3");
    const spouseRow = hLayout.rows.find((r) => r.id === "p4");

    expect(rootRow?.isFirstAncestor).toBe(true);
    expect(childRow && rootRow && childRow.x > rootRow.x).toBe(true);
    expect(childRow?.isBound).toBe(true);
    expect(spouseRow?.isSpouse).toBe(true);
    // 依附配偶与丈夫齐头左对齐，婚姻总线走左侧外通道（x - 14）
    expect(spouseRow?.x).toBe(childRow?.x);
    const expectedBusX = childRow!.x - 14;
    expect(
      hLayout.connectors.some(
        (c) => c.x === expectedBusX && c.width === 2 && c.height > 2,
      ),
    ).toBe(true);
    expect(hLayout.connectors.length).toBeGreaterThanOrEqual(4);
    expect(hLayout.width).toBeGreaterThan(240);
    expect(hLayout.height).toBeGreaterThan(200);
    // 横版世次标尺与 Web GenerationRuler 同口径：列宽取单代步进、起点 H_PAD_X、文案「X世」
    expect(hLayout.generationRuler.map((r) => r.generation)).toEqual([1, 2]);
    expect(hLayout.generationRuler[0]).toMatchObject({
      label: "1世",
      x: 56,
      width: 180,
    });
    expect(hLayout.generationRuler[0]?.count).toBe(1);
    expect(hLayout.generationRuler[1]?.count).toBe(3);
  });

  it("aligns multiple spouses flush-left with husband and routes a shared left marriage bus in horizontal layout", () => {
    const multiPersons = [
      {
        id: "h1",
        displayName: "陈父",
        sex: "male",
        isLiving: false,
        birthYear: 1920,
      },
      {
        id: "w1",
        displayName: "李氏",
        sex: "female",
        isLiving: false,
        birthYear: 1922,
      },
      {
        id: "w2",
        displayName: "王氏",
        sex: "female",
        isLiving: false,
        birthYear: 1928,
      },
      {
        id: "c1",
        displayName: "陈子",
        sex: "male",
        isLiving: true,
        birthYear: 1950,
      },
    ];
    const multiRelations = [
      { fromPersonId: "h1", toPersonId: "w1", kind: "spouse" },
      { fromPersonId: "h1", toPersonId: "w2", kind: "spouse" },
      { fromPersonId: "h1", toPersonId: "c1", kind: "biological_parent" },
    ];
    const hLayout = buildHorizontalTreeLayout(multiPersons, multiRelations, {
      startGeneration: 1,
    });
    const hRow = hLayout.rows.find((r) => r.id === "h1")!;
    const w1Row = hLayout.rows.find((r) => r.id === "w1")!;
    const w2Row = hLayout.rows.find((r) => r.id === "w2")!;
    const c1Row = hLayout.rows.find((r) => r.id === "c1")!;

    expect(w1Row.x).toBe(hRow.x);
    expect(w2Row.x).toBe(hRow.x);
    expect(c1Row.x - hRow.x).toBe(180);

    const busX = hRow.x - 14;
    const busSpine = hLayout.connectors.find(
      (c) => c.x === busX && c.width === 2 && c.height > 40,
    );
    expect(busSpine).toBeDefined();
    // 左侧婚姻总线应分别向丈夫出口与两位配偶左侧中点连出 3 条 14px 短横线
    const horizontalStubs = hLayout.connectors.filter(
      (c) => c.x === busX && c.width === 14 && c.height === 2,
    );
    expect(horizontalStubs).toHaveLength(3);
  });

  it("extracts family groups (parents, spouses, children) for read-only person detail drawer", () => {
    const layout = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
    });
    const groups = buildPersonFamilyGroups("p3", layout.topology);
    expect(groups.parents.map((p) => p.id)).toEqual(["p1"]);
    expect(groups.siblings.map((p) => p.id)).toEqual(["p2"]);
    expect(groups.spouses.map((p) => p.id)).toEqual(["p4"]);
    expect(groups.children).toEqual([]);

    expect(groups.siblings[0]?.roleLabel).toBe("同胞");
    expect(groups.siblings[0]?.relationLabel).toBe("");
    const datedLayout = buildTreeLayout(
      samplePersons.map((sp) =>
        sp.id === "p2"
          ? { ...sp, birthYear: 1968 }
          : sp.id === "p3"
            ? { ...sp, birthYear: 1970 }
            : sp,
      ),
      sampleRelations,
      { startGeneration: 1 },
    );
    expect(
      buildPersonFamilyGroups("p3", datedLayout.topology).siblings[0]
        ?.roleLabel,
    ).toBe("大哥");
    expect(
      buildPersonFamilyGroups("p2", datedLayout.topology).siblings[0]
        ?.roleLabel,
    ).toBe("弟弟");
    expect(groups.spouses[0]?.lifespan).toBe("");
    expect(groups.spouses[0]?.relationLabel).toBe("结婚");

    const spouseGroups = buildPersonFamilyGroups(
      "p3",
      layout.topology,
      "",
      [
        {
          id: "ev-m",
          relationId: "rel-sp-1",
          type: "marriage",
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "year",
            parts: { year: 1996 },
          },
          sortOrder: 0,
        },
        {
          id: "ev-d",
          relationId: "rel-sp-1",
          type: "divorce",
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "year",
            parts: { year: 2001 },
          },
          sortOrder: 1,
        },
      ],
      [
        {
          id: "rel-sp-1",
          fromPersonId: "p3",
          toPersonId: "p4",
          kind: "spouse",
        },
      ],
    );
    expect(spouseGroups.spouses[0]?.lifespan).toBe("1996 - 2001");
    expect(spouseGroups.spouses[0]?.relationLabel).toBe("离婚");

    const rootGroups = buildPersonFamilyGroups("p1", layout.topology);
    expect(rootGroups.parents).toEqual([]);
    expect(rootGroups.children.map((p) => p.id)).toEqual(["p2", "p3"]);
    expect(rootGroups.children[0]?.roleLabel).toBe("长子");
    expect(rootGroups.children[0]?.relationLabel).toBe("生子");
  });

  it("enforces ADR-0077 same-lineage locate-self visibility and orientation view-mode resolution", () => {
    expect(
      canLocateSelfInLineage(
        { personId: "p3", lineageId: "lin_1" },
        { id: "lin_1" },
      ),
    ).toBe(true);
    expect(
      canLocateSelfInLineage(
        { personId: "p3", lineageId: "lin_1" },
        { id: "lin_2" },
      ),
    ).toBe(false);
    expect(canLocateSelfInLineage(null, { id: "lin_1" })).toBe(false);

    expect(resolveOrientationViewMode(390, 844)).toBe("vertical");
    expect(resolveOrientationViewMode(844, 390)).toBe("horizontal");
  });

  it("computes exact Chinese kinship titles via genealogy-core Topology across parent, child, spouse, and sibling paths", () => {
    const layout = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
    });
    const ask = (selfPersonId: string, targetPersonId: string) =>
      computeKinshipTitle({
        graphIndex: layout.topology,
        personsById: layout.topology.personById,
        selfPersonId,
        targetPersonId,
      })?.title;

    expect(ask("p3", "p3")).toBe("本人");
    expect(ask("p3", "p1")).toBe("父亲");
    expect(ask("p3", "p4")).toBe("妻子");
    expect(ask("p3", "p2")).toBe("兄弟");
    expect(ask("p1", "p3")).toBe("儿子");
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
        "5世",
      ),
    ).toContain("5世 张翠山");
  });

  it("uses serverGenerations to render real absolute X世 (never 窗口X世) and computes floating ruler positions", () => {
    const layout = buildTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      hasMoreAncestors: true,
      serverGenerations: { p1: 11, p2: 12, p3: 12, p4: 12 },
    });
    expect(layout.generationRuler.map((r) => r.label)).toEqual([
      "11世",
      "12世",
    ]);
    expect(layout.generationRuler.every((r) => !r.label.includes("窗口"))).toBe(
      true,
    );

    const floating = computeFloatingRulerItems(
      layout.generationRuler as Array<{
        generation: number;
        label: string;
        y: number;
        height: number;
      }>,
      -40,
      1.2,
    );
    expect(floating).toHaveLength(2);
    expect(floating[0]?.topPx).toBe(
      Math.round(layout.generationRuler[0].y * 1.2 - 40),
    );
    expect(floating[1]?.topPx).toBeGreaterThan(floating[0]?.topPx ?? 0);
  });

  it("computes horizontal ruler screen positions aligned with canvas pan/zoom and active generation", () => {
    const hLayout = buildHorizontalTreeLayout(samplePersons, sampleRelations, {
      startGeneration: 1,
      boundPersonId: "p4",
    });
    const items = computeHorizontalRulerItems(
      hLayout.generationRuler,
      -40,
      1.2,
      2,
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      generation: 1,
      label: "1世",
      count: 1,
      isActive: false,
      leftPx: Math.round(56 * 1.2 - 40),
      widthPx: 216,
    });
    expect(items[1]).toMatchObject({
      generation: 2,
      label: "2世",
      count: 3,
      isActive: true,
      leftPx: Math.round((56 + 180) * 1.2 - 40),
    });
  });

  it("computes toolbar zoom percentage and disabled states like Web CanvasToolbar", () => {
    expect(computeZoomControlState(1)).toEqual({
      zoomPercent: 100,
      canZoomIn: true,
      canZoomOut: true,
    });
    expect(computeZoomControlState(1.8)).toEqual({
      zoomPercent: 180,
      canZoomIn: false,
      canZoomOut: true,
    });
    expect(computeZoomControlState(0.45)).toEqual({
      zoomPercent: 45,
      canZoomIn: true,
      canZoomOut: false,
    });
    expect(computeZoomControlState(0.46)).toMatchObject({ canZoomOut: true });
    expect(computeZoomControlState(Number.NaN)).toMatchObject({
      zoomPercent: 100,
    });
  });

  it("enforces role-based edit/add permissions and builds valid aggregate & relative payloads", () => {
    expect(canEditPerson("owner", null, "p1")).toBe(true);
    expect(canEditPerson("editor", null, "p1")).toBe(true);
    expect(canEditPerson("viewer", { personId: "p3" }, "p3")).toBe(true);
    expect(canEditPerson("viewer", { personId: "p3" }, "p1")).toBe(false);
    expect(canEditPerson("viewer", null, "p3")).toBe(false);

    expect(canAddRelative("owner")).toBe(true);
    expect(canAddRelative("editor")).toBe(true);
    expect(canAddRelative("viewer")).toBe(false);

    const {
      buildEditPersonAggregateCommand,
      buildCreateRelativeCommand,
    } = require("../../apps/miniprogram/lib/generated/genealogy-core/index.js");
    const aggRes = buildEditPersonAggregateCommand(
      {
        id: "p3",
        version: 4,
        displayName: "张翠山",
        sex: "male",
        names: [{ id: "n1", isPrimary: true, value: "张翠山" }],
      },
      {
        displayName: "张五侠",
        surname: "张",
        sex: "male",
        isLiving: false,
        birthYear: "1396",
        deathYear: "1430",
        generationWord: "翠",
        relationTitle: "五弟子",
        biography: "武当七侠之一。",
      },
    );
    expect(aggRes.ok).toBe(true);
    expect(aggRes.payload).toEqual({
      version: 4,
      person: {
        sex: "male",
        surname: "张",
        birthYear: 1396,
        deathYear: 1430,
        isLiving: false,
        generationWord: "翠",
        relationTitle: "五弟子",
        biography: "武当七侠之一。",
        biographyManual: true,
      },
      names: { update: [{ id: "n1", value: "张五侠", surname: "张" }] },
    });

    const fatherRes = buildCreateRelativeCommand({
      anchorPersonId: "p3",
      role: "father",
      form: { displayName: "张三丰", surname: "张", birthYear: "1373" },
      lineageId: "lin_1",
    });
    expect(fatherRes.ok).toBe(true);
    expect(fatherRes.payload).toEqual({
      anchorPersonId: "p3",
      person: {
        lineageId: "lin_1",
        displayName: "张三丰",
        sex: "male",
        isLiving: true,
        surname: "张",
        birthYear: 1373,
      },
      relations: [{ direction: "new_to_other", kind: "biological_parent" }],
    });

    const daughterRes = buildCreateRelativeCommand({
      anchorPersonId: "p3",
      role: "daughter",
      form: { displayName: "张无忌之妹" },
    });
    expect(daughterRes.ok).toBe(true);
    expect(daughterRes.payload.relations).toEqual([
      { direction: "other_to_new", kind: "biological_parent" },
    ]);
    expect((daughterRes.payload.person as Record<string, unknown>).sex).toBe(
      "female",
    );
  });

  it("keeps married-in mother with children grouped in couple unit even when serverGenerations has stale gen=1", () => {
    const persons = [
      { id: "g1", displayName: "高祖父", sex: "male", isLiving: false },
      { id: "gm1", displayName: "高祖母", sex: "female", isLiving: false },
      { id: "f1", displayName: "父亲", sex: "male", isLiving: true },
      { id: "m1", displayName: "母亲", sex: "female", isLiving: true },
      { id: "c1", displayName: "本人", sex: "male", isLiving: true },
    ];
    const relations = [
      { fromPersonId: "g1", toPersonId: "gm1", kind: "spouse" },
      { fromPersonId: "g1", toPersonId: "f1", kind: "biological_parent" },
      { fromPersonId: "gm1", toPersonId: "f1", kind: "biological_parent" },
      { fromPersonId: "f1", toPersonId: "m1", kind: "spouse" },
      { fromPersonId: "f1", toPersonId: "c1", kind: "biological_parent" },
      { fromPersonId: "m1", toPersonId: "c1", kind: "biological_parent" },
    ];
    const layout = buildTreeLayout(persons, relations, {
      startGeneration: 1,
      serverGenerations: { g1: 11, gm1: 1, f1: 12, m1: 1, c1: 13 },
    });
    const topCoupleUnit = layout.units.find((u) =>
      u.members.some((m) => m.id === "g1"),
    );
    expect(topCoupleUnit?.generation).toBe(11);
    expect(topCoupleUnit?.members.map((m) => m.id)).toEqual(["g1", "gm1"]);

    const coupleUnit = layout.units.find((u) =>
      u.members.some((m) => m.id === "f1"),
    );
    expect(coupleUnit).toBeDefined();
    expect(coupleUnit?.generation).toBe(12);
    expect(coupleUnit?.members.map((m) => m.id)).toEqual(["f1", "m1"]);
  });

  it("clips ruler ticks to viewport and removes legacy core passthrough exports from tree-layout.js", () => {
    const manyGens = Array.from({ length: 15 }, (_, idx) => ({
      generation: idx + 1,
      label: `${idx + 1}世`,
      x: 56 + idx * 180,
      width: 180,
      count: 1,
    }));
    const clipped = computeHorizontalRulerItems(manyGens, -900, 1, 6, 375);
    expect(clipped.length).toBeLessThan(manyGens.length);
    expect(clipped.some((it) => it.generation === 6 && it.isActive)).toBe(true);

    for (const removed of [
      "toChineseNumber",
      "toChineseGeneration",
      "getPersonSealChar",
      "getPersonTone",
      "formatGregorianLifespan",
      "resolveCardName",
      "isAttachedSpouseNode",
      "computeKinshipTitle",
    ]) {
      expect(treeLayoutModule[removed]).toBeUndefined();
    }
  });

  it("ADR-0093: 竖向与横向卡片解析真实 avatarUrl 并在折叠态输出 +N 后代计数徽标", () => {
    const persons = [
      { id: "p1", displayName: "林一", sex: "male", avatarKey: "a1.webp" },
      {
        id: "p2",
        displayName: "林二",
        sex: "male",
        avatarUrl: "https://cdn.example.com/p2.jpg",
      },
      { id: "p3", displayName: "林三", sex: "female" },
      { id: "p4", displayName: "林四", sex: "male" },
    ];
    const relations = [
      { fromPersonId: "p1", toPersonId: "p2", kind: "biological_parent" },
      { fromPersonId: "p2", toPersonId: "p3", kind: "biological_parent" },
      { fromPersonId: "p2", toPersonId: "p4", kind: "biological_parent" },
    ];
    const vertical = buildTreeLayout(persons, relations, {
      collapsedPersonIds: ["p2"],
      mediaBaseUrl: "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media",
    });
    const u1 = vertical.units.find((u) => u.members.some((m) => m.id === "p1"));
    const u2 = vertical.units.find((u) => u.members.some((m) => m.id === "p2"));
    const m1 = u1?.members.find((m) => m.id === "p1") as Record<
      string,
      unknown
    >;
    const m2 = u2?.members.find((m) => m.id === "p2") as Record<
      string,
      unknown
    >;
    expect(m1.avatarUrl).toBe(
      "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media/a1.webp",
    );
    expect(m1.collapseBadgeText).toBe("−");
    expect(m1.hiddenDescendantCount).toBe(0);

    expect(m2.avatarUrl).toBe("https://cdn.example.com/p2.jpg");
    expect(m2.isCollapsed).toBe(true);
    expect(m2.hiddenDescendantCount).toBe(2);
    expect(m2.collapseBadgeText).toBe("+2");

    const horizontal = buildHorizontalTreeLayout(persons, relations, {
      collapsedPersonIds: ["p2"],
      mediaBaseUrl: "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media",
    });
    const r2 = horizontal.rows.find((r) => r.id === "p2") as Record<
      string,
      unknown
    >;
    expect(r2.avatarUrl).toBe("https://cdn.example.com/p2.jpg");
    expect(r2.collapseBadgeText).toBe("+2");
  });

  it("resolveMediaUrl supports absolute, root-relative, nested objectKey, and rejects unsafe schemes", () => {
    const base = "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media";
    expect(resolveMediaUrl("https://cdn.example.com/a.jpg", base)).toBe(
      "https://cdn.example.com/a.jpg",
    );
    expect(resolveMediaUrl("/api/v1/projects/proj1/media/b.webp", base)).toBe(
      "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media/b.webp",
    );
    expect(resolveMediaUrl("projects/proj1/media/c.png", base)).toBe(
      "https://yunpu.t-plus.com.cn/api/v1/projects/proj1/media/c.png",
    );
    expect(resolveMediaUrl("javascript:alert(1)", base)).toBe("");
  });
});
