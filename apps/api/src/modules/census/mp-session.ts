import { authVerification } from "@yunpu/db";
import {
  type CensusTaskStatus,
  CN_MOBILE_REGEX,
  type H5CensusRecoverSendCodeInput,
  type H5CensusRecoverVerifyInput,
  type H5CensusRecoverVerifyResult,
  type H5CensusSessionDto,
  type H5CensusSessionInput,
  type MpCensusSessionDto,
  type MpCensusSessionInput,
  type SmsSendResult,
} from "@yunpu/shared";
import { desc, eq, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import { uuidv7 } from "../../lib/ids";
import { logEvent } from "../../lib/logger";
import { defaultWechatMpGateway } from "../../lib/wechat-mp-gateway";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import { authDb } from "../auth/better-auth";
import { sendSmsCode, verifyAndConsumeSmsCode } from "../auth/sms-service";
import {
  deriveCensusPhoneLookupId,
  deriveH5SubmitterKey,
  generateH5SubmitterToken,
  parsePhoneRecoveryRecord,
  signMpCensusToken,
  verifyH5SubmitterToken,
  verifyMpCensusToken,
} from "./submission-codec";

export interface ResolvedCensusTaskRow extends Record<string, unknown> {
  task_id: string;
  project_id: string;
  lineage_id: string;
  anchor_person_id: string | null;
  code: string;
  title: string;
  status: CensusTaskStatus;
  expires_at: Date | string | null;
  passcode_hash: string | null;
  field_config: { collectIdCard?: boolean } | null;
  family_name: string;
  hall_name: string | null;
  lineage_name: string;
  anchor_display_name: string | null;
  anchor_generation_word: string | null;
}

export function toDateOrNull(
  value: Date | string | null | undefined,
): Date | null {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

export async function resolveTaskByCode(
  db: TxDatabase,
  code: string,
): Promise<ResolvedCensusTaskRow | null> {
  const res = await db.execute<ResolvedCensusTaskRow>(
    sql`SELECT * FROM app.resolve_census_task_by_code(${code.trim()})`,
  );
  return res.rows[0] ?? null;
}

export function deriveUnavailableReason(
  task: Pick<ResolvedCensusTaskRow, "status" | "expires_at">,
  now: Date = new Date(),
): "paused" | "closed" | "expired" | null {
  if (task.status === "closed") return "closed";
  if (task.status === "paused") return "paused";
  const expiresAt = toDateOrNull(task.expires_at);
  if (expiresAt && expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return null;
}

export function requireValidMpToken(mpToken: string): {
  openid: string;
  submitterToken?: string;
} {
  const claims = verifyMpCensusToken(mpToken);
  if (!claims) {
    throw new AppError("UNAUTHORIZED", "采丁会话已过期，请刷新页面后重试", 401);
  }
  return claims;
}

export async function createMpCensusSession(
  input: MpCensusSessionInput,
  requestId?: string,
): Promise<MpCensusSessionDto> {
  const session = await defaultWechatMpGateway.exchangeCode2Session(
    input.jsCode,
    {
      requestId,
      allowDevFallback: true,
      logEventName: "census.mp.code2session_failed",
      unauthorizedMessage: "微信登录凭证校验失败，请重新进入小程序",
    },
  );
  const signed = signMpCensusToken(session.openid);
  logEvent({
    event: "census.mp.session_issued",
    request_id: requestId,
    result: "ok",
  });
  return signed;
}

const H5_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const PHONE_RECOVERY_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year

const h5SessionIpLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 60,
});
const h5RecoverIpLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 15,
});
const h5RecoverPhoneLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 8,
});

export async function indexCensusPhoneSubmitterKey(
  rawPhone: string | null | undefined,
  submitterKey: string,
  submitterToken?: string | null,
): Promise<void> {
  const normalized = rawPhone?.trim() ?? "";
  if (!CN_MOBILE_REGEX.test(normalized)) return;
  const identifier = deriveCensusPhoneLookupId(normalized);
  const now = Date.now();
  const expiresAt = new Date(now + PHONE_RECOVERY_TTL_MS);
  const serialized = JSON.stringify({
    submitterKey,
    submitterToken: submitterToken ?? null,
  });

  try {
    const [existing] = await authDb
      .select({
        id: authVerification.id,
        value: authVerification.value,
        expiresAt: authVerification.expiresAt,
      })
      .from(authVerification)
      .where(eq(authVerification.identifier, identifier))
      .orderBy(desc(authVerification.createdAt))
      .limit(1);

    if (existing && existing.expiresAt.getTime() > now) {
      const parsed = parsePhoneRecoveryRecord(existing.value);
      // 保留首次绑定的提交者身份，避免跨设备重复填报覆盖历史申报索引；
      // 仅在同提交者补齐 submitterToken 时刷新记录。
      if (
        parsed.submitterKey !== submitterKey ||
        Boolean(parsed.submitterToken) ||
        !submitterToken
      ) {
        return;
      }
      await authDb
        .update(authVerification)
        .set({ value: serialized, expiresAt })
        .where(eq(authVerification.id, existing.id));
      return;
    }

    if (existing) {
      await authDb
        .delete(authVerification)
        .where(eq(authVerification.identifier, identifier));
    }

    await authDb.insert(authVerification).values({
      id: uuidv7(),
      identifier,
      value: serialized,
      expiresAt,
    });
  } catch {
    // 手机号索引属于跨设备找回增强，不阻塞主提交流程
  }
}

export async function createH5CensusSession(
  input: H5CensusSessionInput,
  meta?: { ipAddress?: string; requestId?: string },
): Promise<H5CensusSessionDto> {
  const ipKey = `h5-session|${meta?.ipAddress ?? "unknown"}`;
  assertLoginAllowed(h5SessionIpLimiter, ipKey);
  h5SessionIpLimiter.recordFailure(ipKey);

  const submitterToken =
    verifyH5SubmitterToken(input.submitterToken) ?? generateH5SubmitterToken();
  const submitterKey = deriveH5SubmitterKey(submitterToken);
  const signed = signMpCensusToken(submitterKey, {
    ttlSeconds: H5_TOKEN_TTL_SECONDS,
    submitterToken,
  });
  logEvent({
    event: "census.h5.session_issued",
    request_id: meta?.requestId,
    result: "ok",
  });
  return {
    ...signed,
    submitterToken,
  };
}

export async function sendH5CensusRecoverCode(
  input: H5CensusRecoverSendCodeInput,
  meta?: { ipAddress?: string; requestId?: string },
): Promise<SmsSendResult> {
  const normalizedPhone = input.phone.trim();
  const ipKey = `h5-recover-ip|${meta?.ipAddress ?? "unknown"}`;
  const phoneKey = `h5-recover-phone|${normalizedPhone}`;

  // 先做防枚举限流，再查询手机号索引，阻断无节流的手机号枚举探测
  assertLoginAllowed(h5RecoverIpLimiter, ipKey);
  assertLoginAllowed(h5RecoverPhoneLimiter, phoneKey);
  h5RecoverIpLimiter.recordFailure(ipKey);
  h5RecoverPhoneLimiter.recordFailure(phoneKey);

  const identifier = deriveCensusPhoneLookupId(normalizedPhone);
  const [existing] = await authDb
    .select({ id: authVerification.id })
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .limit(1);
  if (!existing) {
    throw new AppError("NOT_FOUND", "未找到该手机号关联的采丁申报记录", 404);
  }
  return sendSmsCode(
    { phone: normalizedPhone, purpose: "census_recover" },
    meta,
  );
}

export async function verifyH5CensusRecoverCode(
  input: H5CensusRecoverVerifyInput,
  requestId?: string,
): Promise<H5CensusRecoverVerifyResult> {
  const normalizedPhone = input.phone.trim();
  await verifyAndConsumeSmsCode(
    normalizedPhone,
    "census_recover",
    input.code.trim(),
  );

  const identifier = deriveCensusPhoneLookupId(normalizedPhone);
  const [row] = await authDb
    .select({ value: authVerification.value })
    .from(authVerification)
    .where(eq(authVerification.identifier, identifier))
    .orderBy(desc(authVerification.createdAt))
    .limit(1);

  if (!row?.value) {
    throw new AppError("NOT_FOUND", "未找到该手机号关联的采丁申报记录", 404);
  }

  const record = parsePhoneRecoveryRecord(row.value);
  const signed = signMpCensusToken(record.submitterKey, {
    ttlSeconds: H5_TOKEN_TTL_SECONDS,
    submitterToken: record.submitterToken,
  });
  logEvent({
    event: "census.h5.recover_verified",
    request_id: requestId,
    result: "ok",
  });
  return {
    ...signed,
    submitterToken: record.submitterToken,
  };
}
