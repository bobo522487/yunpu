import { describe, expect, it } from "vitest";
import { parseGedcomV7 } from "../gedcom/gedcomParser";
import { parseCsvText } from "./csv-parser";
import {
  buildExcelTemplateBuffer,
  buildXlsxFromRows,
  parseXlsxBuffer,
} from "./ooxml-xlsx";
import {
  compileTabularFileBuffer,
  compileTabularRowsToGedcom,
} from "./tabular-compiler";

describe("csv-parser", () => {
  it("parses UTF-8 BOM, quoted commas, escaped quotes, and multiline cells", () => {
    const csv =
      '\uFEFF编号,姓名,性别,生平/备注\r\n1,陈大明,男,"字明远，号""青松""，\n居桐梓"\r\n2,李氏,女,配陈大明\r\n';
    const rows = parseCsvText(csv);
    expect(rows).toEqual([
      ["编号", "姓名", "性别", "生平/备注"],
      ["1", "陈大明", "男", '字明远，号"青松"，\n居桐梓'],
      ["2", "李氏", "女", "配陈大明"],
    ]);
  });
});

describe("ooxml-xlsx", () => {
  it("builds the default template and round-trips all headers and sample rows", () => {
    const bytes = buildExcelTemplateBuffer();
    // ZIP magic bytes: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const rows = parseXlsxBuffer(bytes);
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows[0]).toEqual([
      "编号",
      "姓名",
      "性别",
      "世代",
      "字辈",
      "字/号",
      "出生日期",
      "卒年/在世",
      "父亲(编号或姓名)",
      "母亲(编号或姓名)",
      "配偶(编号或姓名)",
      "生平/备注",
    ]);
    expect(rows[1]?.[0]).toBe("1");
    expect(rows[1]?.[1]).toBe("陈文祥");
    expect(rows[3]?.[8]).toBe("1");
    expect(rows[3]?.[9]).toBe("2");
  });

  it("preserves XML special characters and sparse empty cells during round-trip", () => {
    const input = [
      ["编号", "姓名", "性别", "生平/备注"],
      ["A1", "陈<明>&远", "", "字\"青松\" & 号'清风'"],
    ];
    const bytes = buildXlsxFromRows(input, "人物表");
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
  it("compiles default template .xlsx into valid GEDCOM 7.0 parseable by parseGedcomV7", () => {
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
    expect(compiled.relationCount).toBe(3); // 1 spouse + 2 parent-child (father + mother)
    expect(compiled.gedcomText).toBeTruthy();

    const parsed = parseGedcomV7(compiled.gedcomText as string);
    expect(parsed.persons).toHaveLength(3);
    expect(parsed.persons.map((p) => p.displayName)).toEqual([
      "陈文祥",
      "林秀英",
      "陈大明",
    ]);
    expect(parsed.relations.length).toBeGreaterThanOrEqual(3);
  });

  it("supports resolving parent/spouse by unique name when code is omitted", () => {
    const rows = [
      ["姓名", "性别", "父亲", "配偶"],
      ["张祖", "男", "", "王氏"],
      ["王氏", "女", "", ""],
      ["张子", "男", "张祖", ""],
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
      ["编号", "姓名", "父亲(编号或姓名)", "配偶(编号或姓名)"],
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

  it("emits non-blocking warning for unresolved parent/spouse reference while still producing GEDCOM", () => {
    const rows = [
      ["编号", "姓名", "父亲"],
      ["1", "陈小明", "不存在的人"],
    ];
    const compiled = compileTabularRowsToGedcom(rows);
    expect(compiled.hasBlockingErrors).toBe(false);
    expect(compiled.diagnostics).toHaveLength(1);
    expect(compiled.diagnostics[0]?.severity).toBe("warning");
    expect(compiled.diagnostics[0]?.code).toBe("UNRESOLVED_REF");
    expect(compiled.gedcomText).toBeTruthy();
  });
});
