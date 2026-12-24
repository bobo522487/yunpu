import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseGedcomV7 } from "../src/modules/gedcom/gedcomParser";
import {
  type ExistingLineageGraphSnapshot,
  planLineageGedcomMerge,
} from "../src/modules/gedcom/mergePlanner";
import type { PersonView } from "../src/modules/person/person-views";

function makeExistingPerson(
  overrides: Partial<PersonView> & Pick<PersonView, "id" | "displayName">,
): PersonView {
  return {
    projectId: "proj-1",
    lineageId: "lin-1",
    sex: "male",
    surname: "陈",
    birthYear: null,
    deathYear: null,
    isLiving: false,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    names: [],
    events: [],
    ...overrides,
  };
}

describe("planLineageGedcomMerge (ADR-0145)", () => {
  it("matches high-confidence anchor (birthYear / parentName), fills empty fields only, and appends deduped names/events", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-father",
          displayName: "陈文祥",
          sex: "male",
          birthYear: 1900,
          deathYear: 1970,
          biography: "云谱已有精校传记",
          names: [
            {
              id: "n-1",
              projectId: "proj-1",
              personId: "p-father",
              kind: "courtesy",
              value: "子瑞",
              surname: null,
              label: null,
              isPrimary: false,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          events: [
            {
              id: "ev-b1",
              projectId: "proj-1",
              personId: "p-father",
              relationId: null,
              type: "birth",
              structuredDate: null,
              sortDate: "1900-01-01",
              structuredPlace: null,
              description: null,
              sortOrder: 0,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        }),
        makeExistingPerson({
          id: "p-son",
          displayName: "陈明",
          sex: "unknown",
          isLiving: true,
          birthYear: null,
          deathYear: null,
        }),
      ],
      relations: [
        {
          id: "rel-fs",
          projectId: "proj-1",
          fromPersonId: "p-father",
          toPersonId: "p-son",
          kind: "biological_parent",
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
          isPrimary: true,
          note: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      coupleEvents: [],
    };

    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 文祥 /陈/",
      "1 NAME 子瑞",
      "2 TYPE AKA",
      "3 PHRASE 字",
      "1 NAME 瑞公",
      "2 TYPE AKA",
      "3 PHRASE 号",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1900",
      "1 DEAT",
      "2 DATE 1970",
      "1 OCCU 塾师",
      "1 TITL 乡贤",
      "1 NOTE 导入传记不应覆盖既有传记",
      "0 @I2@ INDI",
      "1 NAME 明 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1930",
      "1 DEAT",
      "2 DATE 2005",
      "0 @I3@ INDI",
      "1 NAME 亮 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1960",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 CHIL @I2@",
      "0 @F2@ FAM",
      "1 HUSB @I2@",
      "1 CHIL @I3@",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing);

    assert.equal(plan.preview.matchedPersonCount, 2);
    assert.equal(plan.preview.newPersonCount, 1);
    assert.equal(plan.preview.duplicateRelationCount, 1);
    assert.equal(plan.preview.newRelationCount, 1);

    const fatherMatch = plan.matchedPersons.find(
      (m) => m.existingPersonId === "p-father",
    );
    assert.ok(fatherMatch);
    // 既有精校传记不得被覆盖；空 notes 可补齐
    assert.equal(fatherMatch.scalarPatch?.biography, undefined);
    assert.equal(fatherMatch.scalarPatch?.relationTitle, "乡贤");
    // 字「子瑞」已存在被去重，号「瑞公」增量追加
    assert.equal(fatherMatch.namesToAdd.length, 1);
    assert.equal(fatherMatch.namesToAdd[0]?.value, "瑞公");
    // birth 单例事件已存在跳过；death 与 occupation 增量追加
    assert.equal(
      fatherMatch.eventsToAdd.some((e) => e.type === "birth"),
      false,
    );
    assert.equal(
      fatherMatch.eventsToAdd.some((e) => e.type === "death"),
      true,
    );
    assert.equal(
      fatherMatch.eventsToAdd.some((e) => e.type === "career"),
      true,
    );

    const sonMatch = plan.matchedPersons.find(
      (m) => m.existingPersonId === "p-son",
    );
    assert.ok(sonMatch);
    // 通过父母谱名锚点匹配成功，补齐 sex 与 birthYear，但既有 isLiving=true 不写 deathYear
    assert.equal(sonMatch.scalarPatch?.sex, "male");
    assert.equal(sonMatch.scalarPatch?.birthYear, 1930);
    assert.equal(sonMatch.scalarPatch?.deathYear, undefined);

    // 仅新增 p-son -> @I3@ 一条亲子边
    assert.equal(plan.relationsToCreate.length, 1);
    assert.deepEqual(plan.relationsToCreate[0]?.from, {
      existingPersonId: "p-son",
    });
    assert.deepEqual(plan.relationsToCreate[0]?.to, { refKey: "@I3@" });
  });

  it("never false-merges name-only collisions and emits POSSIBLE_DUPLICATE warning", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-1",
          displayName: "陈伟",
          sex: "male",
          birthYear: 1955,
        }),
      ],
      relations: [],
      coupleEvents: [],
    };

    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 伟 /陈/",
      "1 SEX M",
      "0 @I2@ INDI",
      "1 NAME 伟 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1988",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing);

    assert.equal(plan.preview.matchedPersonCount, 0);
    assert.equal(plan.preview.newPersonCount, 2);
    assert.equal(plan.preview.possibleDuplicateCount, 2);
    const dupWarnings = plan.diagnostics.filter(
      (d) => d.code === "POSSIBLE_DUPLICATE",
    );
    assert.equal(dupWarnings.length, 2);
    assert.equal(dupWarnings[0]?.severity, "warning");
  });

  it("breaks cross-graph parent-child cycles and emits CYCLE_DETECTED warning", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-a",
          displayName: "陈甲",
          birthYear: 1900,
        }),
        makeExistingPerson({
          id: "p-b",
          displayName: "陈乙",
          birthYear: 1925,
        }),
      ],
      relations: [
        {
          id: "rel-ab",
          projectId: "proj-1",
          fromPersonId: "p-a",
          toPersonId: "p-b",
          kind: "biological_parent",
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
          isPrimary: true,
          note: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      coupleEvents: [],
    };

    // 导入文件倒置了辈分：@I2@(陈乙) -> @I1@(陈甲)
    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 甲 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1900",
      "0 @I2@ INDI",
      "1 NAME 乙 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1925",
      "0 @F1@ FAM",
      "1 HUSB @I2@",
      "1 CHIL @I1@",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing);

    assert.equal(plan.preview.matchedPersonCount, 2);
    assert.equal(plan.preview.cycleSkippedCount, 1);
    assert.equal(plan.relationsToCreate.length, 0);
    assert.ok(plan.diagnostics.some((d) => d.code === "CYCLE_DETECTED"));
  });

  it("allows disconnected branches as independent roots and attaches new couple events to existing spouse relation", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-h",
          displayName: "陈刚",
          sex: "male",
          birthYear: 1940,
        }),
        makeExistingPerson({
          id: "p-w",
          displayName: "李兰",
          sex: "female",
          birthYear: 1942,
        }),
      ],
      relations: [
        {
          id: "rel-sp",
          projectId: "proj-1",
          fromPersonId: "p-h",
          toPersonId: "p-w",
          kind: "spouse",
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
          isPrimary: true,
          note: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      coupleEvents: [],
    };

    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 刚 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1940",
      "0 @I2@ INDI",
      "1 NAME 兰 /李/",
      "1 SEX F",
      "1 BIRT",
      "2 DATE 1942",
      "0 @I3@ INDI",
      "1 NAME 独立支始祖 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1880",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 MARR",
      "2 DATE 1965",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing);

    assert.equal(plan.preview.matchedPersonCount, 2);
    assert.equal(plan.preview.newPersonCount, 1);
    assert.equal(plan.preview.duplicateRelationCount, 1);
    assert.equal(plan.coupleEventsToCreate.length, 1);
    assert.equal(plan.coupleEventsToCreate[0]?.existingRelationId, "rel-sp");
  });

  it("populates 3-group preview details (matchedPersons with fillFields, possibleDuplicates with candidates, pure newPersons)", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-auto",
          displayName: "陈明",
          sex: "male",
          birthYear: 1930,
          biography: null,
        }),
        makeExistingPerson({
          id: "p-dup",
          displayName: "陈伟",
          sex: "male",
          birthYear: 1960,
        }),
      ],
      relations: [],
      coupleEvents: [],
    };

    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 明 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1930",
      "1 NOTE 补齐的传记信息",
      "0 @I2@ INDI",
      "1 NAME 伟 /陈/",
      "1 SEX M",
      "0 @I3@ INDI",
      "1 NAME 远 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1995",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing);

    assert.equal(plan.preview.matchedPersons.length, 1);
    assert.equal(plan.preview.matchedPersons[0]?.xref, "@I1@");
    assert.ok(plan.preview.matchedPersons[0]?.fillFields.includes("备注") || plan.preview.matchedPersons[0]?.fillFields.includes("传记"));
    assert.equal(plan.preview.possibleDuplicates.length, 1);
    assert.equal(plan.preview.possibleDuplicates[0]?.xref, "@I2@");
    assert.equal(plan.preview.possibleDuplicates[0]?.candidates.length, 1);
    assert.equal(plan.preview.possibleDuplicates[0]?.candidates[0]?.existingPersonId, "p-dup");
    assert.equal(plan.preview.newPersons.length, 1);
    assert.equal(plan.preview.newPersons[0]?.xref, "@I3@");
    assert.equal(plan.preview.matchedPersonsTruncated, false);
    assert.equal(plan.preview.possibleDuplicatesTruncated, false);
    assert.equal(plan.preview.newPersonsTruncated, false);
  });

  it("honors explicit user decisions (merge possible duplicate, override auto-match to create, skip person with cascading relations)", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-auto",
          displayName: "陈明",
          sex: "male",
          birthYear: 1930,
        }),
        makeExistingPerson({
          id: "p-dup",
          displayName: "陈伟",
          sex: "male",
          birthYear: 1960,
          generationWord: null,
        }),
      ],
      relations: [],
      coupleEvents: [],
    };

    const gedcom = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 明 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1930",
      "0 @I2@ INDI",
      "1 NAME 伟 /陈/",
      "1 SEX M",
      "0 @I3@ INDI",
      "1 NAME 跳过人 /陈/",
      "1 SEX M",
      "0 @I4@ INDI",
      "1 NAME 新人 /陈/",
      "1 SEX F",
      "0 @F1@ FAM",
      "1 HUSB @I3@",
      "1 WIFE @I4@",
      "1 MARR",
      "2 DATE 1990",
      "1 CHIL @I2@",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcom);
    const plan = planLineageGedcomMerge(parsed, existing, [
      { xref: "@I1@", action: "create" },
      { xref: "@I2@", action: "merge", targetPersonId: "p-dup" },
      { xref: "@I3@", action: "skip" },
    ]);

    assert.equal(plan.matchedPersons.length, 1);
    assert.equal(plan.matchedPersons[0]?.refKey, "@I2@");
    assert.equal(plan.matchedPersons[0]?.existingPersonId, "p-dup");
    assert.equal(plan.newPersons.length, 2);
    assert.deepEqual(
      plan.newPersons.map((p) => p.refKey).sort(),
      ["@I1@", "@I4@"],
    );
    assert.equal(plan.skippedPersonCount, 1);
    // @I3@ ↔ @I4@ (spouse) and @I3@ → @I2@ (parent) skipped; @I4@ → @I2@ (parent) kept
    assert.equal(plan.skippedByUserRelationCount, 2);
    assert.equal(plan.relationsToCreate.length, 1);
    assert.equal(plan.coupleEventsToCreate.length, 0);
  });

  it("ADR-0146: matches by UID and same-sourceSystem+xref in O(1) while preventing cross-tool @I@ collisions", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-uid",
          displayName: "陈旧名",
          sex: "male",
          birthYear: null,
          extras: {
            customNote: "keep-me",
            gedcom: {
              uid: "uid-global-001",
              exids: [{ value: "EX-OLD", type: "old-sys" }],
              sourceSystem: "Gramps",
              lastXref: "@I10@",
            },
          },
        }),
        makeExistingPerson({
          id: "p-gramps-xref",
          displayName: "李四",
          sex: "male",
          birthYear: null,
          extras: {
            gedcom: {
              sourceSystem: "Gramps",
              lastXref: "@I2@",
            },
          },
        }),
      ],
      relations: [],
      coupleEvents: [],
    };

    // Case 1: Same sourceSystem (Gramps) + UID match (even with updated name & no birthYear) + sourceXref match
    const sameSourceGed = [
      "0 HEAD",
      "1 SOUR Gramps",
      "1 GEDC",
      "2 VERS 5.5",
      "0 @I99@ INDI",
      "1 NAME 新谱名 /陈/",
      "1 SEX M",
      "1 UID uid-global-001",
      "1 EXID EX-NEW",
      "2 TYPE new-sys",
      "1 NOTE 补齐说明",
      "0 @I2@ INDI",
      "1 NAME 四 /李/",
      "1 SEX M",
      "0 TRLR",
    ].join("\n");

    const planSame = planLineageGedcomMerge(parseGedcomV7(sameSourceGed), existing);
    assert.equal(planSame.preview.matchedPersonCount, 2);
    assert.equal(planSame.preview.newPersonCount, 0);

    const uidMatch = planSame.preview.matchedPersons.find((m) => m.xref === "@I99@");
    assert.equal(uidMatch?.existingPersonId, "p-uid");
    assert.ok(uidMatch?.matchedAnchors.includes("uid"));

    const xrefMatch = planSame.preview.matchedPersons.find((m) => m.xref === "@I2@");
    assert.equal(xrefMatch?.existingPersonId, "p-gramps-xref");
    assert.ok(xrefMatch?.matchedAnchors.includes("sourceXref"));

    // Verify existing non-gedcom extras key is preserved when provenance updates
    const uidPlan = planSame.matchedPersons.find((m) => m.existingPersonId === "p-uid");
    assert.equal(uidPlan?.scalarPatch?.extras?.customNote, "keep-me");
    const mergedGedcom = uidPlan?.scalarPatch?.extras?.gedcom as Record<string, unknown>;
    assert.equal(mergedGedcom?.lastXref, "@I99@");
    assert.deepEqual(mergedGedcom?.exids, [
      { value: "EX-OLD", type: "old-sys" },
      { value: "EX-NEW", type: "new-sys" },
    ]);

    // Case 2: Different sourceSystem (Ancestry) reusing @I2@ must NOT collide with Gramps @I2@
    const differentSourceGed = [
      "0 HEAD",
      "1 SOUR Ancestry",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I2@ INDI",
      "1 NAME 毫不相干 /王/",
      "1 SEX M",
      "0 TRLR",
    ].join("\n");

    const planDiff = planLineageGedcomMerge(
      parseGedcomV7(differentSourceGed),
      existing,
    );
    assert.equal(planDiff.preview.matchedPersonCount, 0);
    assert.equal(planDiff.preview.newPersonCount, 1);
    assert.equal(
      (planDiff.newPersons[0]?.input.extras?.gedcom as Record<string, unknown>)
        ?.sourceSystem,
      "Ancestry",
    );
  });

  it("deduplicates place-only events against re-imported PLAC and distinguishes other aliases by label", () => {
    const existing: ExistingLineageGraphSnapshot = {
      persons: [
        makeExistingPerson({
          id: "p-hist",
          displayName: "陈顼",
          surname: "陈",
          sex: "male",
          birthYear: 530,
          names: [
            {
              id: "n-1",
              projectId: "proj-1",
              personId: "p-hist",
              kind: "other",
              surname: null,
              value: "高宗",
              label: "庙号",
              isPrimary: false,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          events: [
            {
              id: "ev-1",
              projectId: "proj-1",
              personId: "p-hist",
              relationId: null,
              type: "residence",
              subType: null,
              structuredDate: null,
              sortDate: null,
              place: "建康",
              structuredPlace: null,
              cause: null,
              agency: null,
              source: "陈书本纪",
              description: "登基称帝",
              extras: null,
              visibility: "clan",
              sortOrder: 0,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        }),
      ],
      relations: [],
      coupleEvents: [],
    };

    const reimportedGed = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 顼 /陈/",
      "1 NAME 高宗",
      "2 TYPE OTHER",
      "3 PHRASE 庙号",
      "1 NAME 高宗",
      "2 TYPE OTHER",
      "3 PHRASE 尊号",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 530",
      "1 RESI",
      "2 PLAC 建康",
      "2 SOUR @S1@",
      "2 NOTE 登基称帝",
      "0 @S1@ SOUR",
      "1 TITL 陈书本纪",
      "0 TRLR",
    ].join("\n");

    const plan = planLineageGedcomMerge(parseGedcomV7(reimportedGed), existing);
    assert.equal(plan.matchedPersons.length, 1);
    const matched = plan.matchedPersons[0];
    assert.ok(matched);
    // 同地点的 residence 事件不应重复新增（仅新增缺失的 birth 事件）
    assert.equal(
      matched.eventsToAdd.filter((e) => e.type === "residence").length,
      0,
    );
    // other::庙号::高宗 去重，但 other::尊号::高宗 因 label 不同应保留新增
    assert.deepEqual(
      matched.namesToAdd.map((n) => ({
        kind: n.kind,
        label: n.label,
        value: n.value,
      })),
      [{ kind: "other", label: "尊号", value: "高宗" }],
    );
  });

  it("matches existing person by EXID (type + value) even when sourceSystem and xref change", () => {
    const existing = {
      persons: [
        {
          id: "p-exid-1",
          lineageId: "l1",
          displayName: "陈箕",
          surname: "陈",
          sex: "male" as const,
          isLiving: false,
          extras: {
            gedcom: {
              sourceSystem: "OLD_PARSER",
              lastXref: "@I1@",
              exids: [{ value: "2008-001", type: "urn:tongzichen:2008-baseline" }],
            },
          },
          names: [],
          events: [],
          attributes: [],
        },
      ],
      relations: [],
      coupleEvents: [],
    };
    const incomingGed = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "1 SOUR NEW_PARSER",
      "0 @I99@ INDI",
      "1 NAME /陈/ 箕",
      "1 SEX M",
      "1 EXID 2008-001",
      "2 TYPE urn:tongzichen:2008-baseline",
      "0 TRLR",
    ].join("\n");
    const plan = planLineageGedcomMerge(parseGedcomV7(incomingGed), existing as never);
    assert.equal(plan.matchedPersons.length, 1);
    assert.equal(plan.matchedPersons[0]?.existingPersonId, "p-exid-1");
    assert.ok(
      plan.preview.matchedPersons.some(
        (m) => m.existingPersonId === "p-exid-1" && m.matchedAnchors.includes("exid"),
      ),
    );
  });
});
