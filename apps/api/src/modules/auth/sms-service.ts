import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { authAccount, authUser, authVerification } from "@yunpu/db";
import type {
  ResetPasswordBySmsInput,
  SendSmsCodeInput,
  SmsPurpose,
  SmsSendResult,
  SmsSignInInput,
} from "@yunpu/shared";
import { hashPassword } from "better-auth/crypto";
import { and, desc, eq } from "drizzle-orm";
import { AppError, tryMapDatabaseError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import {
  type OrganizationSummary,
  resolveDefaultOrganization,
} from "../organization/service";
import { authDb } from "./better-auth";
import {
  deleteAuthUser,
  provisionDefaultOrganization,
  provisionWithInvite,
} from "./provisioning";
import type { AuthResponse, InviteResult } from "./service";
import {
  issueSessionHeaders,
  syntheticPhoneEmail,
  toPublicEmail,
} from "./session-issuer";
import { getSmsProvider } from "./sms-provider";

const SMS_CODE_TTL_SECONDS = 300; // 5 minutes
const SMS_COOLDOWN_SECONDS = 60;
const SMS_MAX_VERIFY_ATTEMPTS = 5;

const smsSendPhoneLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 5,
  escalating: false,
});

const smsSendIpLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 15,
  escalating: false,
});

const smsVerifyPhoneLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 10,
  escalating: true,
});

type StoredSmsOtpPayload = {
  salt: string;
  hash: string;
  attempts: number;
  sentAt: number;
};

function smsIdentifier(purpose: SmsPurpose, phone: string): string {
  return `sms:${purpose}:${phone}`;
}

function hashOtpCode(code: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function parseStoredPayload(raw: string): StoredSmsOtpPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<StoredSmsOtpPayload>;
    if (
      typeof parsed.salt === "string" &&
      typeof parsed.hash === "string" &&
      typeof parsed.attempts === "number" &&
      typeof parsed.sentAt === "number"
    ) {
      return parsed as StoredSmsOtpPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export async function sendSmsCode(
  input: SendSmsCodeInput,
  meta?: { ipAddress?: string; requestId?: string },
): Promise<SmsSendResult> {
  const { phone, purpose } = input;
  const ipKey = `sms:ip:${meta?.ipAddress || "unknown"}`;
  const phoneKey = `sms:phone:${phone}`;

  assertLoginAllowed(smsSendIpLimiter, ipKey);
  assertLoginAllowed(smsSendPhoneLimiter, phoneKey);

  // 重置密码时仅对已绑定手机号的账号下发，避免无意义发送
  if (purpose === "reset_password") {
    const [existing] = await authDb
      .select({ id: authUser.id })
      .from(authUser)
      .where(eq(authUser.phoneNumber, phone))
      .limit(1);
    if (!existing) {
      throw new AppError("NOT_FOUND", "该手机号尚未注册账号");
    }
  }

  const identifier = smsIdentifier(purpose, phone);
  const [latest] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .orderBy(desc(authVerification.createdAt))
    .limit(1);

  const nowMs = Date.now();
  if (latest) {
    const payload = parseStoredPayload(latest.value);
    if (payload) {
      const elapsedSec = Math.floor((nowMs - payload.sentAt) / 1000);
      if (elapsedSec < SMS_COOLDOWN_SECONDS) {
        const remain = SMS_COOLDOWN_SECONDS - elapsedSec;
        throw new AppError(
          "RATE_LIMITED",
          `发送过于频繁，请 ${remain} 秒后再试`,
          429,
          { retryAfterSeconds: remain },
        );
      }
    }
  }

  const code = String(randomInt(100000, 1000000));
  const salt = randomBytes(16).toString("hex");
  const stored: StoredSmsOtpPayload = {
    salt,
    hash: hashOtpCode(code, salt),
    attempts: 0,
    sentAt: nowMs,
  };

  // 先清理同 identifier 的旧记录，再写入新验证码
  await authDb
    .delete(authVerification)
    .where(eq(authVerification.identifier, identifier));

  await authDb.insert(authVerification).values({
    id: uuidv7(),
    identifier,
    value: JSON.stringify(stored),
    expiresAt: new Date(nowMs + SMS_CODE_TTL_SECONDS * 1000),
    createdAt: new Date(nowMs),
    updatedAt: new Date(nowMs),
  });

  smsSendIpLimiter.recordFailure(ipKey);
  smsSendPhoneLimiter.recordFailure(phoneKey);

  const dispatched = await getSmsProvider().send({
    phone,
    code,
    purpose,
    expiresInSeconds: SMS_CODE_TTL_SECONDS,
    requestId: meta?.requestId,
  });

  logEvent({
    event: "auth.sms.sent",
    request_id: meta?.requestId,
    result: "ok",
    reason: purpose,
  });

  return {
    sent: true,
    cooldownSeconds: SMS_COOLDOWN_SECONDS,
    expiresInSeconds: SMS_CODE_TTL_SECONDS,
    devCode: dispatched.devCode,
  };
}

export async function verifyAndConsumeSmsCode(
  phone: string,
  purpose: SmsPurpose,
  code: string,
): Promise<void> {
  const verifyKey = `sms:verify:${phone}`;
  assertLoginAllowed(smsVerifyPhoneLimiter, verifyKey);

  const identifier = smsIdentifier(purpose, phone);
  const [record] = await authDb
    .select()
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .orderBy(desc(authVerification.createdAt))
    .limit(1);

  if (!record || record.expiresAt.getTime() <= Date.now()) {
    smsVerifyPhoneLimiter.recordFailure(verifyKey);
    throw new AppError("VALIDATION", "验证码已过期或不存在，请重新获取");
  }

  const payload = parseStoredPayload(record.value);
  if (!payload) {
    await authDb
      .delete(authVerification)
      .where(eq(authVerification.id, record.id));
    throw new AppError("VALIDATION", "验证码无效，请重新获取");
  }

  const expectedHash = hashOtpCode(code, payload.salt);
  if (!constantTimeHexEqual(expectedHash, payload.hash)) {
    smsVerifyPhoneLimiter.recordFailure(verifyKey);
    const nextAttempts = payload.attempts + 1;
    if (nextAttempts >= SMS_MAX_VERIFY_ATTEMPTS) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.id, record.id));
      throw new AppError(
        "VALIDATION",
        "验证码连续错误次数过多，已失效，请重新获取",
      );
    }
    await authDb
      .update(authVerification)
      .set({
        value: JSON.stringify({ ...payload, attempts: nextAttempts }),
        updatedAt: new Date(),
      })
      .where(eq(authVerification.id, record.id));
    throw new AppError(
      "VALIDATION",
      `验证码不正确，还可尝试 ${SMS_MAX_VERIFY_ATTEMPTS - nextAttempts} 次`,
    );
  }

  // 验证成功，立即原子消费防止重放
  const deleted = await authDb
    .delete(authVerification)
    .where(eq(authVerification.id, record.id))
    .returning({ id: authVerification.id });
  if (deleted.length === 0) {
    throw new AppError("VALIDATION", "验证码已过期或不存在，请重新获取");
  }
  smsVerifyPhoneLimiter.clear(verifyKey);
}

export async function signInWithSms(
  input: SmsSignInInput,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    requestId?: string;
  },
): Promise<AuthResponse> {
  await verifyAndConsumeSmsCode(input.phone, "login", input.code);

  const [existing] = await authDb
    .select()
    .from(authUser)
    .where(eq(authUser.phoneNumber, input.phone))
    .limit(1);

  if (existing) {
    if (!existing.phoneNumberVerified) {
      await authDb
        .update(authUser)
        .set({ phoneNumberVerified: true, updatedAt: new Date() })
        .where(eq(authUser.id, existing.id));
    }

    const defaultOrganization = await resolveDefaultOrganization(existing.id);
    const headers = await issueSessionHeaders(existing.id, meta);

    logEvent({
      event: "auth.sms.signed_in",
      request_id: meta?.requestId,
      user_id: existing.id,
      organization_id: defaultOrganization?.id,
      result: "ok",
    });

    return {
      user: {
        id: existing.id,
        email: toPublicEmail(existing.email),
        name: existing.name,
        phoneNumber: existing.phoneNumber,
      },
      defaultOrganization,
      onboarding: defaultOrganization === null,
      headers,
    };
  }

  // 未注册手机号：自动建号并初始化默认组织（或消费邀请）
  const userId = uuidv7();
  const displayName = `用户${input.phone.slice(-4)}`;
  const internalEmail = syntheticPhoneEmail(input.phone);
  const now = new Date();

  try {
    await authDb.insert(authUser).values({
      id: userId,
      name: displayName,
      email: internalEmail,
      emailVerified: false,
      phoneNumber: input.phone,
      phoneNumberVerified: true,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    const mapped = tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }

  try {
    let defaultOrganization: OrganizationSummary;
    let invite: InviteResult;
    if (input.inviteToken) {
      const outcome = await provisionWithInvite(
        userId,
        displayName,
        input.inviteToken,
      );
      defaultOrganization = outcome.organization;
      invite = { accepted: outcome.accepted, reason: outcome.reason };
    } else {
      defaultOrganization = await provisionDefaultOrganization(
        userId,
        displayName,
      );
      invite = { accepted: false };
    }

    const headers = await issueSessionHeaders(userId, meta);
    logEvent({
      event: "auth.sms.registered",
      request_id: meta?.requestId,
      user_id: userId,
      organization_id: defaultOrganization.id,
      result: "ok",
    });

    return {
      user: {
        id: userId,
        email: "",
        name: displayName,
        phoneNumber: input.phone,
      },
      defaultOrganization,
      onboarding: false,
      invite,
      headers,
    };
  } catch (error) {
    try {
      await deleteAuthUser(userId);
    } catch {
      // ignore compensation failure
    }
    const mapped =
      error instanceof AppError ? error : tryMapDatabaseError(error);
    if (mapped) throw mapped;
    throw error;
  }
}

export async function resetPasswordWithSms(
  input: ResetPasswordBySmsInput,
  meta?: { requestId?: string },
): Promise<void> {
  await verifyAndConsumeSmsCode(input.phone, "reset_password", input.code);

  const [user] = await authDb
    .select({ id: authUser.id })
    .from(authUser)
    .where(eq(authUser.phoneNumber, input.phone))
    .limit(1);

  if (!user) {
    throw new AppError("NOT_FOUND", "该手机号尚未注册账号");
  }

  const hashedPassword = await hashPassword(input.newPassword);
  const now = new Date();

  const [credentialAccount] = await authDb
    .select({ id: authAccount.id })
    .from(authAccount)
    .where(
      and(
        eq(authAccount.userId, user.id),
        eq(authAccount.providerId, "credential"),
      ),
    )
    .limit(1);

  if (credentialAccount) {
    await authDb
      .update(authAccount)
      .set({ password: hashedPassword, updatedAt: now })
      .where(eq(authAccount.id, credentialAccount.id));
  } else {
    await authDb.insert(authAccount).values({
      id: uuidv7(),
      accountId: user.id,
      providerId: "credential",
      userId: user.id,
      password: hashedPassword,
      createdAt: now,
      updatedAt: now,
    });
  }

  logEvent({
    event: "auth.sms.password_reset",
    request_id: meta?.requestId,
    user_id: user.id,
    result: "ok",
  });
}
