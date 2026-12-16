import { describe, expect, test } from "vitest";
import {
  CreateBookEditionSchema,
  ERROR_STATUS,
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
