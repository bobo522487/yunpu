import { describe, expect, it } from "vitest";
import {
  buildSealText,
  COVER_CMYK_PALETTE_BY_STYLE,
  computeClassicalCoverSceneGeometry,
  isBlankLinerPageKind,
  isPureBlackK100,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  shouldSuppressArticlePageTitle,
} from "../src/index.ts";

describe("frontMatterSpec (ADR-0152 Slice A)", () => {
  it("normalizes cover & title styles consistently with Web defaults", () => {
    expect(normalizeCoverStyle(undefined)).toBe("cinnabar_gold");
    expect(normalizeCoverStyle("traditional")).toBe("cinnabar_gold");
    expect(normalizeCoverStyle("indigo_gold")).toBe("indigo_gold");
    expect(normalizeCoverStyle("modern")).toBe("modern");

    expect(normalizeTitleStyle(undefined)).toBe("palace_dragon");
    expect(normalizeTitleStyle("song_landscape")).toBe("song_landscape");
    expect(normalizeTitleStyle("traditional")).toBe("traditional");
    expect(normalizeTitleStyle("modern")).toBe("modern");
  });

  it("locks all cover slip borders & slip text to strict K100 while preserving full-color cloth & vermilion seal", () => {
    for (const palette of Object.values(COVER_CMYK_PALETTE_BY_STYLE)) {
      expect(isPureBlackK100(palette.slipBorder)).toBe(true);
      expect(isPureBlackK100(palette.slipText)).toBe(true);
      // Vermilion seal must carry vivid M/Y ink
      expect(palette.sealBg[1]).toBeGreaterThanOrEqual(80);
      expect(palette.sealBg[2]).toBeGreaterThanOrEqual(80);
      if (palette.isThreadBound) {
        // Traditional cloth covers must have real CMYK ink (not blank white)
        const totalInk =
          palette.clothBg[0] +
          palette.clothBg[1] +
          palette.clothBg[2] +
          palette.clothBg[3];
        expect(totalInk).toBeGreaterThan(100);
      }
    }
  });

  it("derives 4-char vermilion hall seal text accurately", () => {
    expect(buildSealText("聚兴堂")).toBe("聚兴堂印");
    expect(buildSealText("颍川")).toBe("颍川之印");
    expect(buildSealText("陈")).toBe("陈氏珍藏");
    expect(buildSealText("四知堂藏")).toBe("四知堂藏");
    expect(buildSealText("")).toBe("宗谱珍藏");
  });

  it("identifies all blank liner page kinds strictly", () => {
    expect(isBlankLinerPageKind("cover_inside")).toBe(true);
    expect(isBlankLinerPageKind("back_cover_inside")).toBe(true);
    expect(isBlankLinerPageKind("blank_spacer")).toBe(true);
    expect(isBlankLinerPageKind("blank")).toBe(true);
    expect(isBlankLinerPageKind("title_page")).toBe(false);
    expect(isBlankLinerPageKind("copyright")).toBe(false);
    expect(isBlankLinerPageKind("article")).toBe(false);
  });

  it("suppresses redundant article page title on continuation pages and when contentHtml already starts with heading", () => {
    expect(shouldSuppressArticlePageTitle("", "<p>续页正文</p>")).toBe(true);
    expect(
      shouldSuppressArticlePageTitle("修谱序言", "<h1>修谱序言</h1><p>正文</p>"),
    ).toBe(true);
    expect(
      shouldSuppressArticlePageTitle("修谱序言", "<h2>修谱序言</h2><p>正文</p>"),
    ).toBe(true);
    expect(
      shouldSuppressArticlePageTitle("修谱序言", "<p>正文第一段</p>"),
    ).toBe(false);
  });

  it("computes classical cover geometry & resolves field typography", () => {
    const rightSpine = computeClassicalCoverSceneGeometry(524, 822, "right");
    expect(rightSpine.stitchLineX).toBeGreaterThan(450);
    expect(rightSpine.titleSlipRect.x).toBeLessThan(100);
    expect(rightSpine.stitchHoleYs).toHaveLength(4);

    const typo = resolveFieldTypography("cover.title", "cinnabar_gold", {
      "cover.title": { fontFamily: "mashanzheng", fontSize: 40 },
    });
    expect(typo.fontFamily).toBe("mashanzheng");
    expect(typo.fontSize).toBe(40);
  });
});
