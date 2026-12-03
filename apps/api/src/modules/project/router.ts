import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  createMediaLinkForProject,
  deleteMediaLinkForProject,
  downloadProjectMedia,
  uploadProjectMedia,
} from "../media/service";
import {
  createProject,
  getProjectById,
  listProjectsForOrg,
  removeProject,
  updateProject,
} from "./service";

export const projectRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  projectRouter,
  "apps/api/src/modules/project/router.ts",
);

route(
  "get",
  "/organizations/:organizationId/projects",
  async (c, { user, params, query }) => {
    const page = await listProjectsForOrg(user.id, params.organizationId, {
      cursor: query.cursor,
      limit: query.limit,
    });
    return c.json({ ok: true, data: page });
  },
);

route(
  "post",
  "/organizations/:organizationId/projects",
  async (c, { user, params, body }) => {
    const project = await createProject(user.id, params.organizationId, body);
    return c.json({ ok: true, data: { project } }, 201);
  },
);

route("get", "/projects/:projectId", async (c, { user, params }) => {
  const project = await getProjectById(user.id, params.projectId);
  return c.json({ ok: true, data: { project } });
});

route("patch", "/projects/:projectId", async (c, { user, params, body }) => {
  const { version, ...values } = body;
  const project = await updateProject(
    user.id,
    params.projectId,
    version,
    values,
  );
  return c.json({ ok: true, data: { project } });
});

route("delete", "/projects/:projectId", async (c, { user, params }) => {
  await removeProject(user.id, params.projectId);
  return c.json({ ok: true, data: { deleted: true } });
});

route("post", "/projects/:projectId/media", async (c, { user, params }) => {
  const result = await uploadProjectMedia({
    userId: user.id,
    projectId: params.projectId,
    namespace: "projects",
    request: c.req.raw,
  });
  if (!result.ok) {
    return c.json(
      { ok: false, code: "VALIDATION", message: "图片大小不能超过 5MB" },
      413,
    );
  }
  return c.json(
    {
      ok: true,
      data: { key: result.key, url: result.url, asset: result.asset },
    },
    201,
  );
});

route(
  "get",
  "/projects/:projectId/media/:fileName",
  async (_c, { user, params }) =>
    downloadProjectMedia({
      userId: user.id,
      projectId: params.projectId,
      namespace: "projects",
      fileName: params.fileName,
    }),
);

route(
  "post",
  "/projects/:projectId/media-links",
  async (c, { user, params, body }) => {
    const result = await createMediaLinkForProject(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: result }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/media-links/:linkId",
  async (c, { user, params }) => {
    const result = await deleteMediaLinkForProject(
      user.id,
      params.projectId,
      params.linkId,
    );
    return c.json({ ok: true, data: result });
  },
);

export default projectRouter;
