import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import type { AuthResponse, InviteResult } from "./service";

const DEFAULT_SESSION_TTL_SECONDS = 604800; // 7 days, matches better-auth.ts

export interface WechatMpIdentityLike {
  openid: string;
  unionid?: string | null;
}

export interface WechatAccountLookupInput {
  wechatAccountId: string;
  openid?: string | null;
  unionid?: string | null;
}

export interface WechatIdentityMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string;
}

export interface WechatIdentityUserRow {
  id: string;
  email: string;
  name: string;
  phoneNumber: string | null;
}

export interface ConfirmedWechatLoginInput {
  wechatAccountId: string;
  openid?: string | null;
  unionid?: string | null;
  nickname: string;
  avatarUrl: string | null;
  inviteToken?: string;
}

export interface WechatIdentityStore {
  findLinkedUserId(candidateIds: string[]): Promise<string | null>;
  findUserById(userId: string): Promise<WechatIdentityUserRow | null>;
  createUserWithWechatAccount(input: {
    userId: string;
    accountRowId: string;
    wechatAccountId: string;
    name: string;
    email: string;
    image: string | null;
    now: Date;
  }): Promise<void>;
  insertWechatAccount(input: {
    id: string;
    wechatAccountId: string;
    userId: string;
    now: Date;
  }): Promise<void>;
}

export interface WechatIdentityServiceDeps {
  store: WechatIdentityStore;
  issueSessionHeaders: (
    userId: string,
    meta?: WechatIdentityMeta,
  ) => Promise<Headers>;
  provisionNewUser: (userId: string) => Promise<unknown>;
  provisionWithInvite: (
    userId: string,
    inviteToken: string,
  ) => Promise<InviteResult>;
  deleteAuthUser: (userId: string) => Promise<void>;
  syntheticWechatEmail?: (wechatAccountId: string) => string;
  toPublicEmail?: (email: string | null | undefined) => string;
  now?: () => Date;
  newId?: () => string;
}

/**
 * 规范化小程序微信账号 ID：
 * 优先使用 unionid（跨开放平台应用统一），无 unionid 时加 `mp:` 前缀与网页开放平台 openid 隔离。
 */
export function toCanonicalMiniProgramAccountId(
  session: WechatMpIdentityLike,
): string {
  const unionid = session.unionid?.trim();
  if (unionid) return unionid;
  return `mp:${session.openid.trim()}`;
}

/**
 * 构造小程序微信身份查询候选集合，同时兼容：
 * - unionid（开放平台绑定）
 * - `mp:<openid>`（扫码登录 / 规范化绑定写入）
 * - 历史裸 `<openid>`（向后兼容）
 */
export function buildMiniProgramAccountCandidates(
  session: WechatMpIdentityLike,
): string[] {
  const openid = session.openid.trim();
  const unionid = session.unionid?.trim();
  return Array.from(
    new Set(
      [unionid, openid ? `mp:${openid}` : "", openid].filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      ),
    ),
  );
}

/**
 * 统一构造微信账号查询候选集合（供扫码登录与小程序静默换态共用）：
 * - 优先包含 unionid 与规范 wechatAccountId
 * - 若携带 openid，补齐 `mp:<openid>` 与历史裸 `<openid>`
 * - 若 wechatAccountId 带 `mp:` 前缀但未显式携带 openid，自动剥离前缀补齐历史裸 `<openid>`
 */
export function buildWechatAccountCandidates(
  input: WechatAccountLookupInput,
): string[] {
  const canonical = input.wechatAccountId.trim();
  const unionid = input.unionid?.trim() ?? "";
  const explicitOpenid = input.openid?.trim() ?? "";
  const strippedOpenid =
    !explicitOpenid && canonical.startsWith("mp:")
      ? canonical.slice(3).trim()
      : "";
  const openid = explicitOpenid || strippedOpenid;

  return Array.from(
    new Set(
      [unionid, canonical, openid ? `mp:${openid}` : "", openid].filter(
        (id): id is string => id.length > 0,
      ),
    ),
  );
}

/**
 * 从 Better Auth 返回的 Headers（`set-auth-token` 或 `set-cookie`）提取签名会话令牌，
 * 避免登录流程重复写入两条 `auth_session` 记录。
 */
export function extractSignedTokenFromHeaders(
  headers: Headers | undefined,
  fallbackTtlSeconds = DEFAULT_SESSION_TTL_SECONDS,
): { signedToken: string; expiresAt: string } | null {
  if (!headers) return null;

  const authTokenHeader = headers.get("set-auth-token")?.trim();
  if (authTokenHeader?.includes(".")) {
    return {
      signedToken: authTokenHeader,
      expiresAt: new Date(Date.now() + fallbackTtlSeconds * 1000).toISOString(),
    };
  }

  const rawCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers.get("set-cookie") ?? ""].filter(Boolean);

  for (const cookie of rawCookies) {
    const match =
      /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=([^;]+)/i.exec(
        cookie,
      );
    if (!match?.[1]) continue;
    let decoded = match[1];
    try {
      decoded = decodeURIComponent(match[1]);
    } catch {
      // keep raw value if not percent-encoded
    }
    if (!decoded.includes(".")) continue;

    let expiresAtMs = Date.now() + fallbackTtlSeconds * 1000;
    const maxAgeMatch = /(?:^|;\s*)Max-Age=(\d+)/i.exec(cookie);
    if (maxAgeMatch?.[1]) {
      const sec = Number(maxAgeMatch[1]);
      if (Number.isFinite(sec) && sec > 0) {
        expiresAtMs = Date.now() + sec * 1000;
      }
    } else {
      const expiresMatch = /(?:^|;\s*)Expires=([^;]+)/i.exec(cookie);
      if (expiresMatch?.[1]) {
        const parsed = Date.parse(expiresMatch[1]);
        if (!Number.isNaN(parsed)) {
          expiresAtMs = parsed;
        }
      }
    }
    return {
      signedToken: decoded,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  return null;
}

/**
 * 统一微信身份解析、自动建号与绑定深模块（Candidate 06）：
 * 使 Web 扫码登录与小程序静默换态 / 登录绑定共用同一候选集匹配口径，
 * 消除历史裸 openid / mp:<openid> / unionid 口径分叉导致的重复建号风险。
 */
export function createWechatIdentityService(deps: WechatIdentityServiceDeps) {
  const nowFn = deps.now ?? (() => new Date());
  const newId = deps.newId ?? uuidv7;
  const syntheticEmailFn =
    deps.syntheticWechatEmail ??
    ((accountId: string) => {
      const safe = accountId.toLowerCase().replace(/[^a-z0-9_-]/g, "");
      return `wx_${safe.slice(0, 40) || newId()}@wechat.yunpu.local`;
    });
  const toPublicEmailFn =
    deps.toPublicEmail ??
    ((email: string | null | undefined) => {
      const value = String(email ?? "");
      return value.trim().toLowerCase().endsWith(".yunpu.local") ? "" : value;
    });

  async function findLinkedUser(
    candidateIds: string[],
  ): Promise<WechatIdentityUserRow | null> {
    if (candidateIds.length === 0) return null;
    const linkedUserId = await deps.store.findLinkedUserId(candidateIds);
    if (!linkedUserId) return null;
    return deps.store.findUserById(linkedUserId);
  }

  async function findOrCreateWechatUser(
    profile: ConfirmedWechatLoginInput,
    meta?: WechatIdentityMeta,
  ): Promise<AuthResponse> {
    const canonicalAccountId = profile.wechatAccountId.trim();
    if (!canonicalAccountId || canonicalAccountId === "mp:") {
      throw new AppError("VALIDATION", "无效的微信账号标识");
    }
    const candidateIds = buildWechatAccountCandidates({
      ...profile,
      wechatAccountId: canonicalAccountId,
    });
    const existingUser = await findLinkedUser(candidateIds);

    if (existingUser) {
      const headers = await deps.issueSessionHeaders(existingUser.id, meta);
      logEvent({
        event: "auth.wechat.signed_in",
        request_id: meta?.requestId,
        user_id: existingUser.id,
        result: "ok",
      });
      return {
        user: {
          id: existingUser.id,
          email: toPublicEmailFn(existingUser.email),
          name: existingUser.name,
          phoneNumber: existingUser.phoneNumber,
        },
        headers,
      };
    }

    // 首次微信扫码：免强绑直接自动建号并进入工作区
    const userId = newId();
    const now = nowFn();
    const internalEmail = syntheticEmailFn(canonicalAccountId);

    try {
      await deps.store.createUserWithWechatAccount({
        userId,
        accountRowId: newId(),
        wechatAccountId: canonicalAccountId,
        name: profile.nickname,
        email: internalEmail,
        image: profile.avatarUrl,
        now,
      });
    } catch (error) {
      const mapped = tryMapDatabaseError(error);
      if (mapped) throw mapped;
      throw error;
    }

    try {
      let invite: InviteResult;
      if (profile.inviteToken) {
        const outcome = await deps.provisionWithInvite(
          userId,
          profile.inviteToken,
        );
        invite = { accepted: outcome.accepted, reason: outcome.reason };
      } else {
        await deps.provisionNewUser(userId);
        invite = { accepted: false };
      }

      const headers = await deps.issueSessionHeaders(userId, meta);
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
        await deps.deleteAuthUser(userId);
      } catch {
        // ignore cleanup error
      }
      const mapped =
        error instanceof AppError ? error : tryMapDatabaseError(error);
      if (mapped) throw mapped;
      throw error;
    }
  }

  async function bindMiniProgramWechatAccount(
    userId: string,
    jsCode: string,
    requestId?: string,
    mpGateway: Pick<
      WechatMpGateway,
      "exchangeCode2Session"
    > = defaultWechatMpGateway,
  ): Promise<boolean> {
    let candidateIds: string[] = [];
    try {
      const session = await mpGateway.exchangeCode2Session(jsCode, {
        requestId,
        allowDevFallback: false,
        logEventName: "auth.wechat.mp_bind_code2session_failed",
        unauthorizedMessage: "微信登录凭证校验失败",
      });
      candidateIds = buildMiniProgramAccountCandidates(session);
      const wechatAccountId = toCanonicalMiniProgramAccountId(session);
      const existingUserId = await deps.store.findLinkedUserId(candidateIds);

      if (existingUserId) {
        if (existingUserId !== userId) {
          logEvent({
            event: "auth.wechat.mp_bind_failed",
            request_id: requestId,
            user_id: userId,
            result: "failed",
            reason: "openid_bound_to_other_user",
            error_code: "CONFLICT",
          });
          return false;
        }
        return true;
      }

      await deps.store.insertWechatAccount({
        id: newId(),
        wechatAccountId,
        userId,
        now: nowFn(),
      });
      return true;
    } catch (error) {
      const mappedError =
        error instanceof AppError ? error : tryMapDatabaseError(error);
      if (mappedError?.code === "CONFLICT" && candidateIds.length > 0) {
        try {
          const racedOwner = await deps.store.findLinkedUserId(candidateIds);
          if (racedOwner === userId) {
            return true;
          }
        } catch {
          // fall through to structured failure log
        }
      }
      // 微信绑定属于免登增强，不阻塞主登录流程，但失败必须可观测
      const wechatReason = mappedError?.details?.wechatReason;
      logEvent({
        event: "auth.wechat.mp_bind_failed",
        request_id: requestId,
        user_id: userId,
        result: "failed",
        reason:
          wechatReason !== undefined
            ? String(wechatReason)
            : mappedError
              ? mappedError.message
              : "unexpected_error",
        error_code: mappedError ? mappedError.code : "UNKNOWN",
        wechat_reason:
          wechatReason !== undefined ? String(wechatReason) : undefined,
      });
      return false;
    }
  }

  return {
    findLinkedUser,
    findOrCreateWechatUser,
    bindMiniProgramWechatAccount,
  };
}
