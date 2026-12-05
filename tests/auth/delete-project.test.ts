import { describe, expect, test } from "vitest";
import { call } from "../fixtures/http";
import { createProject, listProjects, signUp, uniqueEmail } from "./fixtures";

describe("family soft delete", () => {
  test("owner can delete the family without it lingering in the visible list", async () => {
    const owner = await signUp(uniqueEmail("delete-family"));
    const created = await createProject(owner.cookie, "待删除家族");
    expect(created.ok).toBe(true);
    const projectId = (created.data?.project as { id: string }).id;

    const removed = await call(`/api/v1/projects/${projectId}`, owner.cookie, {
      method: "DELETE",
    });
    expect(removed).toMatchObject({
      status: 200,
      json: { ok: true },
    });
    expect((removed.data as { deleted: boolean }).deleted).toBe(true);

    const remaining = await listProjects(owner.cookie);
    const items = (remaining.data?.items as { id: string }[]) ?? [];
    expect(items.some((item) => item.id === projectId)).toBe(false);
  });
});
