import { describe, expect, it } from "vitest";
import {
  COUPLE_EVENT_TYPE_SET,
  LIVING_DISALLOWED_EVENT_MESSAGE,
  VITAL_EVENT_TYPES,
  findDuplicateSingletonEventRecord,
  formatSingletonEventConflictMessage,
  validatePersonEventWrite,
} from "../src/index";

describe("personEventModel policy", () => {
  it("exposes canonical vital and couple event type sets", () => {
    expect(VITAL_EVENT_TYPES.has("birth")).toBe(true);
    expect(VITAL_EVENT_TYPES.has("death")).toBe(true);
    expect(VITAL_EVENT_TYPES.has("burial")).toBe(false);

    expect(COUPLE_EVENT_TYPE_SET.has("marriage")).toBe(true);
    expect(COUPLE_EVENT_TYPE_SET.has("divorce")).toBe(true);
    expect(COUPLE_EVENT_TYPE_SET.has("engagement")).toBe(true);
    expect(COUPLE_EVENT_TYPE_SET.has("birth")).toBe(false);
  });

  it("blocks deceased-only events on create when person is living", () => {
    const deathRes = validatePersonEventWrite({
      mode: "create",
      eventType: "death",
      isLiving: true,
      existingEvents: [],
    });
    expect(deathRes).toEqual({
      ok: false,
      code: "living_disallowed",
      message: LIVING_DISALLOWED_EVENT_MESSAGE,
    });

    const burialRes = validatePersonEventWrite({
      mode: "create",
      eventType: "burial",
      isLiving: true,
      existingEvents: [],
    });
    expect(burialRes.ok).toBe(false);

    // birth is allowed for living persons
    const birthRes = validatePersonEventWrite({
      mode: "create",
      eventType: "birth",
      isLiving: true,
      existingEvents: [],
    });
    expect(birthRes).toEqual({ ok: true });
  });

  it("detects duplicate singleton lifecycle events while allowing self-edit and reburial", () => {
    const existing = [
      { id: "ev-birth", type: "birth", relationId: null },
      { id: "ev-burial", type: "burial", relationId: null },
      { id: "ev-couple", type: "marriage", relationId: "rel-1" },
    ];

    expect(findDuplicateSingletonEventRecord(existing, "burial")?.id).toBe(
      "ev-burial",
    );
    expect(
      findDuplicateSingletonEventRecord(existing, "burial", "ev-burial"),
    ).toBeUndefined();

    const dupBurial = validatePersonEventWrite({
      mode: "create",
      eventType: "burial",
      isLiving: false,
      existingEvents: existing,
    });
    expect(dupBurial).toEqual({
      ok: false,
      code: "singleton_duplicate",
      duplicateId: "ev-burial",
      message: formatSingletonEventConflictMessage("burial"),
    });
    expect(dupBurial.ok === false && dupBurial.message).toContain("迁葬");

    const dupBirth = validatePersonEventWrite({
      mode: "create",
      eventType: "birth",
      isLiving: false,
      existingEvents: existing,
    });
    expect(dupBirth).toEqual({
      ok: false,
      code: "singleton_duplicate",
      duplicateId: "ev-birth",
      message: "该族人已存在「出生」记录，每类仅可录入一条",
    });

    // Editing the existing burial itself is allowed
    const editSelf = validatePersonEventWrite({
      mode: "edit",
      eventType: "burial",
      isLiving: false,
      existingEvents: existing,
      excludeEventId: "ev-burial",
    });
    expect(editSelf).toEqual({ ok: true });

    // Reburial is repeatable
    const reburial = validatePersonEventWrite({
      mode: "create",
      eventType: "reburial",
      isLiving: false,
      existingEvents: existing,
    });
    expect(reburial).toEqual({ ok: true });
  });
});
