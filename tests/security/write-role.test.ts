import { randomBytes } from "node:crypto";
import { describe, expect, test } from "vitest";
import { withTenantTransaction } from "../../apps/api/src/db/with-tenant-transaction";
import { signUp, uniqueEmail, withAdminDb } from "../auth/fixtures";
import { addMember } from "../fixtures/members";
import {
  call,
  createPerson,
  seedOwnerProject,
} from "../genealogy/fixtures/helpers";

describe("write role backstop", () => {
  test("viewer inserts are 42501, non-members stay not found, last owner stays forbidden", async () => {
    const { cookie, projectId } = await seedOwnerProject("write-role");
    const viewer = await addMember(projectId, "viewer");
    const outsider = await signUp(uniqueEmail("write-role-out"));

    await expect(
      withTenantTransaction({ userId: viewer.userId }, (db) =>
        db.execute(
          `insert into person (project_id, sex)
           values ('${projectId}'::uuid, 'unknown')`,
        ),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });

    const viewerWrite = await createPerson(viewer.cookie, projectId, {
      displayName: "不该写成",
    });
    expect(viewerWrite.status).toBe(403);
    expect(viewerWrite.json.code).toBe("FORBIDDEN");

    const hidden = await createPerson(outsider.cookie, projectId, {
      displayName: "看不见",
    });
    expect(hidden.status).toBe(404);
    expect(hidden.json.code).toBe("NOT_FOUND");
    expect(hidden.json.message).toBe("不存在或无权");

    const owner = await withAdminDb((client) =>
      client.query<{ user_id: string }>(
        `SELECT user_id FROM project_member
          WHERE project_id = $1 AND role = 'owner'`,
        [projectId],
      ),
    );
    const roleChange = await call(
      `/api/v1/projects/${projectId}/members/${owner.rows[0].user_id}`,
      cookie,
      { method: "PATCH", body: JSON.stringify({ role: "editor" }) },
    );
    expect(roleChange.status).toBe(403);
    expect(roleChange.json.code).toBe("FORBIDDEN");

    const editor = await addMember(projectId, "editor");
    const removed = await call(`/api/v1/projects/${projectId}`, editor.cookie, {
      method: "DELETE",
    });
    expect(removed.status).toBe(403);
    expect(removed.json.code).toBe("FORBIDDEN");
  });

  test("viewer content writes and self member updates stay 42501; only owners manage invites", async () => {
    const { cookie, projectId } = await seedOwnerProject("write-matrix");
    const child = await createPerson(cookie, projectId, { displayName: "子" });
    const parent = await createPerson(cookie, projectId, { displayName: "父" });
    expect(child.status).toBe(201);
    expect(parent.status).toBe(201);
    const childId = (child.data?.person as { id: string }).id;
    const parentId = (parent.data?.person as { id: string }).id;
    const viewer = await addMember(projectId, "viewer");
    const editor = await addMember(projectId, "editor");
    const owner = await withAdminDb((client) =>
      client.query<{ user_id: string }>(
        `SELECT user_id FROM project_member
          WHERE project_id = $1 AND role = 'owner'`,
        [projectId],
      ),
    );
    const ownerUserId = owner.rows[0].user_id;

    const denied = [
      `insert into person_name (project_id, person_id, kind, value, is_primary)
       values ('${projectId}'::uuid, '${childId}'::uuid, 'formal', '旁支', false)`,
      `insert into person_relation (project_id, from_person_id, to_person_id, kind)
       values ('${projectId}'::uuid, '${parentId}'::uuid, '${childId}'::uuid, 'biological_parent')`,
      `insert into lineage_projection (project_id, person_id, primary_path, generation)
       values ('${projectId}'::uuid, '${childId}'::uuid, 'viewer', 1)`,
    ];
    for (const statement of denied) {
      await expect(
        withTenantTransaction({ userId: viewer.userId }, (db) =>
          db.execute(statement),
        ),
      ).rejects.toMatchObject({ cause: { code: "42501" } });
    }

    await expect(
      withTenantTransaction({ userId: viewer.userId }, (db) =>
        db.execute(
          `update project_member
              set role = 'owner'
            where project_id = '${projectId}'::uuid
              and user_id = '${viewer.userId}'::uuid`,
        ),
      ),
    ).resolves.toMatchObject({ rowCount: 0 });
    const viewerRole = await withAdminDb((client) =>
      client.query<{ role: string }>(
        `SELECT role FROM project_member
          WHERE project_id = $1 AND user_id = $2`,
        [projectId, viewer.userId],
      ),
    );
    expect(viewerRole.rows[0]?.role).toBe("viewer");

    await expect(
      withTenantTransaction({ userId: editor.userId }, (db) =>
        db.execute(
          `insert into invite
             (project_id, email, role, token_hash, expires_at, invited_by)
           values ('${projectId}'::uuid, 'editor-invite@example.com', 'viewer', decode('${randomBytes(32).toString("hex")}', 'hex'), now() + interval '1 day', '${ownerUserId}'::uuid)`,
        ),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });

    // ADR-0154 / 0088: 仅 owner / admin 可修改家族基本信息，editor 更新受 RLS 过滤影响 0 行。
    await expect(
      withTenantTransaction({ userId: editor.userId }, (db) =>
        db.execute(
          `update project
              set name = 'editor-renamed'
            where id = '${projectId}'::uuid`,
        ),
      ),
    ).resolves.toMatchObject({ rowCount: 0 });

    await withTenantTransaction({ userId: ownerUserId }, (db) =>
      db.execute(
        `insert into invite
           (project_id, email, role, token_hash, expires_at, invited_by)
         values ('${projectId}'::uuid, 'owner-invite@example.com', 'viewer', decode('${randomBytes(32).toString("hex")}', 'hex'), now() + interval '1 day', '${ownerUserId}'::uuid)`,
      ),
    );
    const invites = await withAdminDb((client) =>
      client.query<{ email: string }>(
        `SELECT email FROM invite WHERE project_id = $1 ORDER BY email`,
        [projectId],
      ),
    );
    expect(invites.rows.map((row) => row.email)).toEqual([
      "owner-invite@example.com",
    ]);
  });
});
