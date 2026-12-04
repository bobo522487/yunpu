import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { describe, expect, test } from "vitest";
import { PG_OPTIONS } from "../../packages/db/src/client";

function adminClient(): Client {
  const url = process.env.MIGRATE_DATABASE_URL;
  if (!url) throw new Error("MIGRATE_DATABASE_URL is required");
  return new Client({ connectionString: url, options: PG_OPTIONS });
}

// ADR-0076 / 0048 moved organizations into the auth schema and dropped
// public.organization + public.organization_member.  Five SQL functions were
// left behind and made every project write fail with 42P01.  These tests pin
// both the structural invariant and the archived-org behaviour.
describe("0048 stale org function repair", () => {
  test("no app function still references the dropped public org tables", async () => {
    const client = adminClient();
    await client.connect();
    try {
      const result = await client.query<{ proname: string; def: string }>(
        `SELECT p.proname, pg_get_functiondef(p.oid) AS def
           FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'app'`,
      );
      const stale = result.rows
        .filter(
          (row) =>
            /public\.organization\b/i.test(row.def) ||
            /public\.organization_member\b/i.test(row.def),
        )
        .map((row) => row.proname)
        .sort();
      expect(stale).toEqual([]);
    } finally {
      await client.end();
    }
  });

  test("archived org writes raise GX012 using auth.organization.metadata", async () => {
    const client = adminClient();
    await client.connect();
    const userId = randomUUID();
    const orgId = randomUUID();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO auth."user" (id, name, email)
         VALUES ($1, $2, $3)`,
        [userId, "stale-fn-probe", `stale-fn-${userId}@example.invalid`],
      );
      await client.query(
        `INSERT INTO auth.organization (id, name, slug, metadata)
         VALUES ($1, $2, $3, '{"status": "active"}')`,
        [orgId, "stale-fn-probe", `stale-fn-${orgId}`],
      );
      await client.query(
        `INSERT INTO auth.member (id, organization_id, user_id, role)
         VALUES ($1, $2, $3, 'owner')`,
        [randomUUID(), orgId, userId],
      );

      const insertProject = () =>
        client.query(
          `INSERT INTO public.project (organization_id, name, status)
           VALUES ($1, 'stale-fn-probe', 'in_progress') RETURNING id`,
          [orgId],
        );

      await client.query("SET LOCAL ROLE genealogy_app");
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);
      await expect(insertProject()).resolves.toMatchObject({
        rows: [{ id: expect.any(String) }],
      });
      await client.query("RESET ROLE");

      await client.query(
        `UPDATE auth.organization
            SET metadata = '{"status": "archived"}'
          WHERE id = $1`,
        [orgId],
      );

      await client.query("SET LOCAL ROLE genealogy_app");
      await expect(insertProject()).rejects.toMatchObject({ code: "GX012" });
    } finally {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore
      }
      await client.end();
    }
  });
});
