import { authAccount, authUser } from "@yunpu/db";
import type {
  WechatMpLoginInput,
  WechatMpLoginResult,
  WechatMpSessionInput,
  WechatMpSessionResult,
} from "@yunpu/shared";
import { and, eq, inArray } from "drizzle-orm";
import { AppError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { authDb } from "./better-auth";
import { signIn } from "./service";
import { issueSessionToken, toPublicEmail } from "./session-issuer";
import { signInWithSms } from "./sms-service";
import {
  buildMiniProgramAccountCandidates,
  extractSignedTokenFromHeaders,
  toCanonicalMiniProgramAccountId,
} from "./wechat-mp-identity";

export type MiniProgramSessionMeta = {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string;
};

/**
 * 微信小程序启动静默换态（ADR-0082 §4）：
 * 通过 wx.login() 换取 openid/unionid；若已绑定云谱账号，直接签发 Better Auth Bearer 令牌；
 * 未绑定用户返回 bound: false，由前端引导手机号短信或账密登录并自动绑定。
 */
export async function exchangeMiniProgramSession(
  input: WechatMpSessionInput,
  meta?: MiniProgramSessionMeta,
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

export async function bindMiniProgramWechatAccount(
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
      if (existing.userId !== userId) {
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
  } catch (error) {
    // 微信绑定属于免登增强，不阻塞主登录流程，但失败必须可观测
    const appError = error instanceof AppError ? error : null;
    const wechatReason = appError?.details?.wechatReason;
    logEvent({
      event: "auth.wechat.mp_bind_failed",
      request_id: requestId,
      user_id: userId,
      result: "failed",
      reason:
        wechatReason !== undefined
          ? String(wechatReason)
          : error instanceof Error
            ? error.message
            : "unknown",
      error_code: appError ? appError.code : "UNKNOWN",
      wechat_reason:
        wechatReason !== undefined ? String(wechatReason) : undefined,
    });
    return false;
  }
}

/**
 * 微信小程序账号登录（手机号短信验证码或邮箱/手机号账密），签发 Bearer 令牌并自动绑定当前微信 openid。
 */
export async function loginMiniProgram(
  input: WechatMpLoginInput,
  meta?: MiniProgramSessionMeta,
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
