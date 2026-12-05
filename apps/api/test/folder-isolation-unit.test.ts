import { CreateFolderSchema, FOLDER_KINDS } from "@yunpu/shared";
import { describe, expect, it } from "vitest";

describe("Folder kind strict isolation contract", () => {
  it("requires explicit kind on CreateFolderSchema to prevent cross-module leaks", () => {
    const missingKind = CreateFolderSchema.safeParse({ name: "默认分组" });
    expect(missingKind.success).toBe(false);
  });

  it("rejects unknown folder kinds", () => {
    const invalidKind = CreateFolderSchema.safeParse({
      name: "非法分组",
      kind: "unknown",
    });
    expect(invalidKind.success).toBe(false);
  });

  it("accepts all canonical module folder kinds", () => {
    for (const kind of FOLDER_KINDS) {
      const parsed = CreateFolderSchema.safeParse({
        name: `分组-${kind}`,
        kind,
        seq: 0,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.kind).toBe(kind);
      }
    }
  });
});
