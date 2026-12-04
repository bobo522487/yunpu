import { Client } from "pg";
import { describe, expect, test } from "vitest";
import {
  createProject,
  listProjects,
  request,
  signUp,
  uniqueEmail,
} from "./fixtures";

describe("US4 tenant isolation", () => {
  test("a user sees only their own visible families", async () => {
    const userA = await signUp(uniqueEmail("tenant-a"));
    const userB = await signUp(uniqueEmail("tenant-b"));
    const createdA = await createProject(userA.cookie, "A家族");
    const createdB = await createProject(userB.cookie, "B家族");
    const familyA = (createdA.data?.project as { id: string }).id;
    const familyB = (createdB.data?.project as { id: string }).id;

    const listed = await listProjects(userA.cookie);
    const ids = (listed.data?.items as { id: string }[]).map((item) => item.id);
    expect(ids).toContain(familyA);
    expect(ids).not.toContain(familyB);

    const foreign = await request(`/api/v1/projects/${familyB}`, {
      headers: { cookie: userA.cookie },
    });
    expect(foreign.status).toBe(404);
    const foreignJson = (await foreign.json()) as { code: string };
    expect(foreignJson.code).toBe("NOT_FOUND");
  });

  test("RLS filters cross-tenant rows when the app omits project_id", async () => {
    const userA = await signUp(uniqueEmail("rls-a"));
    await signUp(uniqueEmail("rls-b"));
    const userId = (userA.json.data?.user as { id: string }).id;
    const listed = await listProjects(userA.cookie);
    const ownIds = (listed.data?.items as { id: string }[])
      .map((item) => item.id)
      .sort();

    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE genealogy_app");
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);
      const result = await client.query<{ id: string }>(
        "SELECT id FROM project ORDER BY id",
      );
      expect(result.rows.map((row) => row.id).sort()).toEqual(ownIds);
      await client.query("COMMIT");
    } finally {
      await client.end();
    }
  });

  test("an empty auth context sees no rows", async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE genealogy_app");
      const result = await client.query("SELECT id FROM project");
      expect(result.rowCount).toBe(0);
      await client.query("COMMIT");
    } finally {
      await client.end();
    }
  });
});
