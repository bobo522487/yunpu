import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  createMpCensusSession,
  inspectMpCensusTask,
  submitMpCensusHousehold,
} from "./mp-service";
import {
  createCensusTask,
  getCensusTaskQr,
  listCensusTasks,
  updateCensusTask,
} from "./service";

export const censusRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  censusRouter,
  "apps/api/src/modules/census/router.ts",
);

route(
  "get",
  "/projects/:projectId/census/tasks",
  async (c, { user, params }) => {
    const tasks = await listCensusTasks(user.id, params.projectId);
    return c.json({ ok: true, data: { tasks } });
  },
);

route(
  "post",
  "/projects/:projectId/census/tasks",
  async (c, { user, params, body }) => {
    const result = await createCensusTask(
      user.id,
      params.projectId,
      body,
      c.get("requestId"),
    );
    return c.json({ ok: true, data: result }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/census/tasks/:taskId",
  async (c, { user, params, body }) => {
    const task = await updateCensusTask(
      user.id,
      params.projectId,
      params.taskId,
      body,
    );
    return c.json({ ok: true, data: { task } });
  },
);

route(
  "get",
  "/projects/:projectId/census/tasks/:taskId/qr",
  async (c, { user, params }) => {
    const qr = await getCensusTaskQr(
      user.id,
      params.projectId,
      params.taskId,
      c.get("requestId"),
    );
    return c.json({ ok: true, data: { qr } });
  },
);

// ---- 小程序公开采丁接口（零协作者门槛，通过 wx.login openid 会话鉴权） ----

route.public("post", "/census/mp/session", async (c, { body }) => {
  const session = await createMpCensusSession(body, c.get("requestId"));
  return c.json({ ok: true, data: session });
});

route.public("post", "/census/mp/inspect", async (c, { body }) => {
  const task = await inspectMpCensusTask(body);
  return c.json({ ok: true, data: { task } });
});

route.public("post", "/census/mp/submissions", async (c, { body }) => {
  const submission = await submitMpCensusHousehold(body, c.get("requestId"));
  return c.json({ ok: true, data: { submission } }, 201);
});
