import { describe, expect, test } from "vitest";
import {
  call,
  createPerson,
  createRelation,
  seedOwnerProject,
} from "./fixtures/helpers";

describe("person_relation isPrimary & deterministic lineage_projection (P1-T2)", () => {
  test("projects child under father deterministically regardless of parent UUID order", async () => {
    const { cookie, projectId } = await seedOwnerProject("proj-det");

    const grandpa = await createPerson(cookie, projectId, {
      displayName: "陈祖",
      sex: "male",
    });
    const grandpaId = (grandpa.data?.person as { id: string }).id;

    // Create mother before father so mother's uuidv7 is lexicographically smaller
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

    const childRes = await call(
      `/api/v1/projects/${projectId}/persons/${childId}`,
      cookie,
    );
    expect(childRes.status).toBe(200);
    const proj = childRes.data?.projection as {
      primaryPath: string;
      generation: number;
    };
    // grandpa (gen 0) -> father (gen 1) -> child (gen 2)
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
    expect(bioRel.status).toBe(201);
    expect((bioRel.data?.relation as { isPrimary: boolean }).isPrimary).toBe(
      true,
    );

    const heirRel = await createRelation(cookie, projectId, {
      fromPersonId: ritualFatherId,
      toPersonId: childId,
      kind: "ritual_heir",
    });
    expect(heirRel.status).toBe(201);
    const heirRelId = (heirRel.data?.relation as { id: string }).id;

    // Switch primary parent to ritual_heir -> generation shifts from 1 to 2
    const switched = await call(
      `/api/v1/projects/${projectId}/relations/${heirRelId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ isPrimary: true }),
      },
    );
    expect(switched.status).toBe(200);
    expect((switched.data?.relation as { isPrimary: boolean }).isPrimary).toBe(
      true,
    );

    const childRes = await call(
      `/api/v1/projects/${projectId}/persons/${childId}`,
      cookie,
    );
    expect(childRes.status).toBe(200);
    const proj = childRes.data?.projection as {
      primaryPath: string;
      generation: number;
    };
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
  });
});
