import { describe, expect, test } from "vitest";
import { withAdminDb } from "../auth/fixtures";
import {
  createPerson,
  createRelation,
  seedOwnerProject,
  updatePersonAggregate,
} from "./fixtures/helpers";

async function readProjection(
  projectId: string,
  personId: string,
): Promise<{ primaryPath: string; generation: number } | undefined> {
  return withAdminDb(async (client) => {
    const result = await client.query<{
      primaryPath: string;
      generation: number;
    }>(
      `SELECT primary_path::text AS "primaryPath", generation
         FROM lineage_projection
        WHERE project_id = $1 AND person_id = $2`,
      [projectId, personId],
    );
    return result.rows[0];
  });
}

describe("person_relation isPrimary & deterministic lineage_projection (P1-T2)", () => {
  test("projects child under father deterministically regardless of parent UUID order", async () => {
    const { cookie, projectId } = await seedOwnerProject("proj-det");

    const grandpa = await createPerson(cookie, projectId, {
      displayName: "陈祖",
      sex: "male",
    });
    const grandpaId = (grandpa.data?.person as { id: string }).id;

    // 先创建母亲使母亲 uuidv7 字典序小于父亲，用于验证选父不依赖 UUID
    const mother = await createPerson(cookie, projectId, {
      displayName: "张母",
      sex: "female",
    });
    const motherId = (mother.data?.person as { id: string }).id;

    const father = await createPerson(cookie, projectId, {
      displayName: "陈父",
      sex: "male",
    });
    const fatherId = (father.data?.person as { id: string }).id;

    const child = await createPerson(cookie, projectId, {
      displayName: "陈子",
      sex: "male",
    });
    const childId = (child.data?.person as { id: string }).id;

    expect(motherId < fatherId).toBe(true);

    await createRelation(cookie, projectId, {
      fromPersonId: grandpaId,
      toPersonId: fatherId,
      kind: "biological_parent",
    });
    await createRelation(cookie, projectId, {
      fromPersonId: motherId,
      toPersonId: childId,
      kind: "biological_parent",
    });
    await createRelation(cookie, projectId, {
      fromPersonId: fatherId,
      toPersonId: childId,
      kind: "biological_parent",
    });

    const proj = await readProjection(projectId, childId);
    expect(proj).toBeDefined();
    // 祖父（0 世）→ 父亲（1 世）→ 子女（2 世）
    expect(proj.generation).toBe(2);
    expect(proj.primaryPath).toContain(fatherId.replaceAll("-", ""));
    expect(proj.primaryPath).not.toContain(motherId.replaceAll("-", ""));
  });

  test("switches primary lineage atomically between biological_parent and ritual_heir via isPrimary", async () => {
    const { cookie, projectId } = await seedOwnerProject("proj-heir");

    const bioFather = await createPerson(cookie, projectId, {
      displayName: "陈生父",
      sex: "male",
    });
    const bioFatherId = (bioFather.data?.person as { id: string }).id;

    const uncleRoot = await createPerson(cookie, projectId, {
      displayName: "陈伯祖",
      sex: "male",
    });
    const uncleRootId = (uncleRoot.data?.person as { id: string }).id;

    const ritualFather = await createPerson(cookie, projectId, {
      displayName: "陈嗣父",
      sex: "male",
    });
    const ritualFatherId = (ritualFather.data?.person as { id: string }).id;

    const child = await createPerson(cookie, projectId, {
      displayName: "陈继子",
      sex: "male",
    });
    const childId = (child.data?.person as { id: string }).id;

    await createRelation(cookie, projectId, {
      fromPersonId: uncleRootId,
      toPersonId: ritualFatherId,
      kind: "biological_parent",
    });

    const bioRel = await createRelation(cookie, projectId, {
      fromPersonId: bioFatherId,
      toPersonId: childId,
      kind: "biological_parent",
      isPrimary: true,
    });
    expect(bioRel.status).toBe(200);
    expect((bioRel.data?.relation as { isPrimary: boolean }).isPrimary).toBe(
      true,
    );

    const heirRel = await createRelation(cookie, projectId, {
      fromPersonId: ritualFatherId,
      toPersonId: childId,
      kind: "ritual_heir",
    });
    expect(heirRel.status).toBe(200);
    const heirRelId = (heirRel.data?.relation as { id: string }).id;
    const childVersion = (heirRel.data?.person as { version: number }).version;

    // 将主脉边切换至嗣父（ritual_heir），世代应由 1 切换为 2
    const switched = await updatePersonAggregate(cookie, projectId, childId, {
      version: childVersion,
      relations: { update: [{ id: heirRelId, isPrimary: true }] },
    });
    expect(switched.status).toBe(200);
    const switchedHeir = (
      switched.data?.relations as Array<{ id: string; isPrimary: boolean }>
    ).find((r) => r.id === heirRelId);
    expect(switchedHeir?.isPrimary).toBe(true);

    const proj = await readProjection(projectId, childId);
    expect(proj).toBeDefined();
    expect(proj.generation).toBe(2);
    expect(proj.primaryPath).toContain(ritualFatherId.replaceAll("-", ""));
  });

  test("rejects isPrimary=true on non-lineage-parent relation kinds with 400 error envelope", async () => {
    const { cookie, projectId } = await seedOwnerProject("proj-bad-primary");

    const p1 = await createPerson(cookie, projectId, { displayName: "甲" });
    const p2 = await createPerson(cookie, projectId, { displayName: "乙" });
    const p1Id = (p1.data?.person as { id: string }).id;
    const p2Id = (p2.data?.person as { id: string }).id;

    const bad = await createRelation(cookie, projectId, {
      fromPersonId: p1Id,
      toPersonId: p2Id,
      kind: "spouse",
      isPrimary: true,
    });
    expect(bad.status).toBe(400);
    expect(bad.json.ok).toBe(false);
    expect(typeof bad.json.code).toBe("string");
    expect(typeof bad.json.message).toBe("string");
    expect(bad.json.details).toHaveProperty("isPrimary");
  });
});
