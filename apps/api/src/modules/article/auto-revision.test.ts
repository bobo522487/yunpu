import { describe, expect, it } from "vitest";
import {
  AUTO_REVISION_INTERVAL_MS,
  shouldCreateAutoRevision,
} from "./auto-revision";

const docA = {
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "一世祖公传" }] },
  ],
};

const docB = {
  type: "doc" as const,
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "一世祖公传（修订版）" }],
    },
  ],
};

describe("shouldCreateAutoRevision (ADR-0247)", () => {
  it("creates an initial auto-revision when no revision exists yet", () => {
    expect(
      shouldCreateAutoRevision({
        latest: null,
        nextContentJson: docA,
        nowMs: Date.parse("2027-01-02T12:00:00.000Z"),
      }),
    ).toBe(true);
  });

  it("skips creating an auto-revision within the 10-minute window", () => {
    const baseMs = Date.parse("2027-01-02T12:00:00.000Z");
    expect(
      shouldCreateAutoRevision({
        latest: {
          createdAt: new Date(baseMs).toISOString(),
          contentJson: docA,
        },
        nextContentJson: docB,
        nowMs: baseMs + AUTO_REVISION_INTERVAL_MS - 1000,
      }),
    ).toBe(false);
  });

  it("skips creating an auto-revision after 10 minutes when content is identical", () => {
    const baseMs = Date.parse("2027-01-02T12:00:00.000Z");
    expect(
      shouldCreateAutoRevision({
        latest: {
          createdAt: new Date(baseMs).toISOString(),
          contentJson: docA,
        },
        nextContentJson: { ...docA },
        nowMs: baseMs + AUTO_REVISION_INTERVAL_MS + 60_000,
      }),
    ).toBe(false);
  });

  it("creates an auto-revision after 10 minutes when content changed", () => {
    const baseMs = Date.parse("2027-01-02T12:00:00.000Z");
    expect(
      shouldCreateAutoRevision({
        latest: {
          createdAt: new Date(baseMs).toISOString(),
          contentJson: docA,
        },
        nextContentJson: docB,
        nowMs: baseMs + AUTO_REVISION_INTERVAL_MS + 1000,
      }),
    ).toBe(true);
  });
});
