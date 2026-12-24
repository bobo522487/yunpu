import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import {
  toGedcomExportBundle,
  toReplaceLineageGraphInput,
} from "../src/modules/gedcom/adapter";
import {
  formatDateToGedcom,
  parseGedcomDateToStructured,
} from "../src/modules/gedcom/gedcomMappings";
import { parseGedcomV7 } from "../src/modules/gedcom/gedcomParser";
import { serializeGedcomV7 } from "../src/modules/gedcom/gedcomSerializer";
import type {
  PersonEventView,
  PersonView,
  RelationView,
} from "../src/modules/person/person-views";

describe("GEDCOM adapter seam (Candidate 01)", () => {
  it("keeps gedcom/service.ts isolated from direct @yunpu/db and drizzle-orm table imports", () => {
    const serviceSource = readFileSync(
      resolve(__dirname, "../src/modules/gedcom/service.ts"),
      "utf8",
    );
    assert.equal(serviceSource.includes("@yunpu/db"), false);
    assert.equal(serviceSource.includes("drizzle-orm"), false);
    assert.ok(serviceSource.includes("queryLineageGraphData"));
    assert.ok(serviceSource.includes("replaceLineageGraphMutation"));
  });

  it("round-trips relation-bound couple events (personId=null, relationId!=null) through export/import adapters", () => {
    const persons: PersonView[] = [
      {
        id: "p-husb",
        projectId: "proj-1",
        lineageId: "lin-1",
        sex: "male",
        surname: "苏",
        displayName: "苏洵",
        birthYear: 1009,
        deathYear: 1066,
        isLiving: false,
        generationWord: "洵",
        relationTitle: null,
        biography: null,
        notes: null,
        avatarKey: null,
        avatarAssetId: null,
        version: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        names: [
          {
            id: "n-1",
            projectId: "proj-1",
            personId: "p-husb",
            kind: "formal",
            value: "苏洵",
            surname: "苏",
            label: null,
            isPrimary: true,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        events: [
          {
            id: "ev-legacy-marr",
            projectId: "proj-1",
            personId: "p-husb",
            relationId: "rel-1",
            type: "marriage",
            structuredDate: null,
            structuredPlace: null,
            description: "不应重复出现在个人事件里",
            sortOrder: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
      {
        id: "p-wife",
        projectId: "proj-1",
        lineageId: "lin-1",
        sex: "female",
        surname: "程",
        displayName: "程夫人",
        birthYear: 1010,
        deathYear: 1057,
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
      },
    ];

    const relations: RelationView[] = [
      {
        id: "rel-1",
        projectId: "proj-1",
        fromPersonId: "p-husb",
        toPersonId: "p-wife",
        kind: "spouse",
        fromRoleLabel: null,
        toRoleLabel: null,
        sortOrder: 0,
        isPrimary: true,
        note: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const coupleEvents: PersonEventView[] = [
      {
        id: "ev-marr",
        projectId: "proj-1",
        personId: null,
        relationId: "rel-1",
        type: "marriage",
        structuredDate: {
          schemaVersion: 2,
          kind: "date",
          calendar: "gregorian",
          qualifier: "exact",
          precision: "year",
          date: "1027",
        },
        structuredPlace: {
          schemaVersion: 1,
          kind: "phrase",
          originalText: "眉州",
        },
        description: "结缡",
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const bundle = toGedcomExportBundle(
      {
        name: "眉山苏氏",
        surname: "苏",
        hallName: "三苏堂",
        progenitor: "苏序",
      },
      { persons, relations, coupleEvents },
    );

    // 个人事件中已过滤掉 marriage/divorce，夫妻事件由 coupleEvents 独立导出
    assert.equal(bundle.persons[0]?.events.length, 0);
    assert.equal(bundle.coupleEvents.length, 1);
    assert.equal(bundle.coupleEvents[0]?.relationId, "rel-1");

    const ged = serializeGedcomV7(bundle);
    assert.ok(ged.includes("1 MARR"));
    assert.ok(ged.includes("2 DATE 1027"));
    assert.ok(ged.includes("2 PLAC 眉州"));

    const parsed = parseGedcomV7(ged);
    const replaceInput = toReplaceLineageGraphInput(parsed);

    assert.equal(replaceInput.persons.length, 2);
    assert.equal(replaceInput.relations.length, 1);
    assert.equal(replaceInput.coupleEvents.length, 1);
    assert.equal(replaceInput.coupleEvents[0]?.type, "marriage");
    assert.equal(replaceInput.coupleEvents[0]?.place, "眉州");
    assert.equal(replaceInput.coupleEvents[0]?.structuredPlace, undefined);
  });

  it("exports open-ended range as FROM <date> and round-trips FROM / FROM..TO", () => {
    const exported = formatDateToGedcom({
      schemaVersion: 2,
      kind: "range",
      start: { calendar: "gregorian", precision: "year", date: "2018" },
      end: null,
    });
    assert.equal(exported.value, "FROM 2018");

    const parsedOpen = parseGedcomDateToStructured("FROM 2018");
    assert.ok(parsedOpen && parsedOpen.kind === "range");
    assert.equal(parsedOpen.start.date, "2018");
    assert.equal(parsedOpen.end, null);

    const parsedClosed = parseGedcomDateToStructured("FROM SEP 2018 TO JUN 2022");
    assert.ok(parsedClosed && parsedClosed.kind === "range");
    assert.equal(parsedClosed.start.date, "2018-09");
    assert.ok(parsedClosed.end);
    assert.equal(parsedClosed.end.date, "2022-06");
  });
});
