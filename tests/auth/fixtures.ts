import type { MemberRole } from "@yunpu/shared";
import { Client } from "pg";
import app from "../../apps/api/src/app";

export const PASSWORD = "correct-horse";

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export type JsonResponse = {
  ok: boolean;
  data?: Record<string, unknown>;
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
};

export async function request(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return app.request(path, init);
}

export function cookieFrom(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  const fallback = response.headers.get("set-cookie");
  const values = cookies.length > 0 ? cookies : fallback ? [fallback] : [];
  return values.map((value) => value.split(";")[0]).join("; ");
}

export async function signUp(
  email: string,
  options: { password?: string; inviteToken?: string } = {},
): Promise<{ response: Response; json: JsonResponse; cookie: string }> {
  const response = await request("/api/v1/auth/sign-up", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password: options.password ?? PASSWORD,
      inviteToken: options.inviteToken,
    }),
  });
  return {
    response,
    json: (await response.json()) as JsonResponse,
    cookie: cookieFrom(response),
  };
}

export async function signIn(
  email: string,
  password: string = PASSWORD,
): Promise<{ response: Response; json: JsonResponse; cookie: string }> {
  const response = await request("/api/v1/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return {
    response,
    json: (await response.json()) as JsonResponse,
    cookie: cookieFrom(response),
  };
}

export async function readSession(cookie: string): Promise<JsonResponse> {
  const response = await request("/api/v1/auth/session", {
    headers: { cookie },
  });
  return (await response.json()) as JsonResponse;
}

export async function createProject(
  cookie: string,
  name: string,
): Promise<JsonResponse> {
  const response = await request("/api/v1/projects", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name }),
  });
  return (await response.json()) as JsonResponse;
}

export async function listProjects(cookie: string): Promise<JsonResponse> {
  const response = await request("/api/v1/projects", {
    headers: { cookie },
  });
  return (await response.json()) as JsonResponse;
}

export async function withAdminDb<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({
    connectionString: process.env.MIGRATE_DATABASE_URL,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function insertInvite(input: {
  projectId: string;
  email: string;
  token: string;
  invitedBy: string;
  kind?: "targeted" | "link";
  role?: MemberRole;
  status?: "pending" | "accepted" | "revoked";
  expiresInHours?: number;
}): Promise<void> {
  await withAdminDb(async (client) => {
    const expiresInHours = input.expiresInHours ?? 24;
    const acceptedAt = input.status === "accepted" ? new Date() : null;
    const revokedAt = input.status === "revoked" ? new Date() : null;
    await client.query(
      `INSERT INTO invite
         (project_id, kind, email, role, token_hash, status, max_uses, used_count, require_approval, expires_at, accepted_at, revoked_at, invited_by, created_at)
       VALUES ($1, $2, $3, $4, sha256(convert_to($5, 'UTF8')), $6, 1, 0, false, now() + ($7 * interval '1 hour'), $8, $9, $10, now() - interval '2 days')`,
      [
        input.projectId,
        input.kind ?? "targeted",
        input.email,
        input.role ?? "editor",
        input.token,
        input.status ?? "pending",
        expiresInHours,
        acceptedAt,
        revokedAt,
        input.invitedBy,
      ],
    );
  });
}

export async function findUserIdByEmail(
  email: string,
): Promise<string | undefined> {
  return withAdminDb(async (client) => {
    const result = await client.query<{ id: string }>(
      'SELECT id FROM auth."user" WHERE email = $1',
      [email.toLowerCase()],
    );
    return result.rows[0]?.id;
  });
}

export function createTenantCleanupTracker() {
  const emails = new Set<string>();
  const projectIds = new Set<string>();

  function trackEmail(email: string): string {
    emails.add(email.toLowerCase());
    return email;
  }

  function trackProject(projectId: string): string {
    projectIds.add(projectId);
    return projectId;
  }

  function reset(): void {
    emails.clear();
    projectIds.clear();
  }

  async function cleanup(): Promise<void> {
    const trackedEmails = [...emails];
    const trackedProjectIds = [...projectIds];
    reset();
    if (trackedEmails.length === 0 && trackedProjectIds.length === 0) {
      return;
    }

    await withAdminDb(async (client) => {
      await client.query("BEGIN");
      try {
        // 审计表是 append-only，由触发器拒绝删除；关闭触发器只作用于这条
        // 专用连接的事务，不会影响其他测试。
        await client.query("SET LOCAL session_replication_role = replica");

        const userIds =
          trackedEmails.length > 0
            ? (
                await client.query<{ id: string }>(
                  'SELECT id FROM auth."user" WHERE email = ANY($1::text[])',
                  [trackedEmails],
                )
              ).rows.map((row) => row.id)
            : [];

        const projectIds =
          userIds.length > 0
            ? (
                await client.query<{ id: string }>(
                  `SELECT DISTINCT id FROM project
                    WHERE id = ANY($1::uuid[])
                   UNION
                   SELECT project_id AS id FROM project_member
                    WHERE user_id = ANY($2::uuid[])`,
                  [trackedProjectIds, userIds],
                )
              ).rows.map((row) => row.id)
            : trackedProjectIds;

        // 按外键依赖顺序清理：member、invite、audit_log、project，
        // 然后才是 auth 会话与用户。
        await client.query(
          "DELETE FROM project_member WHERE project_id = ANY($1::uuid[]) OR user_id = ANY($2::uuid[])",
          [projectIds, userIds],
        );
        await client.query(
          "DELETE FROM invite WHERE project_id = ANY($1::uuid[]) OR invited_by = ANY($2::uuid[])",
          [projectIds, userIds],
        );
        await client.query(
          "DELETE FROM audit_log WHERE project_id = ANY($1::uuid[]) OR actor_user_id = ANY($2::uuid[])",
          [projectIds, userIds],
        );
        await client.query("DELETE FROM project WHERE id = ANY($1::uuid[])", [
          projectIds,
        ]);

        if (userIds.length > 0) {
          await client.query(
            "DELETE FROM auth.session WHERE user_id = ANY($1::uuid[])",
            [userIds],
          );
          await client.query(
            "DELETE FROM auth.account WHERE user_id = ANY($1::uuid[])",
            [userIds],
          );
          await client.query(
            'DELETE FROM auth."user" WHERE id = ANY($1::uuid[])',
            [userIds],
          );
        }

        if (trackedEmails.length > 0) {
          await client.query(
            "DELETE FROM auth.verification WHERE identifier = ANY($1::text[])",
            [trackedEmails],
          );
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    });
  }

  return { trackEmail, trackProject, reset, cleanup };
}
