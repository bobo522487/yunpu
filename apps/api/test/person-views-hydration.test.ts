import { mediaAsset, personAttribute, personName } from "@yunpu/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, test, vi } from "vitest";
import {
  NON_SENSITIVE_GRAPH_ATTRIBUTE_KINDS,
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
        // owner/editor 为隐私豁免角色，不触发账号隐私映射查询
        role: "owner",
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
      from: (table: unknown) => {
        const where = async () => {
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
        };
        return { where, innerJoin: () => ({ where }) };
      },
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

    // 1 次 media_asset 头像查询 + 1 次 viewer 账号隐私映射查询
    expect(select).toHaveBeenCalledTimes(2);
    expect(result[0]?.avatarKey).toBe(`${visibleAssetId}.png`);
    expect(result[0]?.avatarAssetId).toBe(visibleAssetId);
    expect(result[1]).toMatchObject({ avatarAssetId: null, avatarKey: null });
    expect(result[2]).toMatchObject({ avatarAssetId: null, avatarKey: null });
  });

  test("hydrates only non-sensitive attributes and filters editors_only items for viewer when includeAttributes=true", async () => {
    const base = makeBasePerson();
    const attrStub = [
      {
        id: "attr-edu",
        projectId: base.projectId,
        personId: base.id,
        kind: "education_level",
        label: null,
        valuePlain: "高中",
        visibility: "clan",
        origin: "asserted",
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "attr-private",
        projectId: base.projectId,
        personId: base.id,
        kind: "custom",
        label: "内部备注",
        valuePlain: "仅编委可见",
        visibility: "editors_only",
        origin: "asserted",
        validPeriod: null,
        metadata: null,
        sortOrder: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    expect(NON_SENSITIVE_GRAPH_ATTRIBUTE_KINDS).toEqual([
      "education_level",
      "occupation",
      "custom",
    ]);

    const whereCalls: Array<{ table: unknown; cond: unknown }> = [];
    const select = vi.fn(() => ({
      from: (table: unknown) => {
        const chain = {
          where: (cond: unknown) => {
            whereCalls.push({ table, cond });
            if (table === personAttribute) {
              return {
                orderBy: async () => attrStub,
              };
            }
            return Promise.resolve([]);
          },
          innerJoin: () => chain,
        };
        return chain;
      },
    }));

    const viewerResult = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId: base.projectId,
        role: "viewer",
      },
      [base],
      { includeNames: false, includeEvents: false, includeAttributes: true },
    );
    // 1 次属性查询 + 1 次 viewer 账号隐私映射查询
    expect(select).toHaveBeenCalledTimes(2);
    expect(viewerResult[0]?.attributes).toEqual([attrStub[0]]);

    const attrWhere = whereCalls.find((c) => c.table === personAttribute);
    expect(attrWhere).toBeDefined();
    const compiled = new PgDialect().sqlToQuery(attrWhere?.cond as SQL);
    expect(compiled.sql).toContain('"person_attribute"."kind" in');
    expect(compiled.params).toContain("education_level");
    expect(compiled.params).toContain("occupation");
    expect(compiled.params).toContain("custom");
    expect(compiled.params).not.toContain("phone");
    expect(compiled.params).not.toContain("wechat");
    expect(compiled.params).not.toContain("email");
    expect(compiled.params).not.toContain("address");

    // Fail-closed：未传 role 时也按 viewer 过滤 editors_only 属性
    const noRoleResult = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId: base.projectId,
      },
      [base],
      { includeNames: false, includeEvents: false, includeAttributes: true },
    );
    expect(noRoleResult[0]?.attributes).toEqual([attrStub[0]]);

    const editorResult = await hydratePersonsDetails(
      {
        db: { select } as never,
        projectId: base.projectId,
        role: "editor",
      },
      [base],
      { includeNames: false, includeEvents: false, includeAttributes: true },
    );
    expect(editorResult[0]?.attributes).toEqual(attrStub);
  });
});
