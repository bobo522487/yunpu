/**
 * 微信小程序账号标识与 Bearer 令牌提取纯逻辑模块（ADR-0082）。
 * 保持零环境变量与数据库依赖，便于单元测试直接覆盖。
 */

const DEFAULT_SESSION_TTL_SECONDS = 604800; // 7 days, matches better-auth.ts

export interface WechatMpIdentityLike {
  openid: string;
  unionid?: string | null;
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
