import { authUser } from "@yunpu/db";
import type {
  AuthInviteOutcome,
  SignInInput,
  SignUpInput,
} from "@yunpu/shared";
import { eq } from "drizzle-orm";
import { config } from "../../config";
import type { AppEnv } from "../../env";
import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import type { SessionUser } from "../../types";
import { auth, authDb } from "./better-auth";
import { mapSignInError, mapSignUpError } from "./errors";
import {
  deleteAuthUser,
  provisionNewUser,
  provisionWithInvite,
} from "./provisioning";
import { toPublicEmail } from "./session-issuer";

export type InviteResult = AuthInviteOutcome;

export type AuthView = {
  user: SessionUser;
  invite?: InviteResult;
};

export type AuthResponse = AuthView & { headers: Headers };

type BetterAuthUser = {
  id: string;
  email: string;
  name: string;
};

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

/**
 * ADR-0245: 公开邮箱注册已下线，仅测试环境保留 POST /api/v1/auth/sign-up 供测试夹具使用。
 */
export function isEmailSignUpAllowed(
  yunpuEnv: AppEnv["YUNPU_ENV"] = config().YUNPU_ENV,
): boolean {
  return yunpuEnv === "test";
}

function toSessionUser(
  user: BetterAuthUser,
  phoneNumber?: string | null,
): SessionUser {
  return {
    id: user.id,
    email: toPublicEmail(user.email),
    name: String(user.name ?? ""),
    phoneNumber: phoneNumber ?? null,
  };
}

export async function register(
  input: SignUpInput,
  requestId?: string,
  options?: { yunpuEnv?: AppEnv["YUNPU_ENV"] },
): Promise<AuthResponse> {
  if (!isEmailSignUpAllowed(options?.yunpuEnv)) {
    throw new AppError(
      "FORBIDDEN",
      "暂不支持邮箱注册，请使用手机号或微信登录注册",
    );
  }

  let created: { headers: Headers; response: { user: BetterAuthUser } };
  try {
    created = (await auth.api.signUpEmail({
      body: {
        email: input.email,
        password: input.password,
        name: input.email.split("@")[0] || "用户",
      },
      returnHeaders: true,
    })) as unknown as { headers: Headers; response: { user: BetterAuthUser } };
  } catch (error) {
    throw mapSignUpError(error);
  }

  const user = created.response?.user;
  if (!user) throw new AppError("INTERNAL", "注册失败");

  try {
    if (input.inviteToken) {
      const outcome = await provisionWithInvite(user.id, input.inviteToken);
      logEvent({
        event: "auth.registered",
        request_id: requestId,
        user_id: user.id,
        result: "ok",
        reason: outcome.accepted ? "invite_accepted" : outcome.reason,
      });
      return {
        user: toSessionUser(user),
        invite: { accepted: outcome.accepted, reason: outcome.reason },
        headers: created.headers,
      };
    }

    await provisionNewUser(user.id);
    logEvent({
      event: "auth.registered",
      request_id: requestId,
      user_id: user.id,
      result: "ok",
    });
    return {
      user: toSessionUser(user),
      invite: { accepted: false },
      headers: created.headers,
    };
  } catch (error) {
    try {
      await deleteAuthUser(user.id);
    } catch (cleanupError) {
      logEvent({
        event: "auth.register.compensation_failed",
        request_id: requestId,
        user_id: user.id,
        result: "failed",
        reason:
          cleanupError instanceof Error ? cleanupError.message : "unknown",
      });
    }
    const mapped =
      error instanceof AppError ? error : tryMapDatabaseError(error);
    logEvent({
      event: "auth.registered",
      request_id: requestId,
      user_id: user.id,
      result: "failed",
      reason: mapped ? mapped.code : "unknown",
    });
    if (mapped) throw mapped;
    throw error;
  }
}

export async function signIn(
  input: SignInInput,
  requestId?: string,
): Promise<AuthResponse> {
  let loginEmail = input.email;
  let resolvedPhone: string | null = null;

  if (CN_PHONE_RE.test(input.email)) {
    const [matched] = await authDb
      .select({ email: authUser.email, phoneNumber: authUser.phoneNumber })
      .from(authUser)
      .where(eq(authUser.phoneNumber, input.email))
      .limit(1);
    if (!matched) {
      throw new AppError("UNAUTHORIZED", "账号或密码错误");
    }
    loginEmail = matched.email;
    resolvedPhone = matched.phoneNumber;
  }

  let result: { headers: Headers; response: { user: BetterAuthUser } };
  try {
    result = (await auth.api.signInEmail({
      body: { email: loginEmail, password: input.password },
      returnHeaders: true,
    })) as unknown as { headers: Headers; response: { user: BetterAuthUser } };
  } catch (error) {
    logEvent({
      event: "auth.signed_in",
      request_id: requestId,
      result: "failed",
      reason: error instanceof Error ? error.message : "unknown",
    });
    const mapped = mapSignInError(error);
    if (mapped) throw mapped;
    throw error;
  }

  const user = result.response?.user;
  if (!user) throw new AppError("UNAUTHORIZED", "账号或密码错误");

  if (!resolvedPhone) {
    const [row] = await authDb
      .select({ phoneNumber: authUser.phoneNumber })
      .from(authUser)
      .where(eq(authUser.id, user.id))
      .limit(1);
    resolvedPhone = row?.phoneNumber ?? null;
  }
  logEvent({
    event: "auth.signed_in",
    request_id: requestId,
    user_id: user.id,
    result: "ok",
  });

  return {
    user: toSessionUser(user, resolvedPhone),
    headers: result.headers,
  };
}

export type SignOutMeta = { requestId?: string; userId?: string };

export async function signOut(
  headers: Headers,
  meta?: SignOutMeta,
): Promise<Headers> {
  try {
    const result = (await auth.api.signOut({
      headers,
      returnHeaders: true,
    })) as unknown as { headers: Headers };
    logEvent({
      event: "auth.signed_out",
      request_id: meta?.requestId,
      user_id: meta?.userId,
      result: "ok",
    });
    return result.headers;
  } catch (error) {
    logEvent({
      event: "auth.signed_out",
      request_id: meta?.requestId,
      user_id: meta?.userId,
      result: "failed",
      reason: error instanceof Error ? error.message : "unknown",
    });
    throw error;
  }
}

export async function getSessionView(
  user: SessionUser | null,
): Promise<AuthView | null> {
  if (!user) return null;
  return {
    user,
  };
}
