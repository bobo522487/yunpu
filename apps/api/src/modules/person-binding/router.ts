import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  adminBindMemberPerson,
  adminUnbindMemberPerson,
  getMyPersonBinding,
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
