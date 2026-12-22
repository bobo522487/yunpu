import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
  cssColorToPrintCmyk,
  isPureBlackK100,
  mmToPtExact,
  PRINT_CMYK_PALETTE,
  parseCssCanvasFont,
} from "@yunpu/book-engine";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inspectPrintPdfBinary } from "./pdf-binary-inspector";
import { renderPrintReadyBookPdf } from "./vector-print-renderer";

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

function buildMultiPageDisplayList(): BookDisplayList {
  const trimWidthMm = 185;
  const trimHeightMm = 260;
  const trimW = Math.round(mmToPtExact(trimWidthMm) * 100) / 100;
  const trimH = Math.round(mmToPtExact(trimHeightMm) * 100) / 100;

  return {
    version: BOOK_DISPLAY_LIST_VERSION,
    trimWidthMm,
    trimHeightMm,
    pages: [
      // Page 1: Cover with full-bleed background + vermilion seal + title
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
      // Page 3: Article page with double frame + heading + body + special punctuation
      {
        pageNo: 3,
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
            text: "盖闻木有本、水有源，族有谱所以明世系、笃宗亲也。",
            x: 56,
            y: 110,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#1a1a1a",
            baseline: "top",
          },
        ],
      },
      // Page 4: Diaoxian Tree with red connectors + black node boxes
      {
        pageNo: 4,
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
            text: "文祥公",
            x: 180,
            y: 100,
            fontRole: "song",
            fontSizePt: 11,
            fill: "#000000",
            align: "center",
            baseline: "middle",
          },
        ],
      },
      // Page 5: Lineage Table with 300 DPI CMYK portrait image
      {
        pageNo: 5,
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
            text: "长子 德明 字敬之",
            x: 130,
            y: 92,
            fontRole: "kai",
            fontSizePt: 10.5,
            fill: "#111111",
            baseline: "top",
          },
        ],
      },
      // Page 6: Blank Spacer (MUST emit zero content ops)
      {
        pageNo: 6,
        kind: "blank_spacer",
        ops: [],
      },
    ],
  };
}

describe("ADR-0152 Slice B: DisplayList CMYK/K100 vector PDF replay", () => {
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

  it("replays multi-page DisplayList into PDF/X-4 CMYK with 3 mm bleed, zero DeviceRGB, strict K100, and clean blank liners", async () => {
    const portraitPng = await makeSamplePortraitPng();
    const displayList = buildMultiPageDisplayList();

    const result = await renderPrintReadyBookPdf({
      bookName: "陈氏宗谱",
      editor: "编委会",
      displayList,
      includeCropMarks: true,
      resolveImageBytes: async (ref) =>
        ref.includes("portrait-1.png") ? portraitPng : null,
    });

    expect(result.pageCount).toBe(6);
    expect(result.bleedAudit.passed).toBe(true);
    expect(result.pdfBuffer.byteLength).toBeGreaterThan(5000);

    const report = inspectPrintPdfBinary(result.pdfBuffer);
    expect(report.pageCount).toBe(6);
    expect(report.hasDeviceRgb).toBe(false);
    expect(report.hasRgbStreamOperators).toBe(false);
    expect(report.hasDeviceCmyk).toBe(true);
    expect(report.hasPdfX4OutputIntent).toBe(true);
    expect(report.hasOutputConditionJc200103).toBe(true);
    expect(report.hasEmbeddedFontFiles).toBe(true);
    expect(report.imageXObjectCount).toBeGreaterThanOrEqual(1);
    expect(report.nonCmykImageCount).toBe(0);
    expect(report.pageBoxes).toHaveLength(6);
    for (const pb of report.pageBoxes) {
      expect(pb.mediaBox).not.toBeNull();
      expect(pb.bleedBox).not.toBeNull();
      expect(pb.trimBox).not.toBeNull();
    }
    expect(report.hasK100BlackOperators).toBe(true);
    expect(report.hasNonBlackCmykOperators).toBe(true);

    // Blank liners (page 2 cover_inside, page 6 blank_spacer) MUST emit zero text ops
    expect(report.pageTextOpCounts[1]).toBe(0);
    expect(report.pageTextOpCounts[5]).toBe(0);

    // Content pages MUST have non-zero text ops
    expect(report.pageTextOpCounts[0]).toBeGreaterThan(0);
    expect(report.pageTextOpCounts[2]).toBeGreaterThan(0);
    expect(report.pageTextOpCounts[3]).toBeGreaterThan(0);
    expect(report.pageTextOpCounts[4]).toBeGreaterThan(0);
  });
});
