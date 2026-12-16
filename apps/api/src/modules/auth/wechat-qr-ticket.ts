import { randomBytes, randomInt } from "node:crypto";
import type {
  CreateWechatQrInput,
  WechatDevActionInput,
  WechatMpConfirmInput,
  WechatQrInit,
  WechatQrMode,
  WechatQrStatus,
} from "@yunpu/shared";
import { config } from "../../config";
import { AppError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  resolveWechatMode as resolveWechatModeFromEnv,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import {
  createLoginRateLimiter,
  type LoginRateLimiter,
} from "../../middleware/login-rate-limit";
import type { AuthResponse } from "./service";
import { toCanonicalMiniProgramAccountId } from "./wechat-identity";

const WECHAT_QR_TTL_SECONDS = 300; // 5 minutes
const WECHAT_HTTP_TIMEOUT_MS = 8_000;
const SHORT_CODE_PATTERN = /^\d{6}$/;
const SHORT_CODE_RATE_WINDOW_MS = 60_000;
const SHORT_CODE_MAX_FAILURES_PER_MINUTE = 10;

export type WechatTicketPayload = {
  status: "pending" | "scanned" | "confirmed";
  mode: WechatQrMode;
  purpose?: "login" | "bind";
  inviteToken?: string;
  shortCode?: string;
  wechatAccountId?: string;
  openid?: string;
  unionid?: string | null;
  nickname?: string;
  avatarUrl?: string | null;
};

export type WechatVerificationRecord = {
  id: string;
  identifier: string;
  value: string;
  expiresAt: Date;
};

export interface WechatTicketStore {
  findByIdentifier(
    identifier: string,
  ): Promise<WechatVerificationRecord | null>;
  insert(
    record: WechatVerificationRecord & { createdAt: Date; updatedAt: Date },
  ): Promise<void>;
  updateValue(id: string, value: string, updatedAt: Date): Promise<void>;
  deleteById(id: string): Promise<boolean>;
  deleteByIdentifier(identifier: string): Promise<void>;
}

export type WechatQrTicketServiceDeps = {
  store: WechatTicketStore;
  rateLimiter?: LoginRateLimiter;
  now?: () => number;
  randomTicket?: () => string;
  randomShortCode?: () => string;
  fetchImpl?: typeof fetch;
  getEnv?: typeof config;
};

export type ConfirmedWechatLoginProfile = {
  wechatAccountId: string;
  openid?: string | null;
  unionid?: string | null;
  nickname: string;
  avatarUrl: string | null;
  inviteToken?: string;
};

function ticketIdentifier(ticket: string): string {
  return `wechat:qr:${ticket}`;
}

function shortCodeIdentifier(shortCode: string): string {
  return `wechat:qr-code:${shortCode}`;
}

export function parseWechatTicketPayload(
  raw: string,
): WechatTicketPayload | null {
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

export function createWechatQrTicketService(deps: WechatQrTicketServiceDeps) {
  const { store } = deps;
  const nowFn = deps.now ?? Date.now;
  const rateLimiter =
    deps.rateLimiter ??
    createLoginRateLimiter({
      now: nowFn,
      windowMs: SHORT_CODE_RATE_WINDOW_MS,
      maxFailures: SHORT_CODE_MAX_FAILURES_PER_MINUTE,
    });
  const randomTicket =
    deps.randomTicket ?? (() => randomBytes(12).toString("hex"));
  const randomShortCode =
    deps.randomShortCode ?? (() => String(randomInt(100_000, 1_000_000)));
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getEnv = deps.getEnv ?? config;

  function resolveWechatMode(): WechatQrMode {
    return resolveWechatModeFromEnv(getEnv());
  }

  async function deleteShortCodeMapping(shortCode?: string): Promise<void> {
    if (!shortCode) return;
    await store.deleteByIdentifier(shortCodeIdentifier(shortCode));
  }

  async function resolveMiniProgramTicket(
    ticketOrCode: string,
    rateLimitKey?: string,
  ): Promise<string | null> {
    if (!SHORT_CODE_PATTERN.test(ticketOrCode)) {
      return ticketOrCode;
    }
    const key = rateLimitKey || "global";
    if (rateLimiter.check(key) !== null) {
      throw new AppError(
        "RATE_LIMITED",
        "口令尝试次数过多，请 1 分钟后再试或刷新登录二维码",
      );
    }

    const mapping = await store.findByIdentifier(
      shortCodeIdentifier(ticketOrCode),
    );
    if (!mapping || mapping.expiresAt.getTime() <= nowFn()) {
      rateLimiter.recordFailure(key);
      if (mapping) {
        await store.deleteById(mapping.id);
      }
      return null;
    }

    return mapping.value;
  }

  async function createWechatQrSession(
    input: CreateWechatQrInput,
    requestId?: string,
    mpGateway: WechatMpGateway = defaultWechatMpGateway,
  ): Promise<WechatQrInit> {
    const env = getEnv();
    // 24 位十六进制严格满足小程序 getUnlimitedQRCode 的 scene <= 32 字符限制
    const ticket = randomTicket();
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
          const candidate = randomShortCode();
          const existing = await store.findByIdentifier(
            shortCodeIdentifier(candidate),
          );
          if (!existing) {
            shortCode = candidate;
            break;
          }
          if (existing.expiresAt.getTime() <= nowFn()) {
            await store.deleteById(existing.id);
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

    const now = new Date(nowFn());
    const expiresAt = new Date(now.getTime() + WECHAT_QR_TTL_SECONDS * 1000);
    await store.insert({
      id: uuidv7(),
      identifier: ticketIdentifier(ticket),
      value: JSON.stringify(payload),
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    if (shortCode) {
      await store.insert({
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

  async function markMiniProgramQrScanned(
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

    const record = await store.findByIdentifier(
      ticketIdentifier(resolvedTicket),
    );
    if (!record || record.expiresAt.getTime() <= nowFn()) {
      return { status: "expired" };
    }

    const payload = parseWechatTicketPayload(record.value);
    if (!payload || payload.mode !== "miniprogram") {
      return { status: "expired" };
    }

    if (payload.status === "pending") {
      await store.updateValue(
        record.id,
        JSON.stringify({ ...payload, status: "scanned" }),
        new Date(nowFn()),
      );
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

  async function confirmMiniProgramQr(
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

    const record = await store.findByIdentifier(
      ticketIdentifier(resolvedTicket),
    );
    if (!record || record.expiresAt.getTime() <= nowFn()) {
      return { status: "expired" };
    }

    const payload = parseWechatTicketPayload(record.value);
    if (!payload || payload.mode !== "miniprogram") {
      return { status: "expired" };
    }

    const session = await mpGateway.exchangeCode2Session(input.jsCode, {
      requestId,
      allowDevFallback: false,
    });

    const wechatAccountId = toCanonicalMiniProgramAccountId(session);
    const fallbackName = `微信用户${session.openid.slice(-4)}`;

    const updated: WechatTicketPayload = {
      ...payload,
      status: "confirmed",
      wechatAccountId,
      openid: session.openid,
      unionid: session.unionid ?? null,
      nickname: input.nickname?.trim() || fallbackName,
    };

    await store.updateValue(
      record.id,
      JSON.stringify(updated),
      new Date(nowFn()),
    );
    await deleteShortCodeMapping(payload.shortCode);

    logEvent({
      event: "auth.wechat.mp_confirmed",
      request_id: requestId,
      result: "ok",
      reason: payload.purpose ?? "login",
    });

    return { status: "confirmed", purpose: payload.purpose ?? "login" };
  }

  async function applyWechatDevAction(
    input: WechatDevActionInput,
    requestId?: string,
  ): Promise<WechatQrStatus> {
    const env = getEnv();
    if (resolveWechatMode() !== "dev") {
      throw new AppError(
        "FORBIDDEN",
        "生产微信通道已启用，禁止调用开发模拟接口",
      );
    }
    if (env.YUNPU_ENV !== "development" && env.YUNPU_ENV !== "test") {
      throw new AppError("FORBIDDEN", "当前环境不允许模拟扫码");
    }

    const record = await store.findByIdentifier(ticketIdentifier(input.ticket));
    if (!record || record.expiresAt.getTime() <= nowFn()) {
      return { status: "expired", mode: "dev" };
    }

    const payload = parseWechatTicketPayload(record.value);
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

    await store.updateValue(
      record.id,
      JSON.stringify(updated),
      new Date(nowFn()),
    );

    logEvent({
      event: "auth.wechat.dev_action",
      request_id: requestId,
      result: "ok",
      reason: nextStatus,
    });

    return { status: nextStatus, mode: "dev" };
  }

  async function handleWechatOAuthCallback(
    code: string,
    state: string,
    requestId?: string,
  ): Promise<{ ok: boolean; message: string }> {
    const env = getEnv();
    if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET) {
      throw new AppError("INTERNAL", "尚未配置微信开放平台密钥");
    }

    const record = await store.findByIdentifier(ticketIdentifier(state));
    if (!record || record.expiresAt.getTime() <= nowFn()) {
      return { ok: false, message: "登录二维码已过期，请返回页面刷新重试" };
    }

    const payload = parseWechatTicketPayload(record.value);
    if (!payload) {
      return { ok: false, message: "登录票据无效" };
    }

    const tokenParams = new URLSearchParams({
      appid: env.WECHAT_APP_ID,
      secret: env.WECHAT_APP_SECRET,
      code,
      grant_type: "authorization_code",
    });
    const tokenRes = await fetchImpl(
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
      const infoRes = await fetchImpl(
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
      openid: tokenJson.openid,
      unionid: tokenJson.unionid ?? null,
      nickname,
      avatarUrl,
    };

    await store.updateValue(
      record.id,
      JSON.stringify(updated),
      new Date(nowFn()),
    );

    return { ok: true, message: "授权成功，正在自动登录云谱，可关闭此窗口" };
  }

  async function pollWechatQrStatus(
    ticket: string,
    onConfirmedLogin: (
      profile: ConfirmedWechatLoginProfile,
    ) => Promise<AuthResponse>,
  ): Promise<{ status: WechatQrStatus; headers?: Headers }> {
    const record = await store.findByIdentifier(ticketIdentifier(ticket));
    const fallbackMode = resolveWechatMode();

    if (!record || record.expiresAt.getTime() <= nowFn()) {
      if (record) {
        await store.deleteById(record.id);
      }
      return { status: { status: "expired", mode: fallbackMode } };
    }

    const payload = parseWechatTicketPayload(record.value);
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
    const deleted = await store.deleteById(record.id);
    if (!deleted) {
      return { status: { status: "expired", mode: payload.mode } };
    }
    await deleteShortCodeMapping(payload.shortCode);

    const authResult = await onConfirmedLogin({
      wechatAccountId: payload.wechatAccountId,
      openid: payload.openid ?? null,
      unionid: payload.unionid ?? null,
      nickname: payload.nickname || "微信用户",
      avatarUrl: payload.avatarUrl ?? null,
      inviteToken: payload.inviteToken,
    });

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

  async function consumeConfirmedWechatTicket(ticket: string): Promise<{
    wechatAccountId: string;
    openid?: string | null;
    unionid?: string | null;
    nickname: string;
  }> {
    const record = await store.findByIdentifier(ticketIdentifier(ticket));
    if (!record || record.expiresAt.getTime() <= nowFn()) {
      throw new AppError("VALIDATION", "绑定二维码已过期，请刷新重试");
    }

    const payload = parseWechatTicketPayload(record.value);
    if (
      !payload ||
      payload.purpose !== "bind" ||
      payload.status !== "confirmed" ||
      !payload.wechatAccountId
    ) {
      throw new AppError("VALIDATION", "微信尚未确认授权，请扫码确认后重试");
    }

    const deleted = await store.deleteById(record.id);
    if (!deleted) {
      throw new AppError("VALIDATION", "绑定二维码已失效，请重新扫码");
    }
    await deleteShortCodeMapping(payload.shortCode);

    return {
      wechatAccountId: payload.wechatAccountId,
      openid: payload.openid ?? null,
      unionid: payload.unionid ?? null,
      nickname: payload.nickname || "微信用户",
    };
  }

  return {
    createWechatQrSession,
    markMiniProgramQrScanned,
    confirmMiniProgramQr,
    applyWechatDevAction,
    handleWechatOAuthCallback,
    pollWechatQrStatus,
    consumeConfirmedWechatTicket,
  };
}
