import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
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
