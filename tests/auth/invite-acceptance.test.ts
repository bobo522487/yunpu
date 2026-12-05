import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createProject,
  createTenantCleanupTracker,
  insertInvite,
  type JsonResponse,
  listProjects,
  request,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "./fixtures";

const tracker = createTenantCleanupTracker();

function trackedEmail(prefix: string): string {
  // 先登记再请求：即使请求失败，清理也不会引用不存在的记录。
  return tracker.trackEmail(uniqueEmail(prefix));
}

async function ownerWithFamily() {
  const email = trackedEmail("invite-owner");
  const registered = await signUp(email);
  const userId = (registered.json.data?.user as { id: string }).id;
  const created = await createProject(registered.cookie, "邀请家族");
  const projectId = (created.data?.project as { id: string }).id;
  tracker.trackProject(projectId);
  return { email, userId, projectId, cookie: registered.cookie };
}

async function inviteByApi(
  ownerCookie: string,
  projectId: string,
  email: string,
): Promise<string> {
  const response = await request(`/api/v1/projects/${projectId}/invites`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: ownerCookie },
    body: JSON.stringify({ kind: "targeted", email, role: "editor" }),
  });
  expect(response.status).toBe(201);
  const json = (await response.json()) as JsonResponse;
  const data = json.data as { outcome: string; inviteUrl?: string };
  expect(data.outcome).toBe("invited");
  const url = data.inviteUrl ?? "";
  const marker = "/invite/";
  const index = url.indexOf(marker);
  expect(index).toBeGreaterThanOrEqual(0);
  return url.slice(index + marker.length);
}

function familyItems(json: JsonResponse): Array<{
  id: string;
  name: string;
  myRole: string;
}> {
  return json.data?.items as Array<{
    id: string;
    name: string;
    myRole: string;
  }>;
}

describe("US3 invite acceptance", () => {
  beforeEach(() => {
    tracker.reset();
  });

  afterEach(async () => {
    await tracker.cleanup();
  });

  test("joining through an invite does not create an extra family", async () => {
    const owner = await ownerWithFamily();
    const invitee = trackedEmail("invitee");
    const token = await inviteByApi(owner.cookie, owner.projectId, invitee);

    const registered = await signUp(invitee, { inviteToken: token });
    expect(registered.response.status).toBe(201);
    expect(
      (registered.json.data?.invite as { accepted: boolean }).accepted,
    ).toBe(true);

    const families = await listProjects(registered.cookie);
    const items = familyItems(families);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe(owner.projectId);
    expect(items[0]?.name).toBe("邀请家族");
    expect(items[0]?.myRole).toBe("editor");
  });

  test("an email mismatch keeps registration successful but rejects the invite", async () => {
    const owner = await ownerWithFamily();
    const token = await inviteByApi(
      owner.cookie,
      owner.projectId,
      trackedEmail("intended"),
    );

    const registered = await signUp(trackedEmail("other"), {
      inviteToken: token,
    });
    expect(registered.response.status).toBe(201);
    expect(
      (registered.json.data?.invite as { accepted: boolean }).accepted,
    ).toBe(false);
    expect((registered.json.data?.invite as { reason: string }).reason).toBe(
      "email_mismatch",
    );

    // 邀请未兑现时仍会得到自己的示例家族，而不是加入对方家族。
    const items = familyItems(await listProjects(registered.cookie));
    expect(items).toHaveLength(1);
    expect(items[0]?.id).not.toBe(owner.projectId);
  });

  test("an expired invite does not block registration", async () => {
    const owner = await ownerWithFamily();
    const invitee = trackedEmail("expired");
    const token = crypto.randomUUID();
    await insertInvite({
      projectId: owner.projectId,
      email: invitee,
      token,
      invitedBy: owner.userId,
      expiresInHours: -1,
    });

    const registered = await signUp(invitee, { inviteToken: token });
    expect(registered.response.status).toBe(201);
    expect(
      (registered.json.data?.invite as { accepted: boolean }).accepted,
    ).toBe(false);
    // 数据库对「已使用/已撤销/已过期」统一抛 GX003，注册流程统一映射为 already_used。
    expect((registered.json.data?.invite as { reason: string }).reason).toBe(
      "already_used",
    );
  });

  test("a consumed invite cannot be used again", async () => {
    const owner = await ownerWithFamily();
    const first = trackedEmail("first");
    const token = await inviteByApi(owner.cookie, owner.projectId, first);
    const firstSignUp = await signUp(first, { inviteToken: token });
    expect(
      (firstSignUp.json.data?.invite as { accepted: boolean }).accepted,
    ).toBe(true);

    const secondSignUp = await signUp(trackedEmail("second"), {
      inviteToken: token,
    });
    expect(secondSignUp.response.status).toBe(201);
    expect(
      (secondSignUp.json.data?.invite as { accepted: boolean }).accepted,
    ).toBe(false);
    expect((secondSignUp.json.data?.invite as { reason: string }).reason).toBe(
      "already_used",
    );
  });

  test("a logged-in user can accept an invite and join the family", async () => {
    const owner = await ownerWithFamily();
    const memberEmail = trackedEmail("member");
    const member = await signUp(memberEmail);
    const token = crypto.randomUUID();
    await insertInvite({
      projectId: owner.projectId,
      email: memberEmail,
      token,
      invitedBy: owner.userId,
    });

    const accepted = await request("/api/v1/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: member.cookie },
      body: JSON.stringify({ token }),
    });
    expect(accepted.status).toBe(200);
    const acceptedJson = (await accepted.json()) as JsonResponse;
    const payload = acceptedJson.data as {
      status: string;
      projectId: string;
      role: string;
    };
    expect(payload.status).toBe("accepted");
    expect(payload.projectId).toBe(owner.projectId);
    expect(payload.role).toBe("editor");

    const items = familyItems(await listProjects(member.cookie));
    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: owner.projectId,
          myRole: "editor",
        }),
      ]),
    );
  });

  test.each([1, 2, 3])(
    "concurrent acceptance succeeds exactly once (run %i)",
    async (run) => {
      const owner = await ownerWithFamily();
      const memberEmail = trackedEmail(`concurrent-${run}`);
      const member = await signUp(memberEmail);
      const token = crypto.randomUUID();
      await insertInvite({
        projectId: owner.projectId,
        email: memberEmail,
        token,
        invitedBy: owner.userId,
      });

      const accept = () =>
        request("/api/v1/invites/accept", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: member.cookie,
          },
          body: JSON.stringify({ token }),
        });
      const [first, second] = await Promise.all([accept(), accept()]);
      const responses = [first, second];
      const winners = responses.filter((item) => item.status === 200);
      const losers = responses.filter((item) => item.status !== 200);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);

      const persisted = await withAdminDb(async (client) => {
        const invite = await client.query<{
          status: string;
          accepted_at: Date | null;
        }>(
          "SELECT status, accepted_at FROM invite WHERE project_id = $1 AND email = $2",
          [owner.projectId, memberEmail.toLowerCase()],
        );
        const members = await client.query<{ user_id: string; role: string }>(
          "SELECT user_id, role FROM project_member WHERE project_id = $1",
          [owner.projectId],
        );
        return {
          invite: invite.rows[0],
          memberRows: members.rows,
        };
      });
      expect(persisted.invite?.status).toBe("accepted");
      expect(persisted.invite?.accepted_at).not.toBeNull();
      expect(persisted.memberRows).toHaveLength(2);
      expect(persisted.memberRows.map((row) => row.user_id)).toEqual(
        expect.arrayContaining([owner.userId]),
      );
      expect(
        persisted.memberRows.find((row) => row.role === "editor")?.user_id,
      ).toBeDefined();

      const items = familyItems(await listProjects(member.cookie));
      expect(items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: owner.projectId }),
        ]),
      );
    },
  );

  test("an invalid invite token leaves membership unchanged", async () => {
    const owner = await ownerWithFamily();
    const member = await signUp(trackedEmail("invalid-token"));
    const missingToken = crypto.randomUUID();

    const rejected = await request("/api/v1/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: member.cookie },
      body: JSON.stringify({ token: missingToken }),
    });
    expect(rejected.status).toBe(404);
    expect(await rejected.json()).toEqual({
      ok: false,
      code: "NOT_FOUND",
      details: { sqlstate: "GX005" },
      message: "目标不存在或已失效",
    });

    const memberCount = await withAdminDb(async (client) => {
      const members = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM project_member
         WHERE project_id = $1`,
        [owner.projectId],
      );
      return Number(members.rows[0]?.count ?? 0);
    });
    expect(memberCount).toBe(1);
  });

  test("the invited member can open the family", async () => {
    const owner = await ownerWithFamily();
    const memberEmail = trackedEmail("open-member");
    const member = await signUp(memberEmail);
    const token = crypto.randomUUID();
    await insertInvite({
      projectId: owner.projectId,
      email: memberEmail,
      token,
      invitedBy: owner.userId,
    });
    const accepted = await request("/api/v1/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: member.cookie },
      body: JSON.stringify({ token }),
    });
    expect(accepted.status).toBe(200);

    const opened = await request(`/api/v1/projects/${owner.projectId}`, {
      headers: { cookie: member.cookie },
    });
    expect(opened.status).toBe(200);
    const json = (await opened.json()) as JsonResponse;
    expect((json.data?.project as { name: string }).name).toBe("邀请家族");
  });

  test("an owner accepting a viewer invite keeps the owner role", async () => {
    const owner = await ownerWithFamily();
    const token = crypto.randomUUID();
    await insertInvite({
      projectId: owner.projectId,
      email: owner.email,
      role: "viewer",
      token,
      invitedBy: owner.userId,
    });

    const accepted = await request("/api/v1/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: owner.cookie },
      body: JSON.stringify({ token }),
    });
    expect(accepted.status).toBe(200);
    const json = (await accepted.json()) as JsonResponse;
    expect((json.data as { status: string }).status).toBe("already_member");

    const role = await withAdminDb(async (client) => {
      const result = await client.query<{ role: string }>(
        `SELECT role FROM project_member
          WHERE project_id = $1 AND user_id = $2`,
        [owner.projectId, owner.userId],
      );
      return result.rows[0]?.role;
    });
    expect(role).toBe("owner");
  });
});
