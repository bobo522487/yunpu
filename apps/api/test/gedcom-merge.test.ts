import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseGedcomV7 } from "../src/modules/gedcom/codec";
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
              metadata: null,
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
});
