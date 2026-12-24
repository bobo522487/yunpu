import { describe, expect, it } from "vitest";
import { toGedcomExportBundle } from "../src/modules/gedcom/adapter";
import {
  canonicalAttributeKey,
  canonicalJson,
} from "../src/modules/gedcom/gedcomCanonicalCodec";
import { parseGedcomV7 } from "../src/modules/gedcom/gedcomParser";
import { serializeGedcomV7 } from "../src/modules/gedcom/gedcomSerializer";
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

  it("preserves range dates (FROM ... TO ...), INDI.SOUR citations with DATA.TEXT, and SCHMA extension tags losslessly", () => {
    const ged = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "1 LANG zh-Hans",
      "1 SCHMA",
      "2 TAG _SHIXI https://gedcom-cn.org/terms/shixi",
      "0 @S1@ SOUR",
      "1 TITL 桐梓毛台陈氏宗谱",
      "0 @I1@ INDI",
      "1 NAME /陈/ 箕",
      "1 SEX M",
      "1 _SHIXI 15",
      "1 SOUR @S1@",
      "2 PAGE 卷一 第12页",
      "2 DATA",
      "3 TEXT 字箕，生于康熙二十八年",
      "1 OCCU 教师",
      "2 DATE FROM 1952 TO 1955",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(ged);
    expect(parsed.persons).toHaveLength(1);
    expect(parsed.unknownTagSummary).toEqual([]);
    expect(parsed.inferredStartGeneration).toBe(15);
    const person = parsed.persons[0]!;
    expect(person.provenance?.citations).toEqual([
      {
        source: "桐梓毛台陈氏宗谱",
        page: "卷一 第12页",
        text: "字箕，生于康熙二十八年",
      },
    ]);
    expect(person.provenance?.extensions).toEqual([
      {
        tag: "_SHIXI",
        value: "15",
        uri: "https://gedcom-cn.org/terms/shixi",
      },
    ]);
    const occu = person.events.find((e) => e.type === "career");
    expect(occu?.structuredDate).toMatchObject({
      kind: "range",
      start: { date: "1952" },
      end: { date: "1955" },
    });

    const exported = serializeGedcomV7({
      lineage: { name: "测试谱" },
      persons: [
        {
          id: "p1",
          displayName: person.displayName,
          surname: person.surname,
          sex: person.sex,
          isLiving: person.isLiving,
          names: [{ kind: "formal", value: person.displayName, isPrimary: true }],
          events: person.events.map((e) => ({
            type: e.type,
            subType: e.subType,
            structuredDate: e.structuredDate,
            place: e.place,
            description: e.description,
          })),
          extras: { gedcom: person.provenance },
        },
      ],
      relations: [],
      coupleEvents: [],
    });

    expect(exported).toContain("2 TAG _SHIXI https://gedcom-cn.org/terms/shixi");
    expect(exported).toContain("1 _SHIXI 15");
    expect(exported).toContain("2 PAGE 卷一 第12页");
    expect(exported).toContain("3 TEXT 字箕，生于康熙二十八年");
    expect(exported).toContain("2 DATE FROM 1952 TO 1955");
  });

  it("round-trips reburial (BURI + TYPE 迁葬) and EVENT.DATE.TIME (3 TIME HH:MM)", () => {
    const ged = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 波 /陈/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 21 FEB 1977",
      "3 TIME 20:46",
      "2 PLAC 贵州省遵义市桐梓县工农街老宅",
      "1 BURI",
      "2 TYPE 迁葬",
      "2 DATE 1998",
      "2 PLAC 贵州省遵义市桐梓县娄山关",
      "2 NOTE 合葬于祖茔",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(ged);
    expect(parsed.persons).toHaveLength(1);
    const person = parsed.persons[0]!;
    const birth = person.events.find((e) => e.type === "birth");
    expect(birth?.structuredDate).toMatchObject({
      kind: "date",
      calendar: "gregorian",
      date: "1977-02-21",
      time: { type: "clock", hour: 20, minute: 46 },
    });
    const reburial = person.events.find((e) => e.type === "reburial");
    expect(reburial).toBeDefined();
    expect(reburial?.subType).toBeUndefined();
    expect(reburial?.place).toBe("贵州省遵义市桐梓县娄山关");
    expect(reburial?.description).toBe("合葬于祖茔");

    const exported = serializeGedcomV7({
      lineage: { name: "测试谱" },
      persons: [
        {
          id: "p1",
          displayName: person.displayName,
          surname: person.surname,
          sex: person.sex,
          isLiving: person.isLiving,
          names: [{ kind: "formal", value: person.displayName, isPrimary: true }],
          events: person.events.map((e) => ({
            type: e.type,
            subType: e.subType,
            structuredDate: e.structuredDate,
            place: e.place,
            description: e.description,
          })),
        },
      ],
      relations: [],
      coupleEvents: [],
    });

    expect(exported).toContain("2 DATE 21 FEB 1977\n3 TIME 20:46");
    expect(exported).toContain("1 BURI\n2 TYPE 迁葬");
  });

  it("infers lineage startGeneration from root _SHIXI without false-positive UNKNOWN_TAG_SUMMARY while still flagging unregistered custom tags", () => {
    const ged = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "1 LANG zh-Hans",
      "1 SCHMA",
      "2 TAG _SHIXI https://gedcom-cn.org/terms/shixi",
      "0 @I1@ INDI",
      "1 NAME /陈/ 衍",
      "1 SEX M",
      "1 _SHIXI 21",
      "1 _UNREGISTERED_FOO bar",
      "1 FAMS @F1@",
      "0 @I2@ INDI",
      "1 NAME /朱/ 氏",
      "1 SEX F",
      "1 FAMS @F1@",
      "0 @I3@ INDI",
      "1 NAME /陈/ 琏",
      "1 SEX M",
      "1 _SHIXI 22",
      "1 FAMC @F1@",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 CHIL @I3@",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(ged);
    expect(parsed.inferredStartGeneration).toBe(21);
    expect(parsed.unknownTagSummary.map((item) => item.tag)).toEqual([
      "INDI._UNREGISTERED_FOO",
    ]);
  });
});
