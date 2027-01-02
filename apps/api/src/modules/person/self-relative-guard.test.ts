import type { CreateRelativeInput } from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  assertViewerSelfRelativeAllowed,
  type SelfRelativeContext,
} from "./self-relative-guard";

const SELF_ID = "00000000-0000-4000-8000-000000000001";
const FATHER_ID = "00000000-0000-4000-8000-000000000002";
const SPOUSE_ID = "00000000-0000-4000-8000-000000000003";
const STRANGER_ID = "00000000-0000-4000-8000-000000000099";

function makeCtx(): SelfRelativeContext {
  return {
    boundPersonId: SELF_ID,
    existingParentIds: new Set([FATHER_ID]),
    existingSpouseIds: new Set([SPOUSE_ID]),
  };
}

function makeBaseInput(
  overrides: Partial<CreateRelativeInput> = {},
): CreateRelativeInput {
  return {
    anchorPersonId: SELF_ID,
    person: {
      surname: "陈",
      displayName: "陈明",
      sex: "male",
      isLiving: true,
    },
    relations: [
      {
        direction: "other_to_new",
        kind: "biological_parent",
      },
    ],
    ...overrides,
  };
}

describe("SelfRelativeWriteGuard (ADR-0242)", () => {
  it("allows bound viewer to add a parent (and spouse link to existing parent)", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [
            { direction: "new_to_other", kind: "biological_parent" },
            {
              otherPersonId: FATHER_ID,
              direction: "new_to_other",
              kind: "spouse",
            },
          ],
        }),
      ),
    ).not.toThrow();
  });

  it("allows bound viewer to add a spouse with marriage anchor event", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [{ direction: "other_to_new", kind: "spouse" }],
          anchorEvents: [{ type: "marriage" }],
        }),
      ),
    ).not.toThrow();
  });

  it("allows bound viewer to add a child linked to self and existing spouse", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [
            { direction: "other_to_new", kind: "biological_parent" },
            {
              otherPersonId: SPOUSE_ID,
              direction: "other_to_new",
              kind: "biological_parent",
            },
          ],
        }),
      ),
    ).not.toThrow();
  });

  it("allows bound viewer to add a sibling via existing parent", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [
            {
              otherPersonId: FATHER_ID,
              direction: "other_to_new",
              kind: "biological_parent",
            },
          ],
        }),
      ),
    ).not.toThrow();
  });

  it("rejects adding a relative anchored to another person", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({ anchorPersonId: STRANGER_ID }),
      ),
    ).toThrow(/已绑定的本人/);
  });

  it("rejects linking a newly created person to an unrelated clan member", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [
            {
              otherPersonId: STRANGER_ID,
              direction: "other_to_new",
              kind: "biological_parent",
            },
          ],
        }),
      ),
    ).toThrow(/不可关联其他族人/);
  });

  it("rejects adding a parent above an existing parent (2-hop grandparent bypass)", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          relations: [
            {
              otherPersonId: FATHER_ID,
              direction: "new_to_other",
              kind: "biological_parent",
            },
          ],
        }),
      ),
    ).toThrow(/仅支持新增兄妹或另一位父母/);
  });

  it("rejects non-marriage anchor events", () => {
    expect(() =>
      assertViewerSelfRelativeAllowed(
        makeCtx(),
        makeBaseInput({
          anchorEvents: [{ type: "death" }],
        }),
      ),
    ).toThrow(/仅允许写入配偶婚姻事件/);
  });
});
