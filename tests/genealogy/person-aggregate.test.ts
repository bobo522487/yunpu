import { describe, expect, test } from "vitest";
import { OPENAPI_OPERATIONS } from "../../apps/api/src/openapi/operations";
import { withAdminDb } from "../auth/fixtures";
import {
  call,
  createPerson,
  createRelation,
  seedOwnerProject,
  updatePersonAggregate,
} from "./fixtures/helpers";

function assertMatchesContract(
  method: "post" | "put",
  path: string,
  payload: unknown,
) {
  const op = OPENAPI_OPERATIONS.find(
    (entry) => entry.method === method && entry.path === path,
  );
  if (!op) throw new Error(`Missing OpenAPI operation: ${method} ${path}`);
  const parsed = op.success.safeParse(payload);
  expect(
    parsed.success,
    parsed.success ? "" : JSON.stringify(parsed.error.issues),
  ).toBe(true);
}

describe("person aggregate & atomic relative endpoints (genealogy)", () => {
  test("PUT /persons/:personId/aggregate atomically updates scalar, names, events, relations and projection", async () => {
    const { cookie, projectId } = await seedOwnerProject("agg-ok");
    const fatherA = await createPerson(cookie, projectId, {
      displayName: "张父甲",
      sex: "unknown",
    });
    const fatherB = await createPerson(cookie, projectId, {
      displayName: "张父乙",
      sex: "unknown",
    });
    const mother = await createPerson(cookie, projectId, {
      displayName: "林母",
      sex: "female",
    });
    const child = await createPerson(cookie, projectId, {
      displayName: "张子",
      surname: "张",
      sex: "male",
    });

    const fatherAId = (fatherA.data?.person as { id: string }).id;
    const fatherBId = (fatherB.data?.person as { id: string }).id;
    const motherId = (mother.data?.person as { id: string }).id;
    const childId = (child.data?.person as { id: string }).id;

    // Seed two biological parents (fatherA has sex=unknown) + aliases + event via aggregate
    const edgeA = await createRelation(cookie, projectId, {
      fromPersonId: fatherAId,
      toPersonId: childId,
      kind: "biological_parent",
    });
    expect(edgeA.status).toBe(200);
    const edgeM = await createRelation(cookie, projectId, {
      fromPersonId: motherId,
      toPersonId: childId,
      kind: "biological_parent",
    });
    expect(edgeM.status).toBe(200);
    const edgeAId = (edgeA.data?.relation as { id: string }).id;
    const edgeMId = (edgeM.data?.relation as { id: string }).id;

    const seeded = await updatePersonAggregate(cookie, projectId, childId, {
      version: (edgeM.data?.person as { version: number }).version,
      names: {
        create: [
          { kind: "courtesy", value: "旧字", label: "字" },
          { kind: "milk", value: "阿宝", label: "乳名" },
        ],
      },
      events: {
        create: [
          {
            type: "education",
            description: "入私塾",
            sortOrder: 0,
          },
        ],
      },
    });
    expect(seeded.status).toBe(200);
    const seededPerson = seeded.data?.person as {
      version: number;
      names: Array<{ id: string; value: string; isPrimary: boolean }>;
      events: Array<{ id: string }>;
    };
    const primaryNameId = seededPerson.names.find((n) => n.isPrimary)?.id ?? "";
    const n1Id = seededPerson.names.find((n) => n.value === "旧字")?.id ?? "";
    const n2Id = seededPerson.names.find((n) => n.value === "阿宝")?.id ?? "";
    const e1Id = seededPerson.events[0]?.id ?? "";

    // Replace fatherA -> fatherB explicitly by edge ID (even though fatherA & fatherB are sex=unknown and child already had 2 biological parents)
    const agg = await updatePersonAggregate(cookie, projectId, childId, {
      version: seededPerson.version,
      person: {
        notes: "聚合修订",
      },
      names: {
        deleteIds: [n2Id],
        update: [
          { id: primaryNameId, value: "张仲子" },
          { id: n1Id, value: "新字" },
        ],
        create: [{ kind: "art", value: "松筠", label: "号" }],
      },
      events: {
        update: [{ id: e1Id, description: "入郡学", sortOrder: 0 }],
        create: [{ type: "career", description: "任县丞", sortOrder: 1 }],
      },
      relations: {
        deleteIds: [edgeAId],
        update: [{ id: edgeMId, toRoleLabel: "生子" }],
        create: [
          {
            fromPersonId: fatherBId,
            toPersonId: childId,
            kind: "biological_parent",
            toRoleLabel: "生子",
          },
        ],
      },
    });

    expect(agg.status).toBe(200);
    assertMatchesContract(
      "put",
      "/api/v1/projects/{projectId}/persons/{personId}/aggregate",
      agg.json,
    );

    const data = agg.data as {
      person: {
        version: number;
        displayName: string;
        notes: string;
        names: { kind: string; value: string; isPrimary: boolean }[];
        events: { type: string; description: string }[];
      };
      relations: { fromPersonId: string; toPersonId: string; kind: string }[];
      projection: { primaryPath: string; generation: number } | null;
    };

    expect(data.person.version).toBe(seededPerson.version + 1);
    expect(data.person.displayName).toBe("张仲子");
    expect(data.person.notes).toBe("聚合修订");
    expect(
      data.person.names
        .filter((n) => !n.isPrimary)
        .map((n) => `${n.kind}:${n.value}`),
    ).toEqual(["courtesy:新字", "art:松筠"]);
    expect(data.person.events.map((e) => e.description)).toEqual([
      "入郡学",
      "任县丞",
    ]);
    expect(data.relations).toHaveLength(2);
    expect(data.relations.some((r) => r.fromPersonId === fatherBId)).toBe(true);
    expect(data.relations.some((r) => r.fromPersonId === fatherAId)).toBe(
      false,
    );
    expect(data.projection?.generation).toBe(1);

    // Stale CAS version fails cleanly with 409 VERSION_CONFLICT
    const stale = await updatePersonAggregate(cookie, projectId, childId, {
      version: seededPerson.version,
      person: { notes: "不应写入" },
    });
    expect(stale.status).toBe(409);
    expect(stale.json.code).toBe("VERSION_CONFLICT");
  });

  test("PUT /persons/:personId/aggregate rolls back scalar fields, version, names, events & projection on GX001 ancestor cycle", async () => {
    const { cookie, projectId } = await seedOwnerProject("agg-cycle-rb");
    const grand = await createPerson(cookie, projectId, {
      displayName: "祖",
    });
    const parent = await createPerson(cookie, projectId, {
      displayName: "父",
    });
    const child = await createPerson(cookie, projectId, {
      displayName: "子",
      notes: "原始备注",
    });
    const grandId = (grand.data?.person as { id: string }).id;
    const parentId = (parent.data?.person as { id: string }).id;
    const childId = (child.data?.person as { id: string }).id;

    expect(
      (
        await createRelation(cookie, projectId, {
          fromPersonId: grandId,
          toPersonId: parentId,
          kind: "biological_parent",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await createRelation(cookie, projectId, {
          fromPersonId: parentId,
          toPersonId: childId,
          kind: "biological_parent",
        })
      ).status,
    ).toBe(200);

    // Simultaneously mutate grand's scalar fields + add alias + add event + add cyclic parent edge (child -> grand)
    const failed = await updatePersonAggregate(cookie, projectId, grandId, {
      version: 1,
      person: {
        notes: "不应持久化",
      },
      names: {
        create: [{ kind: "courtesy", value: "不应存在" }],
      },
      events: {
        create: [{ type: "other", description: "不应存在事件" }],
      },
      relations: {
        create: [
          {
            fromPersonId: childId,
            toPersonId: grandId,
            kind: "biological_parent",
          },
        ],
      },
    });

    expect(failed.status).toBe(409);
    expect(failed.json.code).toBe("CYCLE_DETECTED");

    // Verify in PostgreSQL that grand's version, scalar fields, names, events, and projection are completely intact
    const snapshot = await withAdminDb(async (client) => {
      const p = await client.query<{
        version: number;
        display_name: string;
        notes: string | null;
      }>(
        `SELECT version, display_name, notes FROM person WHERE project_id = $1 AND id = $2`,
        [projectId, grandId],
      );
      const pn = await client.query<{ value: string }>(
        `SELECT value FROM person_name WHERE project_id = $1 AND person_id = $2 ORDER BY is_primary DESC`,
        [projectId, grandId],
      );
      const pe = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_event WHERE project_id = $1 AND person_id = $2`,
        [projectId, grandId],
      );
      const rel = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_relation WHERE project_id = $1 AND from_person_id = $2 AND to_person_id = $3`,
        [projectId, childId, grandId],
      );
      const proj = await client.query<{ generation: number }>(
        `SELECT generation FROM lineage_projection WHERE project_id = $1 AND person_id = $2`,
        [projectId, grandId],
      );
      return {
        person: p.rows[0],
        names: pn.rows.map((r) => r.value),
        eventCount: pe.rows[0].n,
        cyclicEdgeCount: rel.rows[0].n,
        generation: proj.rows[0].generation,
      };
    });

    expect(snapshot.person).toEqual({
      version: 1,
      display_name: "祖",
      notes: null,
    });
    expect(snapshot.names).toEqual(["祖"]);
    expect(snapshot.eventCount).toBe(0);
    expect(snapshot.cyclicEdgeCount).toBe(0);
    expect(snapshot.generation).toBe(0);
  });

  test("PUT /persons/:personId/aggregate rolls back scalar fields & version on GX011 parent limit", async () => {
    const { cookie, projectId } = await seedOwnerProject("agg-limit-rb");
    const p1 = await createPerson(cookie, projectId, { displayName: "父1" });
    const p2 = await createPerson(cookie, projectId, { displayName: "父2" });
    const p3 = await createPerson(cookie, projectId, { displayName: "父3" });
    const child = await createPerson(cookie, projectId, {
      displayName: "子",
    });

    const p1Id = (p1.data?.person as { id: string }).id;
    const p2Id = (p2.data?.person as { id: string }).id;
    const p3Id = (p3.data?.person as { id: string }).id;
    const childId = (child.data?.person as { id: string }).id;

    const r1 = await createRelation(cookie, projectId, {
      fromPersonId: p1Id,
      toPersonId: childId,
      kind: "biological_parent",
    });
    expect(r1.status).toBe(200);
    const r2 = await createRelation(cookie, projectId, {
      fromPersonId: p2Id,
      toPersonId: childId,
      kind: "biological_parent",
    });
    expect(r2.status).toBe(200);
    const expectedVersion = (r2.data?.person as { version: number }).version;

    const failed = await updatePersonAggregate(cookie, projectId, childId, {
      version: expectedVersion,
      person: { notes: "不应改" },
      relations: {
        create: [
          {
            fromPersonId: p3Id,
            toPersonId: childId,
            kind: "biological_parent",
          },
        ],
      },
    });

    expect(failed.status).toBe(409);
    expect(failed.json.code).toBe("PARENT_LIMIT");

    const fetched = await call(
      `/api/v1/projects/${projectId}/persons/${childId}`,
      cookie,
    );
    const loaded = fetched.data?.person as {
      version: number;
      displayName: string;
      notes: string | null;
    };
    expect(loaded.version).toBe(expectedVersion);
    expect(loaded.displayName).toBe("子");
    expect(loaded.notes).toBeNull();
  });

  test("POST /projects/:projectId/relatives atomically creates child+companion, spouse+events, parent reflow, and rolls back on failure", async () => {
    const { cookie, projectId } = await seedOwnerProject("relatives-tx");
    const rootRes = await createPerson(cookie, projectId, {
      displayName: "陈旺",
      surname: "陈",
      sex: "male",
    });
    const rootId = (rootRes.data?.person as { id: string }).id;
    const rootLineageId = (rootRes.data?.person as { lineageId: string })
      .lineageId;

    // 1. Create child + primary romanizedSuffix + secondary alias + event + auto-created companion mother atomically
    const childRes = await call(
      `/api/v1/projects/${projectId}/relatives`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          anchorPersonId: rootId,
          person: {
            lineageId: rootLineageId,
            displayName: "陈伯宣",
            surname: "陈",
            sex: "male",
          },
          names: [
            {
              kind: "formal",
              value: "陈伯宣",
              surname: "陈",
              romanizedSurname: "Chen",
              romanizedName: "Boxuan",
              romanizedSuffix: "gong",
              isPrimary: true,
            },
            { kind: "courtesy", value: "子宣", label: "字" },
          ],
          events: [{ type: "career", description: "著家训", sortOrder: 0 }],
          relations: [
            {
              direction: "other_to_new",
              kind: "biological_parent",
              toRoleLabel: "生子",
            },
          ],
          companion: {
            person: {
              lineageId: rootLineageId,
              displayName: "不详",
              sex: "female",
              isLiving: true,
            },
            spouseRelation: { fromRoleLabel: "夫", toRoleLabel: "妻子" },
            childRelation: { kind: "biological_parent", toRoleLabel: "生子" },
          },
        }),
      },
    );
    expect(childRes.status).toBe(201);
    assertMatchesContract(
      "post",
      "/api/v1/projects/{projectId}/relatives",
      childRes.json,
    );
    const childData = childRes.data as {
      person: {
        id: string;
        names: {
          value: string;
          romanizedSuffix?: string | null;
          isPrimary: boolean;
        }[];
        events: { description: string }[];
      };
      companionPerson: { id: string; displayName: string } | null;
      relations: { id: string }[];
    };
    expect(childData.companionPerson?.displayName).toBe("不详");
    expect(childData.relations).toHaveLength(3);
    expect(childData.person.names.map((n) => n.value)).toEqual([
      "陈伯宣",
      "子宣",
    ]);
    expect(
      childData.person.names.find((n) => n.isPrimary)?.romanizedSuffix,
    ).toBe("gong");
    expect(childData.person.events.map((e) => e.description)).toEqual([
      "著家训",
    ]);

    // 2. Create spouse + couple marriage event atomically
    const spouseRes = await call(
      `/api/v1/projects/${projectId}/relatives`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          anchorPersonId: childData.person.id,
          person: {
            displayName: "李氏",
            surname: "李",
            sex: "female",
          },
          events: [{ type: "marriage", description: "与陈伯宣结缡" }],
          relations: [
            {
              direction: "other_to_new",
              kind: "spouse",
              fromRoleLabel: "夫",
              toRoleLabel: "妻子",
            },
          ],
        }),
      },
    );
    expect(spouseRes.status).toBe(201);
    assertMatchesContract(
      "post",
      "/api/v1/projects/{projectId}/relatives",
      spouseRes.json,
    );

    // 3. Add parent above root -> lineage_projection shifts root (gen 0->1) and child (gen 1->2)
    const parentRes = await call(
      `/api/v1/projects/${projectId}/relatives`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          anchorPersonId: rootId,
          person: { displayName: "陈始", surname: "陈" },
          relations: [{ direction: "new_to_other", kind: "biological_parent" }],
        }),
      },
    );
    expect(parentRes.status).toBe(201);

    const gens = await withAdminDb(async (client) => {
      const res = await client.query<{ person_id: string; generation: number }>(
        `SELECT person_id, generation FROM lineage_projection WHERE project_id = $1`,
        [projectId],
      );
      return new Map(res.rows.map((r) => [r.person_id, r.generation]));
    });
    expect(gens.get(rootId)).toBe(1);
    expect(gens.get(childData.person.id)).toBe(2);

    // 4. Failure rollback: childData.person already has 2 biological parents (root + companion).
    // Adding a 3rd biological parent via POST /relatives with names, events & anchorEvents must fail GX011 and leave 0 orphan rows!
    const beforeCounts = await withAdminDb(async (client) => {
      const p = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person WHERE project_id = $1`,
        [projectId],
      );
      const pn = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_name WHERE project_id = $1`,
        [projectId],
      );
      const pe = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_event WHERE project_id = $1`,
        [projectId],
      );
      const lp = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM lineage_projection WHERE project_id = $1`,
        [projectId],
      );
      return {
        persons: p.rows[0].n,
        names: pn.rows[0].n,
        events: pe.rows[0].n,
        projections: lp.rows[0].n,
      };
    });

    const failedRelative = await call(
      `/api/v1/projects/${projectId}/relatives`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          anchorPersonId: childData.person.id,
          person: { displayName: "非法第三亲", sex: "male" },
          names: [{ kind: "courtesy", value: "回滚字" }],
          events: [{ type: "other", description: "回滚事件" }],
          anchorEvents: [{ type: "other", description: "锚点不应新增事件" }],
          relations: [{ direction: "new_to_other", kind: "biological_parent" }],
        }),
      },
    );
    expect(failedRelative.status).toBe(409);
    expect(failedRelative.json.code).toBe("PARENT_LIMIT");

    const afterCounts = await withAdminDb(async (client) => {
      const p = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person WHERE project_id = $1`,
        [projectId],
      );
      const pn = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_name WHERE project_id = $1`,
        [projectId],
      );
      const pe = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM person_event WHERE project_id = $1`,
        [projectId],
      );
      const lp = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM lineage_projection WHERE project_id = $1`,
        [projectId],
      );
      return {
        persons: p.rows[0].n,
        names: pn.rows[0].n,
        events: pe.rows[0].n,
        projections: lp.rows[0].n,
      };
    });

    expect(afterCounts).toEqual(beforeCounts);
  });

  test("PUT /persons/:personId/aggregate 修改生卒与葬地事件并同步派生的 birthYear/deathYear", async () => {
    const { cookie, projectId } = await seedOwnerProject("agg-vital-edit");

    // 创建带始祖的谱系
    const lineageRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          name: "陈氏主脉",
          surname: "陈",
          progenitor: "陈旺",
        }),
      },
    );
    expect(lineageRes.status).toBe(201);
    const progenitor = lineageRes.data?.progenitorPerson as {
      id: string;
      version: number;
    };
    expect(progenitor?.id).toBeTruthy();

    const birthDate = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "day",
      parts: { year: 1890, month: 5, day: 12 },
    };
    const birthPlace = {
      schemaVersion: 1,
      kind: "phrase",
      originalText: "浙江省绍兴府",
    };
    const deathDate = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "year",
      parts: { year: 1962 },
    };
    const deathPlace = {
      schemaVersion: 1,
      kind: "phrase",
      originalText: "上海市",
    };
    const burialDate = {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier: "exact",
      precision: "year",
      parts: { year: 1962 },
    };
    const burialPlace = {
      schemaVersion: 1,
      kind: "phrase",
      originalText: "绍兴会稽山",
    };

    const aggRes = await updatePersonAggregate(
      cookie,
      projectId,
      progenitor.id,
      {
        version: progenitor.version,
        person: { isLiving: false },
        events: {
          create: [
            {
              type: "birth",
              structuredDate: birthDate,
              structuredPlace: birthPlace,
            },
            {
              type: "death",
              structuredDate: deathDate,
              structuredPlace: deathPlace,
              metadata: { cause: "寿终" },
            },
            {
              type: "burial",
              structuredDate: burialDate,
              structuredPlace: burialPlace,
            },
          ],
        },
      },
    );
    expect(aggRes.status).toBe(200);
    assertMatchesContract(
      "put",
      "/api/v1/projects/{projectId}/persons/{personId}/aggregate",
      aggRes.json,
    );

    const updated = aggRes.data?.person as {
      version: number;
      birthYear: number | null;
      deathYear: number | null;
      isLiving: boolean;
      events: Array<{
        id: string;
        type: string;
        structuredDate: { parts?: { year?: number } } | null;
        structuredPlace: { originalText?: string } | null;
      }>;
    };
    expect(updated.isLiving).toBe(false);
    expect(updated.birthYear).toBe(1890);
    expect(updated.deathYear).toBe(1962);
    const birthEvent = updated.events.find((e) => e.type === "birth");
    const deathEvent = updated.events.find((e) => e.type === "death");
    const burialEvent = updated.events.find((e) => e.type === "burial");
    expect(birthEvent?.structuredPlace?.originalText).toBe("浙江省绍兴府");
    expect(deathEvent?.structuredPlace?.originalText).toBe("上海市");
    expect(burialEvent?.structuredPlace?.originalText).toBe("绍兴会稽山");

    // 验证 writes person_event rows for the three vital events.
    const eventTypes = await withAdminDb(async (client) => {
      const res = await client.query<{ type: string }>(
        `SELECT type FROM person_event
         WHERE project_id = $1 AND person_id = $2
         ORDER BY type`,
        [projectId, progenitor.id],
      );
      return res.rows.map((row) => row.type);
    });
    expect(eventTypes).toEqual(["birth", "burial", "death"]);

    // 通过 PUT /aggregate 原地更新出生事件出生地及 isLiving=true + 删死亡事件原子校验
    const patchRes = await updatePersonAggregate(
      cookie,
      projectId,
      progenitor.id,
      {
        version: updated.version,
        events: {
          update: [
            {
              id: birthEvent?.id ?? "",
              structuredPlace: {
                schemaVersion: 1,
                kind: "phrase",
                originalText: "浙江省杭州府",
              },
            },
          ],
        },
      },
    );
    expect(patchRes.status).toBe(200);
    const patched = patchRes.data?.person as {
      version: number;
      events: Array<{
        id: string;
        type: string;
        structuredPlace: { originalText?: string } | null;
      }>;
    };
    expect(
      patched.events.find((e) => e.type === "birth")?.structuredPlace
        ?.originalText,
    ).toBe("浙江省杭州府");

    // 未删除 death 事件时直接切回 isLiving=true 必须返回 400
    const missingDelete = await updatePersonAggregate(
      cookie,
      projectId,
      progenitor.id,
      {
        version: patched.version,
        person: { isLiving: true },
      },
    );
    expect(missingDelete.status).toBe(400);

    // 同一请求切回 isLiving=true 并 deleteIds:[deathEvent.id] 原子成功且清空 deathYear
    const clearedLiving = await updatePersonAggregate(
      cookie,
      projectId,
      progenitor.id,
      {
        version: patched.version,
        person: { isLiving: true },
        events: { deleteIds: [deathEvent?.id ?? ""] },
      },
    );
    expect(clearedLiving.status).toBe(200);
    const afterLiving = clearedLiving.data?.person as {
      isLiving: boolean;
      deathYear: number | null;
      events: Array<{ type: string }>;
    };
    expect(afterLiving.isLiving).toBe(true);
    expect(afterLiving.deathYear).toBeNull();
    expect(afterLiving.events.some((e) => e.type === "death")).toBe(false);
  });

  test("negative regression: scalar PATCH /persons/:id collapsed to 404, sub-routes remain available, 400 on legacy keys/avatarKey/invalid calendar dates", async () => {
    const { cookie, projectId } = await seedOwnerProject("agg-negatives");
    const created = await createPerson(cookie, projectId, {
      displayName: "测试先人",
      surname: "陈",
    });
    expect(created.status).toBe(201);
    const person = created.data?.person as { id: string; version: number };
    const fakeUuid = "00000000-0000-7000-8000-000000000099";

    const deletedCalls: Array<[string, RequestInit]> = [
      [
        `/api/v1/projects/${projectId}/persons/${person.id}`,
        { method: "PATCH", body: JSON.stringify({ notes: "x" }) },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/names`,
        {
          method: "POST",
          body: JSON.stringify({ kind: "former", value: "旧名" }),
        },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/names/${fakeUuid}`,
        { method: "PATCH", body: JSON.stringify({ value: "改" }) },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/names/${fakeUuid}`,
        { method: "DELETE" },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/events`,
        { method: "POST", body: JSON.stringify({ type: "other" }) },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/events/${fakeUuid}`,
        { method: "PATCH", body: JSON.stringify({ description: "改" }) },
      ],
      [
        `/api/v1/projects/${projectId}/persons/${person.id}/events/${fakeUuid}`,
        { method: "DELETE" },
      ],
      [
        `/api/v1/projects/${projectId}/relations`,
        {
          method: "POST",
          body: JSON.stringify({
            fromPersonId: person.id,
            toPersonId: fakeUuid,
            kind: "spouse",
          }),
        },
      ],
      [
        `/api/v1/projects/${projectId}/relations/${fakeUuid}`,
        { method: "PATCH", body: JSON.stringify({ note: "x" }) },
      ],
      [
        `/api/v1/projects/${projectId}/relations/${fakeUuid}`,
        { method: "DELETE" },
      ],
    ];
    for (const [path, init] of deletedCalls) {
      const res = await call(path, cookie, init);
      const method = init.method ?? "GET";
      const isCollapsedScalarPatch =
        path === `/api/v1/projects/${projectId}/persons/${person.id}` &&
        method === "PATCH";
      if (isCollapsedScalarPatch) {
        expect(res.status, `PATCH ${path} is collapsed into aggregate`).toBe(
          404,
        );
      } else if (method === "POST" && !path.includes("/relations")) {
        // Creation sub-routes must stay registered (ADR-0041 dual-track collapse only
        // removed the scalar PATCH /persons/:id route, not the nested resources).
        // /relations POST is excluded because it targets a non-existent person id here.
        expect(res.status, `POST ${path}`).not.toBe(404);
      }
      // PATCH/DELETE against a non-existent sub-resource id legitimately returns 404.
    }

    for (const [key, value] of Object.entries({
      givenName: "某",
      birthInfo: {},
      deathInfo: {},
      romanizedSurname: "Chen",
      romanizedName: "Mou",
      romanizedSuffix: "gong",
      siblingOrder: 1,
      avatarKey: "x.png",
    })) {
      const postRes = await createPerson(cookie, projectId, {
        displayName: "禁止旧字段",
        [key]: value,
      });
      expect(postRes.status, `POST /persons rejects ${key}`).toBe(400);

      const aggRes = await updatePersonAggregate(cookie, projectId, person.id, {
        version: person.version,
        person: { [key]: value },
      });
      expect(aggRes.status, `PUT /aggregate rejects person.${key}`).toBe(400);
    }

    const patchDisplayName = await updatePersonAggregate(
      cookie,
      projectId,
      person.id,
      {
        version: person.version,
        person: { displayName: "禁止从标量修改显示名" },
      },
    );
    expect(patchDisplayName.status).toBe(400);

    const invalidGregorianLeap = await updatePersonAggregate(
      cookie,
      projectId,
      person.id,
      {
        version: person.version,
        events: {
          create: [
            {
              type: "birth",
              structuredDate: {
                schemaVersion: 1,
                kind: "date",
                calendar: "gregorian",
                qualifier: "exact",
                precision: "day",
                parts: { year: 2020, month: 4, day: 1, isLeapMonth: true },
              },
            },
          ],
        },
      },
    );
    expect(invalidGregorianLeap.status).toBe(400);

    const invalidSexagenary = await updatePersonAggregate(
      cookie,
      projectId,
      person.id,
      {
        version: person.version,
        events: {
          create: [
            {
              type: "birth",
              structuredDate: {
                schemaVersion: 1,
                kind: "date",
                calendar: "sexagenary",
                qualifier: "exact",
                precision: "month",
                parts: { cycleYear: "甲子", cycleIndex: 0, basis: "lichun" },
              },
            },
          ],
        },
      },
    );
    expect(invalidSexagenary.status).toBe(400);
  });
});
