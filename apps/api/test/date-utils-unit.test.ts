import {
  extractGregorianYearFromDate,
  extractYearFromPhrase,
  GENEALOGY_YEAR_MAX,
  GENEALOGY_YEAR_MIN,
  isValidGenealogyYear,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";

describe("dateUtils unified year extraction", () => {
  it("validates integer years within default and custom bounds", () => {
    expect(isValidGenealogyYear(GENEALOGY_YEAR_MIN)).toBe(true);
    expect(isValidGenealogyYear(GENEALOGY_YEAR_MAX)).toBe(true);
    expect(isValidGenealogyYear(GENEALOGY_YEAR_MIN - 1)).toBe(false);
    expect(isValidGenealogyYear(GENEALOGY_YEAR_MAX + 1)).toBe(false);
    expect(isValidGenealogyYear(1986.5)).toBe(false);
    expect(isValidGenealogyYear(Number.NaN)).toBe(false);
    expect(isValidGenealogyYear(1986, { min: 1, max: 2200 })).toBe(true);
    expect(isValidGenealogyYear(0, { min: 1, max: 2200 })).toBe(false);
    expect(isValidGenealogyYear(2201, { min: 1, max: 2200 })).toBe(false);
  });

  it("extracts 4-digit years from phrase text with bounds enforcement", () => {
    expect(extractYearFromPhrase("约清光绪十六年（1890年）")).toBe(1890);
    expect(extractYearFromPhrase("1986-05-12")).toBe(1986);
    expect(extractYearFromPhrase("公元前 -0256 年")).toBe(-256);
    expect(extractYearFromPhrase("约清同治年间")).toBeNull();
    expect(extractYearFromPhrase("编号 12345 不是年份")).toBeNull();
    expect(extractYearFromPhrase("年份 -5001 超界")).toBeNull();
    expect(extractYearFromPhrase("-0256", { min: 1, max: 2200 })).toBeNull();
    expect(extractYearFromPhrase(null)).toBeNull();
    expect(extractYearFromPhrase(undefined)).toBeNull();
  });

  it("extracts years from v2/v1 structured dates and gates phrase fallback", () => {
    const gregorian = {
      schemaVersion: 2,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "day",
      date: "1898-06-11",
    };
    const lunarCrossYear = {
      schemaVersion: 2,
      kind: "date",
      calendar: "lunar",
      qualifier: "exact",
      precision: "day",
      date: "1991-01-20",
      lunar: { year: 1990, month: 12, day: 5 },
    };
    const lunarNoIso = {
      schemaVersion: 2,
      kind: "date",
      calendar: "lunar",
      qualifier: "exact",
      precision: "year",
      lunar: { year: 1924 },
    };
    const rangeDate = {
      schemaVersion: 2,
      kind: "range",
      start: {
        calendar: "gregorian",
        precision: "year",
        date: "1900",
      },
      end: {
        calendar: "gregorian",
        precision: "year",
        date: "1910",
      },
    };
    const phraseWithYear = {
      schemaVersion: 2,
      kind: "phrase",
      phrase: "约清光绪十六年（1890）",
    };

    expect(extractGregorianYearFromDate(gregorian)).toBe(1898);
    expect(extractGregorianYearFromDate(lunarCrossYear)).toBe(1991);
    expect(extractGregorianYearFromDate(lunarNoIso)).toBe(1924);
    expect(extractGregorianYearFromDate(rangeDate)).toBe(1900);

    // 默认不解析 phrase（保持展示层原文语义）
    expect(extractGregorianYearFromDate(phraseWithYear)).toBeNull();
    // 显式开启 includePhrase 后按统一短语规则提取
    expect(
      extractGregorianYearFromDate(phraseWithYear, { includePhrase: true }),
    ).toBe(1890);
  });
});
