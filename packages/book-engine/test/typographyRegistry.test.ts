import { describe, expect, it } from "vitest";
import {
  CALIBRATED_COVER_SWATCHES,
  COVER_CMYK_PALETTE_BY_STYLE,
  FRONT_MATTER_FIELD_KEYS,
  FRONT_MATTER_FONT_OPTIONS,
  PROSE_FONT_OPTIONS,
  cssColorToPrintCmyk,
  getFontLabel,
  matchCssFontId,
  normalizeFontId,
  parseCssCanvasFont,
  readFrontMatterFieldStyle,
  resolveEffectiveFontId,
  resolveFieldTypography,
} from "../src/index.ts";

describe("typographyRegistry (single source of truth)", () => {
  it("normalizes canonical font IDs and legacy calligraphy alias", () => {
    expect(normalizeFontId("calligraphy")).toBe("mashanzheng");
    expect(normalizeFontId("CALLIGRAPHY")).toBe("mashanzheng");
    expect(normalizeFontId("zhaohua")).toBe("zhaohua");
    expect(normalizeFontId("kinghwa")).toBe("kinghwa");
    expect(normalizeFontId("unknown-font")).toBe("song");
    expect(normalizeFontId("toString")).toBe("song");
    expect(normalizeFontId("__proto__")).toBe("song");
  });

  it("maps hidden fangsong silently to song while preserving active fonts", () => {
    expect(resolveEffectiveFontId("fangsong")).toBe("song");
    expect(resolveEffectiveFontId("calligraphy")).toBe("mashanzheng");
    expect(resolveEffectiveFontId("zhaohua")).toBe("zhaohua");
  });

  it("returns localized labels for zhaohua, kinghwa, and legacy calligraphy alias", () => {
    expect(getFontLabel("zhaohua")).toBe("朝华标题体");
    expect(getFontLabel("kinghwa")).toBe("京华老宋体");
    expect(getFontLabel("calligraphy")).toBe("马善政楷书");
    expect(getFontLabel("mashanzheng")).toBe("马善政楷书");
    expect(getFontLabel("custom")).toBe("custom");
  });

  it("excludes fangsong from FRONT_MATTER_FONT_OPTIONS and keeps canonical prose order", () => {
    const fmIds = FRONT_MATTER_FONT_OPTIONS.map((o) => o.value);
    expect(fmIds).toContain("zhaohua");
    expect(fmIds).toContain("kinghwa");
    expect(fmIds).toContain("mashanzheng");
    expect(fmIds).not.toContain("fangsong");
    expect(PROSE_FONT_OPTIONS.map((o) => o.value)).toEqual([
      "song",
      "hei",
      "zhaohua",
      "kinghwa",
      "kai",
    ]);
  });

  it("classifies CSS canvas font strings using canonical mashanzheng ID", () => {
    expect(matchCssFontId('24px "Ma Shan Zheng", serif')).toBe("mashanzheng");
    expect(parseCssCanvasFont('bold 24px "ZhaohuaMinA Bold", serif').fontRole).toBe(
      "zhaohua",
    );
    expect(parseCssCanvasFont('18px "KingHwa_OldSong", serif').fontRole).toBe(
      "kinghwa",
    );
  });

  it("reads canonical dot-case field keys first and falls back to legacy camelCase", () => {
    const legacy = { coverTitle: { fontFamily: "kinghwa", fontSize: 40 } };
    expect(
      readFrontMatterFieldStyle(legacy, FRONT_MATTER_FIELD_KEYS.COVER_TITLE),
    ).toEqual({ fontFamily: "kinghwa", fontSize: 40 });
    expect(
      resolveFieldTypography(
        FRONT_MATTER_FIELD_KEYS.COVER_TITLE,
        "cinnabar_gold",
        legacy,
      ).fontFamily,
    ).toBe("kinghwa");

    const both = {
      coverTitle: { fontFamily: "qijic" },
      [FRONT_MATTER_FIELD_KEYS.COVER_TITLE]: { fontFamily: "zhaohua" },
    };
    expect(
      readFrontMatterFieldStyle(both, FRONT_MATTER_FIELD_KEYS.COVER_TITLE),
    ).toEqual({ fontFamily: "zhaohua" });
  });

  it("shares identical CMYK tuples between COVER_CMYK_PALETTE_BY_STYLE and cssColorToPrintCmyk", () => {
    expect(cssColorToPrintCmyk("#132220").cmyk).toEqual(
      COVER_CMYK_PALETTE_BY_STYLE.pine_gold.clothBg,
    );
    expect(cssColorToPrintCmyk("#8c221c").cmyk).toEqual(
      COVER_CMYK_PALETTE_BY_STYLE.cinnabar_gold.clothBg,
    );
    expect(cssColorToPrintCmyk("#f4da6b").cmyk).toEqual(
      CALIBRATED_COVER_SWATCHES["#f4da6b"],
    );
  });
});
