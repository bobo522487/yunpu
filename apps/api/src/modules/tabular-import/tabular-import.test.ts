import { describe, expect, it } from "vitest";
import { parseGedcomV7 } from "../gedcom/gedcomParser";
import { serializeGedcomV7 } from "../gedcom/gedcomSerializer";
import { parseCsvText } from "./csv-parser";
import {
  buildExcelTemplateBuffer,
  buildXlsxFromRows,
  EXCEL_TEMPLATE_HEADERS,
  parseXlsxBuffer,
} from "./ooxml-xlsx";
import {
  compileTabularFileBuffer,
  compileTabularRowsToGedcom,
} from "./tabular-compiler";

describe("csv-parser", () => {
  it("parses UTF-8 BOM, quoted commas, escaped quotes, and multiline cells", () => {
    const csv =
      '\uFEFF姓名,性别,备注\r\n陈大明,男,"字明远，号""青松""，\n居桐梓"\r\n李氏,女,配陈大明\r\n';
    const rows = parseCsvText(csv);
    expect(rows).toEqual([
      ["姓名", "性别", "备注"],
      ["陈大明", "男", '字明远，号"青松"，\n居桐梓'],
      ["李氏", "女", "配陈大明"],
    ]);
  });
});

describe("ooxml-xlsx", () => {
  it("builds the redesigned 18-column two-sheet template with phone and round-trips Sheet 1 cleanly", () => {
    const bytes = buildExcelTemplateBuffer();
    // ZIP magic bytes: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // 验证包含第二张「填写说明」工作表、首行冻结、性别/学历下拉（可自由输入）及文本列格式
    const rawAscii = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    expect(rawAscii).toContain("xl/worksheets/sheet2.xml");
    expect(rawAscii).toContain("填写说明");
    expect(rawAscii).toContain('state="frozen"');
    expect(rawAscii).toContain('sqref="B2:B2000"');
    expect(rawAscii).toContain('"男,女"');
    expect(rawAscii).toContain('sqref="L2:L2000"');
    expect(rawAscii).toContain(
      '"博士,硕士,本科,大专,高中,中专,初中,小学,其他"',
    );
    expect(rawAscii).toContain('errorStyle="information"');
    expect(rawAscii).toContain('numFmtId="49"');

    const rows = parseXlsxBuffer(bytes);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual([...EXCEL_TEMPLATE_HEADERS]);
    expect(rows[0]).not.toContain("世代");
    expect(rows[0]).not.toContain("字辈");
    expect(rows[0]).not.toContain("字/号");
    expect(rows[0]).toHaveLength(18);
    expect(rows[0]).toContain("手机");
    expect(rows[0]).toContain("生地");
    expect(rows[0]).toContain("葬地");
    expect(rows[0]).toContain("学历");
    expect(rows[0]).toContain("学校");
    expect(rows[0]).toContain("专业");
    expect(rows[0]).toContain("单位");
    expect(rows[0]).toContain("职务");
    expect(rows[0]).toContain("头衔");

    // 示例行直接用中文姓名引用父母与配偶
    expect(rows[1]?.[0]).toBe("陈文祥");
    expect(rows[1]?.[4]).toBe("林秀英");
    expect(rows[3]?.[2]).toBe("陈文祥");
    expect(rows[3]?.[3]).toBe("林秀英");
  });

  it("preserves XML special characters and sparse empty cells during round-trip", () => {
    const input = [
      ["姓名", "性别", "备注"],
      ["陈<明>&远", "", "字\"青松\" & 号'清风'"],
    ];
    const bytes = buildXlsxFromRows(input, "人员信息表");
    const parsed = parseXlsxBuffer(bytes);
    expect(parsed).toEqual(input);
  });

  it("rejects non-ZIP buffers with a clear error message", () => {
    expect(() => parseXlsxBuffer(new Uint8Array([1, 2, 3, 4]))).toThrow(
      /无效的 Excel/,
    );
  });
});

describe("tabular-compiler -> GEDCOM 7.0 round-trip", () => {
  it("losslessly maps birthPlace, residence, burial, education, career, and title through GEDCOM 7.0", () => {
    const bytes = buildExcelTemplateBuffer();
    const compiled = compileTabularFileBuffer({
      fileName: "陈氏采丁表.xlsx",
      content: bytes,
      lineageName: "桐梓陈氏",
      surname: "陈",
    });

    expect(compiled.hasBlockingErrors).toBe(false);
    expect(compiled.rowCount).toBe(3);
    expect(compiled.personCount).toBe(3);
    expect(compiled.relationCount).toBe(3); // 1 spouse + 2 parent-child
    expect(compiled.gedcomText).toBeTruthy();

    const parsed = parseGedcomV7(compiled.gedcomText as string);
    expect(parsed.persons).toHaveLength(3);
    expect(parsed.persons.map((p) => p.displayName)).toEqual([
      "陈文祥",
      "林秀英",
      "陈大明",
    ]);

    const wenxiang = parsed.persons[0];
    expect(wenxiang?.isLiving).toBe(false);
    expect(wenxiang?.events.find((e) => e.type === "birth")?.place).toContain(
      "贵州桐梓",
    );
    expect(wenxiang?.events.find((e) => e.type === "burial")?.place).toContain(
      "贵州桐梓毛台山",
    );

    const daming = parsed.persons[2];
    expect(daming?.isLiving).toBe(true);
    expect(daming?.relationTitle).toBe("特级教师");
    expect(daming?.events.find((e) => e.type === "residence")?.place).toContain(
      "贵州遵义",
    );
    const edu = daming?.events.find((e) => e.type === "education");
    expect(edu?.subType).toBe("本科");
    expect(edu?.agency).toBe("贵州大学");
    expect(edu?.description).toContain("汉语言文学");
    const career = daming?.events.find((e) => e.type === "career");
    expect(career?.agency).toBe("遵义市第一中学");
    expect(career?.subType).toBe("高级教师");
    expect(daming?.attributes).toEqual([
      { kind: "phone", label: "手机", value: "13800138000" },
    ]);
  });

  it("normalizes phone numbers for auto-binding, warns on malformed phone, and omits PHON in public GEDCOM export", () => {
    const rows = [
      ["姓名", "手机"],
      ["陈甲", "+86 138-0013-8000"],
      ["陈乙", "12345"],
    ];
    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(false);
    expect(compiled.diagnostics.some((d) => d.code === "INVALID_PHONE")).toBe(
      true,
    );

    const parsed = parseGedcomV7(compiled.gedcomText as string);
    expect(parsed.persons[0]?.attributes).toEqual([
      { kind: "phone", label: "手机", value: "13800138000" },
    ]);
    expect(parsed.persons[1]?.attributes).toEqual([
      { kind: "phone", label: "手机", value: "12345" },
    ]);

    // 默认公开 GEDCOM 导出（includePrivate=false）不得泄露 PHON
    const publicGedcom = serializeGedcomV7({
      lineage: { name: "测试世系" },
      persons: [
        {
          id: "p1",
          displayName: "陈甲",
          sex: "male",
          isLiving: true,
          names: [],
          events: [],
          attributes: [
            {
              kind: "phone",
              label: "手机",
              value: "13800138000",
              visibility: "editors_only",
            },
          ],
        },
      ],
      relations: [],
      coupleEvents: [],
    });
    expect(publicGedcom).not.toContain("1 PHON");
    expect(publicGedcom).not.toContain("13800138000");
  });

  it("infers deceased when burial place is provided even if death year is blank", () => {
    const rows = [
      ["姓名", "葬地"],
      ["陈先祖", "贵州桐梓老屋后山"],
    ];
    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(false);
    const parsed = parseGedcomV7(compiled.gedcomText as string);
    expect(parsed.persons[0]?.isLiving).toBe(false);
    expect(
      parsed.persons[0]?.events.find((e) => e.type === "burial")?.place,
    ).toContain("贵州桐梓老屋后山");
  });

  it("remains backward compatible with legacy 12-column spreadsheets containing 编号/世代/字辈", () => {
    const rows = [
      [
        "编号",
        "姓名",
        "性别",
        "世代",
        "字辈",
        "父亲(编号或姓名)",
        "配偶(编号或姓名)",
      ],
      ["1", "张祖", "男", "1", "文", "", "2"],
      ["2", "王氏", "女", "1", "", "", ""],
      ["3", "张子", "男", "2", "明", "1", ""],
    ];
    const compiled = compileTabularRowsToGedcom(rows, {
      lineageName: "张氏支系",
    });
    expect(compiled.hasBlockingErrors).toBe(false);
    expect(compiled.personCount).toBe(3);
    expect(compiled.relationCount).toBe(2);
  });

  it("blocks with exact row & column diagnostics on missing name, duplicate code, self-ref, ambiguity, and parent cycle", () => {
    const rows = [
      ["编号", "姓名", "父亲", "配偶"],
      ["1", "", "", ""], // row 2: MISSING_NAME
      ["2", "陈甲", "2", ""], // row 3: SELF_REFERENCE
      ["2", "陈乙", "", ""], // row 4: DUPLICATE_CODE
      ["3", "同名", "", ""], // row 5
      ["4", "同名", "", ""], // row 6
      ["5", "陈丙", "同名", ""], // row 7: AMBIGUOUS_REF
      ["6", "环A", "7", ""], // row 8: PARENT_CYCLE
      ["7", "环B", "6", ""], // row 9: PARENT_CYCLE
    ];

    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(true);
    expect(compiled.gedcomText).toBeNull();

    const codes = compiled.diagnostics.map((d) => `${d.rowNumber}:${d.code}`);
    expect(codes).toContain("2:MISSING_NAME");
    expect(codes).toContain("3:SELF_REFERENCE");
    expect(codes).toContain("4:DUPLICATE_CODE");
    expect(codes).toContain("7:AMBIGUOUS_REF");
    expect(compiled.diagnostics.some((d) => d.code === "PARENT_CYCLE")).toBe(
      true,
    );
  });

  it("recovers Excel serial dates, 8-digit compact dates, and scientific-notation phone numbers", () => {
    const rows = [
      ["姓名", "手机", "出生日期", "逝世年份(在世留空)"],
      ["陈旧表", "1.3800138E+10", "20729", "38534"],
      ["陈紧凑", "13900139000.0", "19850615", ""],
    ];
    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(false);
    const parsed = parseGedcomV7(compiled.gedcomText as string);

    const p1 = parsed.persons[0];
    expect(p1?.birthYear).toBe(1956);
    expect(p1?.events.find((e) => e.type === "birth")?.sortDate).toBe(
      "1956-10-01",
    );
    expect(p1?.isLiving).toBe(false);
    expect(p1?.deathYear).toBe(2005);
    expect(p1?.attributes).toEqual([
      { kind: "phone", label: "手机", value: "13800138000" },
    ]);

    const p2 = parsed.persons[1];
    expect(p2?.birthYear).toBe(1985);
    expect(p2?.events.find((e) => e.type === "birth")?.sortDate).toBe(
      "1985-06-15",
    );
    expect(p2?.attributes).toEqual([
      { kind: "phone", label: "手机", value: "13900139000" },
    ]);
  });

  it("emits non-blocking warning for unresolved parent/spouse reference while still producing GEDCOM", () => {
    const rows = [
      ["姓名", "父亲"],
      ["陈小明", "不存在的人"],
    ];
    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(false);
    expect(compiled.diagnostics).toHaveLength(1);
    expect(compiled.diagnostics[0]?.severity).toBe("warning");
    expect(compiled.diagnostics[0]?.code).toBe("UNRESOLVED_REF");
    expect(compiled.gedcomText).toBeTruthy();
  });
});
