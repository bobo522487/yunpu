import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { buildBookEditionPdfObjectKey, isValidPdfBytes } from "../src/modules/book/edition-pdf";
import {
  BOOK_FRONT_MATTER_STYLES,
  BookEditionSummarySchema,
  BookLayoutConfigSchema,
  BookPublishingMetaSchema,
  BookSchema,
  BookQrCodeResponseSchema,
  computeBookEditionFingerprint,
  CreateBookEditionSchema,
  ERROR_STATUS,
  FRONT_MATTER_FONT_FAMILIES,
  PublishedOnlyQuerySchema,
  sha256Hex,
  UpdateBookEditionSchema,
} from "@yunpu/shared";

describe("book edition publishing contract (ADR-0099)", () => {
  test("exposes explicit 409 error code for edition limit rejection", () => {
    expect(ERROR_STATUS.BOOK_EDITION_LIMIT_REACHED).toBe(409);
  });

  test("create input accepts optional publishToMobile and defaults to unpublished", () => {
    const base = {
      pageCount: 2,
      memberCount: 10,
      wordCount: 800,
      layoutSnapshot: {
        bindingStyle: "thread",
        lineageStyle: "euler",
        paperSize: "thread_185x290",
        borderStyle: "double",
        fontFamily: "song",
        density: "standard",
        fishtailStyle: "black",
        showHallName: true,
        showHeaderName: true,
        pageNumberStyle: "chinese",
      },
      pages: [],
    };
    expect(CreateBookEditionSchema.parse(base).publishToMobile).toBeUndefined();
    expect(
      CreateBookEditionSchema.parse({ ...base, publishToMobile: true })
        .publishToMobile,
    ).toBe(true);
  });

  test("update input requires printStatus or publishToMobile", () => {
    expect(UpdateBookEditionSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateBookEditionSchema.safeParse({ printStatus: "finalized" }).success,
    ).toBe(true);
    expect(
      UpdateBookEditionSchema.safeParse({ publishToMobile: false }).success,
    ).toBe(true);
    expect(
      UpdateBookEditionSchema.safeParse({
        printStatus: "finalized",
        publishToMobile: true,
      }).success,
    ).toBe(true);
  });

  test("parses publishedOnly query flags only from explicit truthy tokens", () => {
    expect(PublishedOnlyQuerySchema.parse({}).publishedOnly).toBeUndefined();
    expect(PublishedOnlyQuerySchema.parse({ publishedOnly: "true" }).publishedOnly).toBe("true");
    expect(PublishedOnlyQuerySchema.parse({ publishedOnly: "1" }).publishedOnly).toBe("1");
    expect(PublishedOnlyQuerySchema.safeParse({ publishedOnly: "yes" }).success).toBe(false);
  });
});

describe("book front-matter & QR code contract (ADR-0103)", () => {
  test("exposes 9 front-matter styles (including none) and 8 font families including qijic", () => {
    expect(BOOK_FRONT_MATTER_STYLES).toEqual([
      "none",
      "pine_gold",
      "indigo_gold",
      "ochre_ivory",
      "cinnabar_gold",
      "traditional",
      "song_landscape",
      "palace_dragon",
      "modern",
    ]);
    expect(FRONT_MATTER_FONT_FAMILIES).toContain("qijic");
    expect(FRONT_MATTER_FONT_FAMILIES).toHaveLength(8);
  });

  test("validates publishingMeta coverSubtitle, fieldStyles, and QR code response schema", () => {
    const parsedMeta = BookPublishingMetaSchema.parse({
      coverSubtitle: "箕公支系 · 丙午三修",
      pageTemplates: { cover: "pine_gold", title: "song_landscape" },
      fieldStyles: {
        "cover.title": { fontFamily: "qijic", fontSize: 34, letterSpacing: 6 },
      },
    });
    expect(parsedMeta.fieldStyles?.["cover.title"]?.fontFamily).toBe("qijic");

    const parsedQr = BookQrCodeResponseSchema.parse({
      code: "550e8400e29b41d4a716446655440000",
      qrUrl: "https://yunpu.example/projects/p1/books?bookId=550e8400",
      qrImageDataUrl: "data:image/png;base64,ZmFrZQ==",
      mode: "miniprogram",
    });
    expect(parsedQr.code).toHaveLength(32);
    expect(parsedQr.mode).toBe("miniprogram");
  });
});

describe("book edition hosted PDF contract (ADR-0150)", () => {
  test("builds canonical projects/ object key eligible for media-gc protection", () => {
    expect(buildBookEditionPdfObjectKey("p1", "b1", "e1")).toBe(
      "projects/p1/books/b1/editions/e1.pdf",
    );
  });

  test("validates %PDF- magic bytes strictly", () => {
    const valid = new TextEncoder().encode("%PDF-1.4\n%...");
    const invalid = new TextEncoder().encode("<html>not a pdf</html>");
    const short = new TextEncoder().encode("%PDF");
    expect(isValidPdfBytes(valid)).toBe(true);
    expect(isValidPdfBytes(invalid)).toBe(false);
    expect(isValidPdfBytes(short)).toBe(false);
  });

  test("pure sha256Hex matches node:crypto and fingerprint survives schema parse round-trip", () => {
    for (const sample of ["", "hello", "清河张氏宗谱·丙午续修", "a".repeat(120)]) {
      const expected = createHash("sha256").update(sample, "utf8").digest("hex");
      expect(sha256Hex(sample)).toBe(expected);
    }

    const layoutSnapshot = {
      bindingStyle: "thread" as const,
      lineageStyle: "euler" as const,
      paperSize: "thread_185x290" as const,
      borderStyle: "double" as const,
      fontFamily: "song" as const,
      density: "standard" as const,
      fishtailStyle: "black" as const,
      showHallName: true,
      showHeaderName: true,
      pageNumberStyle: "chinese" as const,
      startPageNo: 1,
      publishingMeta: { summary: "族谱序言", layoutOverride: { fontFamily: "kai" as const } },
    };
    const pages = [{ pageNo: 1, type: "article", title: "序", contentHtml: "<p>测试</p>" }];
    const beforeParse = computeBookEditionFingerprint({ layoutSnapshot, pages });
    const afterParse = computeBookEditionFingerprint({
      layoutSnapshot: BookLayoutConfigSchema.parse(layoutSnapshot),
      pages,
    });
    expect(beforeParse).toBe(afterParse);
  });

  test("BookEditionSummarySchema and BookSchema accept hosted PDF metadata", () => {
    const ed = BookEditionSummarySchema.parse({
      id: "550e8400-e29b-41d4-a716-446655440001",
      projectId: "550e8400-e29b-41d4-a716-446655440002",
      bookId: "550e8400-e29b-41d4-a716-446655440003",
      bindingStyle: "thread",
      lineageStyle: "euler",
      paperSize: "thread_185x290",
      pageCount: 12,
      memberCount: 20,
      wordCount: 3000,
      printStatus: "none",
      publishedAt: "2026-12-21T00:00:00.000Z",
      contentHash: "a".repeat(64),
      hasPdf: true,
      layoutSnapshot: {
        bindingStyle: "thread",
        lineageStyle: "euler",
        paperSize: "thread_185x290",
        borderStyle: "double",
        fontFamily: "song",
        density: "standard",
        fishtailStyle: "black",
        showHallName: true,
        showHeaderName: true,
        pageNumberStyle: "chinese",
      },
      createdAt: "2026-12-21T00:00:00.000Z",
    });
    expect(ed.hasPdf).toBe(true);
    expect(ed.contentHash).toBe("a".repeat(64));

    const parsedBook = BookSchema.safeParse({
      id: "550e8400-e29b-41d4-a716-446655440003",
      projectId: "550e8400-e29b-41d4-a716-446655440002",
      folderId: null,
      bookName: "桐梓毛台陈氏宗谱",
      headerName: "桐梓毛台陈氏宗谱",
      hallName: "聚兴堂",
      volumeNo: "全卷",
      editor: "编委会",
      compilationDate: "2026-12-21",
      sections: {
        preface: { code: "preface", label: "卷首", hint: "", collapsed: false, items: [] },
        body: { code: "body", label: "正文", hint: "", collapsed: false, items: [] },
        lineage: { code: "lineage", label: "谱系", hint: "", collapsed: false, items: [] },
        appendix: { code: "appendix", label: "附录", hint: "", collapsed: false, items: [] },
      },
      layoutConfig: {
        bindingStyle: "thread",
        lineageStyle: "euler",
        paperSize: "thread_185x290",
        borderStyle: "double",
        fontFamily: "song",
        density: "standard",
        fishtailStyle: "black",
        showHallName: true,
        showHeaderName: true,
        pageNumberStyle: "chinese",
      },
      seq: 0,
      version: 1,
      latestPublishedEditionId: "550e8400-e29b-41d4-a716-446655440001",
      latestPublishedHasPdf: true,
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:00.000Z",
    });
    expect(parsedBook.success).toBe(true);
  });
});
