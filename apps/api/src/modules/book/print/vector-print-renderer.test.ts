import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ptToMm } from "@yunpu/book-engine";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  convertImageToPrintCmykJpeg,
  inspectPrintPdfBinary,
  type PrintBookRenderInput,
  renderPrintReadyBookPdf,
  resolvePrintFont,
} from "./index";

async function createSampleRgbPortraitPng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 200,
      height: 200,
      channels: 4,
      background: { r: 165, g: 52, b: 42, alpha: 0.9 },
    },
  })
    .png()
    .toBuffer();
}

function buildSampleBookInput(
  overrides: Partial<PrintBookRenderInput> = {},
): PrintBookRenderInput {
  return {
    bookName: "桐梓毛台陈氏宗谱",
    volumeNo: "卷一",
    hallName: "颍川堂",
    layout: {
      paperSize: "thread_185x290",
      bindingStyle: "thread",
      openDirection: "right",
      headerStyle: "style_1",
      borderStyle: "double_line",
      fishtailStyle: "black",
      fontFamily: "song",
      pageNumberStyle: "chinese",
    },
    pages: [
      { pageNo: 1, kind: "cover", title: "桐梓毛台陈氏宗谱" },
      {
        pageNo: 2,
        kind: "toc",
        title: "目 录",
        tocEntries: [
          { title: "重修宗谱序", sectionLabel: "谱序", pageNo: 3, level: 1 },
          {
            title: "文祥公房世系表",
            sectionLabel: "世系",
            pageNo: 4,
            level: 1,
          },
          { title: "五世吊线图", sectionLabel: "吊线", pageNo: 5, level: 2 },
        ],
      },
      {
        pageNo: 3,
        kind: "article",
        title: "重修宗谱序",
        author: "陈氏修谱委员会",
        contentHtml:
          "<p>夫谱牒之作，所以敬宗收族，明昭穆而序人伦也。</p><p>桐梓毛台陈氏，自入黔以来，枝繁叶茂，代有贤良。</p>",
      },
      {
        pageNo: 4,
        kind: "lineage_table",
        title: "文祥公房世系表",
        lineageEntries: [
          {
            id: "p1",
            name: "陈文祥",
            generation: 1,
            spousesText: "配张氏",
            summaryText: "字瑞卿，居桐梓毛台。",
            avatarUrl: "mock://portrait-1",
          },
          {
            id: "p2",
            name: "陈大仁",
            generation: 2,
            fatherName: "陈文祥",
            spousesText: "配李氏",
            summaryText: "长房始祖，勤耕重读。",
          },
        ],
      },
      {
        pageNo: 5,
        kind: "lineage_tree",
        title: "世系吊线图",
        treePersons: [
          { id: "p1", name: "陈文祥", generation: 1 },
          { id: "p2", name: "陈大仁", generation: 2, fatherId: "p1" },
          { id: "p3", name: "陈大义", generation: 2, fatherId: "p1" },
        ],
      },
      {
        pageNo: 6,
        kind: "lineage_index",
        title: "人名索引",
        indexRows: [
          { name: "陈文祥", generation: 1, targetPageNo: 4 },
          { name: "陈大仁", generation: 2, targetPageNo: 4 },
          { name: "陈大义", generation: 2, targetPageNo: 5 },
        ],
      },
      { pageNo: 7, kind: "back_cover" },
    ],
    ...overrides,
  };
}

describe("ADR-0152 Slice 2: Server-side CMYK Vector PDF/X-4 Engine", () => {
  it("converts an RGBA PNG photo into a true 4-channel 300 DPI CMYK JPEG", async () => {
    const png = await createSampleRgbPortraitPng();
    const res = await convertImageToPrintCmykJpeg(png, {
      targetWidthPx: 189,
      targetHeightPx: 189,
    });
    expect(res.channels).toBe(4);
    expect(res.dpi).toBe(300);
    expect(res.widthPx).toBe(189);
    expect(res.heightPx).toBe(189);
    expect(res.jpegBuffer.byteLength).toBeGreaterThan(200);
  });

  it("renders a full PDF/X-4 CMYK vector book with zero /DeviceRGB, K100 black, 3 mm bleed boxes, and <= 0.05 mm spread alignment", async () => {
    const samplePng = await createSampleRgbPortraitPng();
    const result = await renderPrintReadyBookPdf(
      buildSampleBookInput({
        resolveImageBytes: async () => samplePng,
      }),
    );

    expect(result.pageCount).toBe(7);
    expect(result.pdfBuffer.byteLength).toBeGreaterThan(2000);
    expect(result.bleedAudit.passed).toBe(true);
    expect(result.bleedAudit.maxDeltaMm).toBeLessThanOrEqual(0.01);
    expect(result.spreadAlignmentAudits.length).toBeGreaterThan(0);
    for (const audit of result.spreadAlignmentAudits) {
      expect(audit.passed).toBe(true);
      expect(audit.maxDeltaMm).toBeLessThanOrEqual(0.05);
    }

    const inspected = inspectPrintPdfBinary(result.pdfBuffer);
    expect(inspected.pdfVersion).toBe("1.6");
    expect(inspected.pageCount).toBe(7);

    // Zero RGB leakage anywhere in PDF dictionaries or decompressed page content streams
    expect(inspected.hasDeviceRgb).toBe(false);
    expect(inspected.hasRgbStreamOperators).toBe(false);

    // Strict CMYK + K100 single-black + PDF/X-4 OutputIntent + embedded CJK font subset
    expect(inspected.hasDeviceCmyk).toBe(true);
    expect(inspected.hasK100BlackOperators).toBe(true);
    expect(inspected.hasPdfX4OutputIntent).toBe(true);
    expect(inspected.hasPdfX4XmpMetadata).toBe(true);
    expect(inspected.hasOutputConditionJc200103).toBe(true);
    expect(inspected.hasEmbeddedFontFiles).toBe(true);
    expect(inspected.imageXObjectCount).toBe(1);
    expect(inspected.nonCmykImageCount).toBe(0);

    // Verify every single page's binary MediaBox / BleedBox / TrimBox has exact 3.00 ± 0.05 mm bleed
    for (const pageBox of inspected.pageBoxes) {
      expect(pageBox.mediaBox).not.toBeNull();
      expect(pageBox.bleedBox).not.toBeNull();
      expect(pageBox.trimBox).not.toBeNull();

      const [bL, bB, bR, bT] = pageBox.bleedBox as number[];
      const [tL, tB, tR, tT] = pageBox.trimBox as number[];
      expect(Math.abs(ptToMm(tL - bL) - 3)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(ptToMm(tB - bB) - 3)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(ptToMm(bR - tR) - 3)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(ptToMm(bT - tT) - 3)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(ptToMm(tR - tL) - 185)).toBeLessThanOrEqual(0.05);
      expect(Math.abs(ptToMm(tT - tB) - 290)).toBeLessThanOrEqual(0.05);
    }
  });

  it("supports optional corner crop marks expanding MediaBox while keeping TrimBox 3 mm inside BleedBox", async () => {
    const result = await renderPrintReadyBookPdf(
      buildSampleBookInput({
        includeCropMarks: true,
        pages: [
          {
            pageNo: 1,
            kind: "article",
            title: "序言",
            contentHtml: "<p>测试裁切角线。</p>",
          },
          {
            pageNo: 2,
            kind: "article",
            title: "凡例",
            contentHtml: "<p>第二页内容。</p>",
          },
        ],
      }),
    );

    const inspected = inspectPrintPdfBinary(result.pdfBuffer);
    expect(inspected.hasDeviceRgb).toBe(false);
    expect(inspected.hasRgbStreamOperators).toBe(false);
    expect(inspected.pageCount).toBe(2);

    const p0 = inspected.pageBoxes[0];
    const [mL, mB, mR, mT] = p0.mediaBox as number[];
    const [bL, bB, bR, bT] = p0.bleedBox as number[];
    const [tL, tB, tR, tT] = p0.trimBox as number[];

    // MediaBox expands 6 mm outside BleedBox on each side for crop marks
    expect(Math.abs(ptToMm(bL - mL) - 6)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(bB - mB) - 6)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(mR - bR) - 6)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(mT - bT) - 6)).toBeLessThanOrEqual(0.05);
    // Bleed remains exactly 3 mm on all 4 sides
    expect(Math.abs(ptToMm(tL - bL) - 3)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(tB - bB) - 3)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(bR - tR) - 3)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(ptToMm(bT - tT) - 3)).toBeLessThanOrEqual(0.05);
  });

  it("renders d16_210x285 hardcover (style_3) and k16_185x260 (tongzi_center) with <= 0.05 mm alignment", async () => {
    const configs: Array<{
      paperSize: string;
      bindingStyle: string;
      headerStyle: string;
      expectedW: number;
      expectedH: number;
    }> = [
      {
        paperSize: "d16_210x285",
        bindingStyle: "hardcover",
        headerStyle: "style_3",
        expectedW: 210,
        expectedH: 285,
      },
      {
        paperSize: "k16_185x260",
        bindingStyle: "thread",
        headerStyle: "tongzi_center",
        expectedW: 185,
        expectedH: 260,
      },
    ];

    for (const cfg of configs) {
      const result = await renderPrintReadyBookPdf(
        buildSampleBookInput({
          layout: {
            paperSize: cfg.paperSize,
            bindingStyle: cfg.bindingStyle,
            headerStyle: cfg.headerStyle,
            openDirection: cfg.bindingStyle === "thread" ? "right" : "left",
          },
          pages: [
            {
              pageNo: 2,
              kind: "article",
              title: "左页",
              contentHtml: "<p>左页正文</p>",
            },
            {
              pageNo: 3,
              kind: "article",
              title: "右页",
              contentHtml: "<p>右页正文</p>",
            },
          ],
        }),
      );

      expect(result.bleedAudit.passed).toBe(true);
      expect(result.spreadAlignmentAudits[0]?.passed).toBe(true);
      expect(result.spreadAlignmentAudits[0]?.maxDeltaMm).toBeLessThanOrEqual(
        0.05,
      );

      const inspected = inspectPrintPdfBinary(result.pdfBuffer);
      expect(inspected.hasDeviceRgb).toBe(false);
      const [tL, tB, tR, tT] = inspected.pageBoxes[0].trimBox as number[];
      expect(Math.abs(ptToMm(tR - tL) - cfg.expectedW)).toBeLessThanOrEqual(
        0.05,
      );
      expect(Math.abs(ptToMm(tT - tB) - cfg.expectedH)).toBeLessThanOrEqual(
        0.05,
      );
    }
  });

  it("resolves mounted qiji-combo.ttf for qijic role and supports qijic cover/body font", async () => {
    const tmpFontsDir = mkdtempSync(join(tmpdir(), "yunpu-qijic-"));
    try {
      const dummyPath = join(tmpFontsDir, "qiji-combo.ttf");
      writeFileSync(dummyPath, Buffer.from("dummy"));
      const resolved = resolvePrintFont("qijic", tmpFontsDir);
      expect(resolved.role).toBe("qijic");
      expect(resolved.source).toBe("mounted");
      expect(resolved.path).toBe(dummyPath);
    } finally {
      rmSync(tmpFontsDir, { recursive: true, force: true });
    }

    const result = await renderPrintReadyBookPdf(
      buildSampleBookInput({
        layout: {
          paperSize: "k16_185x260",
          bindingStyle: "thread",
          fontFamily: "qijic",
          publishingMeta: {
            fieldStyles: {
              "cover.title": { fontFamily: "qijic" },
            },
          },
        },
        pages: [{ pageNo: 1, kind: "cover", title: "齐伋复刻体封面" }],
      }),
    );
    expect(result.pageCount).toBe(1);
    expect(inspectPrintPdfBinary(result.pdfBuffer).hasDeviceRgb).toBe(false);
  });

  it("ADR-0152 Slice A: renders full-color CMYK cover/title/copyright, pure blank endpapers (zero text on cover_inside/back_cover_inside/blank_spacer), and suppresses continuation titles", async () => {
    const sampleQrPng = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 3,
        background: { r: 20, g: 20, b: 20 },
      },
    })
      .png()
      .toBuffer();
    const qrDataUrl = `data:image/png;base64,${sampleQrPng.toString("base64")}`;

    const result = await renderPrintReadyBookPdf(
      buildSampleBookInput({
        bookName: "桐梓毛台陈氏宗谱",
        hallName: "聚兴堂",
        volumeNo: "卷之一",
        editor: "陈氏宗谱编修委员会",
        compilationDate: "二零二六年十月",
        layout: {
          paperSize: "line_185x290",
          bindingStyle: "thread",
          openDirection: "right",
          headerStyle: "style_1",
          publishingMeta: {
            junwang: "颍川郡",
            responsibleEditor: "陈博",
            pageTemplates: {
              cover: "cinnabar_gold",
              title: "palace_dragon",
            },
          },
        },
        pages: [
          {
            pageNo: 1,
            kind: "cover",
            pageTemplate: "cinnabar_gold",
            frontMatter: {
              style: "cinnabar_gold",
              junwang: "颍川郡",
              hallName: "聚兴堂",
              title: "桐梓毛台陈氏宗谱",
              subtitle: "丙午年重修",
              volumeNo: "卷之一",
              sealText: "聚兴堂印",
            },
          },
          {
            pageNo: 2,
            kind: "cover_inside",
            title: "封面内页",
          },
          {
            pageNo: 3,
            kind: "title_page",
            pageTemplate: "palace_dragon",
            frontMatter: {
              style: "palace_dragon",
              junwang: "颍川郡",
              hallName: "聚兴堂",
              title: "桐梓毛台陈氏宗谱",
              subtitle: "丙午年重修",
              volumeNo: "卷之一",
              compilationDate: "二零二六年十月",
            },
          },
          {
            pageNo: 4,
            kind: "copyright",
            pageTemplate: "palace_dragon",
            frontMatter: {
              style: "palace_dragon",
              title: "桐梓毛台陈氏宗谱",
              hallName: "聚兴堂",
              editor: "陈氏宗谱编修委员会",
              responsibleEditor: "陈博",
              compilationDate: "二零二六年十月",
              qrImageDataUrl: qrDataUrl,
            },
          },
          {
            pageNo: 5,
            kind: "article",
            title: "重修宗谱序",
            banxinTitle: "重修宗谱序",
            contentHtml: "<p>首段正文内容。</p>",
          },
          {
            pageNo: 6,
            kind: "article",
            title: "重修宗谱序",
            banxinTitle: "重修宗谱序",
            contentHtml: "<p>续页正文内容。</p>",
          },
          {
            pageNo: 7,
            kind: "blank_spacer",
            title: "空白衬页",
          },
          {
            pageNo: 8,
            kind: "back_cover_inside",
            title: "封底内页",
          },
          {
            pageNo: 9,
            kind: "back_cover",
            pageTemplate: "cinnabar_gold",
            frontMatter: {
              style: "cinnabar_gold",
            },
          },
        ],
      }),
    );

    expect(result.pageCount).toBe(9);
    const inspected = inspectPrintPdfBinary(result.pdfBuffer);
    expect(inspected.hasDeviceRgb).toBe(false);
    expect(inspected.hasRgbStreamOperators).toBe(false);
    expect(inspected.hasDeviceCmyk).toBe(true);
    expect(inspected.hasK100BlackOperators).toBe(true);
    expect(inspected.hasNonBlackCmykOperators).toBe(true);
    expect(inspected.nonCmykImageCount).toBe(0);
    // QR image on copyright page (plus optional dragon bg) must be embedded as CMYK
    expect(inspected.imageXObjectCount).toBeGreaterThanOrEqual(1);

    // Pure blank endpapers / spacers (indices 1, 6, 7) MUST emit ZERO text operators
    expect(inspected.pageTextOpCounts[1]).toBe(0); // cover_inside
    expect(inspected.pageTextOpCounts[6]).toBe(0); // blank_spacer
    expect(inspected.pageTextOpCounts[7]).toBe(0); // back_cover_inside

    // Cover, title_page, copyright must emit real text operators
    expect(inspected.pageTextOpCounts[0]).toBeGreaterThan(0); // cover
    expect(inspected.pageTextOpCounts[2]).toBeGreaterThan(0); // title_page
    expect(inspected.pageTextOpCounts[3]).toBeGreaterThan(0); // copyright

    // Continuation article page (index 5) must emit strictly fewer text ops than first page (index 4)
    // because page.title ("重修宗谱序") is suppressed on continuation pages.
    expect(inspected.pageTextOpCounts[5]).toBeLessThan(
      inspected.pageTextOpCounts[4],
    );
  });
});
