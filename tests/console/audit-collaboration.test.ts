import type { MemberRole } from "@yunpu/shared";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createProject,
  createTenantCleanupTracker,
  findUserIdByEmail,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "../auth/fixtures";
import { call } from "../fixtures/http";
import { addMember } from "../fixtures/members";

type AuditRow = {
  action: string;
  actor_user_id: string;
  entity_type: string;
  entity_id: string;
  payload: Record<string, unknown>;
  payload_text: string;
};

type ExpectedAudit = {
  action: string;
  actorUserId: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
};

const SENSITIVE_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "token", pattern: /token/i },
  { label: "tokenHash", pattern: /tokenhash/i },
  {
    label: "email",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  },
  {
    label: "session token",
    pattern: /(?:session[_-]?token|set-cookie|bearer\s+\S+|\bsid\b)/i,
  },
  { label: "password", pattern: /password|passwd|\bpwd\b/i },
];

const tracker = createTenantCleanupTracker();

beforeEach(() => {
  tracker.reset();
});

afterEach(async () => {
  await tracker.cleanup();
});

/** Register the cleanup target before the request that may fail. */
function trackEmail(email: string): void {
  tracker.trackEmail(email);
}

async function createUser(prefix: string): Promise<{
  email: string;
  cookie: string;
  userId: string;
}> {
  const email = uniqueEmail(`audit-${prefix}`);
  trackEmail(email);
  const signedUp = await signUp(email);
  expect(signedUp.response.status).toBe(201);
  const userId = await findUserIdByEmail(email);
  if (!userId) {
    throw new Error(`sign-up did not persist user ${email}`);
  }
  return { email, cookie: signedUp.cookie, userId };
}

async function createTrackedProject(
  cookie: string,
  name: string,
): Promise<string> {
  const created = await createProject(cookie, `审计-${name}`);
  expect(created.ok).toBe(true);
  const projectId = (created.data?.project as { id?: string } | undefined)?.id;
  if (!projectId) {
    throw new Error("createProject did not return a project id");
  }
  return tracker.trackProject(projectId);
}

async function addTrackedMember(
  projectId: string,
  prefix: string,
  role: MemberRole,
): Promise<{ cookie: string; userId: string }> {
  const email = uniqueEmail(`audit-${prefix}`);
  trackEmail(email);
  return addMember(projectId, email, role);
}

async function readAudits(projectId: string): Promise<AuditRow[]> {
  return withAdminDb(async (client) => {
    const result = await client.query<AuditRow>(
      `SELECT action, actor_user_id, entity_type, entity_id,
              payload, payload::text AS payload_text
         FROM audit_log
        WHERE project_id = $1
        ORDER BY created_at, action`,
      [projectId],
    );
    return result.rows;
  });
}

function expectAuditOnce(rows: AuditRow[], expected: ExpectedAudit): void {
  const matches = rows.filter((row) => row.action === expected.action);
  expect(
    matches,
    `expected exactly one ${expected.action}; all rows: ${JSON.stringify(rows)}`,
  ).toHaveLength(1);
  const row = matches[0];
  expect(row?.actor_user_id).toBe(expected.actorUserId);
  expect(row?.entity_type).toBe(expected.entityType);
  expect(row?.entity_id).toBe(expected.entityId);
  expect(row?.payload).toEqual(expected.payload);
}

function assertNoSensitivePayloads(rows: AuditRow[]): void {
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    for (const { label, pattern } of SENSITIVE_PATTERNS) {
      expect(
        row.payload_text,
        `${row.action} payload contains ${label}`,
      ).not.toMatch(pattern);
    }
  }
}

describe("family collaboration audit events (console)", () => {
  test("member.role_change records only the new role", async () => {
    const owner = await createUser("role-o");
    const projectId = await createTrackedProject(owner.cookie, "role");
    const target = await addTrackedMember(projectId, "role-t", "viewer");

    const changed = await call(
      `/api/v1/projects/${projectId}/members/${target.userId}`,
      owner.cookie,
      { method: "PATCH", body: JSON.stringify({ role: "editor" }) },
    );
    expect(changed.status).toBe(200);

    const rows = await readAudits(projectId);
    expectAuditOnce(rows, {
      action: "member.role_change",
      actorUserId: owner.userId,
      entityType: "user",
      entityId: target.userId,
      payload: { role: "editor" },
    });
    assertNoSensitivePayloads(rows);
  });

  test("member.revoke records only the removed member id", async () => {
    const owner = await createUser("rem-o");
    const projectId = await createTrackedProject(owner.cookie, "remove");
    const target = await addTrackedMember(projectId, "rem-t", "editor");

    const removed = await call(
      `/api/v1/projects/${projectId}/members/${target.userId}`,
      owner.cookie,
      { method: "DELETE" },
    );
    expect(removed.status).toBe(200);

    const rows = await readAudits(projectId);
    expectAuditOnce(rows, {
      action: "member.revoke",
      actorUserId: owner.userId,
      entityType: "user",
      entityId: target.userId,
      payload: {},
    });
    assertNoSensitivePayloads(rows);
  });

  test("direct-add invite of an existing user records member.grant without the raw token", async () => {
    const owner = await createUser("grant-o");
    const projectId = await createTrackedProject(owner.cookie, "grant");
    const invitee = await createUser("grant-t");

    const created = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: invitee.email, role: "viewer" }),
      },
    );
    expect(created.status).toBe(201);
    expect(created.data?.outcome).toBe("added_member");

    const rows = await readAudits(projectId);
    expectAuditOnce(rows, {
      action: "member.grant",
      actorUserId: owner.userId,
      entityType: "user",
      entityId: invitee.userId,
      payload: { role: "viewer", directAdd: true },
    });
    assertNoSensitivePayloads(rows);
  });

  test("project.delete fires on soft delete, not on rename", async () => {
    const owner = await createUser("arc-o");
    const projectId = await createTrackedProject(owner.cookie, "archive");

    const renamed = await call(`/api/v1/projects/${projectId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ name: "审计-改名", version: 1 }),
    });
    expect(renamed.status).toBe(200);
    expect((await readAudits(projectId)).length).toBe(0);

    const removed = await call(`/api/v1/projects/${projectId}`, owner.cookie, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);

    const rows = await readAudits(projectId);
    expectAuditOnce(rows, {
      action: "project.delete",
      actorUserId: owner.userId,
      entityType: "project",
      entityId: projectId,
      payload: { softDelete: true },
    });
    assertNoSensitivePayloads(rows);
  });
});
