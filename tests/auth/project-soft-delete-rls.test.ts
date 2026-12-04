import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { describe, expect, test } from "vitest";
import { PG_OPTIONS } from "../../packages/db/src/client";

function adminClient(): Client {
  const url = process.env.MIGRATE_DATABASE_URL;
  if (!url) throw new Error("MIGRATE_DATABASE_URL is required");
  return new Client({ connectionString: url, options: PG_OPTIONS });
}

describe("project soft delete under RLS", () => {
  test("owner can soft-delete a project and deleted rows stay invisible", async () => {
    const admin = adminClient();
    const projectId = randomUUID();
    const ownerId = randomUUID();
    const editorId = randomUUID();
    await admin.connect();
    try {
      await admin.query("BEGIN");
      for (const [id, name] of [
        [ownerId, "soft-delete-owner"],
        [editorId, "soft-delete-editor"],
      ]) {
        await admin.query(
          `INSERT INTO auth."user" (id, name, email) VALUES ($1, $2, $3)`,
          [id, name, `${name}-${id}@example.invalid`],
        );
      }
      await admin.query(
        `INSERT INTO public.project (id, name, status) VALUES ($1, $2, 'planning')`,
        [projectId, "soft-delete-probe"],
      );
      await admin.query(
        `INSERT INTO public.project_member (project_id, user_id, role)
         VALUES ($1, $2, 'owner'), ($1, $3, 'editor')`,
        [projectId, ownerId, editorId],
      );

      await admin.query("SET LOCAL ROLE genealogy_app");
      await admin.query("SELECT set_config('app.user_id', $1, true)", [
        editorId,
      ]);
      await admin.query("SAVEPOINT non_owner_delete");
      await expect(
        admin.query(`SELECT app.soft_delete_project($1::uuid) AS deleted`, [
          projectId,
        ]),
      ).rejects.toMatchObject({ code: "GX006" });
      await admin.query("ROLLBACK TO SAVEPOINT non_owner_delete");

      await admin.query("SELECT set_config('app.user_id', $1, true)", [
        ownerId,
      ]);
      const result = await admin.query(
        `SELECT app.soft_delete_project($1::uuid) AS deleted`,
        [projectId],
      );
      expect(result.rows[0]?.deleted).toBe(true);

      const visible = await admin.query(
        `SELECT id FROM public.project WHERE id = $1`,
        [projectId],
      );
      expect(visible.rowCount).toBe(0);
      await admin.query("RESET ROLE");

      const stored = await admin.query(
        `SELECT deleted_at FROM public.project WHERE id = $1`,
        [projectId],
      );
      expect(stored.rows[0]?.deleted_at).not.toBeNull();
    } finally {
      try {
        await admin.query("ROLLBACK");
      } catch {
        // ignore
      }
      await admin.end();
    }
  });
});
