import { randomBytes } from "node:crypto";
import { authAccount, authUser, authVerification } from "@yunpu/db";
import type {
  CreateWechatQrInput,
  WechatDevActionInput,
  WechatMpConfirmInput,
  WechatQrInit,
  WechatQrMode,
  WechatQrStatus,
} from "@yunpu/shared";
import { and, eq } from "drizzle-orm";
import { config } from "../../config";
import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import { resolvePublicWebBaseUrl } from "../census/task-policy";
import { authDb } from "./better-auth";
import {
  deleteAuthUser,
  provisionNewUser,
  provisionWithInvite,
} from "./provisioning";
import type { AuthResponse, InviteResult } from "./service";
import {
  issueSessionHeaders,
  syntheticWechatEmail,
  toPublicEmail,
} from "./session-issuer";

const WECHAT_QR_TTL_SECONDS = 300; // 5 minutes
const WECHAT_HTTP_TIMEOUT_MS = 8_000;

type WechatTicketPayload = {
  status: "pending" | "scanned" | "confirmed";
  mode: WechatQrMode;
  purpose?: "login" | "bind";
  inviteToken?: string;
  wechatAccountId?: string;
  nickname?: string;
  avatarUrl?: string | null;
};

type AccessTokenCache = {
  token: string;
  expiresAtMs: number;
};

/**
 * 微信 errcode → 用户可见文案。85412（personal entity not verified）是可操作的
 * 账号配置问题，不能和临时故障一样笼统提示"稍后重试"。
 */
function miniProgramQrErrorMessage(errcode?: number, errmsg?: string): string {
  if (errcode === 85412) {
    return "微信小程序个人主体尚未完成微信认证，请在公众平台或服务商处完成认证后再试";
  }
  if (errcode === 41030) {
    return "微信小程序尚未发布目标页面，请将 WECHAT_MP_ENV_VERSION 设为 trial（体验版）或发布新版小程序后再试";
  }
  if (errcode === 40001 || errcode === 40013 || errcode === 40125) {
    return "微信小程序 AppID 或 AppSecret 无效，请检查 WECHAT_MP_APP_ID 与 WECHAT_MP_APP_SECRET 配置";
  }
  if (errcode !== undefined) {
    return `生成微信小程序码失败（微信错误码 ${errcode}${errmsg ? `: ${errmsg}` : ""}）`;
  }
  return "生成微信小程序码失败，请稍后重试";
}

let mpAccessTokenCache: AccessTokenCache | null = null;

function ticketIdentifier(ticket: string): string {
  return `wechat:qr:${ticket}`;
}

function resolveWechatMode(): WechatQrMode {
  const env = config();
  if (env.WECHAT_PROVIDER === "miniprogram") return "miniprogram";
  if (env.WECHAT_PROVIDER === "open_platform") return "live";
  if (env.WECHAT_PROVIDER === "dev") return "dev";
  if (env.WECHAT_MP_APP_ID && env.WECHAT_MP_APP_SECRET) return "miniprogram";
  if (env.WECHAT_APP_ID && env.WECHAT_APP_SECRET) return "live";
  return "dev";
}

function parseTicketPayload(raw: string): WechatTicketPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<WechatTicketPayload>;
    if (
      (parsed.status === "pending" ||
        parsed.status === "scanned" ||
        parsed.status === "confirmed") &&
      (parsed.mode === "live" ||
        parsed.mode === "miniprogram" ||
        parsed.mode === "dev")
    ) {
      return parsed as WechatTicketPayload;
    }
    return null;
  } catch {
    return null;
  }
}

async function getMiniProgramAccessToken(requestId?: string): Promise<string> {
  const now = Date.now();
  if (mpAccessTokenCache && mpAccessTokenCache.expiresAtMs > now + 60_000) {
    return mpAccessTokenCache.token;
  }

  const env = config();
  if (!env.WECHAT_MP_APP_ID || !env.WECHAT_MP_APP_SECRET) {
    throw new AppError(
      "INTERNAL",
      "微信小程序缺少配置：需要 WECHAT_MP_APP_ID 与 WECHAT_MP_APP_SECRET",
    );
  }

  const params = new URLSearchParams({
    grant_type: "client_credential",
    appid: env.WECHAT_MP_APP_ID,
    secret: env.WECHAT_MP_APP_SECRET,
  });

  const res = await fetch(
    `https://api.weixin.qq.com/cgi-bin/token?${params.toString()}`,
    { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
  );
  const body = (await res.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    errcode?: number;
    errmsg?: string;
  } | null;

  if (!res.ok || !body?.access_token) {
    logEvent({
      event: "auth.wechat.mp_token_failed",
      request_id: requestId,
      result: "failed",
      reason: String(body?.errcode ?? res.status),
    });
    throw new AppError("INTERNAL", "获取微信小程序调用凭证失败，请稍后重试");
  }

  const ttlMs = Math.max(300, (body.expires_in ?? 7200) - 300) * 1000;
  mpAccessTokenCache = {
    token: body.access_token,
    expiresAtMs: now + ttlMs,
  };
  return body.access_token;
}

async function fetchMiniProgramQrDataUrl(
  ticket: string,
  requestId?: string,
  pageOverride?: string,
): Promise<string> {
  const env = config();
  const accessToken = await getMiniProgramAccessToken(requestId);
  const envVersion = env.WECHAT_MP_ENV_VERSION;
  const page = pageOverride ?? env.WECHAT_MP_PAGE;

  const res = await fetch(
    `https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scene: ticket,
        page,
        check_path: envVersion === "release",
        env_version: envVersion,
        width: 430,
      }),
      signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS),
    },
  );

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || contentType.includes("application/json")) {
    const errBody = (await res.json().catch(() => null)) as {
      errcode?: number;
      errmsg?: string;
    } | null;
    if (errBody?.errcode === 40001 || errBody?.errcode === 42001) {
      mpAccessTokenCache = null;
    }
    logEvent({
      event: "auth.wechat.mp_qr_failed",
      request_id: requestId,
      result: "failed",
      reason: `${errBody?.errcode ?? res.status}:${errBody?.errmsg ?? "unknown"}`,
    });
    throw new AppError(
      "INTERNAL",
      miniProgramQrErrorMessage(errBody?.errcode, errBody?.errmsg),
    );
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const mime = contentType.startsWith("image/")
    ? contentType.split(";")[0]
    : "image/png";
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

export async function createWechatQrSession(
  input: CreateWechatQrInput,
  requestId?: string,
): Promise<WechatQrInit> {
  const env = config();
  // 24 位十六进制严格满足小程序 getUnlimitedQRCode 的 scene <= 32 字符限制
  const ticket = randomBytes(12).toString("hex");
  const mode = resolveWechatMode();

  let qrUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/login?wechat_dev_ticket=${ticket}`;
  let qrImageDataUrl: string | undefined;

  if (mode === "miniprogram") {
    qrImageDataUrl = await fetchMiniProgramQrDataUrl(ticket, requestId);
    qrUrl = `weixin://dl/business/?t=${ticket}`;
  } else if (mode === "live" && env.WECHAT_APP_ID) {
    const redirectUri =
      env.WECHAT_REDIRECT_URI ||
      `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/api/v1/auth/wechat/callback`;
    const params = new URLSearchParams({
      appid: env.WECHAT_APP_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "snsapi_login",
      state: ticket,
    });
    qrUrl = `https://open.weixin.qq.com/connect/qrconnect?${params.toString()}#wechat_redirect`;
  }

  const payload: WechatTicketPayload = {
    status: "pending",
    mode,
    purpose: input.purpose ?? "login",
    inviteToken: input.inviteToken,
  };

  const now = new Date();
  await authDb.insert(authVerification).values({
    id: uuidv7(),
    identifier: ticketIdentifier(ticket),
    value: JSON.stringify(payload),
    expiresAt: new Date(now.getTime() + WECHAT_QR_TTL_SECONDS * 1000),
    createdAt: now,
    updatedAt: now,
  });

  logEvent({
    event: "auth.wechat.qr_created",
    request_id: requestId,
    result: "ok",
    reason: mode,
  });

  return {
    ticket,
    mode,
    qrUrl,
    qrImageDataUrl,
    expiresInSeconds: WECHAT_QR_TTL_SECONDS,
  };
}

export async function markMiniProgramQrScanned(
  ticket: string,
  requestId?: string,
): Promise<{ status: "scanned" | "expired"; purpose?: "login" | "bind" }> {
  const identifier = ticketIdentifier(ticket);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  const payload = parseTicketPayload(record.value);
  if (!payload || payload.mode !== "miniprogram") {
    return { status: "expired" };
  }

  if (payload.status === "pending") {
    await authDb
      .update(authVerification)
      .set({
        value: JSON.stringify({ ...payload, status: "scanned" }),
        updatedAt: new Date(),
      })
      .where(eq(authVerification.id, record.id));
  }

  logEvent({
    event: "auth.wechat.mp_scanned",
    request_id: requestId,
    result: "ok",
  });

  return { status: "scanned", purpose: payload.purpose ?? "login" };
}

export async function confirmMiniProgramQr(
  input: WechatMpConfirmInput,
  requestId?: string,
): Promise<{ status: "confirmed" | "expired"; purpose?: "login" | "bind" }> {
  const env = config();
  if (!env.WECHAT_MP_APP_ID || !env.WECHAT_MP_APP_SECRET) {
    throw new AppError("INTERNAL", "尚未配置微信小程序密钥");
  }

  const identifier = ticketIdentifier(input.ticket);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  const payload = parseTicketPayload(record.value);
  if (!payload || payload.mode !== "miniprogram") {
    return { status: "expired" };
  }

  const params = new URLSearchParams({
    appid: env.WECHAT_MP_APP_ID,
    secret: env.WECHAT_MP_APP_SECRET,
    js_code: input.jsCode,
    grant_type: "authorization_code",
  });
  const res = await fetch(
    `https://api.weixin.qq.com/sns/jscode2session?${params.toString()}`,
    { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
  );
  const session = (await res.json().catch(() => null)) as {
    openid?: string;
    unionid?: string;
    errcode?: number;
    errmsg?: string;
  } | null;

  if (!res.ok || !session?.openid) {
    logEvent({
      event: "auth.wechat.mp_code2session_failed",
      request_id: requestId,
      result: "failed",
      reason: String(session?.errcode ?? res.status),
    });
    throw new AppError("UNAUTHORIZED", "微信登录凭证校验失败，请重新扫码");
  }

  // 有 unionid 时优先存 unionid；否则带 mp: 前缀隔离小程序 openid，避免与未来开放平台 openid 冲突
  const wechatAccountId = session.unionid || `mp:${session.openid}`;
  const fallbackName = `微信用户${session.openid.slice(-4)}`;

  const updated: WechatTicketPayload = {
    ...payload,
    status: "confirmed",
    wechatAccountId,
    nickname: input.nickname?.trim() || fallbackName,
  };

  await authDb
    .update(authVerification)
    .set({
      value: JSON.stringify(updated),
      updatedAt: new Date(),
    })
    .where(eq(authVerification.id, record.id));

  logEvent({
    event: "auth.wechat.mp_confirmed",
    request_id: requestId,
    result: "ok",
    reason: payload.purpose ?? "login",
  });

  return { status: "confirmed", purpose: payload.purpose ?? "login" };
}

export async function applyWechatDevAction(
  input: WechatDevActionInput,
  requestId?: string,
): Promise<WechatQrStatus> {
  const env = config();
  if (resolveWechatMode() !== "dev") {
    throw new AppError("FORBIDDEN", "生产微信通道已启用，禁止调用开发模拟接口");
  }
  if (env.YUNPU_ENV !== "development" && env.YUNPU_ENV !== "test") {
    throw new AppError("FORBIDDEN", "当前环境不允许模拟扫码");
  }

  const identifier = ticketIdentifier(input.ticket);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    return { status: "expired", mode: "dev" };
  }

  const payload = parseTicketPayload(record.value);
  if (!payload || payload.mode !== "dev") {
    throw new AppError("VALIDATION", "无效的模拟扫码票据");
  }

  const nextStatus = input.action === "scan" ? "scanned" : "confirmed";
  const nickname = input.nickname?.trim() || "微信测试用户";
  const updated: WechatTicketPayload = {
    ...payload,
    status: nextStatus,
    wechatAccountId:
      payload.wechatAccountId || `dev_wx_${input.ticket.slice(0, 12)}`,
    nickname,
  };

  await authDb
    .update(authVerification)
    .set({
      value: JSON.stringify(updated),
      updatedAt: new Date(),
    })
    .where(eq(authVerification.id, record.id));

  logEvent({
    event: "auth.wechat.dev_action",
    request_id: requestId,
    result: "ok",
    reason: nextStatus,
  });

  return { status: nextStatus, mode: "dev" };
}

export async function handleWechatOAuthCallback(
  code: string,
  state: string,
  requestId?: string,
): Promise<{ ok: boolean; message: string }> {
  const env = config();
  if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET) {
    throw new AppError("INTERNAL", "尚未配置微信开放平台密钥");
  }

  const identifier = ticketIdentifier(state);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    return { ok: false, message: "登录二维码已过期，请返回页面刷新重试" };
  }

  const payload = parseTicketPayload(record.value);
  if (!payload) {
    return { ok: false, message: "登录票据无效" };
  }

  const tokenParams = new URLSearchParams({
    appid: env.WECHAT_APP_ID,
    secret: env.WECHAT_APP_SECRET,
    code,
    grant_type: "authorization_code",
  });
  const tokenRes = await fetch(
    `https://api.weixin.qq.com/sns/oauth2/access_token?${tokenParams.toString()}`,
    { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
  );
  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    openid?: string;
    unionid?: string;
    errmsg?: string;
  };
  if (!tokenJson.access_token || !tokenJson.openid) {
    logEvent({
      event: "auth.wechat.oauth_failed",
      request_id: requestId,
      result: "failed",
      reason: tokenJson.errmsg || "missing_openid",
    });
    return { ok: false, message: "微信授权失败，请返回重试" };
  }

  let nickname = "微信用户";
  let avatarUrl: string | null = null;
  try {
    const infoParams = new URLSearchParams({
      access_token: tokenJson.access_token,
      openid: tokenJson.openid,
      lang: "zh_CN",
    });
    const infoRes = await fetch(
      `https://api.weixin.qq.com/sns/userinfo?${infoParams.toString()}`,
      { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
    );
    const infoJson = (await infoRes.json()) as {
      nickname?: string;
      headimgurl?: string;
    };
    if (infoJson.nickname) nickname = infoJson.nickname;
    if (infoJson.headimgurl) avatarUrl = infoJson.headimgurl;
  } catch {
    // 非致命：拉取昵称头像失败时降级默认昵称
  }

  const updated: WechatTicketPayload = {
    ...payload,
    status: "confirmed",
    wechatAccountId: tokenJson.unionid || tokenJson.openid,
    nickname,
    avatarUrl,
  };

  await authDb
    .update(authVerification)
    .set({
      value: JSON.stringify(updated),
      updatedAt: new Date(),
    })
    .where(eq(authVerification.id, record.id));

  return { ok: true, message: "授权成功，正在自动登录云谱，可关闭此窗口" };
}

export async function pollWechatQrStatus(
  ticket: string,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
): Promise<{ status: WechatQrStatus; headers?: Headers }> {
  const identifier = ticketIdentifier(ticket);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  const fallbackMode = resolveWechatMode();

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    if (record) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.id, record.id));
    }
    return { status: { status: "expired", mode: fallbackMode } };
  }

  const payload = parseTicketPayload(record.value);
  if (!payload) {
    return { status: { status: "expired", mode: fallbackMode } };
  }

  if (payload.status !== "confirmed" || !payload.wechatAccountId) {
    return {
      status: { status: payload.status, mode: payload.mode },
    };
  }

  // 绑定场景：仅返回 confirmed，交由已登录态的 /account/wechat/bind 原子消费，不签发新登录会话
  if (payload.purpose === "bind") {
    return {
      status: {
        status: "confirmed",
        mode: payload.mode,
      },
    };
  }

  // 已确认：原子消费票据并签发会话
  const deleted = await authDb
    .delete(authVerification)
    .where(eq(authVerification.id, record.id))
    .returning({ id: authVerification.id });

  if (deleted.length === 0) {
    return { status: { status: "expired", mode: payload.mode } };
  }

  const authResult = await findOrCreateWechatUser(
    {
      wechatAccountId: payload.wechatAccountId,
      nickname: payload.nickname || "微信用户",
      avatarUrl: payload.avatarUrl ?? null,
      inviteToken: payload.inviteToken,
    },
    meta,
  );

  return {
    status: {
      status: "confirmed",
      mode: payload.mode,
      auth: {
        user: authResult.user,
        invite: authResult.invite,
      },
    },
    headers: authResult.headers,
  };
}

async function findOrCreateWechatUser(
  profile: {
    wechatAccountId: string;
    nickname: string;
    avatarUrl: string | null;
    inviteToken?: string;
  },
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
): Promise<AuthResponse> {
  const [linked] = await authDb
    .select({
      userId: authAccount.userId,
    })
    .from(authAccount)
    .where(
      and(
        eq(authAccount.providerId, "wechat"),
        eq(authAccount.accountId, profile.wechatAccountId),
      ),
    )
    .limit(1);

  if (linked) {
    const [existingUser] = await authDb
      .select()
      .from(authUser)
      .where(eq(authUser.id, linked.userId))
      .limit(1);
    if (existingUser) {
      const headers = await issueSessionHeaders(existingUser.id, meta);
      logEvent({
        event: "auth.wechat.signed_in",
        request_id: meta?.requestId,
        user_id: existingUser.id,
        result: "ok",
      });
      return {
        user: {
          id: existingUser.id,
          email: toPublicEmail(existingUser.email),
          name: existingUser.name,
          phoneNumber: existingUser.phoneNumber,
        },
        headers,
      };
    }
  }

  // 首次微信扫码：免强绑直接自动建号并进入工作区
  const userId = uuidv7();
  const now = new Date();
  const internalEmail = syntheticWechatEmail(profile.wechatAccountId);

  try {
    await authDb.insert(authUser).values({
      id: userId,
      name: profile.nickname,
      email: internalEmail,
      emailVerified: false,
      image: profile.avatarUrl,
      createdAt: now,
      updatedAt: now,
    });

    await authDb.insert(authAccount).values({
      id: uuidv7(),
      providerId: "wechat",
      accountId: profile.wechatAccountId,
      userId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    const mapped = tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }

  try {
    let invite: InviteResult;
    if (profile.inviteToken) {
      const outcome = await provisionWithInvite(userId, profile.inviteToken);
      invite = { accepted: outcome.accepted, reason: outcome.reason };
    } else {
      await provisionNewUser(userId);
      invite = { accepted: false };
    }

    const headers = await issueSessionHeaders(userId, meta);
    logEvent({
      event: "auth.wechat.registered",
      request_id: meta?.requestId,
      user_id: userId,
      result: "ok",
    });

    return {
      user: {
        id: userId,
        email: "",
        name: profile.nickname,
        phoneNumber: null,
      },
      invite,
      headers,
    };
  } catch (error) {
    try {
      await deleteAuthUser(userId);
    } catch {
      // ignore cleanup error
    }
    const mapped =
      error instanceof AppError ? error : tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }
}

/**
 * 原子消费一张已确认的微信绑定票据，返回微信身份标识与昵称。
 */
export async function consumeConfirmedWechatTicket(
  ticket: string,
): Promise<{ wechatAccountId: string; nickname: string }> {
  const identifier = ticketIdentifier(ticket);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    throw new AppError("VALIDATION", "绑定二维码已过期，请刷新重试");
  }

  const payload = parseTicketPayload(record.value);
  if (
    !payload ||
    payload.purpose !== "bind" ||
    payload.status !== "confirmed" ||
    !payload.wechatAccountId
  ) {
    throw new AppError("VALIDATION", "微信尚未确认授权，请扫码确认后重试");
  }

  const deleted = await authDb
    .delete(authVerification)
    .where(eq(authVerification.id, record.id))
    .returning({ id: authVerification.id });

  if (deleted.length === 0) {
    throw new AppError("VALIDATION", "绑定二维码已失效，请重新扫码");
  }

  return {
    wechatAccountId: payload.wechatAccountId,
    nickname: payload.nickname || "微信用户",
  };
}

export interface MiniProgramSceneQrResult {
  code: string;
  qrUrl: string;
  qrImageDataUrl?: string;
  mode: "miniprogram" | "dev" | "fallback";
  fallbackReason?: string | null;
}

/**
 * 复用小程序无限码生成能力（ADR-0079）：
 * - miniprogram 模式：调用 wxa/getwxacodeunlimit 生成小程序码 PNG DataURL；
 * - dev / 未配置小程序凭证时：降级返回可预览的 fallback 链接供前端本地绘制二维码。
 */
export async function generateMiniProgramSceneQr(params: {
  scene: string;
  page: string;
  fallbackPath: string;
  requestId?: string;
}): Promise<MiniProgramSceneQrResult> {
  const env = config();
  const mode = resolveWechatMode();
  const publicWebBase = resolvePublicWebBaseUrl(env);
  const fallbackUrl = `${publicWebBase}${params.fallbackPath}`;

  if (mode === "miniprogram") {
    try {
      const qrImageDataUrl = await fetchMiniProgramQrDataUrl(
        params.scene,
        params.requestId,
        params.page,
      );
      return {
        code: params.scene,
        qrUrl: `weixin://dl/business/?t=${params.scene}`,
        qrImageDataUrl,
        mode: "miniprogram",
        fallbackReason: null,
      };
    } catch (error) {
      const fallbackReason =
        error instanceof Error && error.message
          ? error.message
          : "调用微信生成小程序码接口失败，已自动降级为普通二维码";
      return {
        code: params.scene,
        qrUrl: fallbackUrl,
        mode: "fallback",
        fallbackReason,
      };
    }
  }

  return {
    code: params.scene,
    qrUrl: fallbackUrl,
    mode: mode === "dev" ? "dev" : "fallback",
    fallbackReason:
      "当前服务端未配置 WECHAT_MP_APP_ID / WECHAT_MP_APP_SECRET（或 WECHAT_PROVIDER=dev），已生成降级普通二维码",
  };
}

export interface MiniProgramCode2SessionResult {
  openid: string;
  unionid?: string;
}

/**
 * 通过微信小程序 wx.login 获取的 jsCode 兑换 openid（ADR-0079）。
 * 正式环境调用微信 sns/jscode2session；开发/测试态无小程序密钥时允许 `dev:` 前缀测试码。
 */
export async function exchangeMiniProgramCode2Session(
  jsCode: string,
  requestId?: string,
): Promise<MiniProgramCode2SessionResult> {
  const env = config();
  const mode = resolveWechatMode();

  if (
    mode !== "miniprogram" ||
    !env.WECHAT_MP_APP_ID ||
    !env.WECHAT_MP_APP_SECRET
  ) {
    if (env.YUNPU_ENV !== "development" && env.YUNPU_ENV !== "test") {
      throw new AppError("INTERNAL", "服务端尚未配置微信小程序凭证");
    }
    const clean =
      jsCode
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 32) || "dev";
    return { openid: `dev_mp_${clean}` };
  }

  const params = new URLSearchParams({
    appid: env.WECHAT_MP_APP_ID,
    secret: env.WECHAT_MP_APP_SECRET,
    js_code: jsCode,
    grant_type: "authorization_code",
  });
  const res = await fetch(
    `https://api.weixin.qq.com/sns/jscode2session?${params.toString()}`,
    { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
  );
  const session = (await res.json().catch(() => null)) as {
    openid?: string;
    unionid?: string;
    errcode?: number;
    errmsg?: string;
  } | null;

  if (!res.ok || !session?.openid) {
    logEvent({
      event: "census.mp.code2session_failed",
      request_id: requestId,
      result: "failed",
      reason: String(session?.errcode ?? res.status),
    });
    throw new AppError(
      "UNAUTHORIZED",
      "微信登录凭证校验失败，请重新进入小程序",
    );
  }

  return {
    openid: session.openid,
    unionid: session.unionid,
  };
}
