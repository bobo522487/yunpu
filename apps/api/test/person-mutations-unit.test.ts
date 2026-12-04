import { personEvent } from "@yunpu/db";
import { AppError, type GenealogyDateInput } from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import type { TxDatabase } from "../src/db/with-tenant-transaction";
import {
  assertLivingDeathConsistency,
  bindCoupleEventRelation,
  casUpdatePersonCore,
  extractYearFromDate,
  isSymmetricRelationKind,
  normalizeSymmetricPair,
  resolveUpdateLifeYears,
} from "../src/modules/person/mutations";
import type { ProjectTx, RelationView } from "../src/modules/person/person-views";

describe("extractYearFromDate (unified year-sync rule)", () => {
  test("extracts integer year from gregorian date", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "day",
      parts: { year: 1898, month: 4, day: 12 },
    };
    expect(extractYearFromDate(date)).toBe(1898);
  });

  test("extracts integer year from chinese_lunisolar date", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "date",
      calendar: "chinese_lunisolar",
      qualifier: "exact",
      precision: "year",
      parts: { year: 1924 },
    };
    expect(extractYearFromDate(date)).toBe(1924);
  });

  test("extracts start year from range date (fixes PATCH vs /events divergence)", () => {
    const date: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "range",
      start: {
        calendar: "gregorian",
        precision: "year",
        parts: { year: 1900 },
      },
      end: {
        calendar: "gregorian",
        precision: "year",
        parts: { year: 1905 },
      },
    };
    expect(extractYearFromDate(date)).toBe(1900);
  });

  test("returns null for phrase, regnal, sexagenary, nullish, and non-integer years", () => {
    const phrase: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "phrase",
      originalText: "清光绪年间",
    };
    const regnal: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "date",
      calendar: "regnal",
      qualifier: "exact",
      precision: "year",
      parts: { eraName: "光绪", yearInEra: 24 },
    };
    const sexagenary: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "date",
      calendar: "sexagenary",
      qualifier: "exact",
      precision: "year",
      parts: { cycleYear: "戊戌", cycleIndex: 34, basis: "lunar_new_year" },
    };
    const nonInt = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "year",
      parts: { year: 1900.5 },
    } as unknown as GenealogyDateInput;

    expect(extractYearFromDate(phrase)).toBeNull();
    expect(extractYearFromDate(regnal)).toBeNull();
    expect(extractYearFromDate(sexagenary)).toBeNull();
    expect(extractYearFromDate(nonInt)).toBeNull();
    expect(extractYearFromDate(null)).toBeNull();
    expect(extractYearFromDate(undefined)).toBeNull();
  });

  test("prefers normalized.start Gregorian year for regnal and lunisolar year-boundary dates, and parses 4-digit phrase years", () => {
    const regnalNormalized = {
      schemaVersion: 1,
      kind: "date",
      calendar: "regnal",
      qualifier: "exact",
      precision: "year",
      parts: { eraName: "光绪", yearInEra: 24 },
      normalized: { start: "1898-01-01", end: "1898-12-31" },
    } as unknown as GenealogyDateInput;
    const lunarCrossYear = {
      schemaVersion: 1,
      kind: "date",
      calendar: "chinese_lunisolar",
      qualifier: "exact",
      precision: "day",
      parts: { year: 1990, month: 12, day: 15 },
      normalized: { start: "1991-01-30", end: "1991-01-30" },
    } as unknown as GenealogyDateInput;
    const phraseWithYear: GenealogyDateInput = {
      schemaVersion: 1,
      kind: "phrase",
      originalText: "约1890年前后",
    };

    expect(extractYearFromDate(regnalNormalized)).toBe(1898);
    expect(extractYearFromDate(lunarCrossYear)).toBe(1991);
    expect(extractYearFromDate(phraseWithYear)).toBe(1890);
  });
});

describe("resolveUpdateLifeYears", () => {
  test("explicit birthYear/deathYear take precedence over structuredDate", () => {
    const result = resolveUpdateLifeYears({
      birthYear: 1911,
      birthInfo: {
        structuredDate: {
          schemaVersion: 1,
          kind: "date",
          calendar: "gregorian",
          qualifier: "exact",
          precision: "year",
          parts: { year: 1910 },
        },
      },
      deathYear: null,
      deathInfo: {
        structuredDate: {
          schemaVersion: 1,
          kind: "date",
          calendar: "gregorian",
          qualifier: "exact",
          precision: "year",
          parts: { year: 1980 },
        },
      },
    });
    expect(result).toEqual({ birthYear: 1911, deathYear: null });
  });

  test("derives years from range and date when explicit years are omitted", () => {
    const result = resolveUpdateLifeYears({
      birthInfo: {
        structuredDate: {
          schemaVersion: 1,
          kind: "range",
          start: {
            calendar: "gregorian",
            precision: "year",
            parts: { year: 1880 },
          },
          end: {
            calendar: "gregorian",
            precision: "year",
            parts: { year: 1885 },
          },
        },
      },
      deathInfo: null,
    });
    expect(result).toEqual({ birthYear: 1880, deathYear: null });
  });

  test("leaves years undefined when neither explicit year nor info is provided", () => {
    expect(resolveUpdateLifeYears({})).toEqual({
      birthYear: undefined,
      deathYear: undefined,
    });
  });
});

describe("person write invariants", () => {
  test("assertLivingDeathConsistency rejects living person with deathInfo", () => {
    expect(() =>
      assertLivingDeathConsistency(true, { cause: "寿终" }),
    ).toThrowError(AppError);
    expect(() =>
      assertLivingDeathConsistency(false, { cause: "寿终" }),
    ).not.toThrow();
    expect(() => assertLivingDeathConsistency(true, null)).not.toThrow();
  });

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
      siblingOrder: null,
      biography: null,
      notes: null,
      avatarKey: null,
      version: 2,
      createdAt: "2026-01-01T00:00:00.000000Z",
      updatedAt: "2026-01-01T00:00:00.000000Z",
      ...overrides,
    };
  }

  function createMockDb(config: {
    selectQueue: unknown[][];
    updateReturn: unknown[];
  }) {
    let selectCalls = 0;
    const db = {
      select: () => {
        const result = config.selectQueue[selectCalls++] ?? [];
        const chain = {
          from: () => chain,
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
        set: () => ({
          where: () => ({
            returning: () => Promise.resolve(config.updateReturn),
          }),
        }),
      }),
    };
    return {
      db: db as unknown as TxDatabase,
      getSelectCalls: () => selectCalls,
    };
  }

  test("hydrate: false skips hydratePersonsDetails queries (avoids double hydration in aggregate)", async () => {
    // 2 selects for getPersonLivingState (person + death event), 0 selects for hydration
    const mock = createMockDb({
      selectQueue: [[{ isLiving: true }], []],
      updateReturn: [makeBaseRow()],
    });
    const tx: ProjectTx = {
      db: mock.db,
      organizationId: "org-1",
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
    expect(mock.getSelectCalls()).toBe(2);
  });

  test("hydrate: true (default) runs hydratePersonsDetails once", async () => {
    // 2 selects for getPersonLivingState + 3 selects inside hydratePersonsDetails (names, personal events, couple relations)
    const mock = createMockDb({
      selectQueue: [[{ isLiving: true }], [], [], [], []],
      updateReturn: [makeBaseRow()],
    });
    const tx: ProjectTx = {
      db: mock.db,
      organizationId: "org-1",
      projectId: "proj-1",
    };

    const result = await casUpdatePersonCore(tx, "p-1", 1, {
      notes: "updated",
    });

    expect(result.version).toBe(2);
    expect(result.names).toEqual([]);
    expect(result.events).toEqual([]);
    expect(mock.getSelectCalls()).toBe(5);
  });

  test("throws 409 versionConflict when person exists but version mismatches", async () => {
    // 2 selects for getPersonLivingState + 1 select for personExistsInProject -> exists
    const mock = createMockDb({
      selectQueue: [[{ isLiving: true }], [], [{ id: "p-1" }]],
      updateReturn: [],
    });
    const tx: ProjectTx = {
      db: mock.db,
      organizationId: "org-1",
      projectId: "proj-1",
    };

    await expect(
      casUpdatePersonCore(tx, "p-1", 99, { notes: "stale" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test("birthInfo updates an existing birth event in place, preserving its id", async () => {
    // Regression for aggregate requests that carry BOTH person.birthInfo and
    // events.update for the same birth event. The old delete+insert path
    // replaced the event with a new id, so the follow-up events.update hit
    // getPersonEventById(oldId) -> notFound() -> "不存在或无权".
    const existingEventId = "ev-birth-1";
    const calls = {
      personEventDelete: 0,
      personEventInsert: 0,
      personEventUpdate: 0,
    };
    const selectQueue = [
      [{ isLiving: true }], // getPersonLivingState: person
      [], // getPersonLivingState: death event
      [{ id: existingEventId }], // locate existing birth event for in-place update
    ];
    const db = {
      select: () => {
        const chain = {
          from: () => chain,
          where: () => chain,
          orderBy: () => chain,
          limit: () => Promise.resolve(selectQueue.shift() ?? []),
          then: (
            onFulfilled: (v: unknown) => unknown,
            onRejected?: (e: unknown) => unknown,
          ) =>
            Promise.resolve(selectQueue.shift() ?? []).then(
              onFulfilled,
              onRejected,
            ),
        };
        return chain;
      },
      update: (table: unknown) => ({
        set: () => ({
          where: () => {
            if (table === personEvent) {
              calls.personEventUpdate += 1;
              return Promise.resolve([]);
            }
            return { returning: () => Promise.resolve([makeBaseRow()]) };
          },
        }),
      }),
      delete: (table: unknown) => ({
        where: () => {
          if (table === personEvent) calls.personEventDelete += 1;
          return Promise.resolve([]);
        },
      }),
      insert: (table: unknown) => ({
        values: () => {
          if (table === personEvent) calls.personEventInsert += 1;
          return Promise.resolve([]);
        },
      }),
    };
    const tx: ProjectTx = {
      db: db as unknown as TxDatabase,
      organizationId: "org-1",
      projectId: "proj-1",
    };

    await casUpdatePersonCore(tx, "p-1", 1, {
      birthInfo: {
        structuredDate: {
          schemaVersion: 1,
          kind: "date",
          calendar: "gregorian",
          qualifier: "exact",
          precision: "year",
          parts: { year: 1900 },
        },
      },
    }, { hydrate: false });

    // The existing row must be updated in place, not deleted and re-inserted.
    expect(calls.personEventUpdate).toBe(1);
    expect(calls.personEventDelete).toBe(0);
    expect(calls.personEventInsert).toBe(0);
  });
});
