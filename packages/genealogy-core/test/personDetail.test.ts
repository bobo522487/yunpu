import { describe, expect, it } from "vitest";
import {
  buildPersonDetailAttributes,
  buildCoreEventTypeGroups,
  buildPersonFamilyGroups,
  EVENT_TYPE_LABELS,
  buildPersonTimelineFacts,
  buildTopology,
  formatDetailDateText,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveAttributeLabel,
  resolveEventTitle,
  resolveParentChildRelationLabel,
  resolvePersonRankLabel,
  resolveRelationKindFromChineseLabel,
  resolveSiblingLabel,
  resolveSiblingRankMap,
  resolveSiblingRelativeRoleMap,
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
    expect(resolveParentChildRelationLabel("biological_parent", "长子")).toBe("生子");
    expect(resolveParentChildRelationLabel("biological_parent", "曲逆侯")).toBe("生子");
    expect(resolveParentChildRelationLabel("adoptive_parent", "长孙")).toBe("养子");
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
    expect(groups.parents[0]).toMatchObject({
      roleLabel: "父亲",
      relationLabel: "出嗣",
    });
    expect(groups.siblings[0]).toMatchObject({
      roleLabel: "大哥",
      relationLabel: "",
    });
    expect(groups.spouses[0]).toMatchObject({
      id: "p-wife",
      roleLabel: "配偶",
      lifespan: "1988 - 1999",
      relationLabel: "离婚",
      relationId: "r3",
    });
    expect(groups.children[0]).toMatchObject({
      roleLabel: "之子",
      relationLabel: "抱子",
      kind: "adoptive_parent",
    });

    // Verify custom formatDate adapter seam
    const customGroups = buildPersonFamilyGroups(
      "p-me",
      topology,
      "张",
      events,
      relations,
      { formatDate: (d) => `Y${d?.kind === "date" ? d.parts?.year : ""}` },
    );
    expect(customGroups.spouses[0]?.lifespan).toBe("Y1988 - Y1999");

    // Current marriage returns year + 「结婚」, divorce without marriage returns divorce year + 「离婚」, no events returns 「结婚」
    expect(resolveSpouseRowInfo("r3", [events[0]])).toEqual({
      marriageDate: "1988",
      relationLabel: "结婚",
    });
    expect(resolveSpouseRowInfo("r3", [events[1]])).toEqual({
      marriageDate: "1999",
      relationLabel: "离婚",
    });
    expect(resolveSpouseRowInfo("r3", [])).toEqual({
      marriageDate: "",
      relationLabel: "结婚",
    });
    expect(
      resolveSpouseRowInfo("r3", [events[0]], formatDetailDateText),
    ).toEqual({ marriageDate: "1988年5月1日", relationLabel: "结婚" });

    // Sibling rank map counts all children including focus by gender and respects explicit relationTitle
    const rankMap = resolveSiblingRankMap([
      { id: "c1", sex: "male", relationTitle: null },
      { id: "c2", sex: "male", relationTitle: null },
      { id: "c3", sex: "female", relationTitle: null },
      { id: "c4", sex: "male", relationTitle: "三房嗣子" },
      { id: "c5", sex: "unknown", relationTitle: null },
    ]);
    expect(rankMap.get("c1")).toBe("长子");
    expect(rankMap.get("c2")).toBe("次子");
    expect(rankMap.get("c3")).toBe("之女");
    expect(rankMap.get("c4")).toBe("三房嗣子");
    expect(rankMap.get("c5")).toBe("第1");

    // ignoreRelationTitle: true ignores honorifics/titles like 曲逆侯 and derives pure rank labels
    const pureRankMap = resolveSiblingRankMap(
      [
        { id: "c1", sex: "male", relationTitle: "曲逆侯" },
        { id: "c2", sex: "male", relationTitle: "汉武帝" },
        { id: "c3", sex: "female", relationTitle: "掌上明珠" },
        { id: "c4", sex: "male", relationTitle: "三房嗣子" },
        { id: "c5", sex: "unknown", relationTitle: "始祖" },
      ],
      { ignoreRelationTitle: true },
    );
    expect(pureRankMap.get("c1")).toBe("长子");
    expect(pureRankMap.get("c2")).toBe("次子");
    expect(pureRankMap.get("c3")).toBe("之女");
    expect(pureRankMap.get("c4")).toBe("三子");
    expect(pureRankMap.get("c5")).toBe("第1");

    // Single child of either sex, and a lone son with a lone daughter, are 之子/之女 (ADR-0123)
    const onlyChildRank = resolveSiblingRankMap([
      { id: "s1", sex: "male", relationTitle: null },
    ]);
    expect(onlyChildRank.get("s1")).toBe("之子");

    const onlyDaughterRank = resolveSiblingRankMap([
      { id: "d1", sex: "female", relationTitle: null },
    ]);
    expect(onlyDaughterRank.get("d1")).toBe("之女");

    const oneOfEachRank = resolveSiblingRankMap([
      { id: "s2", sex: "male", relationTitle: null },
      { id: "d2", sex: "female", relationTitle: null },
    ]);
    expect(oneOfEachRank.get("s2")).toBe("之子");
    expect(oneOfEachRank.get("d2")).toBe("之女");

    // resolvePersonRankLabel derives the same rule from a topology (single source for both ends)
    const rankTopology = buildTopology({
      persons: [
        { id: "dad", displayName: "父", sex: "male", isLiving: false },
        { id: "son", displayName: "子", sex: "male", isLiving: true },
        { id: "daughter", displayName: "女", sex: "female", isLiving: true },
        { id: "dad2", displayName: "父二", sex: "male", isLiving: false },
        { id: "eldest", displayName: "长", sex: "male", isLiving: true },
        { id: "second", displayName: "次", sex: "male", isLiving: true },
      ],
      relations: [
        { id: "rs", fromPersonId: "dad", toPersonId: "son", kind: "biological_parent", sortOrder: 0 },
        { id: "rd", fromPersonId: "dad", toPersonId: "daughter", kind: "biological_parent", sortOrder: 1 },
        { id: "re", fromPersonId: "dad2", toPersonId: "eldest", kind: "biological_parent", sortOrder: 0 },
        { id: "r2", fromPersonId: "dad2", toPersonId: "second", kind: "biological_parent", sortOrder: 1 },
      ],
    });
    expect(resolvePersonRankLabel(rankTopology, "son")).toBe("之子");
    expect(resolvePersonRankLabel(rankTopology, "daughter")).toBe("之女");
    expect(resolvePersonRankLabel(rankTopology, "eldest")).toBe("长子");
    expect(resolvePersonRankLabel(rankTopology, "second")).toBe("次子");
    expect(resolvePersonRankLabel(rankTopology, "dad")).toBe("");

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
        { id: "a1", kind: "custom", label: "称号", valuePlain: "道士" },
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
      title: "教育",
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
        { id: "a1", kind: "custom", label: "称号", value: "道士" },
        { id: "a2", kind: "custom", label: "特长", value: "太极" },
      ],
    });
  });

  it("orders children and siblings by explicit sortOrder first and falls back to birthYear", () => {
    const persons = [
      { id: "p-dad", displayName: "陈父", surname: "陈", sex: "male" as const, isLiving: false },
      { id: "p-c1", displayName: "陈甲", surname: "陈", sex: "male" as const, isLiving: true },
      { id: "p-c2", displayName: "陈乙", surname: "陈", sex: "male" as const, isLiving: true },
      { id: "p-c3", displayName: "陈丙", surname: "陈", sex: "female" as const, isLiving: true },
    ];
    const relations = [
      { id: "r1", fromPersonId: "p-dad", toPersonId: "p-c1", kind: "biological_parent" as const, sortOrder: 1 },
      { id: "r2", fromPersonId: "p-dad", toPersonId: "p-c2", kind: "biological_parent" as const, sortOrder: 0 },
      { id: "r3", fromPersonId: "p-dad", toPersonId: "p-c3", kind: "biological_parent" as const, sortOrder: 2 },
    ];
    const topology = buildTopology({ persons, relations });
    const dadGroups = buildPersonFamilyGroups("p-dad", topology, "陈", [], relations);
    expect(dadGroups.children.map((c) => [c.id, c.roleLabel, c.relationLabel])).toEqual([
      ["p-c2", "长子", "生子"],
      ["p-c1", "次子", "生子"],
      ["p-c3", "之女", "生子"],
    ]);

    const c1Groups = buildPersonFamilyGroups("p-c1", topology, "陈", [], relations);
    expect(c1Groups.siblings.map((c) => [c.id, c.roleLabel, c.relationLabel])).toEqual([
      ["p-c2", "大哥", ""],
      ["p-c3", "妹妹", ""],
    ]);
  });

  it("derives sibling relative roles across 3-brother, 2-brother, sister, and unknown-order cases", () => {
    const threeBros = [
      { id: "b1", sex: "male" as const, birthYear: 1960 },
      { id: "b2", sex: "male" as const, birthYear: 1962 },
      { id: "b3", sex: "male" as const, birthYear: 1965 },
    ];
    const fromMid = resolveSiblingRelativeRoleMap(threeBros, "b2");
    expect(fromMid.get("b1")).toBe("大哥");
    expect(fromMid.get("b3")).toBe("三弟");

    const fromYoungest = resolveSiblingRelativeRoleMap(threeBros, "b3");
    expect(fromYoungest.get("b1")).toBe("大哥");
    expect(fromYoungest.get("b2")).toBe("二哥");

    const twoBros = [
      { id: "b1", sex: "male" as const, birthYear: 1960 },
      { id: "b2", sex: "male" as const, birthYear: 1962 },
    ];
    expect(resolveSiblingRelativeRoleMap(twoBros, "b1").get("b2")).toBe("弟弟");
    expect(resolveSiblingRelativeRoleMap(twoBros, "b2").get("b1")).toBe("大哥");

    const threeSisters = [
      { id: "s1", sex: "female" as const, birthYear: 1960 },
      { id: "s2", sex: "female" as const, birthYear: 1962 },
      { id: "s3", sex: "female" as const, birthYear: 1965 },
    ];
    const fromMidSis = resolveSiblingRelativeRoleMap(threeSisters, "s2");
    expect(fromMidSis.get("s1")).toBe("大姐");
    expect(fromMidSis.get("s3")).toBe("三妹");

    const unknownOrder = [
      { id: "u1", sex: "male" as const },
      { id: "u2", sex: "male" as const },
    ];
    expect(resolveSiblingRelativeRoleMap(unknownOrder, "u1").get("u2")).toBe("同胞");
  });

  it("groups core event types into 3 categories with 2-char labels and excludes birth/death from event picker", () => {
    expect(EVENT_TYPE_LABELS.burial).toBe("安葬");
    expect(EVENT_TYPE_LABELS.cremation).toBe("火葬");
    expect(EVENT_TYPE_LABELS.education).toBe("教育");
    expect(EVENT_TYPE_LABELS.residence).toBe("迁居");
    expect(EVENT_TYPE_LABELS.reburial).toBe("迁葬");
    for (const label of Object.values(EVENT_TYPE_LABELS)) {
      expect(label.length).toBe(2);
    }

    const createGroups = buildCoreEventTypeGroups({
      mode: "create",
      isEditingCouple: false,
      hasSpouses: true,
    });
    expect(createGroups.map((g) => g.label)).toEqual([
      "生命周期",
      "个人经历",
      "家庭事件",
    ]);
    expect(createGroups[0]?.options.map((o) => [o.value, o.label])).toEqual([
      ["burial", "安葬"],
      ["reburial", "迁葬"],
      ["cremation", "火葬"],
      ["adoption", "收养"],
    ]);
    expect(createGroups[1]?.options.map((o) => [o.value, o.label])).toEqual([
      ["education", "教育"],
      ["career", "职业"],
      ["retirement", "退休"],
      ["residence", "迁居"],
      ["other", "其他"],
    ]);
    expect(createGroups[2]?.options.map((o) => [o.value, o.label])).toEqual([
      ["engagement", "订婚"],
      ["marriage", "结婚"],
      ["divorce", "离婚"],
    ]);

    const noSpouseGroups = buildCoreEventTypeGroups({
      mode: "create",
      isEditingCouple: false,
      hasSpouses: false,
    });
    expect(
      noSpouseGroups[2]?.options.every((o) => o.disabled === true),
    ).toBe(true);

    const editCoupleGroups = buildCoreEventTypeGroups({
      mode: "edit",
      isEditingCouple: true,
      hasSpouses: true,
    });
    expect(editCoupleGroups.map((g) => g.label)).toEqual(["家庭事件"]);

    const editCompatGroups = buildCoreEventTypeGroups({
      mode: "edit",
      isEditingCouple: false,
      hasSpouses: true,
      currentType: "graduation",
    });
    expect(editCompatGroups.map((g) => g.label)).toEqual([
      "生命周期",
      "个人经历",
    ]);
    expect(
      editCompatGroups[1]?.options.some(
        (o) => o.value === "graduation" && o.label === "毕业",
      ),
    ).toBe(true);
  });

  it("supports includeVitals, isLiving deceased-only filtering, and singleton birth/death/burial disabling while keeping reburial enabled (ADR-0233)", () => {
    const deceasedWithVitals = buildCoreEventTypeGroups({
      mode: "create",
      isEditingCouple: false,
      hasSpouses: false,
      includeVitals: true,
      isLiving: false,
    });
    expect(deceasedWithVitals[0]?.options.map((o) => o.value)).toEqual([
      "birth",
      "death",
      "burial",
      "reburial",
      "cremation",
      "adoption",
    ]);

    const livingWithVitals = buildCoreEventTypeGroups({
      mode: "create",
      isEditingCouple: false,
      hasSpouses: false,
      includeVitals: true,
      isLiving: true,
    });
    expect(livingWithVitals[0]?.options.map((o) => o.value)).toEqual([
      "birth",
      "reburial",
      "cremation",
      "adoption",
    ]);

    const withExistingSingletons = buildCoreEventTypeGroups({
      mode: "create",
      isEditingCouple: false,
      hasSpouses: false,
      includeVitals: true,
      isLiving: false,
      existingSingletonTypes: ["birth", "death", "burial"],
    });
    const lifeOpts = withExistingSingletons[0]?.options ?? [];
    expect(lifeOpts.find((o) => o.value === "birth")?.disabled).toBe(true);
    expect(lifeOpts.find((o) => o.value === "death")?.disabled).toBe(true);
    expect(lifeOpts.find((o) => o.value === "burial")?.disabled).toBe(true);
    expect(lifeOpts.find((o) => o.value === "reburial")?.disabled).toBeUndefined();
  });
});
