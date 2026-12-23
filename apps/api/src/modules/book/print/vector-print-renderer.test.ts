import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  auditSpreadBanxinAlignment,
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
  cssColorToPrintCmyk,
  DEFAULT_MAX_ALIGNMENT_ERROR_MM,
  isPureBlackK100,
  mmToPtExact,
  PRINT_CMYK_PALETTE,
  parseCssCanvasFont,
  resolveMirroredPageEdgeMarginsMm,
} from "@yunpu/book-engine";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inspectPrintPdfBinary } from "../../../../test/helpers/pdf-binary-inspector";
import { replayDisplayListToPrintPdf } from "./display-list-replay";
import { resolveCmykIccProfilePath, resolvePrintFont } from "./font-registry";
import { createProjectMediaImageResolver } from "./project-media-resolver";

const hasPrintAssets = (() => {
  try {
    resolvePrintFont("song");
    resolveCmykIccProfilePath();
    return true;
  } catch {
    return false;
  }
})();

async function makeSamplePortraitPng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 80,
      channels: 4,
      background: { r: 180, g: 120, b: 90, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

function buildFullRegressionDisplayList(): BookDisplayList {
  const trimWidthMm = 185;
  const trimHeightMm = 260;
  const trimW = Math.round(mmToPtExact(trimWidthMm) * 100) / 100;
  const trimH = Math.round(mmToPtExact(trimHeightMm) * 100) / 100;

  return {
    version: BOOK_DISPLAY_LIST_VERSION,
    trimWidthMm,
    trimHeightMm,
    pages: [
      // Page 1: Cover with full-bleed background + vermilion seal + calligraphy title
      {
        pageNo: 1,
        kind: "cover",
        ops: [
          {
            op: "rect",
            x: 0,
            y: 0,
            w: trimW,
            h: trimH,
            fill: "#1e3a5f",
            extendToBleed: true,
          },
          {
            op: "rect",
            x: 60,
            y: 70,
            w: 44,
            h: 44,
            fill: "#c81e1e",
            radius: 3,
          },
          {
            op: "text",
            text: "颍川堂",
            x: 82,
            y: 92,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#ffffff",
            align: "center",
            baseline: "middle",
          },
          {
            op: "text",
            text: "陈氏宗谱",
            x: trimW / 2,
            y: 180,
            fontRole: "qijic",
            fontSizePt: 36,
            fill: "#1a1a1a",
            align: "center",
            baseline: "top",
          },
        ],
      },
      // Page 2: Cover Inside (blank liner — MUST emit zero text/content ops)
      {
        pageNo: 2,
        kind: "cover_inside",
        ops: [
          {
            op: "text",
            text: "不应被打印的元数据标题",
            x: 100,
            y: 100,
            fontRole: "song",
            fontSizePt: 12,
            fill: "#000000",
          },
        ],
      },
      // Page 3: TOC / Surname Index (检索表) with dashed dot-leaders & Chinese page numbers
      {
        pageNo: 3,
        kind: "toc",
        ops: [
          {
            op: "rect",
            x: 34,
            y: 42,
            w: trimW - 68,
            h: trimH - 84,
            stroke: "#1a1a1a",
            lineWidth: 1.4,
          },
          {
            op: "text",
            text: "目 录 · 检索表",
            x: trimW / 2,
            y: 62,
            fontRole: "hei",
            fontSizePt: 16,
            bold: true,
            fill: "#111111",
            align: "center",
            baseline: "top",
          },
          {
            op: "text",
            text: "卷一 谱序与凡例",
            x: 56,
            y: 112,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#1a1a1a",
            baseline: "alphabetic",
          },
          {
            op: "path",
            cmds: [
              { t: "M", x: 160, y: 110 },
              { t: "L", x: trimW - 92, y: 110 },
            ],
            stroke: "#666666",
            lineWidth: 0.6,
            dash: [1.5, 2.5],
          },
          {
            op: "text",
            text: "一",
            x: trimW - 56,
            y: 112,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#1a1a1a",
            align: "right",
            baseline: "alphabetic",
          },
        ],
      },
      // Page 4: Rich-text Article with double frame, headings, CJK punctuation & symbols
      {
        pageNo: 4,
        kind: "article",
        ops: [
          {
            op: "rect",
            x: 34,
            y: 42,
            w: trimW - 68,
            h: trimH - 84,
            stroke: "#1a1a1a",
            lineWidth: 1.4,
          },
          {
            op: "rect",
            x: 38,
            y: 46,
            w: trimW - 76,
            h: trimH - 92,
            stroke: "#1a1a1a",
            lineWidth: 0.5,
          },
          {
            op: "text",
            text: "重修族谱序",
            x: trimW / 2,
            y: 66,
            fontRole: "hei",
            fontSizePt: 18,
            bold: true,
            fill: "#262626",
            align: "center",
            baseline: "top",
          },
          {
            op: "text",
            text: "盖闻「木有本、水有源」，《宗谱》所以明世系——笃宗亲也…·●◆◎○□■",
            x: 56,
            y: 110,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#1a1a1a",
            baseline: "top",
          },
        ],
      },
      // Page 5: Diaoxian Tree with red connectors, dashed spouse line, and vertical node text
      {
        pageNo: 5,
        kind: "lineage_tree",
        ops: [
          {
            op: "path",
            cmds: [
              { t: "M", x: 180, y: 120 },
              { t: "L", x: 180, y: 160 },
              { t: "L", x: 260, y: 160 },
              { t: "L", x: 260, y: 200 },
            ],
            stroke: "#c81e1e",
            lineWidth: 1.0,
          },
          {
            op: "path",
            cmds: [
              { t: "M", x: 210, y: 100 },
              { t: "L", x: 248, y: 100 },
            ],
            stroke: "#333333",
            lineWidth: 0.7,
            dash: [3, 2],
          },
          {
            op: "rect",
            x: 150,
            y: 80,
            w: 60,
            h: 40,
            stroke: "#1a1a1a",
            lineWidth: 0.8,
          },
          {
            op: "text",
            text: "文",
            x: 180,
            y: 90,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#000000",
            align: "center",
            baseline: "middle",
          },
          {
            op: "text",
            text: "祥",
            x: 180,
            y: 103,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#000000",
            align: "center",
            baseline: "middle",
          },
          {
            op: "text",
            text: "公",
            x: 180,
            y: 116,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#000000",
            align: "center",
            baseline: "middle",
          },
        ],
      },
      // Page 6: Lineage Table with 300 DPI CMYK portrait image
      {
        pageNo: 6,
        kind: "lineage_table",
        ops: [
          {
            op: "image",
            imageRef: "/api/media/projects/p1/portrait-1.png",
            x: 60,
            y: 80,
            w: 54,
            h: 68,
          },
          {
            op: "text",
            text: "长子 德明 字敬之 配李氏",
            x: 130,
            y: 92,
            fontRole: "kai",
            fontSizePt: 10.5,
            fill: "#111111",
            baseline: "top",
          },
        ],
      },
      // Page 7: Back Cover Inside (blank liner — MUST emit zero text/content ops)
      {
        pageNo: 7,
        kind: "back_cover_inside",
        ops: [
          {
            op: "text",
            text: "封三空白衬页不应输出文字",
            x: 100,
            y: 100,
            fontRole: "song",
            fontSizePt: 12,
            fill: "#000000",
          },
        ],
      },
      // Page 8: Blank Spacer (MUST emit zero content ops)
      {
        pageNo: 8,
        kind: "blank_spacer",
        ops: [],
      },
    ],
  };
}

describe("ADR-0152 Slice B, C & D: Dual-profile DisplayList replay, lossless ZIP CMYK, registration marks & WYSIWYG regression gates", () => {
  it("routes neutral dark colors to strict K100 and vermilion reds to canonical CMYK", () => {
    const black = cssColorToPrintCmyk("#1a1a1a");
    expect(isPureBlackK100(black.cmyk)).toBe(true);

    const nearBlack = cssColorToPrintCmyk("rgb(38, 35, 33)");
    expect(isPureBlackK100(nearBlack.cmyk)).toBe(true);

    const midGray = cssColorToPrintCmyk("#888888");
    expect(midGray.cmyk[0]).toBe(0);
    expect(midGray.cmyk[1]).toBe(0);
    expect(midGray.cmyk[2]).toBe(0);
    expect(midGray.cmyk[3]).toBeGreaterThan(30);

    const vermilion = cssColorToPrintCmyk("#c81e1e");
    expect(vermilion.cmyk).toEqual(PRINT_CMYK_PALETTE.vermilionSeal);

    const font = parseCssCanvasFont(
      'bold 24px "Source Han Sans SC", sans-serif',
    );
    expect(font.fontRole).toBe("hei");
    expect(font.bold).toBe(true);
    expect(font.fontSizePx).toBe(24);
  });

  it.skipIf(!hasPrintAssets)(
    "replays all 5 content types + blank liners in print profile with 3.00 ± 0.05 mm bleed, zero DeviceRGB, strict K100, lossless ZIP CMYK image, and optional trim+registration marks",
    async () => {
      const portraitPng = await makeSamplePortraitPng();
      const displayList = buildFullRegressionDisplayList();

      for (const includeCropMarks of [false, true]) {
        const result = await replayDisplayListToPrintPdf({
          bookName: "陈氏宗谱",
          editor: "编委会",
          displayList,
          profile: "print",
          includeCropMarks,
          resolveImageBytes: async (ref) =>
            ref.includes("portrait-1.png") ? portraitPng : null,
        });

        expect(result.pageCount).toBe(8);
        expect(result.bleedAudit.passed).toBe(true);
        expect(result.pdfBuffer.byteLength).toBeGreaterThan(5000);
        expect(result.boxSpec.registrationMarksPt).toHaveLength(
          includeCropMarks ? 4 : 0,
        );

        const report = inspectPrintPdfBinary(result.pdfBuffer);
        expect(report.pageCount).toBe(8);
        expect(report.hasDeviceRgb).toBe(false);
        expect(report.hasRgbStreamOperators).toBe(false);
        expect(report.hasDeviceCmyk).toBe(true);
        expect(report.hasPdfX4OutputIntent).toBe(true);
        expect(report.hasOutputConditionJc200103).toBe(true);
        expect(report.hasEmbeddedFontFiles).toBe(true);
        expect(report.imageXObjectCount).toBeGreaterThanOrEqual(1);
        expect(report.nonCmykImageCount).toBe(0);
        // ADR-0152 Slice D: print images MUST use lossless FlateDecode (ZIP), never lossy DCTDecode (JPEG)
        expect(report.flateCmykImageCount).toBeGreaterThanOrEqual(1);
        expect(report.dctCmykImageCount).toBe(0);
        expect(report.hasK100BlackOperators).toBe(true);
        expect(report.hasNonBlackCmykOperators).toBe(true);
        expect(report.hasRegistrationColorOperators).toBe(includeCropMarks);

        // Verify 3.00 ± 0.05 mm bleed delta on all 4 edges of every page
        expect(report.pageBoxes).toHaveLength(8);
        for (const pb of report.pageBoxes) {
          expect(pb.mediaBox).not.toBeNull();
          expect(pb.bleedBox).not.toBeNull();
          expect(pb.trimBox).not.toBeNull();
          expect(pb.bleedDeltasMm).not.toBeNull();
          if (pb.bleedDeltasMm) {
            expect(Math.abs(pb.bleedDeltasMm.left - 3)).toBeLessThanOrEqual(
              0.05,
            );
            expect(Math.abs(pb.bleedDeltasMm.right - 3)).toBeLessThanOrEqual(
              0.05,
            );
            expect(Math.abs(pb.bleedDeltasMm.top - 3)).toBeLessThanOrEqual(
              0.05,
            );
            expect(Math.abs(pb.bleedDeltasMm.bottom - 3)).toBeLessThanOrEqual(
              0.05,
            );
          }
        }

        // Blank liners (cover_inside=idx 1, back_cover_inside=idx 6, blank_spacer=idx 7) MUST emit zero text ops
        expect(report.pageTextOpCounts[1]).toBe(0);
        expect(report.pageTextOpCounts[6]).toBe(0);
        expect(report.pageTextOpCounts[7]).toBe(0);

        // Content pages (cover, toc, article, lineage_tree, lineage_table) MUST emit text ops
        expect(report.pageTextOpCounts[0]).toBeGreaterThan(0);
        expect(report.pageTextOpCounts[2]).toBeGreaterThan(0);
        expect(report.pageTextOpCounts[3]).toBeGreaterThan(0);
        expect(report.pageTextOpCounts[4]).toBeGreaterThan(0);
        expect(report.pageTextOpCounts[5]).toBeGreaterThan(0);

        // TOC dot-leaders, Article double-frame, and Diaoxian tree MUST emit vector path/rect ops
        expect(report.pageVectorOpCounts[2]).toBeGreaterThan(0);
        expect(report.pageVectorOpCounts[3]).toBeGreaterThan(0);
        expect(report.pageVectorOpCounts[4]).toBeGreaterThan(0);
      }
    },
  );

  it.skipIf(!hasPrintAssets)(
    "replays the same DisplayList in digital profile with sRGB color, 0 mm bleed, searchable text layer, and smaller file size than print PDF (ADR-0152 Slice D)",
    async () => {
      const portraitPng = await makeSamplePortraitPng();
      const displayList = buildFullRegressionDisplayList();

      const [digitalResult, printResult] = await Promise.all([
        replayDisplayListToPrintPdf({
          bookName: "陈氏宗谱",
          editor: "编委会",
          displayList,
          profile: "digital",
          includeCropMarks: true, // MUST be ignored in digital profile
          resolveImageBytes: async (ref) =>
            ref.includes("portrait-1.png") ? portraitPng : null,
        }),
        replayDisplayListToPrintPdf({
          bookName: "陈氏宗谱",
          editor: "编委会",
          displayList,
          profile: "print",
          includeCropMarks: false,
          resolveImageBytes: async (ref) =>
            ref.includes("portrait-1.png") ? portraitPng : null,
        }),
      ]);

      expect(digitalResult.pageCount).toBe(8);
      expect(digitalResult.boxSpec.bleedMm).toBe(0);
      expect(digitalResult.boxSpec.cropMarksPt).toHaveLength(0);
      expect(digitalResult.boxSpec.registrationMarksPt).toHaveLength(0);
      expect(digitalResult.pdfBuffer.byteLength).toBeLessThan(
        printResult.pdfBuffer.byteLength,
      );

      const report = inspectPrintPdfBinary(digitalResult.pdfBuffer);
      expect(report.pageCount).toBe(8);
      expect(report.hasDeviceRgb).toBe(true);
      expect(report.hasPdfX4OutputIntent).toBe(false);
      expect(report.hasRegistrationColorOperators).toBe(false);
      expect(report.hasEmbeddedFontFiles).toBe(true);
      expect(report.imageXObjectCount).toBeGreaterThanOrEqual(1);
      expect(report.flateCmykImageCount).toBe(0);

      // Searchable vector text ops preserved on all content pages, zero on blank liners
      expect(report.pageTextOpCounts[0]).toBeGreaterThan(0);
      expect(report.pageTextOpCounts[1]).toBe(0);
      expect(report.pageTextOpCounts[2]).toBeGreaterThan(0);
      expect(report.pageTextOpCounts[3]).toBeGreaterThan(0);
      expect(report.pageTextOpCounts[4]).toBeGreaterThan(0);
      expect(report.pageTextOpCounts[5]).toBeGreaterThan(0);
      expect(report.pageTextOpCounts[6]).toBe(0);
      expect(report.pageTextOpCounts[7]).toBe(0);
    },
  );

  it("enforces odd/even spread banxin alignment error <= 0.5 mm (ADR-0152 §8)", () => {
    const trimWidthMm = 185;
    const trimHeightMm = 260;
    const margins = { topMm: 20, bottomMm: 18, spineMm: 22, foreEdgeMm: 14 };
    const railWidthMm = 9;
    const innerInsetMm = 1.8;

    const buildSnapshot = (pageNo: number, side: "left" | "right") => {
      const edge = resolveMirroredPageEdgeMarginsMm({
        margins,
        headerStyle: "classic",
        openDirection: "left",
        banxinSide: side,
      });
      const frameX = edge.leftMm;
      const frameY = edge.topMm;
      const frameW = trimWidthMm - edge.leftMm - edge.rightMm;
      const frameH = trimHeightMm - edge.topMm - edge.bottomMm;
      const innerX = frameX + innerInsetMm;
      const innerY = frameY + innerInsetMm;
      const innerW = frameW - innerInsetMm * 2;
      const innerH = frameH - innerInsetMm * 2;
      const railX = side === "left" ? innerX : innerX + innerW - railWidthMm;
      const contentX = side === "left" ? innerX + railWidthMm : innerX;
      return {
        pageNo,
        side,
        trimWidthMm,
        trimHeightMm,
        frameRectMm: { x: frameX, y: frameY, w: frameW, h: frameH },
        innerRectMm: { x: innerX, y: innerY, w: innerW, h: innerH },
        railRectMm: { x: railX, y: innerY, w: railWidthMm, h: innerH },
        contentBoxMm: {
          x: contentX,
          y: innerY,
          w: innerW - railWidthMm,
          h: innerH,
        },
      };
    };

    const audit = auditSpreadBanxinAlignment(
      buildSnapshot(4, "left"),
      buildSnapshot(5, "right"),
    );

    expect(audit.passed).toBe(true);
    expect(audit.maxDeltaMm).toBeLessThanOrEqual(
      DEFAULT_MAX_ALIGNMENT_ERROR_MM,
    );
    expect(audit.failures).toHaveLength(0);
  });

  it.skipIf(!hasPrintAssets)(
    "records observable per-glyph font fallbacks when primary font lacks CJK/special glyphs",
    async () => {
      const trimWidthMm = 185;
      const trimHeightMm = 260;
      const latinFontCandidates = [
        "/usr/share/fonts/opentype/inter/Inter-Regular.otf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
      ];
      const latinFontPath = latinFontCandidates.find((f) => existsSync(f));
      const tempFontsDir = latinFontPath
        ? mkdtempSync(join(tmpdir(), "yunpu-fallback-fonts-"))
        : undefined;

      try {
        if (tempFontsDir && latinFontPath) {
          // Point qiji.ttf to a Latin-only font so CJK characters deterministically trigger qijic -> song fallback
          symlinkSync(latinFontPath, join(tempFontsDir, "qiji.ttf"));
        }

        const displayList: BookDisplayList = {
          version: BOOK_DISPLAY_LIST_VERSION,
          trimWidthMm,
          trimHeightMm,
          pages: [
            {
              pageNo: 1,
              kind: "article",
              ops: [
                {
                  op: "text",
                  text: "宗谱凡例 ①②※★◆",
                  x: 56,
                  y: 90,
                  fontRole: "qijic",
                  fontSizePt: 14,
                  fill: "#1a1a1a",
                  baseline: "top",
                },
              ],
            },
          ],
        };

        const result = await replayDisplayListToPrintPdf({
          bookName: "缺字回退验证",
          displayList,
          fontsDir: tempFontsDir,
        });

        expect(result.pageCount).toBe(1);
        if (tempFontsDir) {
          expect(result.fallbackGlyphs.length).toBeGreaterThan(0);
          for (const entry of result.fallbackGlyphs) {
            expect(entry.requestedFont).toBe("qijic");
            expect(["song", "hei"]).toContain(entry.fallbackFont);
            expect(entry.codePoint).toMatch(/^U\+[0-9A-F]{4,}$/);
            expect(entry.count).toBeGreaterThanOrEqual(1);
          }
        }

        const report = inspectPrintPdfBinary(result.pdfBuffer);
        expect(report.hasDeviceRgb).toBe(false);
        expect(report.pageTextOpCounts[0]).toBeGreaterThan(0);
      } finally {
        if (tempFontsDir) {
          rmSync(tempFontsDir, { recursive: true, force: true });
        }
      }
    },
  );

  it("applies three-track CMYK routing: pine_gold swatch stays chromatic, banxin inks lock K100, warm paper stock stays zero-ink", () => {
    // Track 1: pine_gold clothBg (#132220) must NOT collapse to K100 black
    const pineCloth = cssColorToPrintCmyk("#132220");
    expect(pineCloth.cmyk).toEqual([78, 35, 58, 76]);

    const cinnabarCloth = cssColorToPrintCmyk("#8c221c");
    expect(cinnabarCloth.cmyk).toEqual([0, 88, 85, 35]);

    const goldSlip = cssColorToPrintCmyk("#f4da6b");
    expect(goldSlip.cmyk).toEqual([0, 12, 62, 0]);

    // Track 2: banxin / body dark inks lock strictly to K100
    expect(cssColorToPrintCmyk("#111827").cmyk).toEqual([0, 0, 0, 100]);
    expect(cssColorToPrintCmyk("#2b2118").cmyk).toEqual([0, 0, 0, 100]);
    expect(cssColorToPrintCmyk("#1f2937").cmyk).toEqual([0, 0, 0, 100]);

    // Track 2: paper white & warm paper stock lock to zero ink
    expect(cssColorToPrintCmyk("#ffffff").cmyk).toEqual([0, 0, 0, 0]);
    expect(cssColorToPrintCmyk("#fdfcf8").cmyk).toEqual([0, 0, 0, 0]);
    expect(cssColorToPrintCmyk("#fafaf8").cmyk).toEqual([0, 0, 0, 0]);
  });

  it.skipIf(!hasPrintAssets)(
    "resolves article-assets/{projectId}/ images as CMYK Flate XObjects and records missingImages when unresolved",
    async () => {
      const projectId = "proj-cmyk-test";
      const samplePng = await sharp({
        create: {
          width: 40,
          height: 40,
          channels: 3,
          background: { r: 210, g: 45, b: 35 },
        },
      })
        .png()
        .toBuffer();

      const storedObjects = new Map<string, Uint8Array>([
        [
          `article-assets/${projectId}/ancestral-hall.png`,
          new Uint8Array(samplePng),
        ],
        [`projects/${projectId}/portrait.png`, new Uint8Array(samplePng)],
        ["article-assets/other-project/secret.png", new Uint8Array(samplePng)],
      ]);
      const resolver = createProjectMediaImageResolver(projectId, {
        getObject: async (key: string) => storedObjects.get(key) ?? null,
      });

      // Cross-project & traversal must be blocked
      expect(
        await resolver(
          "/api/v1/projects/other-project/article-assets/secret.png",
        ),
      ).toBeNull();
      expect(
        await resolver(
          `/api/media/article-assets/${projectId}/../other-project/secret.png`,
        ),
      ).toBeNull();
      expect(
        await resolver(
          `/api/v1/projects/${projectId}/article-assets/ancestral-hall.png`,
        ),
      ).not.toBeNull();

      const displayList: BookDisplayList = {
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 185,
        trimHeightMm: 260,
        pages: [
          {
            pageNo: 1,
            kind: "article",
            ops: [
              {
                op: "image",
                imageRef: `/api/v1/projects/${projectId}/article-assets/ancestral-hall.png`,
                x: 40,
                y: 60,
                w: 120,
                h: 90,
              },
              {
                op: "image",
                imageRef: `/api/v1/projects/${projectId}/article-assets/does-not-exist.png`,
                x: 40,
                y: 180,
                w: 120,
                h: 90,
              },
            ],
          },
        ],
      };

      const result = await replayDisplayListToPrintPdf({
        bookName: "文章插图与缺图审计验证",
        displayList,
        resolveImageBytes: resolver,
      });

      const report = inspectPrintPdfBinary(result.pdfBuffer);
      expect(report.hasDeviceRgb).toBe(false);
      expect(report.flateCmykImageCount).toBe(1);
      expect(report.nonCmykImageCount).toBe(0);
      expect(result.missingImages).toEqual([
        {
          imageRef: `/api/v1/projects/${projectId}/article-assets/does-not-exist.png`,
          pageIndex: 0,
          reason: "not_found_or_empty",
        },
      ]);
    },
  );

  it.skipIf(!hasPrintAssets)(
    "strips zero-width and BOM invisible Unicode controls without triggering phantom fallbackGlyphs",
    async () => {
      const displayList: BookDisplayList = {
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 185,
        trimHeightMm: 260,
        pages: [
          {
            pageNo: 1,
            kind: "article",
            ops: [
              {
                op: "text",
                text: "\uFEFF陈氏\u200B宗谱\u200D序言\u00AD\u2060",
                x: 56,
                y: 90,
                fontRole: "song",
                fontSizePt: 14,
                fill: "#111827",
                baseline: "top",
              },
            ],
          },
        ],
      };

      const result = await replayDisplayListToPrintPdf({
        bookName: "不可见字符过滤验证",
        displayList,
      });

      expect(result.fallbackGlyphs).toEqual([]);
      expect(result.missingImages).toEqual([]);
    },
  );

  it.skipIf(!hasPrintAssets)(
    "replays cubic Bezier (C) path commands (e.g. pattern_3 cloud cover motif) cleanly",
    async () => {
      const displayList: BookDisplayList = {
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 185,
        trimHeightMm: 290,
        pages: [
          {
            pageNo: 1,
            kind: "cover",
            ops: [
              {
                op: "path",
                stroke: "#ffffff",
                lineWidth: 1,
                cmds: [
                  { t: "M", x: 10, y: 40 },
                  {
                    t: "C",
                    cp1x: 20,
                    cp1y: 10,
                    cp2x: 40,
                    cp2y: 10,
                    x: 50,
                    y: 40,
                  },
                  { t: "Q", cpx: 58, cpy: 50, x: 64, y: 38 },
                ],
              },
            ],
          },
        ],
      };

      const result = await replayDisplayListToPrintPdf({
        bookName: "云纹三次贝塞尔验证",
        displayList,
      });
      expect(result.pdfBuffer.byteLength).toBeGreaterThan(500);
      expect(result.missingImages).toEqual([]);
    },
  );
});
