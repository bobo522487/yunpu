import { Client } from "pg";
import { describe, expect, test } from "vitest";
import app from "../../apps/api/src/app";
import { PG_OPTIONS } from "../../packages/db/src/client";

function adminClient(): Client {
  const url = process.env.MIGRATE_DATABASE_URL;
  if (!url) throw new Error("MIGRATE_DATABASE_URL is required");
  return new Client({ connectionString: url, options: PG_OPTIONS });
}

describe("post-0048/0052 org-layer removal invariants", () => {
  test("no app function still references the dropped organization tables", async () => {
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

  test("organization tables and organization_id columns are gone after 0052", async () => {
    const client = adminClient();
    await client.connect();
    try {
      const tables = await client.query<{
        org: string | null;
        member: string | null;
        invitation: string | null;
      }>(
        `SELECT to_regclass('auth.organization')::text AS org,
                to_regclass('auth.member')::text AS member,
                to_regclass('auth.invitation')::text AS invitation`,
      );
      expect(tables.rows[0]).toEqual({
        org: null,
        member: null,
        invitation: null,
      });
      const columns = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count
           FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = 'organization_id'`,
      );
      expect(Number(columns.rows[0].count)).toBe(0);
    } finally {
      await client.end();
    }
  });

  test("sign-up creates a project with an owner member under RLS", async () => {
    const email = `post-0052-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const response = await app.request("/api/v1/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "correct-horse" }),
    });
    expect(response.status).toBe(201);

    const client = adminClient();
    await client.connect();
    try {
      const result = await client.query<{
        id: string;
        role: string;
        email: string;
      }>(
        `SELECT p.id, pm.role, u.email
           FROM public.project p
           JOIN public.project_member pm ON pm.project_id = p.id
           JOIN auth.user u ON u.id = pm.user_id
          WHERE u.email = $1 AND pm.role = 'owner'`,
        [email],
      );
      expect(result.rows).toHaveLength(1);
    } finally {
      await client.end();
    }
  });
});
