import { authAccount, authUser } from "@yunpu/db";
import type {
  AccountPrivacyLevel,
  AccountProfile,
  UpdateAccountInput,
} from "@yunpu/shared";
import { hashPassword } from "better-auth/crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import { AppError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import type { SessionUser } from "../../types";
import { auth, mapBetterAuthError } from "../auth";
import { authDb } from "../auth/better-auth";
import {
  isInternalPlaceholderEmail,
  toPublicEmail,
} from "../auth/session-issuer";
import { verifyAndConsumeSmsCode } from "../auth/sms-service";
import { buildWechatAccountCandidates } from "../auth/wechat-identity";
import { defaultWechatQrTicketService } from "../auth/wechat-mp-session";
import {
  normalizeAccountProfileInput,
  parseAccountProfile,
} from "./profile-codec";

export type AccountRecord = {
  id: string;
  email: string;
  name: string;
  phoneNumber: string | null;
  wechatBound: boolean;
  hasPassword: boolean;
  profile: AccountProfile | null;
  profilePrivacy: AccountPrivacyLevel;
};

/** 读取完整账号身份视图（手机号、微信绑定状态、是否已设密码、对外邮箱）。 */
export async function getAccountRecord(userId: string): Promise<AccountRecord> {
  const [userRow] = await authDb
    .select({
      id: authUser.id,
      email: authUser.email,
      name: authUser.name,
      phoneNumber: authUser.phoneNumber,
      profile: authUser.profile,
      profilePrivacy: authUser.profilePrivacy,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);

  if (!userRow) {
    throw new AppError("NOT_FOUND", "账号不存在");
  }

  const accounts = await authDb
    .select({
      providerId: authAccount.providerId,
      password: authAccount.password,
    })
    .from(authAccount)
    .where(eq(authAccount.userId, userId));

  const wechatBound = accounts.some((a) => a.providerId === "wechat");
  const hasPassword = accounts.some(
    (a) => a.providerId === "credential" && Boolean(a.password),
  );

  return {
    id: userRow.id,
    email: toPublicEmail(userRow.email),
    name: userRow.name,
    phoneNumber: userRow.phoneNumber ?? null,
    wechatBound,
    hasPassword,
    profile: parseAccountProfile(userRow.profile),
    profilePrivacy:
      userRow.profilePrivacy === "partial" ||
      userRow.profilePrivacy === "private"
        ? userRow.profilePrivacy
        : "public",
  };
}

/** 修改调用者本人的显示名及账号级个人资料（`account.write`，FR-006、ADR-0140）。 */
export async function updateAccount(
  sessionUser: SessionUser,
  headers: Headers,
  input: UpdateAccountInput,
): Promise<AccountRecord> {
  try {
    await auth.api.updateUser({ body: { name: input.name }, headers });
  } catch (error) {
    throw mapBetterAuthError(error, "修改资料失败");
  }
  if (input.profile) {
    const normalizedProfile = normalizeAccountProfileInput(input.profile);
    await authDb
      .update(authUser)
      .set({
        profile: normalizedProfile,
        updatedAt: new Date(),
      })
      .where(eq(authUser.id, sessionUser.id));
  }
  logEvent({
    event: "account.updated",
    user_id: sessionUser.id,
    result: "ok",
  });
  return getAccountRecord(sessionUser.id);
}

/** 更新账号级个人隐私设置（ADR-0142）。 */
export async function updateAccountPrivacy(
  userId: string,
  profilePrivacy: AccountPrivacyLevel,
): Promise<AccountRecord> {
  await authDb
    .update(authUser)
    .set({
      profilePrivacy,
      updatedAt: new Date(),
    })
    .where(eq(authUser.id, userId));

  logEvent({
    event: "account.privacy.updated",
    user_id: userId,
    profile_privacy: profilePrivacy,
    result: "ok",
  });
  return getAccountRecord(userId);
}

/** 绑定或更换手机号（需先通过 bind_phone 短信验证码校验）。 */
export async function bindAccountPhone(
  userId: string,
  phone: string,
  code: string,
): Promise<AccountRecord> {
  await verifyAndConsumeSmsCode(phone, "bind_phone", code);

  const [conflict] = await authDb
    .select({ id: authUser.id })
    .from(authUser)
    .where(and(eq(authUser.phoneNumber, phone), ne(authUser.id, userId)))
    .limit(1);

  if (conflict) {
    throw new AppError("CONFLICT", "该手机号已被其他云谱账号绑定");
  }

  await authDb
    .update(authUser)
    .set({
      phoneNumber: phone,
      phoneNumberVerified: true,
      updatedAt: new Date(),
    })
    .where(eq(authUser.id, userId));

  logEvent({
    event: "account.phone_bound",
    user_id: userId,
    result: "ok",
  });

  return getAccountRecord(userId);
}

/** 绑定或修改个人邮箱（作为可选联系方式，校验全局唯一）。 */
export async function updateAccountEmail(
  userId: string,
  email: string,
): Promise<AccountRecord> {
  if (isInternalPlaceholderEmail(email)) {
    throw new AppError("VALIDATION", "请输入有效的个人邮箱地址");
  }

  const [conflict] = await authDb
    .select({ id: authUser.id })
    .from(authUser)
    .where(and(eq(authUser.email, email), ne(authUser.id, userId)))
    .limit(1);

  if (conflict) {
    throw new AppError("CONFLICT", "该邮箱已被其他云谱账号使用");
  }

  await authDb
    .update(authUser)
    .set({
      email,
      emailVerified: false,
      updatedAt: new Date(),
    })
    .where(eq(authUser.id, userId));

  logEvent({
    event: "account.email_updated",
    user_id: userId,
    result: "ok",
  });

  return getAccountRecord(userId);
}

/** 绑定微信账号（消费已扫码确认的 bind 票据）。 */
export async function bindAccountWechat(
  userId: string,
  ticket: string,
): Promise<AccountRecord> {
  const { wechatAccountId, openid, unionid } =
    await defaultWechatQrTicketService.consumeConfirmedWechatTicket(ticket);
  const candidateIds = buildWechatAccountCandidates({
    wechatAccountId,
    openid,
    unionid,
  });

  const conflicts =
    candidateIds.length > 0
      ? await authDb
          .select({ userId: authAccount.userId })
          .from(authAccount)
          .where(
            and(
              eq(authAccount.providerId, "wechat"),
              inArray(authAccount.accountId, candidateIds),
            ),
          )
      : [];

  if (conflicts.some((row) => row.userId !== userId)) {
    throw new AppError("CONFLICT", "该微信已绑定其他云谱账号");
  }

  const now = new Date();
  const [existingForUser] = await authDb
    .select({ id: authAccount.id })
    .from(authAccount)
    .where(
      and(eq(authAccount.userId, userId), eq(authAccount.providerId, "wechat")),
    )
    .limit(1);

  if (existingForUser) {
    await authDb
      .update(authAccount)
      .set({ accountId: wechatAccountId, updatedAt: now })
      .where(eq(authAccount.id, existingForUser.id));
  } else {
    await authDb.insert(authAccount).values({
      id: uuidv7(),
      providerId: "wechat",
      accountId: wechatAccountId,
      userId,
      createdAt: now,
      updatedAt: now,
    });
  }

  logEvent({
    event: "account.wechat_bound",
    user_id: userId,
    result: "ok",
  });

  return getAccountRecord(userId);
}

/** 解绑微信账号（内置防失联保护：至少保留手机号或邮箱+密码之一）。 */
export async function unbindAccountWechat(
  userId: string,
): Promise<AccountRecord> {
  const current = await getAccountRecord(userId);
  if (!current.wechatBound) {
    return current;
  }

  const hasPhoneFallback = Boolean(current.phoneNumber);
  const hasEmailPasswordFallback =
    Boolean(current.email) && current.hasPassword;

  if (!hasPhoneFallback && !hasEmailPasswordFallback) {
    throw new AppError(
      "VALIDATION",
      "为避免账号失联，请先绑定手机号（或绑定邮箱并设置密码）后再解绑微信",
    );
  }

  await authDb
    .delete(authAccount)
    .where(
      and(eq(authAccount.userId, userId), eq(authAccount.providerId, "wechat")),
    );

  logEvent({
    event: "account.wechat_unbound",
    user_id: userId,
    result: "ok",
  });

  return getAccountRecord(userId);
}

/**
 * 设置初始密码或修改密码：
 * - 无密码账号（短信/微信注册）：免填旧密码，直接写入 credential 哈希；
 * - 已有密码账号：校验当前密码后通过 Better Auth 修改。
 */
export async function changePassword(
  sessionUser: SessionUser,
  headers: Headers,
  currentPassword: string | undefined,
  newPassword: string,
): Promise<void> {
  const [credential] = await authDb
    .select({ id: authAccount.id, password: authAccount.password })
    .from(authAccount)
    .where(
      and(
        eq(authAccount.userId, sessionUser.id),
        eq(authAccount.providerId, "credential"),
      ),
    )
    .limit(1);

  if (!credential?.password) {
    const hashed = await hashPassword(newPassword);
    const now = new Date();
    if (credential) {
      await authDb
        .update(authAccount)
        .set({ password: hashed, updatedAt: now })
        .where(eq(authAccount.id, credential.id));
    } else {
      await authDb.insert(authAccount).values({
        id: uuidv7(),
        accountId: sessionUser.id,
        providerId: "credential",
        userId: sessionUser.id,
        password: hashed,
        createdAt: now,
        updatedAt: now,
      });
    }
    logEvent({
      event: "account.password_set",
      user_id: sessionUser.id,
      result: "ok",
    });
    return;
  }

  if (!currentPassword) {
    throw new AppError("VALIDATION", "请输入当前密码");
  }

  try {
    await auth.api.changePassword({
      body: { currentPassword, newPassword },
      headers,
    });
  } catch (error) {
    logEvent({
      event: "account.password_changed",
      user_id: sessionUser.id,
      result: "failed",
    });
    throw mapBetterAuthError(error, "修改密码失败");
  }
  logEvent({
    event: "account.password_changed",
    user_id: sessionUser.id,
    result: "ok",
  });
}
