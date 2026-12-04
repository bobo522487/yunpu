import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  createMediaLinkForProject,
  deleteMediaLinkForProject,
  downloadProjectMedia,
  uploadProjectMedia,
} from "../media/service";
import { trustedInviteOrigin } from "../organization/router";
import {
  createProjectInvite,
  listMyCollaboratedProjects,
  listProjectInvites,
  listProjectJoinRequests,
  listProjectMembers,
  listVisibleProjects,
  removeProjectMember,
  resendProjectInvite,
  reviewProjectJoinRequest,
  revokeProjectInvite,
  updateProjectMemberRole,
} from "./collaboration";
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

route("get", "/projects", async (c, { user }) => {
  const data = await listVisibleProjects(user.id);
  return c.json({ ok: true, data });
});

route("get", "/projects/collaborations", async (c, { user }) => {
  const items = await listMyCollaboratedProjects(user.id);
  return c.json({ ok: true, data: { items } });
});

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
    const link = await createMediaLinkForProject(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: { link } }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/media-links/:linkId",
  async (c, { user, params }) => {
    await deleteMediaLinkForProject(user.id, params.projectId, params.linkId);
    return c.json({ ok: true });
  },
);

// ---- 家族级协作成员与双轨邀请（ADR-0075） ----

route("get", "/projects/:projectId/members", async (c, { user, params }) => {
  const result = await listProjectMembers(user.id, params.projectId);
  return c.json({ ok: true, data: result });
});

route(
  "patch",
  "/projects/:projectId/members/:userId",
  async (c, { user, params, body }) => {
    const member = await updateProjectMemberRole(
      user.id,
      params.projectId,
      params.userId,
      body.role,
    );
    return c.json({ ok: true, data: { member } });
  },
);

route(
  "delete",
  "/projects/:projectId/members/:userId",
  async (c, { user, params }) => {
    await removeProjectMember(user.id, params.projectId, params.userId);
    return c.json({ ok: true, data: { removed: true } });
  },
);

route(
  "get",
  "/projects/:projectId/invites",
  async (c, { user, params, query }) => {
    const page = await listProjectInvites(user.id, params.projectId, query);
    return c.json({ ok: true, data: page });
  },
);

route(
  "post",
  "/projects/:projectId/invites",
  async (c, { user, params, body }) => {
    const origin = trustedInviteOrigin(c.req.header("origin"));
    const result = await createProjectInvite(
      user.id,
      params.projectId,
      body,
      origin,
    );
    return c.json({ ok: true, data: result }, 201);
  },
);

route(
  "post",
  "/projects/:projectId/invites/:inviteId/resend",
  async (c, { user, params }) => {
    const origin = trustedInviteOrigin(c.req.header("origin"));
    const result = await resendProjectInvite(
      user.id,
      params.projectId,
      params.inviteId,
      origin,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "delete",
  "/projects/:projectId/invites/:inviteId",
  async (c, { user, params }) => {
    await revokeProjectInvite(user.id, params.projectId, params.inviteId);
    return c.json({ ok: true, data: { revoked: true } });
  },
);

route(
  "get",
  "/projects/:projectId/join-requests",
  async (c, { user, params }) => {
    const items = await listProjectJoinRequests(user.id, params.projectId);
    return c.json({ ok: true, data: { items } });
  },
);

route(
  "post",
  "/projects/:projectId/join-requests/:requestId/approve",
  async (c, { user, params }) => {
    const result = await reviewProjectJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
      true,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/join-requests/:requestId/reject",
  async (c, { user, params }) => {
    const result = await reviewProjectJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
      false,
    );
    return c.json({ ok: true, data: result });
  },
);

export default projectRouter;
