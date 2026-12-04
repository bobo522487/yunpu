import { expect, test } from "vitest";
import { withAdminDb } from "../auth/fixtures";

// PR #163 / ADR-0075: app.visible_project_array() and app.project_role() are
// SECURITY DEFINER functions owned by rls_definer. They read public.project;
// without a SELECT grant to rls_definer, genealogy_app's project INSERT with
// RETURNING hits the SELECT policy and fails with SQLSTATE 42501.
test("rls_definer can read project for SECURITY DEFINER helpers", async () => {
  await withAdminDb(async (client) => {
    const grant = await client.query<{ ok: boolean }>(
      "SELECT has_table_privilege($1, 'public.project', 'SELECT') AS ok",
      ["rls_definer"],
    );
    expect(grant.rows[0]?.ok).toBe(true);

    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE genealogy_app");
      await client.query(
        "SET LOCAL app.user_id = '01900000-0000-7000-8000-000000000001'",
      );
      await expect(
        client.query("SELECT app.visible_project_array() AS visible"),
      ).resolves.toBeDefined();
      await expect(
        client.query(
          "SELECT app.project_role('01900000-0000-7000-8000-000000000002'::uuid) AS role",
        ),
      ).resolves.toBeDefined();
    } finally {
      await client.query("ROLLBACK");
    }
  });
});

// PR #163 / ADR-0075: INSERT .. RETURNING must satisfy the SELECT policy on
// the new row. A STABLE visible_project_array() cannot see a row created in
// the same statement, so organization admins need the org-level branch too.
test("organization admin can INSERT project with RETURNING", async () => {
  await withAdminDb(async (client) => {
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE genealogy_app");
      const user = await client.query<{ id: string }>(
        'SELECT id FROM auth."user" LIMIT 1',
      );
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        user.rows[0]?.id,
      ]);
      const org = await client.query<{ id: string }>(
        "SELECT app.create_organization('probe-insert-returning') AS id",
      );
      await expect(
        client.query(
          `INSERT INTO public.project
             (organization_id, name, status, surname, ancestor, hall_name,
              origin_text, description, project_level, icon_key, version)
           VALUES ($1, 'probe', 'in_progress', '苏', '苏序', '三苏堂',
                   '四川眉州', 'probe desc', 1, 'book', 1)
           RETURNING id`,
          [org.rows[0]?.id],
        ),
      ).resolves.toBeDefined();
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
