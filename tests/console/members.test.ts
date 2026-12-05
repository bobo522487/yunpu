import type { MemberRole } from "@yunpu/shared";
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

async function trackedAddMember(
  projectId: string,
  prefix: string,
  role: MemberRole,
) {
  const email = uniqueEmail(prefix);
  trackEmail(email);
  return addMember(projectId, email, role);
}

describe("family members (console)", () => {
  test("member list includes role and join time", async () => {
    const owner = await signUp(uniqueEmail("mem-owner"));
    const projectId = await trackedCreateProject(owner.cookie, "成员家族");
    const second = await trackedAddMember(projectId, "mem-b", "editor");

    const list = await call(
      `/api/v1/projects/${projectId}/members`,
      owner.cookie,
    );
    expect(list.status).toBe(200);
    const items = list.data?.items as Record<string, unknown>[];
    expect(items.length).toBe(2);
    expect(list.data?.myRole).toBe("owner");

    const ownerRow = items.find((item) => item.role === "owner");
    expect(ownerRow).toBeDefined();
    expect(typeof ownerRow?.joinedAt).toBe("string");

    const editorRow = items.find((item) => item.userId === second.userId);
    expect(editorRow?.role).toBe("editor");
    expect(typeof editorRow?.email).toBe("string");
    expect(typeof editorRow?.name).toBe("string");
  });

  test("owner updates member role; the last owner cannot be demoted", async () => {
    const owner = await trackedSignUp(uniqueEmail("mem-role-o"));
    const projectId = await trackedCreateProject(owner.cookie, "角色家族2");
    const target = await trackedAddMember(projectId, "mem-role-t", "viewer");

    const changed = await call(
      `/api/v1/projects/${projectId}/members/${target.userId}`,
      owner.cookie,
      { method: "PATCH", body: JSON.stringify({ role: "editor" }) },
    );
    expect(changed.status).toBe(200);
    expect((changed.data?.member as { role: string }).role).toBe("editor");

    const ownerRow = (
      (await call(`/api/v1/projects/${projectId}/members`, owner.cookie)).data
        ?.items as Record<string, unknown>[]
    ).find((item) => item.role === "owner");
    const ownerUserId = ownerRow?.userId as string;

    const demoteOwner = await call(
      `/api/v1/projects/${projectId}/members/${ownerUserId}`,
      owner.cookie,
      { method: "PATCH", body: JSON.stringify({ role: "viewer" }) },
    );
    expect(demoteOwner.status).toBe(403);
    expect(demoteOwner.json.code).toBe("FORBIDDEN");
  });

  test("viewer cannot modify members", async () => {
    const owner = await signUp(uniqueEmail("mem-v-o"));
    const projectId = await trackedCreateProject(owner.cookie, "只读家族");
    const viewer = await trackedAddMember(projectId, "mem-v-t", "viewer");
    const other = await trackedAddMember(projectId, "mem-v-x", "editor");

    const patch = await call(
      `/api/v1/projects/${projectId}/members/${other.userId}`,
      viewer.cookie,
      { method: "PATCH", body: JSON.stringify({ role: "owner" }) },
    );
    expect(patch.status).toBe(403);
    expect(patch.json.code).toBe("FORBIDDEN");

    const remove = await call(
      `/api/v1/projects/${projectId}/members/${other.userId}`,
      viewer.cookie,
      { method: "DELETE" },
    );
    expect(remove.status).toBe(403);

    const viewerList = await call(
      `/api/v1/projects/${projectId}/members`,
      viewer.cookie,
    );
    expect(viewerList.status).toBe(200);
    expect(viewer.userId).not.toBe(other.userId);
  });

  test("removing a member works; the last owner cannot be removed", async () => {
    const owner = await signUp(uniqueEmail("mem-del-o"));
    const projectId = await trackedCreateProject(owner.cookie, "移除家族");
    const target = await trackedAddMember(projectId, "mem-del-t", "editor");

    const removed = await call(
      `/api/v1/projects/${projectId}/members/${target.userId}`,
      owner.cookie,
      { method: "DELETE" },
    );
    expect(removed.status).toBe(200);

    const listAfter = await call(
      `/api/v1/projects/${projectId}/members`,
      owner.cookie,
    );
    expect((listAfter.data?.items as unknown[]).length).toBe(1);

    const ownerRow = (listAfter.data?.items as Record<string, unknown>[]).find(
      (item) => item.role === "owner",
    );
    const removeOwner = await call(
      `/api/v1/projects/${projectId}/members/${ownerRow?.userId}`,
      owner.cookie,
      { method: "DELETE" },
    );
    expect(removeOwner.status).toBe(403);
    expect(removeOwner.json.code).toBe("FORBIDDEN");
  });

  test("cross-tenant member management returns not found", async () => {
    const owner = await signUp(uniqueEmail("mem-x-o"));
    const projectId = await trackedCreateProject(owner.cookie, "跨租户家族");
    const target = await trackedAddMember(projectId, "mem-x-t", "editor");

    const stranger = await signUp(uniqueEmail("mem-x-s"));
    const list = await call(
      `/api/v1/projects/${projectId}/members`,
      stranger.cookie,
    );
    expect(list.status).toBe(404);
    expect(list.json.code).toBe("NOT_FOUND");

    const patch = await call(
      `/api/v1/projects/${projectId}/members/${target.userId}`,
      stranger.cookie,
      { method: "PATCH", body: JSON.stringify({ role: "owner" }) },
    );
    expect(patch.status).toBe(404);
  });

  test("unauthenticated member list is rejected", async () => {
    const owner = await signUp(uniqueEmail("mem-u-o"));
    const projectId = await trackedCreateProject(owner.cookie, "未登录家族");

    const result = await call(`/api/v1/projects/${projectId}/members`, null);
    expect(result.status).toBe(401);
  });
});
