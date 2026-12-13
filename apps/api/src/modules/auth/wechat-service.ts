import { randomBytes, randomInt } from "node:crypto";
import { authAccount, authUser, authVerification } from "@yunpu/db";
import type {
  CreateWechatQrInput,
  WechatDevActionInput,
  WechatMpConfirmInput,
  WechatMpLoginInput,
  WechatMpLoginResult,
  WechatMpSessionInput,
  WechatMpSessionResult,
  WechatQrInit,
  WechatQrMode,
  WechatQrStatus,
} from "@yunpu/shared";
import { and, eq, inArray } from "drizzle-orm";
import { config } from "../../config";
import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  resolveWechatMode as resolveWechatModeFromEnv,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { authDb } from "./better-auth";
import {
  deleteAuthUser,
  provisionNewUser,
  provisionWithInvite,
} from "./provisioning";
import { type AuthResponse, type InviteResult, signIn } from "./service";
import {
  issueSessionHeaders,
  issueSessionToken,
  syntheticWechatEmail,
  toPublicEmail,
} from "./session-issuer";
import { signInWithSms } from "./sms-service";
import {
  buildMiniProgramAccountCandidates,
  extractSignedTokenFromHeaders,
  toCanonicalMiniProgramAccountId,
} from "./wechat-mp-identity";

const WECHAT_QR_TTL_SECONDS = 300; // 5 minutes
const WECHAT_HTTP_TIMEOUT_MS = 8_000;
const SHORT_CODE_PATTERN = /^\d{6}$/;
const SHORT_CODE_RATE_WINDOW_MS = 60_000;
const SHORT_CODE_MAX_FAILURES_PER_MINUTE = 10;

const shortCodeFailureLog = new Map<string, number[]>();

function pruneShortCodeFailures(rateKey: string, now: number): number[] {
  const recent = (shortCodeFailureLog.get(rateKey) ?? []).filter(
    (ts) => now - ts < SHORT_CODE_RATE_WINDOW_MS,
  );
  if (recent.length === 0) {
    shortCodeFailureLog.delete(rateKey);
  } else {
    shortCodeFailureLog.set(rateKey, recent);
  }
  return recent;
}

function assertShortCodeRateLimit(rateKey: string): void {
  const recent = pruneShortCodeFailures(rateKey, Date.now());
  if (recent.length >= SHORT_CODE_MAX_FAILURES_PER_MINUTE) {
    throw new AppError(
      "RATE_LIMITED",
      "口令尝试次数过多，请 1 分钟后再试或刷新登录二维码",
    );
  }
}

function recordShortCodeFailure(rateKey: string): void {
  const now = Date.now();
  const recent = pruneShortCodeFailures(rateKey, now);
  recent.push(now);
  shortCodeFailureLog.set(rateKey, recent);
}

type WechatTicketPayload = {
  status: "pending" | "scanned" | "confirmed";
  mode: WechatQrMode;
  purpose?: "login" | "bind";
  inviteToken?: string;
  shortCode?: string;
  wechatAccountId?: string;
  nickname?: string;
  avatarUrl?: string | null;
};

function ticketIdentifier(ticket: string): string {
  return `wechat:qr:${ticket}`;
}

function shortCodeIdentifier(shortCode: string): string {
  return `wechat:qr-code:${shortCode}`;
}

async function deleteShortCodeMapping(shortCode?: string): Promise<void> {
  if (!shortCode) return;
  await authDb
    .delete(authVerification)
    .where(eq(authVerification.identifier, shortCodeIdentifier(shortCode)));
}

async function resolveMiniProgramTicket(
  ticketOrCode: string,
  rateLimitKey?: string,
): Promise<string | null> {
  if (!SHORT_CODE_PATTERN.test(ticketOrCode)) {
    return ticketOrCode;
  }
  const key = rateLimitKey || "global";
  assertShortCodeRateLimit(key);

  const [mapping] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, shortCodeIdentifier(ticketOrCode)))
    .limit(1);

  if (!mapping || mapping.expiresAt.getTime() <= Date.now()) {
    recordShortCodeFailure(key);
    if (mapping) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.id, mapping.id));
    }
    return null;
  }

  return mapping.value;
}

function resolveWechatMode(): WechatQrMode {
  return resolveWechatModeFromEnv(config());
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

export async function createWechatQrSession(
  input: CreateWechatQrInput,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<WechatQrInit> {
  const env = config();
  // 24 位十六进制严格满足小程序 getUnlimitedQRCode 的 scene <= 32 字符限制
  const ticket = randomBytes(12).toString("hex");
  const mode = mpGateway.getMode();

  let qrUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/login?wechat_dev_ticket=${ticket}`;
  let qrImageDataUrl: string | undefined;
  let shortCode: string | undefined;
  let qrFallback: boolean | undefined;

  if (mode === "miniprogram") {
    const loginQr = await mpGateway.generateLoginQr({
      ticket,
      requestId,
    });
    qrUrl = loginQr.qrUrl;
    qrImageDataUrl = loginQr.qrImageDataUrl;
    if (loginQr.qrFallback) {
      qrFallback = true;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = String(randomInt(100_000, 1_000_000));
        const [existing] = await authDb
          .select({
            id: authVerification.id,
            expiresAt: authVerification.expiresAt,
          })
          .from(authVerification)
          .where(
            eq(authVerification.identifier, shortCodeIdentifier(candidate)),
          )
          .limit(1);
        if (!existing) {
          shortCode = candidate;
          break;
        }
        if (existing.expiresAt.getTime() <= Date.now()) {
          await authDb
            .delete(authVerification)
            .where(eq(authVerification.id, existing.id));
          shortCode = candidate;
          break;
        }
      }
    }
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
    shortCode,
  };

  const now = new Date();
  const expiresAt = new Date(now.getTime() + WECHAT_QR_TTL_SECONDS * 1000);
  await authDb.insert(authVerification).values({
    id: uuidv7(),
    identifier: ticketIdentifier(ticket),
    value: JSON.stringify(payload),
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  if (shortCode) {
    await authDb.insert(authVerification).values({
      id: uuidv7(),
      identifier: shortCodeIdentifier(shortCode),
      value: ticket,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });
  }

  logEvent({
    event: "auth.wechat.qr_created",
    request_id: requestId,
    result: "ok",
    reason: qrFallback ? `${mode}:fallback` : mode,
  });

  return {
    ticket,
    mode,
    qrUrl,
    qrImageDataUrl,
    ...(shortCode ? { shortCode } : {}),
    ...(qrFallback ? { qrFallback } : {}),
    expiresInSeconds: WECHAT_QR_TTL_SECONDS,
  };
}

export async function markMiniProgramQrScanned(
  ticketOrCode: string,
  requestId?: string,
  rateLimitKey?: string,
): Promise<{
  status: "scanned" | "expired";
  purpose?: "login" | "bind";
  ticket?: string;
}> {
  const resolvedTicket = await resolveMiniProgramTicket(
    ticketOrCode,
    rateLimitKey,
  );
  if (!resolvedTicket) {
    return { status: "expired" };
  }

  const identifier = ticketIdentifier(resolvedTicket);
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

  return {
    status: "scanned",
    purpose: payload.purpose ?? "login",
    ticket: resolvedTicket,
  };
}

export async function confirmMiniProgramQr(
  input: WechatMpConfirmInput,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
  rateLimitKey?: string,
): Promise<{ status: "confirmed" | "expired"; purpose?: "login" | "bind" }> {
  const lookup = input.shortCode ?? input.ticket;
  if (!lookup) {
    return { status: "expired" };
  }
  const resolvedTicket = await resolveMiniProgramTicket(lookup, rateLimitKey);
  if (!resolvedTicket) {
    return { status: "expired" };
  }

  const identifier = ticketIdentifier(resolvedTicket);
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

  const session = await mpGateway.exchangeCode2Session(input.jsCode, {
    requestId,
    allowDevFallback: false,
  });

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

  await deleteShortCodeMapping(payload.shortCode);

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
  await deleteShortCodeMapping(payload.shortCode);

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
  await deleteShortCodeMapping(payload.shortCode);

  return {
    wechatAccountId: payload.wechatAccountId,
    nickname: payload.nickname || "微信用户",
  };
}

/**
 * 微信小程序启动静默换态（ADR-0082 §4）：
 * 通过 wx.login() 换取 openid/unionid；若已绑定云谱账号，直接签发 Better Auth Bearer 令牌；
 * 未绑定用户返回 bound: false，由前端引导手机号短信或账密登录并自动绑定。
 */
export async function exchangeMiniProgramSession(
  input: WechatMpSessionInput,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<WechatMpSessionResult> {
  const session = await mpGateway.exchangeCode2Session(input.jsCode, {
    requestId: meta?.requestId,
    allowDevFallback: false,
    logEventName: "auth.wechat.mp_session_failed",
    unauthorizedMessage: "微信登录凭证校验失败，请重新打开小程序",
  });

  const candidateIds = buildMiniProgramAccountCandidates(session);

  const [linked] = await authDb
    .select({ userId: authAccount.userId })
    .from(authAccount)
    .where(
      and(
        eq(authAccount.providerId, "wechat"),
        inArray(authAccount.accountId, candidateIds),
      ),
    )
    .limit(1);

  if (!linked) {
    return {
      bound: false,
      token: null,
      expiresAt: null,
      user: null,
    };
  }

  const [existingUser] = await authDb
    .select()
    .from(authUser)
    .where(eq(authUser.id, linked.userId))
    .limit(1);

  if (!existingUser) {
    return {
      bound: false,
      token: null,
      expiresAt: null,
      user: null,
    };
  }

  const issued = await issueSessionToken(existingUser.id, meta);
  logEvent({
    event: "auth.wechat.mp_session_exchanged",
    request_id: meta?.requestId,
    user_id: existingUser.id,
    result: "ok",
  });

  return {
    bound: true,
    token: issued.signedToken,
    expiresAt: issued.expiresAt,
    user: {
      id: existingUser.id,
      email: toPublicEmail(existingUser.email),
      name: existingUser.name,
      phoneNumber: existingUser.phoneNumber,
    },
  };
}

async function bindMiniProgramWechatAccount(
  userId: string,
  jsCode: string,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<boolean> {
  try {
    const session = await mpGateway.exchangeCode2Session(jsCode, {
      requestId,
      allowDevFallback: false,
      logEventName: "auth.wechat.mp_bind_code2session_failed",
      unauthorizedMessage: "微信登录凭证校验失败",
    });
    const candidateIds = buildMiniProgramAccountCandidates(session);
    const wechatAccountId = toCanonicalMiniProgramAccountId(session);
    const [existing] = await authDb
      .select({ userId: authAccount.userId })
      .from(authAccount)
      .where(
        and(
          eq(authAccount.providerId, "wechat"),
          inArray(authAccount.accountId, candidateIds),
        ),
      )
      .limit(1);

    if (existing) {
      return existing.userId === userId;
    }

    const now = new Date();
    await authDb.insert(authAccount).values({
      id: uuidv7(),
      providerId: "wechat",
      accountId: wechatAccountId,
      userId,
      createdAt: now,
      updatedAt: now,
    });
    return true;
  } catch {
    // 微信绑定属于免登增强，不阻塞主登录流程
    return false;
  }
}

/**
 * 微信小程序账号登录（手机号短信验证码或邮箱/手机号账密），签发 Bearer 令牌并自动绑定当前微信 openid。
 */
export async function loginMiniProgram(
  input: WechatMpLoginInput,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<WechatMpLoginResult> {
  const authResult =
    input.mode === "sms"
      ? await signInWithSms(
          { phone: input.phone, code: input.code },
          {
            ipAddress: meta?.ipAddress ?? undefined,
            userAgent: meta?.userAgent ?? null,
            requestId: meta?.requestId,
          },
        )
      : await signIn(
          { email: input.email, password: input.password },
          meta?.requestId,
        );

  const reused = extractSignedTokenFromHeaders(authResult.headers);
  const issued = reused ?? (await issueSessionToken(authResult.user.id, meta));
  const boundWechat = input.jsCode
    ? await bindMiniProgramWechatAccount(
        authResult.user.id,
        input.jsCode,
        meta?.requestId,
        mpGateway,
      )
    : false;

  logEvent({
    event: "auth.wechat.mp_logged_in",
    request_id: meta?.requestId,
    user_id: authResult.user.id,
    result: "ok",
    reason: input.mode,
  });

  return {
    token: issued.signedToken,
    expiresAt: issued.expiresAt,
    user: authResult.user,
    boundWechat,
  };
}
