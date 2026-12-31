import {
  AppError,
  CalendarDatePointSchema,
  CreateMediaLinkSchema,
  CreatePersonSchema,
  type GenealogyDateInput,
  GenealogyDateSchema,
  PersonScalarPatchSchema,
} from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import type { TxDatabase } from "../src/db/with-tenant-transaction";
import {
  createMediaLinkInTx,
  deleteMediaLinkInTx,
  type MediaTx,
} from "../src/modules/media/assets";
import {
  bindCoupleEventRelation,
  casUpdatePersonCore,
  createPersonEventMutation,
  createPersonNameMutation,
  updatePersonEventMutation,
  extractYearFromDate,
  isSymmetricRelationKind,
  normalizeSymmetricPair,
  updatePersonAggregateMutation,
  updatePersonNameMutation,
} from "../src/modules/person/mutations";
import type { ProjectTx, RelationView } from "../src/modules/person/person-views";
import { OPENAPI_OPERATIONS } from "../src/openapi/operations";

describe("extractYearFromDate (unified year-sync rule)", () => {
  test("extracts integer year from v2 gregorian date", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "day",
      date: "1898-04-12",
    };
    expect(extractYearFromDate(date)).toBe(1898);
  });

  test("extracts integer year from v2 lunar date (preferring Gregorian date coordinate)", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "date",
      calendar: "lunar",
      qualifier: "exact",
      precision: "year",
      lunar: { year: 1924 },
    };
    const crossYear: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "date",
      calendar: "lunar",
      qualifier: "exact",
      precision: "day",
      date: "1991-01-30",
      lunar: { year: 1990, month: 12, day: 15 },
    };
    expect(extractYearFromDate(date)).toBe(1924);
    expect(extractYearFromDate(crossYear)).toBe(1991);
  });

  test("extracts start year from range date (shared across PUT /aggregate & event sync)", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "range",
      start: {
        calendar: "gregorian",
        precision: "year",
        date: "1900",
      },
      end: {
        calendar: "gregorian",
        precision: "year",
        date: "1905",
      },
    };
    expect(extractYearFromDate(date)).toBe(1900);
  });

  test("returns null for phrase without year, nullish, and malformed dates, while coercing legacy v1", () => {
    const phrase: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "phrase",
      phrase: "清光绪年间",
    };
    const phraseWithYear: GenealogyDateInput = {
      schemaVersion: 2,
      kind: "phrase",
      phrase: "约1890年前后",
    };
    const legacyRegnal = {
      schemaVersion: 1,
      kind: "date",
      calendar: "regnal",
      qualifier: "exact",
      precision: "year",
      parts: { eraName: "光绪", yearInEra: 24 },
      normalized: { start: "1898-01-01", end: "1898-12-31" },
    } as unknown as GenealogyDateInput;
    const legacyLunarCrossYear = {
      schemaVersion: 1,
      kind: "date",
      calendar: "chinese_lunisolar",
      qualifier: "exact",
      precision: "day",
      parts: { year: 1990, month: 12, day: 15 },
      normalized: { start: "1991-01-30", end: "1991-01-30" },
    } as unknown as GenealogyDateInput;
    const nonInt = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "year",
      parts: { year: 1900.5 },
    } as unknown as GenealogyDateInput;

    expect(extractYearFromDate(phrase)).toBeNull();
    expect(extractYearFromDate(phraseWithYear)).toBe(1890);
    expect(extractYearFromDate(legacyRegnal)).toBe(1898);
    expect(extractYearFromDate(legacyLunarCrossYear)).toBe(1991);
    expect(extractYearFromDate(nonInt)).toBeNull();
    expect(extractYearFromDate(null)).toBeNull();
    expect(extractYearFromDate(undefined)).toBeNull();
  });
});

describe("shared schema & OpenAPI seam contracts (Candidate 01)", () => {
  test("CreatePersonSchema and PersonScalarPatchSchema reject legacy scalar track fields and avatarKey", () => {
    const legacyFields = {
      birthInfo: { structuredDate: null },
      deathInfo: { cause: "病逝" },
      givenName: "伯温",
      romanizedSurname: "Liu",
      romanizedName: "Bowen",
      romanizedSuffix: "gong",
      siblingOrder: 1,
      avatarKey: "a.png",
    };

    for (const [key, value] of Object.entries(legacyFields)) {
      const created = CreatePersonSchema.safeParse({
        displayName: "刘伯温",
        [key]: value,
      });
      expect(created.success, `CreatePersonSchema must reject ${key}`).toBe(
        false,
      );

      const patched = PersonScalarPatchSchema.safeParse({
        notes: "ok",
        [key]: value,
      });
      expect(
        patched.success,
        `PersonScalarPatchSchema must reject ${key}`,
      ).toBe(false);
    }

    const patchDisplayName = PersonScalarPatchSchema.safeParse({
      displayName: "禁止从标量补丁写显示名",
    });
    expect(patchDisplayName.success).toBe(false);
  });

  test("CalendarDatePointSchema & GenealogyDateSchema enforce discriminated calendar union", () => {
    expect(
      CalendarDatePointSchema.safeParse({
        calendar: "gregorian",
        precision: "day",
        parts: { year: 2020, month: 4, day: 1, isLeapMonth: true },
      }).success,
    ).toBe(false);

    expect(
      CalendarDatePointSchema.safeParse({
        calendar: "sexagenary",
        precision: "month",
        parts: { cycleYear: "甲子", cycleIndex: 0, basis: "lichun" },
      }).success,
    ).toBe(false);

    expect(
      GenealogyDateSchema.safeParse({
        schemaVersion: 1,
        kind: "date",
        calendar: "sexagenary",
        qualifier: "exact",
        precision: "month",
        parts: { cycleYear: "甲子", cycleIndex: 0, basis: "lichun" },
      }).success,
    ).toBe(false);
  });

  test("CreateMediaLinkSchema enforces .strict() and rejects unknown fields", () => {
    const valid = {
      assetId: "01950000-0000-7000-8000-000000000001",
      targetType: "person",
      targetId: "01950000-0000-7000-8000-000000000002",
      role: "avatar",
    };
    expect(CreateMediaLinkSchema.safeParse(valid).success).toBe(true);
    expect(
      CreateMediaLinkSchema.safeParse({
        ...valid,
        avatarKey: "legacy.png",
      }).success,
    ).toBe(false);
  });

  test("OPENAPI_OPERATIONS exposes PUT /aggregate, media-links sync, and main's restored person sub-routes", () => {
    const ops = OPENAPI_OPERATIONS.map((o) => `${o.method.toUpperCase()} ${o.path}`);
    expect(ops).toContain(
      "PUT /api/v1/projects/{projectId}/persons/{personId}/aggregate",
    );
    expect(ops).toContain("POST /api/v1/projects/{projectId}/media-links");
    expect(ops).toContain(
      "DELETE /api/v1/projects/{projectId}/media-links/{linkId}",
    );

    const restored = [
      "POST /api/v1/projects/{projectId}/persons/{personId}/names",
      "PATCH /api/v1/projects/{projectId}/persons/{personId}/names/{nameId}",
      "DELETE /api/v1/projects/{projectId}/persons/{personId}/names/{nameId}",
      "POST /api/v1/projects/{projectId}/persons/{personId}/events",
      "PATCH /api/v1/projects/{projectId}/persons/{personId}/events/{eventId}",
      "DELETE /api/v1/projects/{projectId}/persons/{personId}/events/{eventId}",
      "POST /api/v1/projects/{projectId}/relations",
      "PATCH /api/v1/projects/{projectId}/relations/{relationId}",
      "DELETE /api/v1/projects/{projectId}/relations/{relationId}",
    ];
    for (const signature of restored) {
      expect(ops).toContain(signature);
    }

    expect(ops).not.toContain(
      "PATCH /api/v1/projects/{projectId}/persons/{personId}",
    );
  });
});

describe("person write invariants", () => {

  test("normalizeSymmetricPair orders UUIDs canonically and swaps role labels", () => {
    expect(isSymmetricRelationKind("spouse")).toBe(true);
    expect(isSymmetricRelationKind("partner")).toBe(true);
    expect(isSymmetricRelationKind("biological_parent")).toBe(false);

    expect(normalizeSymmetricPair("b-id", "a-id", "夫", "妻")).toEqual({
      fromPersonId: "a-id",
      toPersonId: "b-id",
      fromRoleLabel: "妻",
      toRoleLabel: "夫",
    });
    expect(normalizeSymmetricPair("a-id", "b-id", "夫", "妻")).toEqual({
      fromPersonId: "a-id",
      toPersonId: "b-id",
      fromRoleLabel: "夫",
      toRoleLabel: "妻",
    });
  });

  test("bindCoupleEventRelation binds spouse relation or rejects missing relation", () => {
    const spouseRel: RelationView = {
      id: "rel-1",
      projectId: "proj-1",
      fromPersonId: "p-1",
      toPersonId: "p-2",
      kind: "spouse",
      fromRoleLabel: null,
      toRoleLabel: null,
      sortOrder: null,
      isPrimary: false,
      note: null,
      createdAt: "2026-01-01T00:00:00.000000Z",
      updatedAt: "2026-01-01T00:00:00.000000Z",
    };

    const bound = bindCoupleEventRelation({ type: "marriage" }, "p-2", [
      spouseRel,
    ]);
    expect(bound.relationId).toBe("rel-1");

    const personal = bindCoupleEventRelation({ type: "birth" }, "p-1", []);
    expect(personal.relationId).toBeUndefined();

    expect(() =>
      bindCoupleEventRelation({ type: "divorce" }, "p-3", [spouseRel]),
    ).toThrowError(AppError);
  });
});

function createMockDb(config: {
  selectQueue?: unknown[][];
  updateReturn?: unknown[];
  insertReturn?: unknown[];
  deleteReturn?: unknown[];
}) {
  let selectCalls = 0;
  let deleteCalls = 0;
  const setPayloads: Record<string, unknown>[] = [];
  const insertPayloads: Record<string, unknown>[] = [];
  const db = {
    select: () => {
      const result = config.selectQueue?.[selectCalls++] ?? [];
      const chain = {
        from: () => chain,
        leftJoin: () => chain,
        innerJoin: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: () => Promise.resolve(result),
        // biome-ignore lint/suspicious/noThenProperty: mock Drizzle thenable query builder
        then: (
          onFulfilled: (v: unknown) => unknown,
          onRejected?: (e: unknown) => unknown,
        ) => Promise.resolve(result).then(onFulfilled, onRejected),
      };
      return chain;
    },
    update: () => ({
      set: (values: Record<string, unknown>) => {
        setPayloads.push(values);
        return {
          where: () => ({
            returning: () => Promise.resolve(config.updateReturn ?? []),
          }),
        };
      },
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        insertPayloads.push(values);
        return {
          returning: () => Promise.resolve(config.insertReturn ?? []),
        };
      },
    }),
    delete: () => ({
      where: () => {
        deleteCalls += 1;
        return {
          returning: () => Promise.resolve(config.deleteReturn ?? [{ id: "del-1" }]),
        };
      },
    }),
  };
  return {
    db: db as unknown as TxDatabase,
    getSelectCalls: () => selectCalls,
    getDeleteCalls: () => deleteCalls,
    setPayloads,
    insertPayloads,
  };
}

describe("casUpdatePersonCore hydration & CAS behavior", () => {
  function makeBaseRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "p-1",
      projectId: "proj-1",
      lineageId: "lin-1",
      sex: "male",
      surname: "林",
      displayName: "林远航",
      birthYear: 1898,
      deathYear: null,
      isLiving: true,
      generationWord: null,
      relationTitle: null,
      biography: null,
      notes: null,
      avatarKey: null,
      avatarAssetId: null,
      version: 2,
      createdAt: "2026-01-01T00:00:00.000000Z",
      updatedAt: "2026-01-01T00:00:00.000000Z",
      ...overrides,
    };
  }

  test("hydrate: false skips hydratePersonsDetails queries (avoids double hydration in aggregate)", async () => {
    const mock = createMockDb({
      selectQueue: [],
      updateReturn: [makeBaseRow()],
    });
    const tx: ProjectTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    const result = await casUpdatePersonCore(
      tx,
      "p-1",
      1,
      { notes: "updated" },
      { hydrate: false },
    );

    expect(result.version).toBe(2);
    expect(result.names).toBeUndefined();
    expect(mock.getSelectCalls()).toBe(0);
  });

  test("hydrate: true (default) runs hydratePersonsDetails once", async () => {
    // 4 selects inside hydratePersonsDetails (names, personal events, couple relations, account privacy map)
    const mock = createMockDb({
      selectQueue: [[], [], [], []],
      updateReturn: [makeBaseRow()],
    });
    const tx: ProjectTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    const result = await casUpdatePersonCore(tx, "p-1", 1, {
      notes: "updated",
    });

    expect(result.version).toBe(2);
    expect(result.names).toEqual([]);
    expect(result.events).toEqual([]);
    expect(mock.getSelectCalls()).toBe(4);
  });

  test("throws 409 versionConflict when person exists but version mismatches", async () => {
    const mock = createMockDb({
      selectQueue: [[{ id: "p-1" }]],
      updateReturn: [],
    });
    const tx: ProjectTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    await expect(
      casUpdatePersonCore(tx, "p-1", 99, { notes: "stale" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test("rejects isLiving=true with non-null deathYear and auto-clears deathYear=null when omitted", async () => {
    const mock = createMockDb({
      updateReturn: [makeBaseRow({ isLiving: true, deathYear: null })],
    });
    const tx: ProjectTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    await expect(
      casUpdatePersonCore(
        tx,
        "p-1",
        1,
        { isLiving: true, deathYear: 1990 },
        { hydrate: false },
      ),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION" });

    await casUpdatePersonCore(
      tx,
      "p-1",
      1,
      { isLiving: true },
      { hydrate: false },
    );
    expect(mock.setPayloads[0]?.isLiving).toBe(true);
    expect(mock.setPayloads[0]?.deathYear).toBeNull();
  });

  test("createPersonNameMutation and updatePersonNameMutation persist label without romanized columns", async () => {
    const nameRow = {
      id: "n-1",
      projectId: "proj-1",
      personId: "p-1",
      kind: "former",
      value: "林伯",
      surname: "林",
      label: "曾用名",
      isPrimary: false,
      createdAt: "2026-01-01T00:00:00.000000Z",
      updatedAt: "2026-01-01T00:00:00.000000Z",
    };
    const createMock = createMockDb({
      selectQueue: [[{ id: "p-1" }]],
      insertReturn: [nameRow],
    });
    const created = await createPersonNameMutation(
      { db: createMock.db, projectId: "proj-1" },
      "p-1",
      {
        kind: "former",
        value: "林伯",
        surname: "林",
        label: "曾用名",
        isPrimary: false,
      },
    );
    expect(createMock.insertPayloads[0]?.label).toBe("曾用名");
    expect(created.label).toBe("曾用名");

    const updateMock = createMockDb({
      selectQueue: [[{ ...nameRow, label: null }]],
      updateReturn: [{ ...nameRow, label: "乳名" }],
    });
    const updated = await updatePersonNameMutation(
      { db: updateMock.db, projectId: "proj-1" },
      "p-1",
      "n-1",
      { label: "乳名" },
    );
    expect(updateMock.setPayloads[0]?.label).toBe("乳名");
    expect(updated.label).toBe("乳名");
  });

  test("updatePersonAggregateMutation persists biographyManual and attributes ops under CAS lock", async () => {
    const attrRow = {
      id: "a-new",
      projectId: "proj-1",
      personId: "p-1",
      kind: "address",
      label: null,
      valuePlain: "贵州省遵义市桐梓县",
      visibility: "editors_only",
      origin: "asserted",
      validPeriod: null,
      metadata: null,
      sortOrder: 0,
      createdAt: "2026-01-01T00:00:00.000000Z",
      updatedAt: "2026-01-01T00:00:00.000000Z",
    };
    const mock = createMockDb({
      updateReturn: [makeBaseRow({ biographyManual: true })],
      deleteReturn: [{ id: "a-del" }],
      insertReturn: [attrRow],
      selectQueue: [
        [{ id: "a-upd" }], // updatePersonAttributeMutation existence check
        [{ id: "p-1" }], // createPersonAttributeMutation personExists check
        [makeBaseRow({ biographyManual: true })], // getPerson base
        [], // hydrate names
        [], // hydrate events
        [], // hydrate couple relations
        [], // hydrate account privacy map
        [attrRow], // listPersonAttributes
        [], // listRelationsForPerson
        [], // getProjectionForPerson
      ],
    });
    const result = await updatePersonAggregateMutation(
      { db: mock.db, projectId: "proj-1" },
      "p-1",
      {
        version: 1,
        person: { biographyManual: true },
        attributes: {
          deleteIds: ["a-del"],
          update: [{ id: "a-upd", value: "本科" }],
          create: [{ kind: "address", value: "贵州省遵义市桐梓县" }],
        },
      },
    );
    expect(mock.setPayloads[0]?.biographyManual).toBe(true);
    expect(mock.setPayloads[1]?.valuePlain).toBe("本科");
    expect(mock.insertPayloads[0]?.kind).toBe("address");
    expect(mock.insertPayloads[0]?.visibility).toBe("editors_only");
    expect(result.person.attributes).toHaveLength(1);
  });

  test("updatePersonAggregateMutation enforces atomic isLiving=true + death event deletion", async () => {
    const mockFail = createMockDb({
      updateReturn: [makeBaseRow({ isLiving: true, deathYear: null })],
      // getPersonLivingState check after events still sees a remaining death row
      selectQueue: [[{ id: "ev-death-remaining" }]],
    });
    const txFail: ProjectTx = {
      db: mockFail.db,
      projectId: "proj-1",
    };

    await expect(
      updatePersonAggregateMutation(txFail, "p-1", {
        version: 1,
        person: { isLiving: true },
        events: {
          create: [{ type: "death" }],
        },
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION" });

    await expect(
      updatePersonAggregateMutation(txFail, "p-1", {
        version: 1,
        person: { isLiving: true },
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION" });

    const mockOk = createMockDb({
      updateReturn: [makeBaseRow({ isLiving: true, deathYear: null })],
      selectQueue: [
        // getPersonEventById inside deletePersonEventMutation
        [{ id: "ev-death-1", projectId: "proj-1", personId: "p-1", relationId: null, type: "death" }],
        // syncPersonVitalYearForType("death"): remaining death events -> []
        [],
        // updatePersonAggregateMutation remainingDeaths check -> []
        [],
        // getPerson -> hydratePersonsDetails (names, events, couple relations, privacy) -> listPersonAttributes
        [makeBaseRow({ isLiving: true, deathYear: null })],
        [],
        [],
        [],
        [],
        [],
        // listRelationsForPerson, getProjectionForPerson
        [],
        [],
      ],
    });
    const res = await updatePersonAggregateMutation(
      { db: mockOk.db, projectId: "proj-1" },
      "p-1",
      {
        version: 1,
        person: { isLiving: true, deathYear: null },
        events: { deleteIds: ["ev-death-1"] },
      },
    );
    expect(res.person.isLiving).toBe(true);
    expect(res.person.deathYear).toBeNull();
  });
});

describe("createMediaLinkInTx & deleteMediaLinkInTx target check & avatar decoupling", () => {
  const assetRow = {
    id: "asset-1",
    namespace: "projects" as const,
    objectKey: "projects/proj-1/portrait.png",
  };
  const linkRow = {
    id: "link-1",
    projectId: "proj-1",
    assetId: "asset-1",
    targetType: "person" as const,
    targetId: "p-1",
    role: "avatar" as const,
    cropRect: null,
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000000Z",
    updatedAt: "2026-01-01T00:00:00.000000Z",
  };

  test("rejects missing targetId across all targetTypes with 404 before inserting media_link", async () => {
    for (const targetType of ["person", "person_event", "person_relation"] as const) {
      const mock = createMockDb({
        selectQueue: [[assetRow], []],
      });
      const tx: MediaTx = {
        db: mock.db,
          projectId: "proj-1",
      };

      await expect(
        createMediaLinkInTx(tx, {
          assetId: assetRow.id,
          targetType,
          targetId: "missing-target",
          role: "gallery",
        }),
      ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
      expect(mock.insertPayloads).toHaveLength(0);
    }
  });

  test("throws 404 instead of faking avatar response when person update returns 0 rows on link create", async () => {
    const mock = createMockDb({
      selectQueue: [[assetRow], [{ id: "p-1" }]],
      insertReturn: [linkRow],
      updateReturn: [],
    });
    const tx: MediaTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    await expect(
      createMediaLinkInTx(tx, {
        assetId: assetRow.id,
        targetType: "person",
        targetId: "p-1",
        role: "avatar",
      }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  test("rejects article-assets namespace when linking person avatar with 400 VALIDATION", async () => {
    const mock = createMockDb({
      selectQueue: [
        [
          {
            id: "asset-article-1",
            namespace: "article-assets",
            objectKey: "article-assets/proj-1/inline.png",
          },
        ],
      ],
    });
    const tx: MediaTx = {
      db: mock.db,
      projectId: "proj-1",
    };

    await expect(
      createMediaLinkInTx(tx, {
        assetId: "asset-article-1",
        targetType: "person",
        targetId: "p-1",
        role: "avatar",
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION" });
    expect(mock.insertPayloads).toHaveLength(0);
  });

  test("syncs avatarAssetId without avatar_key column or person.version on avatar create & delete", async () => {
    const createMock = createMockDb({
      selectQueue: [[assetRow], [{ id: "p-1" }]],
      insertReturn: [linkRow],
      updateReturn: [{ avatarAssetId: "asset-1" }],
    });
    const created = await createMediaLinkInTx(
      { db: createMock.db, projectId: "proj-1" },
      {
        assetId: assetRow.id,
        targetType: "person",
        targetId: "p-1",
        role: "avatar",
      },
    );
    expect(created.avatar).toEqual({
      avatarKey: "portrait.png",
      avatarAssetId: "asset-1",
    });
    expect(createMock.setPayloads[0]).not.toHaveProperty("version");
    expect(createMock.setPayloads[0]).not.toHaveProperty("avatarKey");

    const deleteOkMock = createMockDb({
      deleteReturn: [
        { id: "link-1", targetType: "person", targetId: "p-1", role: "avatar" },
      ],
      updateReturn: [{ avatarAssetId: null }],
    });
    const deleted = await deleteMediaLinkInTx(
      { db: deleteOkMock.db, projectId: "proj-1" },
      "link-1",
    );
    expect(deleted.avatar).toEqual({ avatarKey: null, avatarAssetId: null });
    expect(deleteOkMock.setPayloads[0]).not.toHaveProperty("version");
    expect(deleteOkMock.setPayloads[0]).not.toHaveProperty("avatarKey");

    const deleteMissingPersonMock = createMockDb({
      deleteReturn: [
        { id: "link-1", targetType: "person", targetId: "p-missing", role: "avatar" },
      ],
      updateReturn: [],
    });
    await expect(
      deleteMediaLinkInTx(
        {
          db: deleteMissingPersonMock.db,
              projectId: "proj-1",
        },
        "link-1",
      ),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
  });
});

describe("singleton burial guard in person event mutations (ADR-0233)", () => {
  test("rejects creating a second burial event with 409 CONFLICT while allowing independent reburial", async () => {
    const dupMock = createMockDb({
      selectQueue: [[{ id: "p-1" }], [{ id: "ev-burial-1" }]],
    });
    const dupTx: ProjectTx = { db: dupMock.db, projectId: "proj-1" };

    await expect(
      createPersonEventMutation(dupTx, "p-1", {
        type: "burial",
        place: "新陵",
      }),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
    expect(dupMock.insertPayloads).toHaveLength(0);

    const reburialRow = {
      id: "ev-reburial-1",
      projectId: "proj-1",
      personId: "p-1",
      type: "reburial",
      relationId: null,
      subType: null,
      structuredDate: null,
      sortDate: null,
      place: "新陵",
      structuredPlace: null,
      cause: null,
      agency: null,
      source: null,
      description: null,
      metadata: null,
      visibility: "public",
      origin: "asserted",
      extras: null,
      sortOrder: 0,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    };
    const reburialMock = createMockDb({
      selectQueue: [[{ id: "p-1" }]],
      insertReturn: [reburialRow],
    });
    const reburialTx: ProjectTx = { db: reburialMock.db, projectId: "proj-1" };
    const created = await createPersonEventMutation(reburialTx, "p-1", {
      type: "reburial",
      place: "新陵",
    });
    expect(created.type).toBe("reburial");
    expect(reburialMock.insertPayloads).toHaveLength(1);
  });

  test("allows editing an existing burial event while blocking changing another event into burial when one already exists", async () => {
    const existingBurial = {
      id: "ev-burial-1",
      projectId: "proj-1",
      personId: "p-1",
      type: "burial",
      relationId: null,
      subType: null,
      structuredDate: null,
      sortDate: null,
      place: "老山",
      structuredPlace: null,
      cause: null,
      agency: null,
      source: null,
      description: null,
      metadata: null,
      visibility: "public",
      origin: "asserted",
      extras: null,
      sortOrder: 0,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    };
    const editSelfMock = createMockDb({
      selectQueue: [[existingBurial]],
      updateReturn: [{ ...existingBurial, place: "南山" }],
    });
    const updated = await updatePersonEventMutation(
      { db: editSelfMock.db, projectId: "proj-1" },
      "p-1",
      "ev-burial-1",
      { type: "burial", place: "南山" },
    );
    expect(updated.place).toBe("南山");

    const existingOther = {
      ...existingBurial,
      id: "ev-other-1",
      type: "other",
    };
    const conflictUpdateMock = createMockDb({
      selectQueue: [[existingOther], [{ id: "ev-burial-1" }]],
    });
    await expect(
      updatePersonEventMutation(
        { db: conflictUpdateMock.db, projectId: "proj-1" },
        "p-1",
        "ev-other-1",
        { type: "burial" },
      ),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });
  });
});
