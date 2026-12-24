import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  adminBindMemberPerson,
  adminUnbindMemberPerson,
  approvePersonBindingRequest,
  createPersonBindingRequest,
  getMyPersonBinding,
  listPendingPersonBindingRequests,
  rejectPersonBindingRequest,
  selfBindPerson,
  withdrawPersonBindingRequest,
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
  "put",
  "/projects/:projectId/person-binding/self",
  async (c, { user, params, body }) => {
    const boundPerson = await selfBindPerson(
      user.id,
      params.projectId,
      body.personId,
    );
    return c.json({ ok: true, data: { boundPerson } });
  },
);

route(
  "get",
  "/projects/:projectId/person-binding-requests",
  async (c, { user, params }) => {
    const items = await listPendingPersonBindingRequests(
      user.id,
      params.projectId,
    );
    return c.json({ ok: true, data: { items } });
  },
);

route(
  "post",
  "/projects/:projectId/person-binding-requests",
  async (c, { user, params, body }) => {
    const request = await createPersonBindingRequest(
      user.id,
      params.projectId,
      body.personId,
    );
    return c.json({ ok: true, data: { request } }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/person-binding-requests/:requestId",
  async (c, { user, params }) => {
    await withdrawPersonBindingRequest(
      user.id,
      params.projectId,
      params.requestId,
    );
    return c.json({ ok: true, data: { withdrawn: true as const } });
  },
);

route(
  "post",
  "/projects/:projectId/person-binding-requests/:requestId/approve",
  async (c, { user, params }) => {
    const boundPerson = await approvePersonBindingRequest(
      user.id,
      params.projectId,
      params.requestId,
    );
    return c.json({ ok: true, data: { boundPerson } });
  },
);

route(
  "post",
  "/projects/:projectId/person-binding-requests/:requestId/reject",
  async (c, { user, params }) => {
    await rejectPersonBindingRequest(
      user.id,
      params.projectId,
      params.requestId,
    );
    return c.json({ ok: true, data: { rejected: true as const } });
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
