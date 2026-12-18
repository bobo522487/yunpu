import { describe, expect, test } from "vitest";
import {
  BOOK_FRONT_MATTER_STYLES,
  BookPublishingMetaSchema,
  BookQrCodeResponseSchema,
  CreateBookEditionSchema,
  ERROR_STATUS,
  FRONT_MATTER_FONT_FAMILIES,
  PublishedOnlyQuerySchema,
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
  test("exposes 8 front-matter styles and 6 font families including qijic", () => {
    expect(BOOK_FRONT_MATTER_STYLES).toEqual([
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
    expect(FRONT_MATTER_FONT_FAMILIES).toHaveLength(6);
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
