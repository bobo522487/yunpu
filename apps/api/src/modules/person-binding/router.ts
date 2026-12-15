import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  adminBindMemberPerson,
  adminUnbindMemberPerson,
  bindSelfPersonDirect,
  getMyPersonBinding,
  listPersonBindingCandidatesForProject,
  sendPersonBindingSms,
  unbindSelfPerson,
  verifyPersonBindingSms,
} from "./service";

export const personBindingRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  personBindingRouter,
  "apps/api/src/modules/person-binding/router.ts",
);

route(
  "get",
  "/projects/:projectId/person-binding",
  async (c, { user, params }) => {
    const data = await getMyPersonBinding(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "get",
  "/projects/:projectId/person-binding/candidates",
  async (c, { user, params, query }) => {
    const data = await listPersonBindingCandidatesForProject(
      user.id,
      params.projectId,
      query,
    );
    return c.json({ ok: true, data });
  },
);

route(
  "put",
  "/projects/:projectId/person-binding",
  async (c, { user, params, body }) => {
    const boundPerson = await bindSelfPersonDirect(
      user.id,
      params.projectId,
      body.personId,
    );
    return c.json({ ok: true, data: { boundPerson } });
  },
);

route(
  "delete",
  "/projects/:projectId/person-binding",
  async (c, { user, params }) => {
    await unbindSelfPerson(user.id, params.projectId);
    return c.json({ ok: true, data: { unbound: true as const } });
  },
);

route(
  "post",
  "/projects/:projectId/person-binding/sms/send",
  async (c, { user, params, body }) => {
    const ipAddress =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
      c.req.header("x-real-ip") ||
      undefined;
    const result = await sendPersonBindingSms(user.id, params.projectId, body, {
      ipAddress,
      requestId: c.get("requestId"),
    });
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/person-binding/sms/verify",
  async (c, { user, params, body }) => {
    const boundPerson = await verifyPersonBindingSms(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: { boundPerson } });
  },
);

route(
  "put",
  "/projects/:projectId/members/:userId/person-binding",
  async (c, { user, params, body }) => {
    const boundPerson = await adminBindMemberPerson(
      user.id,
      params.projectId,
      params.userId,
      body.personId,
    );
    return c.json({ ok: true, data: { boundPerson } });
  },
);

route(
  "delete",
  "/projects/:projectId/members/:userId/person-binding",
  async (c, { user, params }) => {
    await adminUnbindMemberPerson(user.id, params.projectId, params.userId);
    return c.json({ ok: true, data: { unbound: true as const } });
  },
);
