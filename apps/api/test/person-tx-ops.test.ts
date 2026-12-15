import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { person, personAttribute, personName, personRelation } from "@yunpu/db";
import { describe, expect, it } from "vitest";
import type { TxDatabase } from "../src/db/with-tenant-transaction";
import { AppError } from "../src/lib/errors";
import {
  ensureParentRelationInTx,
  ensureSpouseRelationInTx,
  loadPersonDisplayNamesInTx,
  loadPersonNeighborIdsInTx,
  mergePersonProfileInTx,
  type ProjectTx,
  personExistsInLineageInTx,
} from "../src/modules/person/service";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
const LINEAGE_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000002";
const PERSON_A = "11111111-2222-4333-8444-555555555551";
const PERSON_B = "11111111-2222-4333-8444-555555555552";

function createSelectProbeTx(
  resolver: (table: unknown, callIndex: number) => unknown[],
): { tx: ProjectTx; selectTables: unknown[] } {
  const selectTables: unknown[] = [];
  const fakeDb = {
    select: () => ({
      from: (table: unknown) => {
        const idx = selectTables.length;
        selectTables.push(table);
        const rows = resolver(table, idx);
        const chain = {
          orderBy: () => ({
            limit: async () => rows,
          }),
          limit: async () => rows,
          // biome-ignore lint/suspicious/noThenProperty: Drizzle query builder is a thenable
          then: (onFulfilled: (v: unknown) => unknown) =>
            Promise.resolve(rows).then(onFulfilled),
        };
        return {
          where: () => chain,
        };
      },
    }),
  } as unknown as TxDatabase;

  return {
    tx: { db: fakeDb, projectId: PROJECT_ID, userId: USER_ID, role: "editor" },
    selectTables,
  };
}

describe("person tx-level interface — idempotency, ADR-0086 & boundary guard", () => {
  it("ensureParentRelationInTx skips self-edges and already-existing edges without writing", async () => {
    const { tx: selfTx, selectTables: selfSelects } = createSelectProbeTx(
      () => [],
    );
    expect(
      await ensureParentRelationInTx(
        selfTx,
        PERSON_A,
        PERSON_A,
        "biological_parent",
        true,
      ),
    ).toBe(false);
    expect(selfSelects).toHaveLength(0);

    const { tx: dupTx, selectTables: dupSelects } = createSelectProbeTx(
      (table) => (table === personRelation ? [{ id: "rel-existing" }] : []),
    );
    expect(
      await ensureParentRelationInTx(
        dupTx,
        PERSON_A,
        PERSON_B,
        "biological_parent",
        true,
      ),
    ).toBe(false);
    expect(dupSelects).toEqual([personRelation]);
  });

  it("ensureSpouseRelationInTx skips self-edges and existing normalized symmetric pairs", async () => {
    const { tx: selfTx, selectTables: selfSelects } = createSelectProbeTx(
      () => [],
    );
    expect(await ensureSpouseRelationInTx(selfTx, PERSON_A, PERSON_A)).toBe(
      false,
    );
    expect(selfSelects).toHaveLength(0);

    const { tx: dupTx, selectTables: dupSelects } = createSelectProbeTx(
      (table) => (table === personRelation ? [{ id: "rel-spouse" }] : []),
    );
    // Reverse order (PERSON_B, PERSON_A) still hits normalized existing pair
    expect(await ensureSpouseRelationInTx(dupTx, PERSON_B, PERSON_A)).toBe(
      false,
    );
    expect(dupSelects).toEqual([personRelation]);
  });

  it("mergePersonProfileInTx throws NOT_FOUND when target person does not exist", async () => {
    const { tx } = createSelectProbeTx(() => []);
    await expect(
      mergePersonProfileInTx(tx, PERSON_A, { corePatch: {} }),
    ).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    } satisfies Partial<AppError>);
  });

  it("mergePersonProfileInTx skips id_card attributes per ADR-0086 without querying person_attribute", async () => {
    const { tx, selectTables } = createSelectProbeTx((table) =>
      table === person ? [{ version: 3 }] : [],
    );
    await mergePersonProfileInTx(tx, PERSON_A, {
      corePatch: {},
      attributes: [{ kind: "id_card", value: "110101199001011234" }],
    });
    expect(selectTables).toEqual([person]);
    expect(selectTables).not.toContain(personAttribute);
    expect(selectTables).not.toContain(personName);
  });

  it("loadPersonDisplayNamesInTx returns empty map for empty input and maps rows cleanly", async () => {
    const { tx: emptyTx, selectTables: emptySelects } = createSelectProbeTx(
      () => [],
    );
    const empty = await loadPersonDisplayNamesInTx(emptyTx, []);
    expect(empty.size).toBe(0);
    expect(emptySelects).toHaveLength(0);

    const { tx: filledTx, selectTables: filledSelects } = createSelectProbeTx(
      (table) =>
        table === person
          ? [
              { id: PERSON_A, displayName: "陈伯温" },
              { id: PERSON_B, displayName: "林婉清" },
            ]
          : [],
    );
    const map = await loadPersonDisplayNamesInTx(filledTx, [
      PERSON_A,
      PERSON_B,
      PERSON_A,
    ]);
    expect(map.get(PERSON_A)).toBe("陈伯温");
    expect(map.get(PERSON_B)).toBe("林婉清");
    expect(filledSelects).toEqual([person]);
  });

  it("loadPersonNeighborIdsInTx and personExistsInLineageInTx delegate cleanly via person module", async () => {
    const { tx } = createSelectProbeTx((table) => {
      if (table === personRelation) {
        return [{ fromPersonId: PERSON_A, toPersonId: PERSON_B }];
      }
      if (table === person) {
        return [{ id: PERSON_A }];
      }
      return [];
    });

    const neighbors = await loadPersonNeighborIdsInTx(tx, PERSON_A);
    expect(neighbors.has(PERSON_A)).toBe(true);
    expect(neighbors.has(PERSON_B)).toBe(true);
    expect((await loadPersonNeighborIdsInTx(tx, null)).size).toBe(0);
    expect(await personExistsInLineageInTx(tx, LINEAGE_ID, PERSON_A)).toBe(
      true,
    );
  });

  it("enforces module seam: census/review-service.ts has zero person* DB table or internal person/* imports", () => {
    const reviewServicePath = resolve(
      __dirname,
      "../src/modules/census/review-service.ts",
    );
    const source = readFileSync(reviewServicePath, "utf8");

    // Must not import person* tables from @yunpu/db
    const dbImportMatch = source.match(
      /import\s*\{([^}]+)\}\s*from\s*["']@yunpu\/db["']/,
    );
    expect(dbImportMatch).toBeTruthy();
    const dbSymbols = (dbImportMatch?.[1] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const forbiddenTable of [
      "person",
      "personName",
      "personAttribute",
      "personRelation",
      "personEvent",
    ]) {
      expect(dbSymbols).not.toContain(forbiddenTable);
    }

    // Must only cross into person module through ../person/service
    expect(source).not.toContain("../person/mutations");
    expect(source).not.toContain("../person/attributes");
    expect(source).not.toContain("../person/reads");
    expect(source).not.toContain("../person/person-views");
    expect(source).toContain("../person/service");
  });
});
