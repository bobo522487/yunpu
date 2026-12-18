import { mediaAsset, personName } from "@yunpu/db";
import { describe, expect, test, vi } from "vitest";
import {
  type PersonView,
  hydratePersonsDetails,
} from "../src/modules/person/person-views";

function makeBasePerson(overrides: Partial<PersonView> = {}): PersonView {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    projectId: "22222222-2222-4222-8222-222222222222",
    lineageId: "33333333-3333-4333-8333-333333333333",
    sex: "male",
    surname: "张",
    displayName: "张旧名",
    birthYear: 1920,
    deathYear: 1990,
    isLiving: false,
    generationWord: "世",
    relationTitle: null,
    biography: null,
    biographyManual: false,
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
    privacyLevel: "clan",
    mergedIntoId: null,
    extras: null,
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("hydratePersonsDetails", () => {
  test("queries only person_name once when includeNames=true and includeEvents=false", async () => {
    const selectedTables: unknown[] = [];
    const nameStub = [
      {
        id: "44444444-4444-4444-8444-444444444444",
        projectId: "22222222-2222-4222-8222-222222222222",
        personId: "11111111-1111-4111-8111-111111111111",
        kind: "primary",
        value: "张主名",
        surname: "张",
        label: null,
        isPrimary: true,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const select = vi.fn(() => ({
      from: (table: unknown) => {
        selectedTables.push(table);
        return {
          where: () => ({
            orderBy: async () => (table === personName ? nameStub : []),
          }),
        };
      },
    }));

    const result = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId: "22222222-2222-4222-8222-222222222222",
        role: "owner",
      },
      [makeBasePerson()],
      { includeNames: true, includeEvents: false },
    );

    expect(select).toHaveBeenCalledTimes(1);
    expect(selectedTables).toEqual([personName]);
    expect(result).toHaveLength(1);
    expect(result[0]?.displayName).toBe("张主名");
    expect(result[0]?.names).toEqual(nameStub);
    expect(result[0]?.events).toBeUndefined();
    expect("events" in (result[0] ?? {})).toBe(false);
  });

  test("issues zero queries when includeNames=false and includeEvents=false", async () => {
    const select = vi.fn();
    const base = makeBasePerson();

    const result = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId: base.projectId,
        role: "viewer",
      },
      [base],
      { includeNames: false, includeEvents: false },
    );

    expect(select).not.toHaveBeenCalled();
    expect(result).toEqual([base]);
  });

  test("derives avatarKey from media_asset and clears both avatar fields when asset is hidden or census-* for viewer", async () => {
    const visibleAssetId = "aaaaaaaa-1111-4111-8111-111111111111";
    const hiddenAssetId = "bbbbbbbb-2222-4222-8222-222222222222";
    const censusAssetId = "cccccccc-3333-4333-8333-333333333333";
    const projectId = "22222222-2222-4222-8222-222222222222";

    const select = vi.fn(() => ({
      from: (table: unknown) => ({
        where: async () => {
          if (table === mediaAsset) {
            return [
              {
                id: visibleAssetId,
                namespace: "projects",
                objectKey: `projects/${projectId}/${visibleAssetId}.png`,
              },
              {
                id: censusAssetId,
                namespace: "projects",
                objectKey: `projects/${projectId}/census-staging.jpg`,
              },
            ];
          }
          return [];
        },
      }),
    }));

    const result = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId,
        role: "viewer",
      },
      [
        makeBasePerson({ id: "p-visible", avatarAssetId: visibleAssetId }),
        makeBasePerson({ id: "p-hidden", avatarAssetId: hiddenAssetId }),
        makeBasePerson({ id: "p-census", avatarAssetId: censusAssetId }),
      ],
      { includeNames: false, includeEvents: false },
    );

    expect(select).toHaveBeenCalledTimes(1);
    expect(result[0]?.avatarKey).toBe(`${visibleAssetId}.png`);
    expect(result[0]?.avatarAssetId).toBe(visibleAssetId);
    expect(result[1]).toMatchObject({ avatarAssetId: null, avatarKey: null });
    expect(result[2]).toMatchObject({ avatarAssetId: null, avatarKey: null });
  });
});
