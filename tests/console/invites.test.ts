import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createProject,
  createTenantCleanupTracker,
  signUp,
  uniqueEmail,
} from "../auth/fixtures";
import { call } from "../fixtures/http";
import { addMember } from "../fixtures/members";

const tracker = createTenantCleanupTracker();

beforeEach(() => {
  tracker.reset();
});

afterEach(async () => {
  await tracker.cleanup();
});

function trackEmail(email: string): void {
  tracker.trackEmail(email);
}

async function trackedSignUp(email: string) {
  trackEmail(email);
  const signedUp = await signUp(email);
  expect(signedUp.response.status).toBe(201);
  return signedUp;
}

async function trackedCreateProject(
  cookie: string,
  name: string,
): Promise<string> {
  const created = await createProject(cookie, name);
  expect(created.ok).toBe(true);
  const projectId = (created.data?.project as { id?: string } | undefined)?.id;
  if (!projectId) {
    throw new Error("createProject did not return a project id");
  }
  return tracker.trackProject(projectId);
}

function inviteToken(inviteUrl: string): string {
  return inviteUrl.split("/invite/")[1] ?? "";
}

describe("family invites (console)", () => {
  test("creating an invite returns a one-time inviteUrl; list never exposes the token", async () => {
    const owner = await signUp(uniqueEmail("inv-owner"));
    const projectId = await trackedCreateProject(owner.cookie, "邀请家族");
    const invitee = uniqueEmail("inv-target");

    const createdInvite = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: invitee, role: "editor" }),
      },
    );
    expect(createdInvite.status).toBe(201);
    const inviteUrl = createdInvite.data?.inviteUrl as string;
    expect(inviteUrl).toContain("/invite/");
    const token = inviteToken(inviteUrl);
    expect(token.length).toBeGreaterThanOrEqual(32);

    const invite = createdInvite.data?.invite as Record<string, unknown>;
    expect(invite.email).toBe(invitee);
    expect(invite.role).toBe("editor");
    expect(invite.status).toBe("pending");
    expect(JSON.stringify(invite)).not.toContain(token);

    const list = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
    );
    expect(list.status).toBe(200);
    const items = list.data?.items as Record<string, unknown>[];
    expect(items.length).toBe(1);
    expect(JSON.stringify(items)).not.toContain(token);
    expect(items[0].email).toBe(invitee);
  });

  test("duplicate pending invite for the same email is rejected", async () => {
    const owner = await signUp(uniqueEmail("inv-dup-o"));
    const projectId = await trackedCreateProject(owner.cookie, "重复邀请家族");
    const invitee = uniqueEmail("inv-dup-t");

    const first = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: invitee, role: "viewer" }),
      },
    );
    expect(first.status).toBe(201);

    const second = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: invitee, role: "editor" }),
      },
    );
    expect(second.status, JSON.stringify(second.json)).toBe(409);
    expect(second.json.code).toBe("CONFLICT");
  });

  test("invites cannot grant the owner role", async () => {
    const owner = await signUp(uniqueEmail("inv-owner-role-o"));
    const projectId = await trackedCreateProject(
      owner.cookie,
      "所有者邀请家族",
    );

    const created = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          email: uniqueEmail("inv-owner-role-t"),
          role: "owner",
        }),
      },
    );
    expect(created.status).toBe(400);
    expect(created.json.code).toBe("VALIDATION");
    expect(created.json.details).toHaveProperty("role");
  });

  test("viewer cannot read or create invites", async () => {
    const owner = await signUp(uniqueEmail("inv-v-o"));
    const projectId = await trackedCreateProject(owner.cookie, "只读邀请家族");
    const { cookie: viewerCookie } = await addMember(
      projectId,
      uniqueEmail("inv-v-t"),
      "viewer",
    );

    const list = await call(
      `/api/v1/projects/${projectId}/invites`,
      viewerCookie,
    );
    expect(list.status).toBe(403);

    const create = await call(
      `/api/v1/projects/${projectId}/invites`,
      viewerCookie,
      {
        method: "POST",
        body: JSON.stringify({ email: uniqueEmail("inv-v-x"), role: "viewer" }),
      },
    );
    expect(create.status).toBe(403);
    expect(create.json.code).toBe("FORBIDDEN");
  });

  test("revoking a pending invite makes it unusable", async () => {
    const owner = await signUp(uniqueEmail("inv-r-o"));
    const projectId = await trackedCreateProject(owner.cookie, "撤销邀请家族");

    const createdInvite = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: uniqueEmail("inv-r-t"), role: "editor" }),
      },
    );
    const inviteId = (createdInvite.data?.invite as { id: string }).id;

    const revoked = await call(
      `/api/v1/projects/${projectId}/invites/${inviteId}`,
      owner.cookie,
      { method: "DELETE" },
    );
    expect(revoked.status).toBe(200);

    const list = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
    );
    const item = (list.data?.items as Record<string, unknown>[]).find(
      (entry) => entry.id === inviteId,
    );
    expect(item?.status).toBe("revoked");
  });

  test("non-owner member cannot revoke; cross-tenant gets not found", async () => {
    const owner = await signUp(uniqueEmail("inv-p-o"));
    const projectId = await trackedCreateProject(owner.cookie, "权限邀请家族");
    const { cookie: editorCookie } = await addMember(
      projectId,
      uniqueEmail("inv-p-e"),
      "editor",
    );

    const createdInvite = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: uniqueEmail("inv-p-t"), role: "viewer" }),
      },
    );
    const inviteId = (createdInvite.data?.invite as { id: string }).id;

    const byEditor = await call(
      `/api/v1/projects/${projectId}/invites/${inviteId}`,
      editorCookie,
      { method: "DELETE" },
    );
    expect(byEditor.status).toBe(403);

    const stranger = await signUp(uniqueEmail("inv-p-s"));
    const byStranger = await call(
      `/api/v1/projects/${projectId}/invites/${inviteId}`,
      stranger.cookie,
      { method: "DELETE" },
    );
    expect(byStranger.status).toBe(404);

    const stillPending = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
    );
    const item = (stillPending.data?.items as Record<string, unknown>[]).find(
      (entry) => entry.id === inviteId,
    );
    expect(item?.status).toBe("pending");
  });

  test("revoked invite cannot be redeemed", async () => {
    const owner = await signUp(uniqueEmail("inv-a-o"));
    const projectId = await trackedCreateProject(owner.cookie, "兑换撤销家族");
    const inviteeEmail = uniqueEmail("inv-a-match");

    const matched = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: inviteeEmail, role: "editor" }),
      },
    );
    expect(matched.status).toBe(201);
    const inviteId = (matched.data?.invite as { id: string }).id;
    const token = inviteToken(matched.data?.inviteUrl as string);

    const revoked = await call(
      `/api/v1/projects/${projectId}/invites/${inviteId}`,
      owner.cookie,
      { method: "DELETE" },
    );
    expect(revoked.status).toBe(200);

    const invitee = await trackedSignUp(inviteeEmail);
    const redeem = await call("/api/v1/invites/accept", invitee.cookie, {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    expect(redeem.status).toBeGreaterThanOrEqual(400);
    expect(redeem.json.ok).toBe(false);
  });

  test("omitting role creates a viewer invite and redemption yields a viewer member", async () => {
    const owner = await signUp(uniqueEmail("inv-default-o"));
    const projectId = await trackedCreateProject(
      owner.cookie,
      "默认角色邀请家族",
    );
    const inviteeEmail = uniqueEmail("inv-default-t");

    const createdInvite = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        body: JSON.stringify({ email: inviteeEmail }),
      },
    );
    expect(createdInvite.status).toBe(201);
    const invite = createdInvite.data?.invite as Record<string, unknown>;
    expect(invite.role).toBe("viewer");

    const listed = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
    );
    expect(listed.status).toBe(200);
    const invites = listed.data?.items as Record<string, unknown>[];
    expect(invites.find((entry) => entry.email === inviteeEmail)?.role).toBe(
      "viewer",
    );

    const token = inviteToken(createdInvite.data?.inviteUrl as string);
    const invitee = await trackedSignUp(inviteeEmail);
    const accepted = await call("/api/v1/invites/accept", invitee.cookie, {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    expect(accepted.status).toBe(200);
    expect(accepted.data?.status).toBe("accepted");

    const members = await call(
      `/api/v1/projects/${projectId}/members`,
      owner.cookie,
    );
    expect(members.status).toBe(200);
    const memberItems = members.data?.items as Record<string, unknown>[];
    expect(
      memberItems.find((entry) => entry.email === inviteeEmail)?.role,
    ).toBe("viewer");
  });

  test("untrusted Origin header does not poison generated inviteUrl", async () => {
    const owner = await trackedSignUp(uniqueEmail("inv-origin-o"));
    const projectId = await trackedCreateProject(
      owner.cookie,
      "Origin校验家族",
    );
    const created = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
      {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({
          email: uniqueEmail("inv-origin-t"),
          role: "viewer",
        }),
      },
    );
    expect(created.status).toBe(201);
    const inviteUrl = created.data?.inviteUrl as string;
    expect(inviteUrl).not.toContain("evil.example");
    expect(inviteUrl).toContain("/invite/");
  });

  test("soft-deleted family hides member and invite management", async () => {
    const owner = await trackedSignUp(uniqueEmail("inv-del-o"));
    const projectId = await trackedCreateProject(
      owner.cookie,
      "删除后邀请家族",
    );

    const removed = await call(`/api/v1/projects/${projectId}`, owner.cookie, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);

    const invites = await call(
      `/api/v1/projects/${projectId}/invites`,
      owner.cookie,
    );
    expect(invites.status).toBe(404);
    expect(invites.json.code).toBe("NOT_FOUND");

    const members = await call(
      `/api/v1/projects/${projectId}/members`,
      owner.cookie,
    );
    expect(members.status).toBe(404);
  });
});
