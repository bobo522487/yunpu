import { randomUUID, timingSafeEqual } from "node:crypto";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { config } from "../../config";
import { createContractBinder } from "../../lib/contract";
import {
  MAX_HERITAGE_ARCHIVE_UPLOAD_BYTES,
  openDiskZipReader,
} from "../../lib/zip-reader";
import type { ApiEnv } from "../../types";
import {
  createMediaLinkForProject,
  deleteMediaLinkForProject,
  downloadProjectMedia,
  listTargetMediaLinksForProject,
  uploadProjectMedia,
} from "../media/service";
import { exportProjectHeritageArchive } from "./archive";
import { importProjectHeritageArchive } from "./archive-restore";
import {
  acceptInvite,
  acceptMyInviteById,
  createProjectInvite,
  listMyPendingInvites,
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
  approveDelegatedJoinRequest,
  getDelegatedApprovalsOverview,
  rejectDelegatedJoinRequest,
} from "./delegated-approvals";
import {
  createFamilyAnnouncement,
  deleteFamilyAnnouncement,
  listFamilyAnnouncements,
  updateFamilyAnnouncement,
} from "./family-announcements";
import {
  getFamilyRemindersOverview,
  markFamilyRemindersRead,
} from "./family-reminders";
import {
  confirmInviteSelfVerify,
  previewInvite,
  sendInviteSelfVerifySms,
  submitInviteProfile,
} from "./invite-onboarding";
import {
  getFamilyLayoutConfig,
  updateFamilyLayoutConfig,
} from "./layout-config";
import {
  listPersonSubscriptions,
  subscribePerson,
  unsubscribePerson,
} from "./person-subscriptions";
import {
  dispatchDailyCalendarReminders,
  getReminderSubscriptionStatus,
  recordReminderSubscriptionGrants,
} from "./reminder-dispatch";
import {
  createProject,
  getProjectById,
  removeProject,
  updateProject,
} from "./service";
import { getProjectStats } from "./stats";

export function trustedInviteOrigin(requestOrigin: string | undefined): string {
  const env = config();
  const allowed = new Set(env.CORS_ORIGINS);
  if (requestOrigin && allowed.has(requestOrigin)) {
    return requestOrigin;
  }
  return env.CORS_ORIGINS[0] ?? env.BETTER_AUTH_URL;
}

export const projectRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  projectRouter,
  "apps/api/src/modules/project/router.ts",
);

route("get", "/projects", async (c, { user }) => {
  const data = await listVisibleProjects(user.id);
  return c.json({ ok: true, data });
});

route("post", "/projects", async (c, { user, body }) => {
  const project = await createProject(user.id, body);
  return c.json({ ok: true, data: { project } }, 201);
});

async function streamRequestBodyToTempZip(
  request: Request,
  tmpPath: string,
): Promise<
  | { ok: true; sizeBytes: number }
  | { ok: false; status: 400 | 413; message: string }
> {
  const declaredLen = Number(request.headers.get("content-length") ?? "0");
  if (
    Number.isFinite(declaredLen) &&
    declaredLen > MAX_HERITAGE_ARCHIVE_UPLOAD_BYTES
  ) {
    return {
      ok: false,
      status: 413,
      message: "传世归档包体积不能超过 300MB",
    };
  }
  const body = request.body;
  if (!body) {
    return { ok: false, status: 400, message: "请上传有效的 .zip 传世归档包" };
  }
  const ws = createWriteStream(tmpPath);
  const reader = body.getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_HERITAGE_ARCHIVE_UPLOAD_BYTES) {
        await reader.cancel().catch(() => {});
        ws.destroy();
        return {
          ok: false,
          status: 413,
          message: "传世归档包体积不能超过 300MB",
        };
      }
      if (!ws.write(value)) {
        await new Promise<void>((resolve, reject) => {
          ws.once("drain", resolve);
          ws.once("error", reject);
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.once("finish", resolve);
      ws.once("error", reject);
      ws.end();
    });
  } catch (err) {
    ws.destroy();
    throw err;
  }
  if (total === 0) {
    return { ok: false, status: 400, message: "上传的传世归档包为空文件" };
  }
  return { ok: true, sizeBytes: total };
}

route("post", "/projects/import-archive", async (c, { user, query }) => {
  const tmpPath = join(tmpdir(), `yunpu-archive-${randomUUID()}.zip`);
  let reader: Awaited<ReturnType<typeof openDiskZipReader>> | null = null;
  try {
    const streamed = await streamRequestBodyToTempZip(c.req.raw, tmpPath);
    if (!streamed.ok) {
      return c.json(
        { ok: false, code: "VALIDATION", message: streamed.message },
        streamed.status,
      );
    }
    reader = await openDiskZipReader(tmpPath);
    const result = await importProjectHeritageArchive(user.id, reader, {
      projectNameOverride: query.name,
    });
    return c.json({ ok: true, data: result }, 201);
  } catch (err) {
    // ZIP 结构解析错误统一映射为 400 校验错误，AppError 由全局错误中间件处理
    if (err instanceof Error && !("status" in err) && !("code" in err)) {
      return c.json(
        { ok: false, code: "VALIDATION", message: err.message },
        400,
      );
    }
    throw err;
  } finally {
    await reader?.close().catch(() => {});
    await unlink(tmpPath).catch(() => {});
  }
});

route("get", "/projects/:projectId", async (c, { user, params }) => {
  const project = await getProjectById(user.id, params.projectId);
  return c.json({ ok: true, data: { project } });
});

route("get", "/projects/:projectId/stats", async (c, { user, params }) => {
  const stats = await getProjectStats(user.id, params.projectId);
  return c.json({ ok: true, data: stats });
});

route("get", "/projects/:projectId/archive", async (_c, { user, params }) =>
  exportProjectHeritageArchive(user.id, params.projectId),
);

route(
  "get",
  "/projects/:projectId/layout-config",
  async (c, { user, params }) => {
    const config = await getFamilyLayoutConfig(user.id, params.projectId);
    return c.json({ ok: true, data: config });
  },
);

route(
  "put",
  "/projects/:projectId/layout-config",
  async (c, { user, params, body }) => {
    const config = await updateFamilyLayoutConfig(
      user.id,
      params.projectId,
      body.version,
      body.layoutConfig,
    );
    return c.json({ ok: true, data: config });
  },
);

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
  "get",
  "/projects/:projectId/media-links",
  async (c, { user, params, query }) => {
    const items = await listTargetMediaLinksForProject(
      user.id,
      params.projectId,
      query.targetType,
      query.targetId,
    );
    return c.json({ ok: true, data: { items } });
  },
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

// ---- 家族成员与邀请（ADR-0078：单表三角色 + 纯家族级邀请） ----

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
    const page = await listProjectInvites(user.id, params.projectId, {
      limit: query.limit ?? 50,
    });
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
    const data = await listProjectJoinRequests(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/join-requests/:requestId/approve",
  async (c, { user, params, body }) => {
    const result = await reviewProjectJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
      true,
      body ?? undefined,
    );
    return c.json({
      ok: true,
      data: {
        approved: true as const,
        boundPersonId: result.boundPersonId,
        createdPersonId: result.createdPersonId,
      },
    });
  },
);

route(
  "post",
  "/projects/:projectId/join-requests/:requestId/reject",
  async (c, { user, params }) => {
    await reviewProjectJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
      false,
    );
    return c.json({ ok: true, data: { rejected: true as const } });
  },
);

// ---- 家族日历与近期动态播报（ADR-0137 Phase 1） ----

route(
  "get",
  "/projects/:projectId/reminders",
  async (c, { user, params, query }) => {
    const windowDays = query?.windowDays ? Number(query.windowDays) : undefined;
    const data = await getFamilyRemindersOverview(user.id, params.projectId, {
      windowDays: Number.isFinite(windowDays) ? windowDays : undefined,
    });
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/reminders/read",
  async (c, { user, params }) => {
    const data = await markFamilyRemindersRead(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "get",
  "/projects/:projectId/reminder-subscriptions",
  async (c, { user, params }) => {
    const data = await getReminderSubscriptionStatus(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/reminder-subscriptions",
  async (c, { user, params, body }) => {
    const data = await recordReminderSubscriptionGrants(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data });
  },
);

// ---- 家族公告（ADR-0139 / ADR-0143，Owner 与 Editor 可写，全体成员只读） ----

route(
  "get",
  "/projects/:projectId/announcements",
  async (c, { user, params }) => {
    const items = await listFamilyAnnouncements(user.id, params.projectId);
    return c.json({ ok: true, data: { items } });
  },
);

route(
  "post",
  "/projects/:projectId/announcements",
  async (c, { user, params, body }) => {
    const data = await createFamilyAnnouncement(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/announcements/:announcementId",
  async (c, { user, params, body }) => {
    const data = await updateFamilyAnnouncement(
      user.id,
      params.projectId,
      params.announcementId,
      body,
    );
    return c.json({ ok: true, data });
  },
);

route(
  "delete",
  "/projects/:projectId/announcements/:announcementId",
  async (c, { user, params }) => {
    await deleteFamilyAnnouncement(
      user.id,
      params.projectId,
      params.announcementId,
    );
    return c.json({ ok: true, data: { deleted: true as const } });
  },
);

// ---- 显式人物订阅（ADR-0139） ----

route(
  "get",
  "/projects/:projectId/person-subscriptions",
  async (c, { user, params }) => {
    const data = await listPersonSubscriptions(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/person-subscriptions/:personId",
  async (c, { user, params }) => {
    const data = await subscribePerson(
      user.id,
      params.projectId,
      params.personId,
    );
    return c.json({ ok: true, data });
  },
);

route(
  "delete",
  "/projects/:projectId/person-subscriptions/:personId",
  async (c, { user, params }) => {
    const data = await unsubscribePerson(
      user.id,
      params.projectId,
      params.personId,
    );
    return c.json({ ok: true, data });
  },
);

route.public("post", "/internal/reminders/dispatch", async (c) => {
  const expectedSecret = config().INTERNAL_CRON_SECRET?.trim();
  const provided = c.req.header("x-cron-secret")?.trim() ?? "";
  if (
    !expectedSecret ||
    !provided ||
    expectedSecret.length !== provided.length ||
    !timingSafeEqual(Buffer.from(expectedSecret), Buffer.from(provided))
  ) {
    return c.json(
      {
        ok: false,
        error: { code: "UNAUTHORIZED", message: "未授权的调度请求" },
      },
      401,
    );
  }
  const referenceDate = c.req.query("referenceDate") || undefined;
  const summary = await dispatchDailyCalendarReminders({ referenceDate });
  return c.json({ ok: true, data: summary });
});

// ---- 直系委托审批与近亲未认领清单（ADR-0136 Phase 2） ----

route(
  "get",
  "/projects/:projectId/delegated-approvals",
  async (c, { user, params }) => {
    const data = await getDelegatedApprovalsOverview(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/delegated-approvals/:requestId/approve",
  async (c, { user, params, body }) => {
    const result = await approveDelegatedJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
      body.personId,
    );
    return c.json({
      ok: true,
      data: {
        approved: true as const,
        boundPersonId: result.boundPersonId,
        displayName: result.displayName,
      },
    });
  },
);

route(
  "post",
  "/projects/:projectId/delegated-approvals/:requestId/reject",
  async (c, { user, params }) => {
    await rejectDelegatedJoinRequest(
      user.id,
      params.projectId,
      params.requestId,
    );
    return c.json({ ok: true, data: { rejected: true as const } });
  },
);

// ---- 受邀人统一入族（预览 / 资料提交 / 自助手机号验证） / 我的待处理邀请 ----

route.public("get", "/invites/preview", async (c, { query }) => {
  const user = c.get("user");
  const data = await previewInvite(user?.id ?? null, query.token);
  return c.json({ ok: true, data });
});

route("post", "/invites/submit-profile", async (c, { user, body }) => {
  const data = await submitInviteProfile(user.id, body);
  return c.json({ ok: true, data });
});

route("post", "/invites/self-verify/sms/send", async (c, { user, body }) => {
  const data = await sendInviteSelfVerifySms(user.id, body, {
    ipAddress: c.req.header("x-forwarded-for") ?? undefined,
    requestId: c.get("requestId"),
  });
  return c.json({ ok: true, data });
});

route("post", "/invites/self-verify/sms/verify", async (c, { user, body }) => {
  const data = await confirmInviteSelfVerify(user.id, body);
  return c.json({ ok: true, data });
});

route("post", "/invites/accept", async (c, { user, body }) => {
  const result = await acceptInvite(user.id, body.token);
  return c.json({ ok: true, data: result });
});

route("get", "/invites/mine", async (c, { user }) => {
  const data = await listMyPendingInvites(user.id);
  return c.json({ ok: true, data });
});

route("post", "/invites/:inviteId/accept", async (c, { user, params }) => {
  const result = await acceptMyInviteById(user.id, params.inviteId);
  return c.json({ ok: true, data: result });
});

export default projectRouter;
