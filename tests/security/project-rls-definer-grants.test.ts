import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { withAdminDb } from "../auth/fixtures";

// PR #163 / ADR-0075: app.visible_project_array() and app.project_role() are
// SECURITY DEFINER functions owned by rls_definer. They read public.project;
// without a SELECT grant to rls_definer, genealogy_app's helper calls fail
// with SQLSTATE 42501.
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

// ADR-0078: insertProject deliberately does not use INSERT .. RETURNING: the
// owner project_member row does not exist yet, so tenant_select would reject
// the new row. A plain INSERT must succeed, and the row becomes visible once
// the owner membership is written.
test("owner can INSERT project then SELECT it after writing project_member", async () => {
  await withAdminDb(async (client) => {
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL ROLE genealogy_app");
      const user = await client.query<{ id: string }>(
        'SELECT id FROM auth."user" LIMIT 1',
      );
      const userId = user.rows[0]?.id;
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);

      const projectId = randomUUID();
      await client.query(
        `INSERT INTO public.project (id, name, status)
         VALUES ($1, 'probe', 'in_progress')`,
        [projectId],
      );

      const hidden = await client.query(
        "SELECT id FROM public.project WHERE id = $1",
        [projectId],
      );
      expect(hidden.rowCount).toBe(0);

      await client.query(
        `INSERT INTO public.project_member (project_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [projectId, userId],
      );

      const visible = await client.query(
        "SELECT id FROM public.project WHERE id = $1",
        [projectId],
      );
      expect(visible.rowCount).toBe(1);
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
