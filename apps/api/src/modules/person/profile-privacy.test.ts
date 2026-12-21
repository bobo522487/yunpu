import { normalizeAccountPrivacy } from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import type { PersonView } from "./person-views";
import {
  filterCoupleEventsByRestrictedPersons,
  matchesVisiblePersonKeyword,
  redactPersonForAccountPrivacy,
  shouldHidePersonBirthdayForViewer,
  shouldHidePersonMediaForViewer,
} from "./profile-privacy";

function makePerson(): PersonView {
  return {
    id: "p-1",
    projectId: "proj-1",
    lineageId: "lin-1",
    displayName: "陈明",
    sex: "male",
    surname: "陈",
    birthYear: 1990,
    deathYear: null,
    isLiving: true,
    generationWord: "丰",
    relationTitle: "长子",
    biography: "生于贵州桐梓，现居深圳从事软件研发。",
    notes: "内部备注",
    avatarKey: "avatar-1.jpg",
    avatarAssetId: "asset-1",
    privacyLevel: "clan",
    extras: { custom: "secret" },
    version: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    names: [
      {
        id: "n-1",
        projectId: "proj-1",
        personId: "p-1",
        kind: "courtesy",
        value: "子明",
        surname: null,
        label: "字",
        isPrimary: false,
        sortOrder: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    events: [
      {
        id: "e-1",
        projectId: "proj-1",
        personId: "p-1",
        relationId: null,
        type: "birth",
        subType: null,
        structuredDate: {
          schemaVersion: 1,
          kind: "date",
          qualifier: "exact",
          precision: "day",
          calendar: "gregorian",
          parts: { year: 1990, month: 5, day: 12 },
        },
        sortDate: "1990-05-12",
        structuredPlace: null,
        description: "贵州桐梓",
        metadata: null,
        visibility: "clan",
        origin: "asserted",
        extras: null,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    attributes: [
      {
        id: "a-1",
        projectId: "proj-1",
        personId: "p-1",
        kind: "occupation",
        label: "职业",
        valuePlain: "工程师",
        visibility: "clan",
        origin: "asserted",
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  };
}

describe("profile-privacy (ADR-0142)", () => {
  it("keeps full person details for owner, editor, self, or public privacy", () => {
    const base = makePerson();
    expect(
      redactPersonForAccountPrivacy(base, {
        profilePrivacy: "private",
        isSelf: false,
        role: "owner",
      }),
    ).toBe(base);
    expect(
      redactPersonForAccountPrivacy(base, {
        profilePrivacy: "private",
        isSelf: false,
        role: "editor",
      }),
    ).toBe(base);
    expect(
      redactPersonForAccountPrivacy(base, {
        profilePrivacy: "private",
        isSelf: true,
        role: "viewer",
      }),
    ).toBe(base);
    expect(
      redactPersonForAccountPrivacy(base, {
        profilePrivacy: "public",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(base);
  });

  it("redacts sensitive fields for viewer under partial privacy while preserving basic lineage identity", () => {
    const redacted = redactPersonForAccountPrivacy(makePerson(), {
      profilePrivacy: "partial",
      isSelf: false,
      role: "viewer",
    });

    expect(redacted.privacyRestricted).toBe("partial");
    // Preserved basic info
    expect(redacted.displayName).toBe("陈明");
    expect(redacted.sex).toBe("male");
    expect(redacted.generationWord).toBe("丰");
    expect(redacted.relationTitle).toBe("长子");
    expect(redacted.avatarKey).toBe("avatar-1.jpg");
    expect(redacted.names).toHaveLength(1);
    // Redacted sensitive info
    expect(redacted.birthYear).toBeNull();
    expect(redacted.deathYear).toBeNull();
    expect(redacted.biography).toBeNull();
    expect(redacted.notes).toBeNull();
    expect(redacted.extras).toBeNull();
    expect(redacted.events).toEqual([]);
    expect(redacted.attributes).toEqual([]);
  });

  it("strips all detail fields for viewer under private privacy while preserving tree skeleton", () => {
    const redacted = redactPersonForAccountPrivacy(makePerson(), {
      profilePrivacy: "private",
      isSelf: false,
      role: "viewer",
    });

    expect(redacted.privacyRestricted).toBe("private");
    expect(redacted.displayName).toBe("陈明");
    expect(redacted.sex).toBe("male");
    expect(redacted.surname).toBe("陈");
    expect(redacted.generationWord).toBeNull();
    expect(redacted.relationTitle).toBeNull();
    expect(redacted.avatarKey).toBeNull();
    expect(redacted.avatarAssetId).toBeNull();
    expect(redacted.names).toEqual([]);
    expect(redacted.events).toEqual([]);
    expect(redacted.attributes).toEqual([]);
    expect(redacted.biography).toBeNull();
  });

  it("hides birthday reminders for non-self viewers when privacy is partial or private", () => {
    expect(
      shouldHidePersonBirthdayForViewer({
        profilePrivacy: "public",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(false);
    expect(
      shouldHidePersonBirthdayForViewer({
        profilePrivacy: "partial",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(true);
    expect(
      shouldHidePersonBirthdayForViewer({
        profilePrivacy: "private",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(true);
    expect(
      shouldHidePersonBirthdayForViewer({
        profilePrivacy: "private",
        isSelf: true,
        role: "viewer",
      }),
    ).toBe(false);
    expect(
      shouldHidePersonBirthdayForViewer({
        profilePrivacy: "private",
        isSelf: false,
        role: "editor",
      }),
    ).toBe(false);
  });

  it("normalizes unknown or empty privacy values to public", () => {
    expect(normalizeAccountPrivacy("partial")).toBe("partial");
    expect(normalizeAccountPrivacy("private")).toBe("private");
    expect(normalizeAccountPrivacy("public")).toBe("public");
    expect(normalizeAccountPrivacy(undefined)).toBe("public");
    expect(normalizeAccountPrivacy("invalid")).toBe("public");
  });

  it("hides media links for private users when viewed by non-self viewer", () => {
    expect(
      shouldHidePersonMediaForViewer({
        profilePrivacy: "private",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(true);
    expect(
      shouldHidePersonMediaForViewer({
        profilePrivacy: "partial",
        isSelf: false,
        role: "viewer",
      }),
    ).toBe(false);
    expect(
      shouldHidePersonMediaForViewer({
        profilePrivacy: "private",
        isSelf: true,
        role: "viewer",
      }),
    ).toBe(false);
    expect(
      shouldHidePersonMediaForViewer({
        profilePrivacy: "private",
        isSelf: false,
        role: "editor",
      }),
    ).toBe(false);
  });

  it("prevents keyword search probing against hidden fields on private persons", () => {
    const privatePerson = {
      displayName: "陈明",
      surname: "陈",
      privacyRestricted: "private" as const,
    };
    expect(matchesVisiblePersonKeyword(privatePerson, "陈明")).toBe(true);
    expect(matchesVisiblePersonKeyword(privatePerson, "陈")).toBe(true);
    expect(matchesVisiblePersonKeyword(privatePerson, "子明")).toBe(false);
    expect(matchesVisiblePersonKeyword(privatePerson, "长子")).toBe(false);
    expect(
      matchesVisiblePersonKeyword(
        { displayName: "陈明", surname: "陈", privacyRestricted: "partial" },
        "子明",
      ),
    ).toBe(true);
  });

  it("filters couple events involving partial or private restricted persons", () => {
    const relations = [
      { id: "rel-1", fromPersonId: "p-1", toPersonId: "p-2" },
      { id: "rel-2", fromPersonId: "p-3", toPersonId: "p-4" },
    ];
    const events = [
      { id: "ev-1", relationId: "rel-1" },
      { id: "ev-2", relationId: "rel-2" },
    ];
    const filtered = filterCoupleEventsByRestrictedPersons(
      events,
      relations,
      new Set(["p-1"]),
    );
    expect(filtered).toEqual([{ id: "ev-2", relationId: "rel-2" }]);
  });
});
