import { authAccount, authUser, authVerification } from "@yunpu/db";
import type {
  WechatMpLoginInput,
  WechatMpLoginResult,
  WechatMpSessionInput,
  WechatMpSessionResult,
} from "@yunpu/shared";
import { and, eq, inArray } from "drizzle-orm";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { authDb } from "./better-auth";
import {
  deleteAuthUser,
  provisionNewUser,
  provisionWithInvite,
} from "./provisioning";
import type { AuthResponse } from "./service";
import { signIn } from "./service";
import {
  issueSessionHeaders,
  issueSessionToken,
  syntheticWechatEmail,
  toPublicEmail,
} from "./session-issuer";
import { signInWithSms } from "./sms-service";
import {
  buildMiniProgramAccountCandidates,
  type ConfirmedWechatLoginInput,
  createWechatIdentityService,
  extractSignedTokenFromHeaders,
  type WechatIdentityMeta,
  type WechatIdentityStore,
} from "./wechat-identity";
import {
  createWechatQrTicketService,
  type WechatTicketStore,
} from "./wechat-qr-ticket";

export type MiniProgramSessionMeta = WechatIdentityMeta;

function createAuthDbWechatIdentityStore(): WechatIdentityStore {
  return {
    async findLinkedUserId(candidateIds) {
      if (candidateIds.length === 0) return null;
      const rows = await authDb
        .select({
          accountId: authAccount.accountId,
          userId: authAccount.userId,
        })
        .from(authAccount)
        .where(
          and(
            eq(authAccount.providerId, "wechat"),
            inArray(authAccount.accountId, candidateIds),
          ),
        )
        .limit(candidateIds.length);
      if (rows.length === 0) return null;
      for (const candidateId of candidateIds) {
        const hit = rows.find((r) => r.accountId === candidateId);
        if (hit) return hit.userId;
      }
      return rows[0]?.userId ?? null;
    },
    async findUserById(userId) {
      const [existingUser] = await authDb
        .select({
          id: authUser.id,
          email: authUser.email,
          name: authUser.name,
          phoneNumber: authUser.phoneNumber,
        })
        .from(authUser)
        .where(eq(authUser.id, userId))
        .limit(1);
      return existingUser ?? null;
    },
    async createUserWithWechatAccount(input) {
      await authDb.transaction(async (tx) => {
        await tx.insert(authUser).values({
          id: input.userId,
          name: input.name,
          email: input.email,
          emailVerified: false,
          image: input.image,
          createdAt: input.now,
          updatedAt: input.now,
        });

        await tx.insert(authAccount).values({
          id: input.accountRowId,
          providerId: "wechat",
          accountId: input.wechatAccountId,
          userId: input.userId,
          createdAt: input.now,
          updatedAt: input.now,
        });
      });
    },
    async insertWechatAccount(input) {
      await authDb.insert(authAccount).values({
        id: input.id,
        providerId: "wechat",
        accountId: input.wechatAccountId,
        userId: input.userId,
        createdAt: input.now,
        updatedAt: input.now,
      });
    },
  };
}

function createAuthDbWechatTicketStore(): WechatTicketStore {
  return {
    async findByIdentifier(identifier) {
      const [record] = await authDb
        .select({
          id: authVerification.id,
          identifier: authVerification.identifier,
          value: authVerification.value,
          expiresAt: authVerification.expiresAt,
        })
        .from(authVerification)
        .where(eq(authVerification.identifier, identifier))
        .limit(1);
      return record ?? null;
    },
    async insert(record) {
      await authDb.insert(authVerification).values(record);
    },
    async updateValue(id, value, updatedAt) {
      await authDb
        .update(authVerification)
        .set({ value, updatedAt })
        .where(eq(authVerification.id, id));
    },
    async deleteById(id) {
      const deleted = await authDb
        .delete(authVerification)
        .where(eq(authVerification.id, id))
        .returning({ id: authVerification.id });
      return deleted.length > 0;
    },
    async deleteByIdentifier(identifier) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.identifier, identifier));
    },
  };
}

const wechatIdentityService = createWechatIdentityService({
  store: createAuthDbWechatIdentityStore(),
  issueSessionHeaders,
  provisionNewUser,
  provisionWithInvite,
  deleteAuthUser,
  syntheticWechatEmail,
  toPublicEmail,
});

export const defaultWechatQrTicketService = createWechatQrTicketService({
  store: createAuthDbWechatTicketStore(),
});

export async function findOrCreateWechatUser(
  profile: ConfirmedWechatLoginInput,
  meta?: MiniProgramSessionMeta,
): Promise<AuthResponse> {
  return wechatIdentityService.findOrCreateWechatUser(profile, meta);
}

export async function bindMiniProgramWechatAccount(
  userId: string,
  jsCode: string,
  requestId?: string,
  mpGateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<boolean> {
  return wechatIdentityService.bindMiniProgramWechatAccount(
    userId,
    jsCode,
    requestId,
    mpGateway,
  );
}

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
  const existingUser = await wechatIdentityService.findLinkedUser(candidateIds);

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
