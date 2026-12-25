import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseGedcomV7 } from "../src/modules/gedcom/gedcomParser";
import { serializeGedcomV7 } from "../src/modules/gedcom/gedcomSerializer";
import type { GedcomExportBundle } from "../src/modules/gedcom/gedcomTypes";

describe("GEDCOM 7.0 codec (single lineage 1:1)", () => {
  it("serializes clean GEDCOM 7.0 without project/lineage wrapper tags and round-trips losslessly", () => {
    const bundle: GedcomExportBundle = {
      lineage: {
        name: "眉山苏氏总世系",
        surname: "苏",
        hallName: "三苏堂",
        progenitor: "苏序",
      },
      persons: [
        {
          id: "p-1",
          surname: "苏",
          displayName: "苏洵",
          sex: "male",
          isLiving: false,
          generationWord: "洵",
          relationTitle: "老泉公",
          biography: "北宋散文家\n唐宋八大家之一",
          notes: "@史料校注：嘉祐集",
          birthYear: 1009,
          deathYear: 1066,
          names: [
            { kind: "formal", value: "苏洵", isPrimary: true },
            { kind: "courtesy", value: "明允", label: "字", isPrimary: false },
            { kind: "art", value: "老泉", label: "号", isPrimary: false },
          ],
          events: [
            {
              type: "birth",
              structuredDate: {
                schemaVersion: 2,
                kind: "date",
                calendar: "lunar",
                qualifier: "exact",
                precision: "day",
                date: "1009-05-22",
                phrase: "宋大中祥符二年（1009）己酉四月廿四",
                lunar: { year: 1009, month: 4, day: 24, isLeapMonth: false },
              },
              structuredPlace: {
                schemaVersion: 1,
                kind: "structured",
                country: "中国",
                province: "四川省",
                city: "眉山市",
                originalText: "四川眉州眉山县",
              },
              description: "生于纱縠行",
            },
            {
              type: "death",
              structuredDate: {
                schemaVersion: 2,
                kind: "date",
                calendar: "gregorian",
                qualifier: "exact",
                precision: "day",
                date: "1066-05-21",
              },
              description: "病逝，享年58岁",
            },
          ],
        },
        {
          id: "p-2",
          surname: "程",
          displayName: "程氏",
          sex: "female",
          isLiving: false,
          names: [{ kind: "formal", value: "程氏", isPrimary: true }],
          events: [],
        },
        {
          id: "p-3",
          surname: "苏",
          displayName: "苏轼",
          sex: "male",
          isLiving: false,
          names: [
            { kind: "formal", value: "苏轼", isPrimary: true },
            { kind: "courtesy", value: "子瞻", isPrimary: false },
          ],
          events: [],
        },
      ],
      relations: [
        {
          id: "rel-spouse",
          fromPersonId: "p-1",
          toPersonId: "p-2",
          kind: "spouse",
          isPrimary: false,
          sortOrder: 0,
        },
        {
          id: "rel-father",
          fromPersonId: "p-1",
          toPersonId: "p-3",
          kind: "biological_parent",
          isPrimary: true,
          sortOrder: 0,
        },
        {
          id: "rel-mother",
          fromPersonId: "p-2",
          toPersonId: "p-3",
          kind: "biological_parent",
          isPrimary: false,
          sortOrder: 0,
        },
      ],
      coupleEvents: [
        {
          type: "marriage",
          relationId: "rel-spouse",
          structuredDate: {
            schemaVersion: 2,
            kind: "date",
            calendar: "gregorian",
            qualifier: "about",
            precision: "year",
            date: "1027",
          },
          description: "眉山成婚",
        },
      ],
      exportedAt: new Date("2026-12-01T00:00:00Z"),
    };

    const ged = serializeGedcomV7(bundle);

    assert.ok(ged.startsWith("\uFEFF0 HEAD\n1 GEDC\n2 VERS 7.0\n"));
    assert.ok(!ged.includes("_YUNPU_PROJECT"));
    assert.ok(!ged.includes("_YUNPU_LINEAGE"));
    assert.ok(!ged.includes("_YUNPU_REL_TITLE"));
    assert.ok(!ged.includes("_YUNPU_REL_KIND biological_parent"));
    assert.ok(!ged.includes("_YUNPU_NAME_KIND"));
    assert.ok(!ged.includes("_YUNPU_GEN_WORD"));
    assert.ok(!ged.includes("_YUNPU_BIO"));
    assert.ok(!ged.includes("_YUNPU_REL_KIND"));
    assert.ok(!ged.includes("_YUNPU_PRIMARY"));
    assert.ok(!ged.includes("_YUNPU_DEATH_AGE"));
    assert.ok(!ged.includes("_YUNPU_DATE"));
    assert.ok(ged.includes("2 DATE 22 MAY 1009"));
    assert.ok(ged.includes("3 PHRASE 宋大中祥符二年（1009）己酉四月廿四"));
    assert.ok(ged.includes("2 NOTE 病逝，享年58岁"));
    assert.ok(ged.includes("1 FACT 洵\n2 TYPE 字辈"));
    assert.ok(ged.includes("1 TITL 老泉公"));
    assert.ok(ged.includes("1 NAME 洵 /苏/"));
    assert.ok(ged.includes("2 CONT 唐宋八大家之一"));
    assert.ok(ged.includes("1 NOTE @@史料校注：嘉祐集"));
    assert.ok(ged.includes("1 DEAT Y\n"));
    assert.ok(ged.endsWith("0 TRLR\n"));

    const parsed = parseGedcomV7(ged);
    assert.equal(parsed.warnings.length, 0);
    assert.equal(parsed.sourceVersion, "7.0");
    assert.equal(parsed.surname, "苏");
    assert.equal(parsed.persons.length, 3);

    const suXun = parsed.persons.find((p) => p.displayName === "苏洵");
    assert.ok(suXun);
    assert.equal(suXun.surname, "苏");
    assert.equal(suXun.sex, "male");
    assert.equal(suXun.isLiving, false);
    assert.equal(suXun.generationWord, "洵");
    assert.equal(suXun.relationTitle, "老泉公");
    assert.equal(suXun.biography, "北宋散文家\n唐宋八大家之一");
    assert.equal(suXun.notes, "@史料校注：嘉祐集");
    assert.equal(suXun.names.length, 2);
    assert.equal(suXun.names[0]?.kind, "courtesy");
    assert.equal(suXun.names[0]?.value, "明允");
    const birthEv = suXun.events.find((e) => e.type === "birth");
    assert.ok(birthEv);
    assert.equal(birthEv.structuredDate?.kind, "date");
    assert.equal(birthEv.place, "四川眉州眉山县");
    assert.equal(birthEv.structuredPlace, null);
    const deathEv = suXun.events.find((e) => e.type === "death");
    assert.ok(deathEv);
    assert.equal(deathEv.description, "病逝，享年58岁");

    assert.equal(parsed.relations.length, 3);
    assert.equal(parsed.coupleEvents.length, 1);
    assert.equal(parsed.coupleEvents[0]?.type, "marriage");
  });

  it("parses external GEDCOM 5.5.1 files with BOM, CRLF, CONC, and cycle protection", () => {
    const externalGed = [
      "\uFEFF0 HEAD",
      "1 GEDC",
      "2 VERS 5.5.1",
      "0 @I1@ INDI",
      "1 NAME John /Doe/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE ABT 15 MAR 1920",
      "2 PLAC Boston, Massachusetts",
      "1 NOTE First part ",
      "2 CONC second part",
      "2 CONT next line",
      "1 FAMS @F1@",
      "0 @I2@ INDI",
      "1 NAME Jane /Smith/",
      "1 SEX F",
      "1 DEAT Y",
      "1 FAMS @F1@",
      "0 @I3@ INDI",
      "1 NAME 小明 /张/",
      "1 SEX M",
      "1 FAMC @F1@",
      "2 PEDI ADOPTED",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 CHIL @I3@",
      "1 CHIL @I1@",
      "1 MARR",
      "2 DATE 1945",
      "0 TRLR",
    ].join("\r\n");

    const parsed = parseGedcomV7(externalGed);
    assert.equal(parsed.sourceVersion, "5.5.1");
    assert.equal(parsed.persons.length, 3);

    const john = parsed.persons.find((p) => p.xref === "@I1@");
    assert.ok(john);
    assert.equal(john.displayName, "John Doe");
    assert.equal(john.surname, "Doe");
    assert.equal(john.biography, "First part second part\nnext line");
    assert.equal(john.birthYear, 1920);
    assert.equal(john.isLiving, true);

    const jane = parsed.persons.find((p) => p.xref === "@I2@");
    assert.ok(jane);
    assert.equal(jane.isLiving, false);

    const zhang = parsed.persons.find((p) => p.xref === "@I3@");
    assert.ok(zhang);
    assert.equal(zhang.displayName, "张小明");
    assert.equal(zhang.surname, "张");

    const adoptiveEdge = parsed.relations.find(
      (r) => r.fromXref === "@I1@" && r.toXref === "@I3@",
    );
    assert.equal(adoptiveEdge?.kind, "adoptive_parent");
    assert.equal(adoptiveEdge?.isPrimary, true);

    assert.ok(parsed.warnings.some((w) => w.includes("循环亲子关系")));
  });

  it("aligns GEDCOM 7.0 extended events (CREM/GRAD/ENGA/ANUL) and TYPE/SDATE/AGE/AGNC/RESN", () => {
    const bundle: GedcomExportBundle = {
      lineage: { name: "眉山苏氏", surname: "苏" },
      persons: [
        {
          id: "p-1",
          surname: "苏",
          displayName: "苏轼",
          sex: "male",
          isLiving: false,
          names: [
            { kind: "formal", value: "苏轼", isPrimary: true },
            { kind: "former", value: "苏子瞻", isPrimary: false },
          ],
          events: [
            {
              type: "graduation",
              subType: "中进士",
              sortDate: "1057-03-15",
              description: "嘉祐二年礼部贡院进士及第",
              sortOrder: 0,
            },
            {
              type: "other",
              subType: "私密记录",
              visibility: "editors_only",
              description: "不应出现在默认导出中",
              sortOrder: 1,
            },
          ],
        },
        {
          id: "p-2",
          surname: "王",
          displayName: "王弗",
          sex: "female",
          isLiving: false,
          names: [{ kind: "formal", value: "王弗", isPrimary: true }],
          events: [],
        },
      ],
      relations: [
        {
          id: "rel-1",
          fromPersonId: "p-1",
          toPersonId: "p-2",
          kind: "spouse",
          isPrimary: false,
          sortOrder: 0,
        },
      ],
      coupleEvents: [
        {
          type: "engagement",
          relationId: "rel-1",
          sortDate: "1053-05-01",
          description: "定亲",
          sortOrder: 0,
        },
      ],
    };

    const ged = serializeGedcomV7(bundle);
    assert.ok(!ged.includes("_YUNPU_DEATH_AGE"));
    assert.ok(!ged.includes("_YUNPU_DATE"));
    assert.ok(!ged.includes("不应出现在默认导出中"));
    assert.ok(ged.includes("1 GRAD"));
    assert.ok(ged.includes("2 TYPE 中进士"));
    assert.ok(ged.includes("2 SDATE 15 MAR 1057"));
    assert.ok(ged.includes("2 NOTE 嘉祐二年礼部贡院进士及第"));
    assert.ok(ged.includes("1 ENGA"));

    const parsed = parseGedcomV7(ged);
    const sushi = parsed.persons.find((p) => p.displayName === "苏轼");
    assert.ok(sushi);
    const grad = sushi.events.find((e) => e.type === "graduation");
    assert.ok(grad);
    assert.equal(grad.subType, "中进士");
    assert.equal(grad.sortDate, "1057-03-15");
    assert.equal(grad.description, "嘉祐二年礼部贡院进士及第");
    assert.equal(parsed.coupleEvents.length, 1);
    assert.equal(parsed.coupleEvents[0]?.type, "engagement");
    assert.equal(parsed.coupleEvents[0]?.sortDate, "1053-05-01");
  });

  it("sorts exported events by sortDate before sortOrder and emits 2 RESN CONFIDENTIAL when includePrivate is true", () => {
    const bundle: GedcomExportBundle = {
      lineage: { name: "测试谱系", surname: "张" },
      includePrivate: true,
      persons: [
        {
          id: "p1",
          surname: "张",
          displayName: "张三",
          sex: "male",
          isLiving: true,
          names: [{ kind: "formal", value: "张三", isPrimary: true }],
          events: [
            {
              type: "graduation",
              sortDate: "2012-06-30",
              sortOrder: 0,
              description: "本科毕业",
            },
            {
              type: "birth",
              sortDate: "1990-05-01",
              sortOrder: 5,
            },
            {
              type: "other",
              subType: "私密记录",
              visibility: "editors_only",
              sortDate: "2020-01-01",
              sortOrder: 1,
            },
          ],
        },
      ],
      relations: [],
      coupleEvents: [],
    };

    const text = serializeGedcomV7(bundle);
    const birtIdx = text.indexOf("1 BIRT");
    const gradIdx = text.indexOf("1 GRAD");
    const evenIdx = text.indexOf("1 EVEN");
    assert.ok(birtIdx > 0 && gradIdx > birtIdx && evenIdx > gradIdx);
    assert.ok(text.includes("2 RESN CONFIDENTIAL"));

    const parsed = parseGedcomV7(text);
    const privEv = parsed.persons[0]?.events.find((e) => e.subType === "私密记录");
    assert.equal(privEv?.visibility, "editors_only");
  });
  it("emits structured diagnostics for 12 fault classes, unknown tag summary, and topology", () => {
    const messyGed = [
      "1 ORPHAN_BEFORE_ROOT",
      "BAD SYNTAX LINE",
      "0 @I1@ INDI",
      "1 NAME 张三 /张/",
      "1 SEX Z",
      "1 BIRT",
      "2 DATE 光绪十五年腊月",
      "1 BIRT",
      "2 DATE 1890",
      "1 NOTE @S999@",
      "1 _CUSTOM_A foo",
      "1 _CUSTOM_A bar",
      "0 @I1@ INDI",
      "1 NAME 重复标识 /张/",
      "0 INDI",
      "1 NAME 无标识 /张/",
      "0 @I2@ INDI",
      "1 SEX F",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I1@",
      "1 CHIL @I2@",
      "1 CHIL @I999@",
      "0 @F2@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I888@",
      "1 CHIL @I2@",
      "1 CHIL @I1@",
      "1 _FAM_EXT val",
    ].join("\n");

    const parsed = parseGedcomV7(messyGed);
    const codes = new Set(parsed.diagnostics.map((d) => d.code));

    assert.ok(codes.has("INVALID_LEVEL"));
    assert.ok(codes.has("INVALID_SYNTAX"));
    assert.ok(codes.has("MISSING_HEADER"));
    assert.ok(codes.has("MISSING_TRAILER"));
    assert.ok(codes.has("DUPLICATE_XREF"));
    assert.ok(codes.has("MISSING_INDI_XREF"));
    assert.ok(codes.has("UNKNOWN_SEX"));
    assert.ok(codes.has("DATE_FALLBACK"));
    assert.ok(codes.has("DUPLICATE_SINGLETON_EVENT"));
    assert.ok(codes.has("MISSING_NAME"));
    assert.ok(codes.has("DANGLING_XREF"));
    assert.ok(codes.has("SELF_RELATION"));
    assert.ok(codes.has("DUPLICATE_RELATION"));
    assert.ok(codes.has("CYCLE_DETECTED"));
    assert.ok(codes.has("UNKNOWN_TAG_SUMMARY"));

    assert.equal(parsed.persons.length, 2);
    assert.equal(parsed.rootCount, 1);
    assert.equal(parsed.estimatedGenerations, 2);

    const customATag = parsed.unknownTagSummary.find(
      (t) => t.tag === "INDI._CUSTOM_A",
    );
    assert.equal(customATag?.count, 2);
  });

  it("blocks import with error diagnostic when file is empty or contains zero INDI records", () => {
    const emptyRes = parseGedcomV7("   ");
    assert.equal(emptyRes.persons.length, 0);
    assert.ok(
      emptyRes.diagnostics.some(
        (d) => d.severity === "error" && d.code === "EMPTY_FILE",
      ),
    );

    const noIndiRes = parseGedcomV7("0 HEAD\n1 GEDC\n2 VERS 7.0\n0 TRLR");
    assert.equal(noIndiRes.persons.length, 0);
    assert.ok(
      noIndiRes.diagnostics.some(
        (d) => d.severity === "error" && d.code === "NO_VALID_PERSONS",
      ),
    );
  });


  it("ADR-0146: resolves fine-grained ADOP.FAMC (BOTH/HUSB/WIFE), _DEG, EVEN.TYPE, NPFX/NSFX, template TYPE cleanup, and non-silent SOUR/REPO skip", () => {
    const grampsLikeGed = [
      "0 HEAD",
      "1 SOUR Gramps",
      "1 GEDC",
      "2 VERS 5.5",
      "1 CHAR UTF-8",
      "0 @S0@ SOUR",
      "1 TITL Church Registry",
      "0 @R0@ REPO",
      "1 NAME National Archive",
      "0 @SUBM1@ SUBM",
      "1 NAME Researcher",
      "0 @I1@ INDI",
      "1 NAME Dr. Gustaf /Smith/ Sr.",
      "2 NPFX Dr.",
      "2 GIVN Gustaf",
      "2 SURN Smith",
      "2 NSFX Sr.",
      "1 SEX M",
      "1 UID urn:uuid:11111111-2222-3333-4444-555555555555",
      "1 EXID FS-9988",
      "2 TYPE https://familysearch.org",
      "1 BIRT",
      "2 TYPE Birth of Gustaf Smith, Sr.",
      "2 DATE 28 NOV 1862",
      "1 _DEG",
      "2 TYPE B.S.E.E.",
      "2 DATE 1884",
      "1 EVEN",
      "2 TYPE Immi",
      "2 DATE 21 MAY 1908",
      "1 CHR",
      "2 TYPE Christening of Gustaf Smith, Sr.",
      "2 DATE 7 DEC 1862",
      "1 CENS",
      "2 TYPE Census of Gustaf Smith, Sr.",
      "2 NOTE Listed in census",
      "1 CHAN",
      "2 DATE 21 DEC 2007",
      "3 TIME 01:35:26",
      "0 @I2@ INDI",
      "1 NAME Anna /Hansdotter/",
      "1 SEX F",
      "0 @I3@ INDI",
      "1 NAME Lars /Smith/",
      "1 SEX M",
      "1 ADOP Y",
      "2 FAMC @F1@",
      "3 ADOP BOTH",
      "1 FAMC @F1@",
      "0 @I4@ INDI",
      "1 NAME Step /Smith/",
      "1 SEX M",
      "1 ADOP Y",
      "2 FAMC @F1@",
      "3 ADOP HUSB",
      "1 FAMC @F1@",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 CHIL @I3@",
      "1 CHIL @I4@",
      "1 MARR",
      "2 TYPE Marriage of Gustaf Smith and Anna Hansdotter",
      "2 DATE 1890",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(grampsLikeGed);

    assert.equal(parsed.sourceSystem, "Gramps");
    assert.equal(parsed.unknownTagSummary.length, 0);

    // Non-silent skip diagnostic (info)
    const skipDiag = parsed.diagnostics.find(
      (d) => d.code === "UNSUPPORTED_RECORD_SKIPPED",
    );
    assert.ok(skipDiag);
    assert.equal(skipDiag.severity, "info");
    assert.ok(skipDiag.message.includes("来源（SOUR） 1 条"));
    assert.ok(skipDiag.message.includes("仓储（REPO） 1 条"));
    assert.ok(skipDiag.message.includes("提交者（SUBM） 1 条"));

    // NPFX/NSFX + provenance + events on @I1@
    const p1Rec = parsed.persons.find((p) => p.xref === "@I1@");
    assert.ok(p1Rec);
    assert.equal(p1Rec.displayName, "Dr. Gustaf Smith, Sr.");
    assert.equal(p1Rec.provenance?.uid, "urn:uuid:11111111-2222-3333-4444-555555555555");
    assert.deepEqual(p1Rec.provenance?.exids, [
      { value: "FS-9988", type: "https://familysearch.org" },
    ]);
    assert.equal(p1Rec.provenance?.sourceSystem, "Gramps");
    assert.equal(p1Rec.provenance?.lastXref, "@I1@");
    assert.equal(p1Rec.provenance?.lastChan, "21 DEC 2007 01:35:26");
    assert.equal(p1Rec.provenance?.namePrefix, "Dr.");
    assert.equal(p1Rec.provenance?.nameSuffix, "Sr.");

    // Gramps template TYPE stripped & tags normalized
    const birt = p1Rec.events.find((e) => e.type === "birth");
    assert.equal(birt?.subType, undefined);
    const deg = p1Rec.events.find((e) => e.type === "degree");
    assert.equal(deg?.subType, "B.S.E.E.");
    const immi = p1Rec.events.find((e) => e.type === "immigration");
    assert.ok(immi);
    assert.equal(immi.subType, undefined);
    const chr = p1Rec.events.find((e) => e.subType === "受洗/命名礼");
    assert.ok(chr);
    const cens = p1Rec.events.find((e) => e.subType === "人口普查");
    assert.ok(cens);

    // Couple event template TYPE stripped
    assert.equal(parsed.coupleEvents[0]?.subType, undefined);

    // ADOP BOTH -> both parents adoptive_parent, adoption event preserved
    const p3 = parsed.persons.find((p) => p.xref === "@I3@");
    assert.ok(p3?.events.some((e) => e.type === "adoption"));
    const p3Parents = parsed.relations.filter((r) => r.toXref === "@I3@");
    assert.equal(p3Parents.length, 2);
    assert.ok(p3Parents.every((r) => r.kind === "adoptive_parent"));

    // ADOP HUSB -> father adoptive_parent, mother stays biological_parent
    const p4Father = parsed.relations.find(
      (r) => r.fromXref === "@I1@" && r.toXref === "@I4@",
    );
    const p4Mother = parsed.relations.find(
      (r) => r.fromXref === "@I2@" && r.toXref === "@I4@",
    );
    assert.equal(p4Father?.kind, "adoptive_parent");
    assert.equal(p4Mother?.kind, "biological_parent");

    // Round-trip serialization preserves UID, EXID, NPFX, NSFX
    const exported = serializeGedcomV7({
      lineage: { name: "Smith Family" },
      persons: [
        {
          id: "id-1",
          displayName: p1Rec.displayName,
          surname: p1Rec.surname,
          sex: p1Rec.sex,
          isLiving: p1Rec.isLiving,
          names: [{ kind: "formal", value: p1Rec.displayName, isPrimary: true }],
          events: [],
          extras: { gedcom: p1Rec.provenance },
        },
      ],
      relations: [],
      coupleEvents: [],
    });
    assert.ok(exported.includes("2 NPFX Dr."));
    assert.ok(exported.includes("2 NSFX Sr."));
    assert.ok(exported.includes("1 UID urn:uuid:11111111-2222-3333-4444-555555555555"));
    assert.ok(exported.includes("1 EXID FS-9988"));
    assert.ok(exported.includes("2 TYPE https://familysearch.org"));

    const reparsed = parseGedcomV7(exported);
    assert.equal(reparsed.persons[0]?.displayName, "Dr. Gustaf Smith, Sr.");
    assert.equal(
      reparsed.persons[0]?.provenance?.uid,
      "urn:uuid:11111111-2222-3333-4444-555555555555",
    );
    assert.equal(reparsed.persons[0]?.provenance?.nameSuffix, "Sr.");
  });

  it("ADR-0146 edge cases: merges dual single-parent ADOP blocks to BOTH, preserves Marriage of convenience, and avoids prefix false match on Drew", () => {
    const ged = [
      "0 HEAD",
      "1 SOUR Gramps",
      "1 GEDC",
      "2 VERS 5.5",
      "0 @I1@ INDI",
      "1 NAME Drew /Smith/",
      "2 NPFX Dr",
      "2 GIVN Drew",
      "2 SURN Smith",
      "1 SEX M",
      "0 @I2@ INDI",
      "1 NAME Jane /Doe/",
      "1 SEX F",
      "0 @I3@ INDI",
      "1 NAME Kid /Smith/",
      "1 SEX M",
      "1 ADOP Y",
      "2 FAMC @F1@",
      "3 ADOP HUSB",
      "1 ADOP Y",
      "2 FAMC @F1@",
      "3 ADOP WIFE",
      "1 FAMC @F1@",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 CHIL @I3@",
      "1 MARR",
      "2 TYPE Marriage of convenience",
      "2 DATE 1920",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(ged);
    assert.equal(parsed.persons[0]?.displayName, "Dr Drew Smith");
    assert.equal(parsed.coupleEvents[0]?.subType, "Marriage of convenience");
    const kidParents = parsed.relations.filter((r) => r.toXref === "@I3@");
    assert.equal(kidParents.length, 2);
    assert.ok(kidParents.every((r) => r.kind === "adoptive_parent"));
  });

  it("ADR-0147 / ADR-0158: allows multiple burial events, preserves PLAC/CAUS/AGNC as first-class fields, fans out FAM.RESI only to spouses, and round-trips sourceTag + NATI/RELI", () => {
    const ged = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 显祖 /陈/",
      "1 SEX M",
      "1 NATI 中国",
      "1 RELI 道教",
      "1 DEAT",
      "2 DATE 1850",
      "2 CAUS 病逝",
      "2 AGE 62y",
      "1 BURI",
      "2 DATE 1850",
      "2 PLAC 贵州桐梓毛台",
      "2 NOTE 初葬，癸山丁向",
      "1 BURI",
      "2 DATE 1882",
      "2 PLAC 贵州桐梓后山",
      "2 NOTE 迁葬合冢",
      "1 GRAD",
      "2 DATE 1815",
      "2 AGNC 礼部贡院",
      "1 BARM",
      "2 DATE 1801",
      "0 @I2@ INDI",
      "1 NAME 氏 /王/",
      "1 SEX F",
      "0 @I3@ INDI",
      "1 NAME 承宗 /陈/",
      "1 SEX M",
      "1 FAMC @F1@",
      "0 @F1@ FAM",
      "1 HUSB @I1@",
      "1 WIFE @I2@",
      "1 CHIL @I3@",
      "1 RESI",
      "2 DATE 1830",
      "2 PLAC 桐梓老宅",
      "1 ANUL",
      "2 DATE 1840",
      "1 MARB",
      "2 DATE 1818",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(ged);
    const husb = parsed.persons.find((x) => x.xref === "@I1@");
    const wife = parsed.persons.find((x) => x.xref === "@I2@");
    const child = parsed.persons.find((x) => x.xref === "@I3@");
    assert.ok(husb && wife && child);

    // 1. 多条 BURI 全部保留，不触发单例去重
    const burials = husb.events.filter((e) => e.type === "burial");
    assert.equal(burials.length, 2);
    assert.equal(burials[0]?.description, "初葬，癸山丁向");
    assert.equal(burials[1]?.description, "迁葬合冢");

    // 2. PLAC / CAUS / AGNC 作为一等字段保留（ADR-0158），不再折入 description；AGE 不再入库
    assert.equal(burials[0]?.place, "贵州桐梓毛台");
    assert.equal(burials[1]?.place, "贵州桐梓后山");
    const deathEv = husb.events.find((e) => e.type === "death");
    assert.equal(deathEv?.cause, "病逝");
    assert.equal(deathEv?.description, undefined);
    const gradEv = husb.events.find((e) => e.type === "graduation");
    assert.equal(gradEv?.agency, "礼部贡院");
    assert.equal(gradEv?.description, undefined);

    // 3. NATI / RELI 落 person.attributes（custom）
    assert.deepEqual(husb.attributes, [
      { kind: "custom", label: "国籍", value: "中国" },
      { kind: "custom", label: "宗教信仰", value: "道教" },
    ]);

    // 4. FAM.RESI 仅展开到夫妻二人，绝不扩散给子女
    assert.equal(
      husb.events.filter((e) => e.type === "residence").length,
      1,
    );
    assert.equal(
      wife.events.filter((e) => e.type === "residence").length,
      1,
    );
    assert.equal(
      child.events.filter((e) => e.type === "residence").length,
      0,
    );

    // 5. 非核心标签（BARM / ANUL / MARB）落 other 并保留 extras.gedcom.sourceTag，导出原样还原
    const barmEv = husb.events.find((e) => e.type === "other");
    assert.equal(barmEv?.subType, "犹太成年礼");
    assert.deepEqual(barmEv?.extras, { gedcom: { sourceTag: "BARM" } });

    const anulEv = parsed.coupleEvents.find((e) => e.subType === "婚姻撤销");
    assert.equal(anulEv?.type, "other");
    assert.deepEqual(anulEv?.extras, { gedcom: { sourceTag: "ANUL" } });
    const marbEv = parsed.coupleEvents.find((e) => e.subType === "结婚公告");
    assert.equal(marbEv?.type, "other");
    assert.deepEqual(marbEv?.extras, { gedcom: { sourceTag: "MARB" } });

    const reExported = serializeGedcomV7({
      lineage: { name: "陈氏宗谱", surname: "陈" },
      persons: [
        {
          id: "p1",
          displayName: "陈显祖",
          surname: "陈",
          sex: "male",
          isLiving: false,
          names: [],
          events: [
            ...husb.events.map((e) => ({ ...e, personId: "p1" })),
            { type: "degree", subType: "文学学士", personId: "p1" },
          ],
        },
        {
          id: "p2",
          displayName: "王氏",
          surname: "王",
          sex: "female",
          isLiving: false,
          names: [],
          events: [],
        },
      ],
      relations: [
        {
          id: "r1",
          fromPersonId: "p1",
          toPersonId: "p2",
          kind: "spouse",
          isPrimary: true,
          sortOrder: 0,
        },
      ],
      coupleEvents: parsed.coupleEvents.map((e) => ({
        ...e,
        relationId: "r1",
      })),
    });

    assert.ok(reExported.includes("2 PLAC 贵州桐梓毛台"));
    assert.ok(reExported.includes("2 CAUS 病逝"));
    assert.ok(reExported.includes("2 AGNC 礼部贡院"));
    assert.ok(reExported.includes("1 BARM"));
    assert.ok(reExported.includes("1 ANUL"));
    assert.ok(reExported.includes("1 MARB"));
    assert.ok(reExported.includes("1 _DEG"));
  });

  it("ADR-0159: round-trips event source via deduplicated top-level SOUR records and preserves PAGE", () => {
    const exported = serializeGedcomV7({
      lineage: { name: "桐梓陈氏宗谱", surname: "陈" },
      persons: [
        {
          id: "p1",
          displayName: "陈显祖",
          surname: "陈",
          sex: "male",
          isLiving: false,
          names: [{ kind: "formal", value: "陈显祖", isPrimary: true }],
          events: [
            {
              type: "birth",
              personId: "p1",
              place: "贵州桐梓毛台",
              source: "民国二十四年老谱卷三",
            },
            {
              type: "burial",
              personId: "p1",
              place: "毛台后山",
              source: "毛台老坟墓碑拓片",
            },
          ],
        },
        {
          id: "p2",
          displayName: "王氏",
          surname: "王",
          sex: "female",
          isLiving: false,
          names: [{ kind: "formal", value: "王氏", isPrimary: true }],
          events: [
            {
              type: "birth",
              personId: "p2",
              source: "民国二十四年老谱卷三",
            },
          ],
        },
      ],
      relations: [
        {
          id: "r1",
          fromPersonId: "p1",
          toPersonId: "p2",
          kind: "spouse",
          isPrimary: true,
          sortOrder: 0,
        },
      ],
      coupleEvents: [
        {
          type: "marriage",
          relationId: "r1",
          source: "民国二十四年老谱卷三",
        },
      ],
    });

    // 同一出处去重为同一个 @S1@
    assert.ok(exported.includes("0 @S1@ SOUR\n1 TITL 民国二十四年老谱卷三"));
    assert.ok(exported.includes("0 @S2@ SOUR\n1 TITL 毛台老坟墓碑拓片"));
    assert.equal(exported.match(/0 @S\d+@ SOUR/g)?.length, 2);
    assert.equal(exported.match(/2 SOUR @S1@/g)?.length, 3);
    assert.equal(exported.match(/2 SOUR @S2@/g)?.length, 1);

    const reparsed = parseGedcomV7(exported);
    const p1 = reparsed.persons.find((p) => p.displayName === "陈显祖");
    const p2 = reparsed.persons.find((p) => p.displayName === "王氏");
    assert.equal(
      p1?.events.find((e) => e.type === "birth")?.source,
      "民国二十四年老谱卷三",
    );
    assert.equal(
      p1?.events.find((e) => e.type === "burial")?.source,
      "毛台老坟墓碑拓片",
    );
    assert.equal(
      p2?.events.find((e) => e.type === "birth")?.source,
      "民国二十四年老谱卷三",
    );
    assert.equal(reparsed.coupleEvents[0]?.source, "民国二十四年老谱卷三");
    // 已被事件引用的 SOUR 不应出现在 UNSUPPORTED_RECORD_SKIPPED 中
    assert.equal(
      reparsed.diagnostics.some((d) => d.code === "UNSUPPORTED_RECORD_SKIPPED"),
      false,
    );

    // 外部 GEDCOM 带 PAGE 与内联 SOUR 的解析
    const externalGed = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "0 @I1@ INDI",
      "1 NAME 陈 /大明/",
      "1 SEX M",
      "1 BIRT",
      "2 DATE 1900",
      "2 SOUR @S9@",
      "3 PAGE 第十二页",
      "1 DEAT",
      "2 DATE 1970",
      "2 SOUR 家族口述",
      "0 @S9@ SOUR",
      "1 TITL 民国老谱",
      "0 TRLR",
    ].join("\n");
    const extParsed = parseGedcomV7(externalGed);
    assert.equal(
      extParsed.persons[0]?.events.find((e) => e.type === "birth")?.source,
      "民国老谱 第十二页",
    );
    assert.equal(
      extParsed.persons[0]?.events.find((e) => e.type === "death")?.source,
      "家族口述",
    );
    assert.equal(
      extParsed.diagnostics.some((d) => d.code === "UNSUPPORTED_RECORD_SKIPPED"),
      false,
    );
  });

  it("ADR-0160: round-trips title (头衔) and custom other labels (庙号) without colliding with relationTitle", () => {
    const exported = serializeGedcomV7({
      lineage: { name: "南陈宗谱", surname: "陈" },
      persons: [
        {
          id: "p1",
          displayName: "陈顼",
          surname: "陈",
          sex: "male",
          isLiving: false,
          relationTitle: "始兴昭烈王次子",
          names: [
            { kind: "formal", value: "陈顼", isPrimary: true },
            { kind: "title", value: "南陈第四代皇帝", label: "封号", isPrimary: false },
            { kind: "other", value: "高宗", label: "庙号", isPrimary: false },
            { kind: "posthumous", value: "孝宣皇帝", label: "谥号", isPrimary: false },
          ],
          events: [],
        },
      ],
      relations: [],
      coupleEvents: [],
    });

    assert.ok(exported.includes("1 TITL 始兴昭烈王次子"));
    assert.ok(exported.includes("1 NAME 南陈第四代皇帝\n2 TYPE OTHER\n3 PHRASE 头衔"));
    assert.ok(exported.includes("1 NAME 高宗\n2 TYPE OTHER\n3 PHRASE 庙号"));

    const reparsed = parseGedcomV7(exported);
    const p1 = reparsed.persons[0];
    assert.equal(p1?.relationTitle, "始兴昭烈王次子");
    const titleName = p1?.names.find((n) => n.kind === "title");
    assert.equal(titleName?.value, "南陈第四代皇帝");
    assert.equal(titleName?.label, "头衔");
    const templeName = p1?.names.find((n) => n.kind === "other" && n.label === "庙号");
    assert.equal(templeName?.value, "高宗");
    const postName = p1?.names.find((n) => n.kind === "posthumous");
    assert.equal(postName?.value, "孝宣皇帝");
  });

  it("maps extra 1 TITL lines to title aliases and avoids structuredPlace double-write on plain PLAC", () => {
    const externalGed = [
      "0 HEAD",
      "1 GEDC",
      "2 VERS 7.0",
      "1 SOUR Gramps",
      "0 @I1@ INDI",
      "1 NAME 叔达 /陈/",
      "1 SEX M",
      "1 TITL 始兴王第十六子",
      "1 TITL 江国公",
      "1 TITL 礼部尚书",
      "1 OCCU 唐初侍中",
      "2 PLAC 长安",
      "0 TRLR",
    ].join("\n");

    const parsed = parseGedcomV7(externalGed);
    const p1 = parsed.persons[0];
    assert.ok(p1);
    assert.equal(p1.relationTitle, "始兴王第十六子");
    const titles = p1.names.filter((n) => n.kind === "title");
    assert.deepEqual(
      titles.map((t) => ({ value: t.value, label: t.label })),
      [
        { value: "江国公", label: "头衔" },
        { value: "礼部尚书", label: "头衔" },
      ],
    );
    const occu = p1.events.find((e) => e.type === "career");
    assert.ok(occu);
    assert.equal(occu.place, "长安");
    assert.equal(occu.structuredPlace, null);
  });
});
