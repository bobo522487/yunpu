import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createProject,
  createTenantCleanupTracker,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "../auth/fixtures";
import { call } from "../fixtures/http";

const tracker = createTenantCleanupTracker();

beforeEach(() => {
  tracker.reset();
});

afterEach(async () => {
  await tracker.cleanup();
});

async function storedStatus(projectId: string): Promise<string | undefined> {
  return withAdminDb(async (client) => {
    const result = await client.query<{ status: string }>(
      "SELECT status FROM project WHERE id = $1",
      [projectId],
    );
    return result.rows[0]?.status;
  });
}

describe("PATCH /api/v1/projects/:id with an unsupported status", () => {
  test("returns the validation envelope and leaves the stored status unchanged", async () => {
    const email = tracker.trackEmail(uniqueEmail("org-status-negative"));
    const owner = await signUp(email);
    expect(owner.json.ok).toBe(true);
    const created = await createProject(owner.cookie, "状态校验家族");
    const projectId = tracker.trackProject(
      (created.data?.project as { id: string }).id,
    );

    expect(await storedStatus(projectId)).toBe("planning");

    const result = await call(`/api/v1/projects/${projectId}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({ status: "suspended", version: 1 }),
    });

    expect(result.status).toBe(400);
    expect(result.json.ok).toBe(false);
    expect(result.json.code).toBe("VALIDATION");
    expect(result.json.details).toHaveProperty("status");
    expect(result.json.details).not.toHaveProperty("issues");
    expect(await storedStatus(projectId)).toBe("planning");
  });
});
