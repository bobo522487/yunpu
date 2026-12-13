import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import { sourceAddress } from "../../middleware/login-rate-limit";
import type { ApiEnv } from "../../types";
import {
  createH5CensusSession,
  createMpCensusSession,
  inspectMpCensusTask,
  listMyMpCensusSubmissions,
  previewMpCensusAvatar,
  sendH5CensusRecoverCode,
  submitMpCensusHousehold,
  updateMyMpCensusSubmission,
  uploadMpCensusAvatar,
  verifyH5CensusRecoverCode,
  withdrawMyMpCensusSubmission,
} from "./mp-service";
import {
  approveCensusSubmission,
  getCensusPendingCount,
  getCensusSubmissionDetail,
  listCensusSubmissions,
  rejectCensusSubmission,
} from "./review-service";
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

// ---- PC 端待审队列、查重详情与审核入谱/驳回 ----

route(
  "get",
  "/projects/:projectId/census/pending-count",
  async (c, { user, params }) => {
    const result = await getCensusPendingCount(user.id, params.projectId);
    return c.json({ ok: true, data: result });
  },
);

route(
  "get",
  "/projects/:projectId/census/submissions",
  async (c, { user, params, query }) => {
    const result = await listCensusSubmissions(
      user.id,
      params.projectId,
      query,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "get",
  "/projects/:projectId/census/submissions/:submissionId",
  async (c, { user, params }) => {
    const submission = await getCensusSubmissionDetail(
      user.id,
      params.projectId,
      params.submissionId,
    );
    return c.json({ ok: true, data: { submission } });
  },
);

route(
  "post",
  "/projects/:projectId/census/submissions/:submissionId/approve",
  async (c, { user, params, body }) => {
    const result = await approveCensusSubmission(
      user.id,
      params.projectId,
      params.submissionId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/census/submissions/:submissionId/reject",
  async (c, { user, params, body }) => {
    const result = await rejectCensusSubmission(
      user.id,
      params.projectId,
      params.submissionId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

// ---- 公开采丁接口（零协作者门槛，通过短期会话令牌鉴权） ----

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

route.public("post", "/census/mp/my-submissions", async (c, { body }) => {
  const submissions = await listMyMpCensusSubmissions(body);
  return c.json({ ok: true, data: { submissions } });
});

route.public(
  "post",
  "/census/mp/my-submissions/update",
  async (c, { body }) => {
    const submission = await updateMyMpCensusSubmission(
      body,
      c.get("requestId"),
    );
    return c.json({ ok: true, data: { submission } });
  },
);

route.public(
  "post",
  "/census/mp/my-submissions/withdraw",
  async (c, { body }) => {
    const submission = await withdrawMyMpCensusSubmission(
      body,
      c.get("requestId"),
    );
    return c.json({ ok: true, data: { submission } });
  },
);

route.public("post", "/census/mp/avatar-upload", async (c, { body }) => {
  const avatar = await uploadMpCensusAvatar(body, c.get("requestId"));
  return c.json({ ok: true, data: { avatar } }, 201);
});

route.public("post", "/census/mp/avatar-preview", async (c, { body }) => {
  const avatar = await previewMpCensusAvatar(body);
  return c.json({ ok: true, data: { avatar } });
});

// ---- 独立移动 H5 采丁会话与手机号找回接口（ADR-0082） ----

route.public("post", "/census/h5/session", async (c, { body }) => {
  const session = await createH5CensusSession(body, {
    ipAddress: sourceAddress(c),
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data: session });
});

route.public("post", "/census/h5/recover/send-code", async (c, { body }) => {
  const result = await sendH5CensusRecoverCode(body, {
    ipAddress: sourceAddress(c),
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data: result });
});

route.public("post", "/census/h5/recover/verify", async (c, { body }) => {
  const session = await verifyH5CensusRecoverCode(body, c.get("requestId"));
  return c.json({ ok: true, data: session });
});
