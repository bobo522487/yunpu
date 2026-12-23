import { describe, expect, it } from "vitest";
import { toGedcomExportBundle } from "../src/modules/gedcom/adapter";
import {
  canonicalAttributeKey,
  canonicalJson,
  parseGedcomV7,
  serializeGedcomV7,
} from "../src/modules/gedcom/codec";
import { planLineageGedcomMerge } from "../src/modules/gedcom/mergePlanner";
import type {
  PersonEventView,
  PersonView,
  RelationView,
} from "../src/modules/person/person-views";

describe("GEDCOM canonical codec round-trip & attributesToAdd (Candidate 09)", () => {
  it("produces zero diff on PersonView[] -> Export -> Parse -> MergePlan", () => {
    const birthEvent: PersonEventView = {
      id: "ev-b1",
      projectId: "proj-1",
      personId: "p1",
      relationId: null,
      type: "birth",
      subType: null,
      structuredDate: {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "day",
        date: "1920-05-12",
      },
      sortDate: "1920-05-12",
      place: "浙江省杭州市",
      structuredPlace: null,
      cause: null,
      agency: null,
      source: null,
      description: null,
      extras: null,
      visibility: "clan",
      origin: "asserted",
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const careerEvent: PersonEventView = {
      ...birthEvent,
      id: "ev-c1",
      type: "career",
      structuredDate: {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "year",
        date: "1945",
      },
      sortDate: "1945-01-01",
      place: "南京",
      agency: "国立中央大学",
      description: "任教",
      sortOrder: 1,
    };

    const deathEvent: PersonEventView = {
      ...birthEvent,
      id: "ev-d1",
      type: "death",
      structuredDate: {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "year",
        date: "1990",
      },
      sortDate: "1990-01-01",
      place: null,
      sortOrder: 2,
    };

    const persons: PersonView[] = [
      {
        id: "p1",
        lineageId: "lin-1",
        displayName: "张明远",
        surname: "张",
        sex: "male",
        isLiving: false,
        birthYear: 1920,
        deathYear: 1990,
        generationWord: "明",
        relationTitle: "长子",
        biography: "生于杭州，后赴南京任教。",
        notes: null,
        version: 1,
        extras: null,
        names: [
          {
            id: "n1",
            personId: "p1",
            kind: "formal",
            value: "张明远",
            label: null,
            surname: "张",
            isPrimary: true,
            visibility: "public",
            origin: "asserted",
            sortOrder: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: "n2",
            personId: "p1",
            kind: "courtesy",
            value: "致远",
            label: "字",
            surname: null,
            isPrimary: false,
            visibility: "public",
            origin: "asserted",
            sortOrder: 1,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        events: [birthEvent, careerEvent, deathEvent],
        attributes: [],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      } as unknown as PersonView,
    ];

    const relations: RelationView[] = [];
    const coupleEvents: PersonEventView[] = [];

    const bundle = toGedcomExportBundle(
      {
        name: "清河张氏宗谱",
        surname: "张",
        hallName: "清河堂",
        progenitor: "张明远",
      },
      { persons, relations, coupleEvents },
    );
    const gedcomText = serializeGedcomV7(bundle);
    const parsed = parseGedcomV7(gedcomText);
    const plan = planLineageGedcomMerge(
      parsed,
      { persons, relations, coupleEvents },
      [],
    );

    expect(plan.newPersons).toHaveLength(0);
    expect(plan.matchedPersons).toHaveLength(1);
    const matched = plan.matchedPersons[0]!;
    expect(matched.namesToAdd).toEqual([]);
    expect(matched.eventsToAdd).toEqual([]);
    expect(matched.attributesToAdd).toEqual([]);
    expect(plan.relationsToCreate).toEqual([]);
    expect(plan.coupleEventsToCreate).toEqual([]);
  });

  it("populates deduplicated attributesToAdd on matched persons (NATI/RELI)", () => {
    const gedcomText = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 明远 /张/",
      "1 SEX M",
      "1 NATI 汉族",
      "1 RELI 佛教",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(gedcomText);
    const existingPerson = {
      id: "p1",
      lineageId: "lin-1",
      displayName: "张明远",
      surname: "张",
      sex: "male",
      isLiving: false,
      birthYear: null,
      deathYear: null,
      generationWord: null,
      relationTitle: null,
      biography: null,
      notes: null,
      version: 2,
      extras: null,
      names: [],
      events: [],
      attributes: [
        {
          id: "a1",
          kind: "custom",
          label: "国籍",
          valuePlain: "汉族",
        },
      ],
    } as unknown as PersonView;

    const plan = planLineageGedcomMerge(
      parsed,
      { persons: [existingPerson], relations: [], coupleEvents: [] },
      [{ xref: "@I1@", action: "merge", targetPersonId: "p1" }],
    );

    expect(plan.matchedPersons).toHaveLength(1);
    expect(plan.matchedPersons[0]!.attributesToAdd).toEqual([
      expect.objectContaining({
        kind: "custom",
        label: "宗教信仰",
        value: "佛教",
        origin: "imported",
      }),
    ]);
    expect(
      canonicalAttributeKey({
        kind: "custom",
        label: "民族",
        valuePlain: "汉族",
      }),
    ).toBe(
      canonicalAttributeKey({
        kind: "custom",
        label: "民族",
        value: "汉族",
      }),
    );
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });
});
