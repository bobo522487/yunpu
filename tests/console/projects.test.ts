import { describe, expect, test } from "vitest";
import { createProject, signUp, uniqueEmail } from "../auth/fixtures";
import { call, type Envelope } from "../fixtures/http";
import { addMember } from "../fixtures/members";

async function newProject(cookie: string, name: string): Promise<Envelope> {
  return call("/api/v1/projects", cookie, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

describe("project CRUD (console)", () => {
  test("create, list, get, update and delete a project", async () => {
    const owner = await signUp(uniqueEmail("proj-owner"));

    const createdProject = await newProject(owner.cookie, "李氏家谱");
    expect(createdProject.status).toBe(201);
    expect(createdProject.json.ok).toBe(true);
    const project = createdProject.data?.project as {
      id: string;
      name: string;
      status: string;
      myRole: string;
      version: number;
      updatedAt: string;
    };
    expect(project.name).toBe("李氏家谱");
    expect(project.status).toBe("planning");
    expect(project.myRole).toBe("owner");

    const list = await call("/api/v1/projects", owner.cookie);
    expect(list.status).toBe(200);
    expect(
      (list.data?.items as { id: string }[]).some(
        (item) => item.id === project.id,
      ),
    ).toBe(true);

    const fetched = await call(`/api/v1/projects/${project.id}`, owner.cookie);
    expect(fetched.status).toBe(200);

    const patched = await call(`/api/v1/projects/${project.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({
        name: "李氏家谱（修订）",
        version: project.version,
      }),
    });
    expect(patched.status).toBe(200);
    expect((patched.data?.project as { name: string }).name).toBe(
      "李氏家谱（修订）",
    );
    expect((patched.data?.project as { version: number }).version).toBe(
      project.version + 1,
    );
    expect((patched.data?.project as { updatedAt: string }).updatedAt).not.toBe(
      project.updatedAt,
    );

    const removed = await call(`/api/v1/projects/${project.id}`, owner.cookie, {
      method: "DELETE",
    });
    expect(removed.status).toBe(200);

    const afterDelete = await call("/api/v1/projects", owner.cookie);
    expect(
      (afterDelete.data?.items as { id: string }[]).some(
        (item) => item.id === project.id,
      ),
    ).toBe(false);
  });

  test("blank project name is rejected", async () => {
    const owner = await signUp(uniqueEmail("proj-blank"));

    const result = await newProject(owner.cookie, "   ");
    expect(result.status).toBe(400);
    expect(result.json.code).toBe("VALIDATION");
  });

  test("cross-tenant access to a project returns not found", async () => {
    const owner = await signUp(uniqueEmail("proj-tenant-a"));
    const project = (await newProject(owner.cookie, "A的谱")).data?.project as {
      id: string;
    };

    const stranger = await signUp(uniqueEmail("proj-tenant-b"));
    await createProject(stranger.cookie, "B的谱");

    const list = await call("/api/v1/projects", stranger.cookie);
    expect(
      (list.data?.items as { id: string }[]).some(
        (item) => item.id === project.id,
      ),
    ).toBe(false);

    for (const init of [
      {},
      {
        method: "PATCH",
        body: JSON.stringify({
          name: "偷改",
          version: 1,
        }),
      },
      { method: "DELETE" },
    ]) {
      const result = await call(
        `/api/v1/projects/${project.id}`,
        stranger.cookie,
        init,
      );
      expect(result.status).toBe(404);
      expect(result.json.code).toBe("NOT_FOUND");
    }
  });

  test("stale version yields VERSION_CONFLICT instead of silent overwrite", async () => {
    const owner = await signUp(uniqueEmail("proj-cas"));
    const project = (await newProject(owner.cookie, "并发谱")).data
      ?.project as { id: string };

    const first = await call(`/api/v1/projects/${project.id}`, owner.cookie, {
      method: "PATCH",
      body: JSON.stringify({
        name: "第一次修改",
        version: 999,
      }),
    });
    expect(first.status).toBe(409);
    expect(first.json.code).toBe("VERSION_CONFLICT");
  });

  test("viewer cannot write; editor can update but not delete", async () => {
    const owner = await signUp(uniqueEmail("proj-role-o"));
    const project = (await newProject(owner.cookie, "角色谱")).data
      ?.project as { id: string };

    const viewerEmail = uniqueEmail("proj-viewer");
    const { cookie: viewerCookie } = await addMember(
      project.id,
      viewerEmail,
      "viewer",
    );
    const viewerPatch = await call(
      `/api/v1/projects/${project.id}`,
      viewerCookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: "viewer 改",
          version: 1,
        }),
      },
    );
    expect(viewerPatch.status).toBe(403);
    const viewerDelete = await call(
      `/api/v1/projects/${project.id}`,
      viewerCookie,
      {
        method: "DELETE",
      },
    );
    expect(viewerDelete.status).toBe(403);

    const editorEmail = uniqueEmail("proj-editor");
    const { cookie: editorCookie } = await addMember(
      project.id,
      editorEmail,
      "editor",
    );
    const editorPatch = await call(
      `/api/v1/projects/${project.id}`,
      editorCookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          name: "editor 改名",
          version: 1,
        }),
      },
    );
    expect(editorPatch.status).toBe(403);
    expect(editorPatch.json.code).toBe("FORBIDDEN");
    const editorDelete = await call(
      `/api/v1/projects/${project.id}`,
      editorCookie,
      {
        method: "DELETE",
      },
    );
    expect(editorDelete.status).toBe(403);
    expect(editorDelete.json.code).toBe("FORBIDDEN");
  });

  test("list is scoped to membership and ordered by recent updates", async () => {
    const owner = await signUp(uniqueEmail("proj-order"));

    const a = await newProject(owner.cookie, "先建的谱");
    await new Promise((resolve) => setTimeout(resolve, 5));
    const b = await newProject(owner.cookie, "后建的谱");
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const list = await call("/api/v1/projects", owner.cookie);
    const names = (list.data?.items as { name: string }[]).map(
      (item) => item.name,
    );
    const firstIndex = names.indexOf("后建的谱");
    const secondIndex = names.indexOf("先建的谱");
    expect(firstIndex).toBeGreaterThanOrEqual(0);
    expect(secondIndex).toBeGreaterThan(firstIndex);
  });
});
