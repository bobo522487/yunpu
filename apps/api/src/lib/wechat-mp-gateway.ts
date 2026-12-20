import type { WechatQrMode } from "@yunpu/shared";
import { config, resolvePublicWebBaseUrl } from "../config";
import type { AppEnv } from "../env";
import { AppError } from "./errors";
import { logEvent as defaultLogEvent } from "./logger";

const WECHAT_HTTP_TIMEOUT_MS = 8_000;
const WXACODE_FALLBACK_CACHE_TTL_MS = 10 * 60 * 1000;
const FALLBACKABLE_WXACODE_ERRCODES = new Set([85412, 41030]);

class WechatMpQrError extends AppError {
  readonly wechatErrcode?: number;

  constructor(message: string, wechatErrcode?: number) {
    super("INTERNAL", message);
    this.wechatErrcode = wechatErrcode;
  }
}

export type WechatMpGatewayConfig = Pick<
  AppEnv,
  | "YUNPU_ENV"
  | "BETTER_AUTH_URL"
  | "PUBLIC_WEB_URL"
  | "CORS_ORIGINS"
  | "WECHAT_PROVIDER"
  | "WECHAT_APP_ID"
  | "WECHAT_APP_SECRET"
  | "WECHAT_MP_APP_ID"
  | "WECHAT_MP_APP_SECRET"
  | "WECHAT_MP_ENV_VERSION"
  | "WECHAT_MP_PAGE"
> & {
  WECHAT_MP_QR_MODE?: AppEnv["WECHAT_MP_QR_MODE"];
};

export type WechatMpFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type WechatMpLogFn = typeof defaultLogEvent;

export interface WechatMpGatewayDeps {
  getConfig: () => WechatMpGatewayConfig;
  fetchImpl: WechatMpFetch;
  logEvent: WechatMpLogFn;
  now: () => number;
}

export interface FetchUnlimitedQrInput {
  scene: string;
  page?: string;
  requestId?: string;
}

export interface GenerateSceneQrInput {
  scene: string;
  page: string;
  fallbackPath: string;
  requestId?: string;
}

export interface MiniProgramSceneQrResult {
  code: string;
  qrUrl: string;
  qrImageDataUrl?: string;
  mode: "miniprogram" | "dev" | "fallback";
  fallbackReason?: string | null;
}

export interface GenerateLoginQrInput {
  ticket: string;
  requestId?: string;
}

export interface MiniProgramLoginQrResult {
  qrUrl: string;
  qrImageDataUrl?: string;
  qrFallback: boolean;
  fallbackReason?: string;
}

export interface ExchangeCode2SessionOptions {
  requestId?: string;
  /** 仅采丁小程序开发/测试态显式开启；登录/绑定默认严格校验（false）。 */
  allowDevFallback?: boolean;
  logEventName?: string;
  unauthorizedMessage?: string;
}

export interface MiniProgramCode2SessionResult {
  openid: string;
  unionid?: string;
}

export interface SendSubscribeMessageInput {
  touser: string;
  templateId: string;
  page?: string;
  data: Record<string, { value: string }>;
  requestId?: string;
}

export interface SendSubscribeMessageResult {
  ok: boolean;
  errcode: number;
  errmsg: string;
  /** 43101 表示用户拒绝接收或一次性订阅配额已耗尽 */
  quotaExhausted?: boolean;
}

export interface WechatMpGateway {
  getMode(): WechatQrMode;
  fetchUnlimitedQr(input: FetchUnlimitedQrInput): Promise<string>;
  generateLoginQr(
    input: GenerateLoginQrInput,
  ): Promise<MiniProgramLoginQrResult>;
  generateSceneQr(
    input: GenerateSceneQrInput,
  ): Promise<MiniProgramSceneQrResult>;
  exchangeCode2Session(
    jsCode: string,
    options?: ExchangeCode2SessionOptions,
  ): Promise<MiniProgramCode2SessionResult>;
  sendSubscribeMessage(
    input: SendSubscribeMessageInput,
  ): Promise<SendSubscribeMessageResult>;
  clearTokenCache(): void;
}

type AccessTokenCache = {
  token: string;
  expiresAtMs: number;
};

export function resolveWechatMode(
  env: Pick<
    WechatMpGatewayConfig,
    | "WECHAT_PROVIDER"
    | "WECHAT_MP_APP_ID"
    | "WECHAT_MP_APP_SECRET"
    | "WECHAT_APP_ID"
    | "WECHAT_APP_SECRET"
  >,
): WechatQrMode {
  if (env.WECHAT_PROVIDER === "miniprogram") return "miniprogram";
  if (env.WECHAT_PROVIDER === "open_platform") return "live";
  if (env.WECHAT_PROVIDER === "dev") return "dev";
  if (env.WECHAT_MP_APP_ID && env.WECHAT_MP_APP_SECRET) return "miniprogram";
  if (env.WECHAT_APP_ID && env.WECHAT_APP_SECRET) return "live";
  return "dev";
}

/**
 * 微信 errcode → 用户可见文案。85412（personal entity not verified）与 41030（页面未发布）
 * 属于可操作的账号/版本配置问题，不能和临时故障一样笼统提示"稍后重试"。
 */
export function miniProgramQrErrorMessage(
  errcode?: number,
  errmsg?: string,
): string {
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

/**
 * 微信小程序 HTTP 网关（deep module）：
 * 统一封装 access_token 实例内缓存、无限太阳码生成、errcode 诊断与 sns/jscode2session，
 * 供 auth 与 census 单向依赖并通过注入 fetchImpl seam 直接单测。
 */
export function createWechatMpGateway(
  overrides: Partial<WechatMpGatewayDeps> = {},
): WechatMpGateway {
  const deps: WechatMpGatewayDeps = {
    getConfig: overrides.getConfig ?? config,
    fetchImpl: overrides.fetchImpl ?? ((url, init) => fetch(url, init)),
    logEvent: overrides.logEvent ?? defaultLogEvent,
    now: overrides.now ?? (() => Date.now()),
  };

  let accessTokenCache: AccessTokenCache | null = null;
  let wxacodeCircuit: { blockedUntilMs: number; reason: string } | null = null;

  async function getAccessToken(requestId?: string): Promise<string> {
    const nowMs = deps.now();
    if (accessTokenCache && accessTokenCache.expiresAtMs > nowMs + 60_000) {
      return accessTokenCache.token;
    }

    const env = deps.getConfig();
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

    const res = await deps.fetchImpl(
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
      deps.logEvent({
        event: "auth.wechat.mp_token_failed",
        request_id: requestId,
        result: "failed",
        reason: String(body?.errcode ?? res.status),
      });
      throw new AppError("INTERNAL", "获取微信小程序调用凭证失败，请稍后重试");
    }

    const ttlMs = Math.max(300, (body.expires_in ?? 7200) - 300) * 1000;
    accessTokenCache = {
      token: body.access_token,
      expiresAtMs: nowMs + ttlMs,
    };
    return body.access_token;
  }

  async function fetchUnlimitedQr(
    input: FetchUnlimitedQrInput,
  ): Promise<string> {
    const env = deps.getConfig();
    const accessToken = await getAccessToken(input.requestId);
    const envVersion = env.WECHAT_MP_ENV_VERSION;
    const page = input.page ?? env.WECHAT_MP_PAGE;

    const res = await deps.fetchImpl(
      `https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scene: input.scene,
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
        accessTokenCache = null;
      }
      deps.logEvent({
        event: "auth.wechat.mp_qr_failed",
        request_id: input.requestId,
        result: "failed",
        reason: `${errBody?.errcode ?? res.status}:${errBody?.errmsg ?? "unknown"}`,
      });
      throw new WechatMpQrError(
        miniProgramQrErrorMessage(errBody?.errcode, errBody?.errmsg),
        errBody?.errcode,
      );
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const mime = contentType.startsWith("image/")
      ? contentType.split(";")[0]
      : "image/png";
    return `data:${mime};base64,${buffer.toString("base64")}`;
  }

  function getActiveCircuitReason(
    qrMode: NonNullable<WechatMpGatewayConfig["WECHAT_MP_QR_MODE"]>,
  ): string | null {
    if (qrMode !== "auto" || !wxacodeCircuit) return null;
    if (wxacodeCircuit.blockedUntilMs > deps.now()) {
      return wxacodeCircuit.reason;
    }
    wxacodeCircuit = null;
    return null;
  }

  function recordFallbackCircuit(error: unknown): boolean {
    if (
      error instanceof WechatMpQrError &&
      error.wechatErrcode !== undefined &&
      FALLBACKABLE_WXACODE_ERRCODES.has(error.wechatErrcode)
    ) {
      wxacodeCircuit = {
        blockedUntilMs: deps.now() + WXACODE_FALLBACK_CACHE_TTL_MS,
        reason: error.message,
      };
      return true;
    }
    return false;
  }

  async function generateLoginQr(
    input: GenerateLoginQrInput,
  ): Promise<MiniProgramLoginQrResult> {
    const env = deps.getConfig();
    const qrMode = env.WECHAT_MP_QR_MODE ?? "auto";
    const publicWebBase = resolvePublicWebBaseUrl(env);
    const fallbackUrl = `${publicWebBase}/login?wx_ticket=${encodeURIComponent(input.ticket)}`;

    if (qrMode === "fallback") {
      return {
        qrUrl: fallbackUrl,
        qrFallback: true,
        fallbackReason: "WECHAT_MP_QR_MODE=fallback",
      };
    }

    const circuitReason = getActiveCircuitReason(qrMode);
    if (circuitReason) {
      return {
        qrUrl: fallbackUrl,
        qrFallback: true,
        fallbackReason: circuitReason,
      };
    }

    try {
      const qrImageDataUrl = await fetchUnlimitedQr({
        scene: input.ticket,
        requestId: input.requestId,
      });
      wxacodeCircuit = null;
      return {
        qrUrl: `weixin://dl/business/?t=${input.ticket}`,
        qrImageDataUrl,
        qrFallback: false,
      };
    } catch (error) {
      if (qrMode === "auto" && recordFallbackCircuit(error)) {
        deps.logEvent({
          event: "auth.wechat.mp_qr_fallback",
          request_id: input.requestId,
          result: "ok",
          reason:
            error instanceof WechatMpQrError &&
            error.wechatErrcode !== undefined
              ? String(error.wechatErrcode)
              : "fallback",
        });
        return {
          qrUrl: fallbackUrl,
          qrFallback: true,
          fallbackReason: error instanceof Error ? error.message : undefined,
        };
      }
      throw error;
    }
  }

  async function generateSceneQr(
    input: GenerateSceneQrInput,
  ): Promise<MiniProgramSceneQrResult> {
    const env = deps.getConfig();
    const mode = resolveWechatMode(env);
    const qrMode = env.WECHAT_MP_QR_MODE ?? "auto";
    const publicWebBase = resolvePublicWebBaseUrl(env);
    const fallbackUrl = `${publicWebBase}${input.fallbackPath}`;

    if (mode === "miniprogram") {
      if (qrMode === "fallback") {
        return {
          code: input.scene,
          qrUrl: fallbackUrl,
          mode: "fallback",
          fallbackReason:
            "当前已启用免认证普通二维码模式（WECHAT_MP_QR_MODE=fallback），请打开云谱小程序「扫一扫」识别",
        };
      }
      const circuitReason = getActiveCircuitReason(qrMode);
      if (circuitReason) {
        return {
          code: input.scene,
          qrUrl: fallbackUrl,
          mode: "fallback",
          fallbackReason: circuitReason,
        };
      }
      try {
        const qrImageDataUrl = await fetchUnlimitedQr({
          scene: input.scene,
          page: input.page,
          requestId: input.requestId,
        });
        wxacodeCircuit = null;
        return {
          code: input.scene,
          qrUrl: `weixin://dl/business/?t=${input.scene}`,
          qrImageDataUrl,
          mode: "miniprogram",
          fallbackReason: null,
        };
      } catch (error) {
        if (qrMode === "auto") {
          recordFallbackCircuit(error);
        }
        const fallbackReason =
          error instanceof Error && error.message
            ? error.message
            : "调用微信生成小程序码接口失败，已自动降级为普通二维码";
        return {
          code: input.scene,
          qrUrl: fallbackUrl,
          mode: "fallback",
          fallbackReason,
        };
      }
    }

    return {
      code: input.scene,
      qrUrl: fallbackUrl,
      mode: mode === "dev" ? "dev" : "fallback",
      fallbackReason:
        "当前服务端未配置 WECHAT_MP_APP_ID / WECHAT_MP_APP_SECRET（或 WECHAT_PROVIDER=dev），已生成降级普通二维码",
    };
  }

  async function exchangeCode2Session(
    jsCode: string,
    options: ExchangeCode2SessionOptions = {},
  ): Promise<MiniProgramCode2SessionResult> {
    const env = deps.getConfig();
    const mode = resolveWechatMode(env);
    const allowDevFallback = options.allowDevFallback === true;
    const logEventName =
      options.logEventName ?? "auth.wechat.mp_code2session_failed";

    if (
      mode !== "miniprogram" ||
      !env.WECHAT_MP_APP_ID ||
      !env.WECHAT_MP_APP_SECRET
    ) {
      if (
        allowDevFallback &&
        (env.YUNPU_ENV === "development" || env.YUNPU_ENV === "test")
      ) {
        const clean =
          jsCode
            .trim()
            .replace(/[^a-zA-Z0-9_-]/g, "")
            .slice(0, 32) || "dev";
        return { openid: `dev_mp_${clean}` };
      }
      deps.logEvent({
        event: logEventName,
        request_id: options.requestId,
        result: "failed",
        reason: "unconfigured",
      });
      throw new AppError(
        "UNAVAILABLE",
        "微信登录暂不可用，请使用短信或密码登录",
        503,
        { wechatReason: "unconfigured" },
      );
    }

    const params = new URLSearchParams({
      appid: env.WECHAT_MP_APP_ID,
      secret: env.WECHAT_MP_APP_SECRET,
      js_code: jsCode,
      grant_type: "authorization_code",
    });
    let res: Response;
    try {
      res = await deps.fetchImpl(
        `https://api.weixin.qq.com/sns/jscode2session?${params.toString()}`,
        { signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS) },
      );
    } catch (error) {
      const isTimeout =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      const reason = isTimeout ? "timeout" : "network_error";
      deps.logEvent({
        event: logEventName,
        request_id: options.requestId,
        result: "failed",
        reason,
      });
      throw new AppError(
        "UNAVAILABLE",
        "微信登录服务暂不可用，请稍后重试",
        503,
        { wechatReason: reason },
      );
    }
    const session = (await res.json().catch(() => null)) as {
      openid?: string;
      unionid?: string;
      errcode?: number;
      errmsg?: string;
    } | null;

    if (!res.ok || !session?.openid) {
      deps.logEvent({
        event: logEventName,
        request_id: options.requestId,
        result: "failed",
        reason: String(session?.errcode ?? res.status),
      });
      throw new AppError(
        "UNAUTHORIZED",
        options.unauthorizedMessage ?? "微信登录凭证校验失败，请重新扫码",
        401,
        {
          wechatReason: "wechat_rejected",
          errcode: session?.errcode ?? null,
        },
      );
    }

    return {
      openid: session.openid,
      unionid: session.unionid,
    };
  }


  async function sendSubscribeMessage(
    input: SendSubscribeMessageInput,
  ): Promise<SendSubscribeMessageResult> {
    const env = deps.getConfig();
    if (resolveWechatMode(env) !== "miniprogram") {
      deps.logEvent({
        event: "wechat.subscribe_message.dev_skip",
        request_id: input.requestId,
        template_id: input.templateId,
      });
      return { ok: true, errcode: 0, errmsg: "dev-simulated" };
    }
    const accessToken = await getAccessToken(input.requestId);
    const miniprogramState =
      env.WECHAT_MP_ENV_VERSION === "develop"
        ? "developer"
        : env.WECHAT_MP_ENV_VERSION === "trial"
          ? "trial"
          : "formal";

    const res = await deps.fetchImpl(
      `https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          touser: input.touser,
          template_id: input.templateId,
          page: input.page ?? "pages/family/index",
          miniprogram_state: miniprogramState,
          lang: "zh_CN",
          data: input.data,
        }),
        signal: AbortSignal.timeout(WECHAT_HTTP_TIMEOUT_MS),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      errcode?: number;
      errmsg?: string;
    } | null;
    const errcode = body?.errcode ?? (res.ok ? 0 : res.status);
    const errmsg = body?.errmsg ?? (res.ok ? "ok" : `http_${res.status}`);

    if (errcode === 40001 || errcode === 42001) {
      accessTokenCache = null;
    }
    if (errcode !== 0) {
      deps.logEvent({
        level: "warn",
        event: "wechat.subscribe_message.failed",
        request_id: input.requestId,
        template_id: input.templateId,
        errcode,
        errmsg,
      });
    }
    return {
      ok: errcode === 0,
      errcode,
      errmsg,
      quotaExhausted: errcode === 43101,
    };
  }

  return {
    getMode() {
      return resolveWechatMode(deps.getConfig());
    },
    fetchUnlimitedQr,
    generateLoginQr,
    generateSceneQr,
    exchangeCode2Session,
    sendSubscribeMessage,
    clearTokenCache() {
      accessTokenCache = null;
      wxacodeCircuit = null;
    },
  };
}

export const defaultWechatMpGateway = createWechatMpGateway();
