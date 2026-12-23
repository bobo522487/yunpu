import { describe, expect, it } from "vitest";
import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
  validateBookDisplayList,
} from "../src/displayList.ts";

describe("DisplayList protocol & validateBookDisplayList", () => {
  it("accepts a valid DisplayList containing cubic Bezier (C) path commands", () => {
    const list: BookDisplayList = {
      version: BOOK_DISPLAY_LIST_VERSION,
      trimWidthMm: 185,
      trimHeightMm: 290,
      pages: [
        {
          pageNo: 1,
          kind: "cover",
          ops: [
            { op: "save" },
            {
              op: "path",
              cmds: [
                { t: "M", x: 0, y: 10 },
                { t: "C", cp1x: 5, y: 10, cp2x: 15, cp1y: 0, cp2y: 0, x: 20 },
                { t: "Z" },
              ],
              stroke: "#ffffff",
              lineWidth: 1,
            },
            { op: "restore" },
          ],
        },
      ],
    };

    const res = validateBookDisplayList(list);
    expect(res.ok).toBe(true);
  });

  it("rejects malformed version, dimensions, pages, op types, and path commands", () => {
    expect(validateBookDisplayList(null).ok).toBe(false);
    expect(
      validateBookDisplayList({
        version: 99,
        trimWidthMm: 185,
        trimHeightMm: 290,
        pages: [],
      }).ok,
    ).toBe(false);
    expect(
      validateBookDisplayList({
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 0,
        trimHeightMm: 290,
        pages: [],
      }).ok,
    ).toBe(false);
    expect(
      validateBookDisplayList({
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 185,
        trimHeightMm: 290,
        pages: [{ pageNo: 1, kind: "cover", ops: [{ op: "bogus" }] }],
      }).ok,
    ).toBe(false);
    expect(
      validateBookDisplayList({
        version: BOOK_DISPLAY_LIST_VERSION,
        trimWidthMm: 185,
        trimHeightMm: 290,
        pages: [
          {
            pageNo: 1,
            kind: "cover",
            ops: [{ op: "path", cmds: [{ t: "INVALID" }] }],
          },
        ],
      }).ok,
    ).toBe(false);
  });
});
