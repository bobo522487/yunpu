import type {
  CensusTaskStatus,
  MpCensusInspectInput,
  MpCensusSessionDto,
  MpCensusSessionInput,
  MpCensusSubmissionReceipt,
  MpCensusSubmitInput,
  MpCensusTaskPublicSummary,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import { exchangeMiniProgramCode2Session } from "../auth/wechat-service";
import { encryptSensitiveValue, maskSensitiveValue } from "../person/pii";
import { derivePiiKeys } from "../person/pii-keys";
import {
  sealCensusHouseholdPayload,
  signMpCensusToken,
  verifyMpCensusToken,
} from "./submission-codec";
import {
  isCensusTaskAcceptingSubmissions,
  normalizeCensusFieldConfig,
  verifyCensusPasscode,
} from "./task-policy";

interface ResolvedCensusTaskRow extends Record<string, unknown> {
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

function toDateOrNull(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

async function resolveTaskByCode(
  db: TxDatabase,
  code: string,
): Promise<ResolvedCensusTaskRow | null> {
  const res = await db.execute<ResolvedCensusTaskRow>(
    sql`SELECT * FROM app.resolve_census_task_by_code(${code.trim()})`,
  );
  return res.rows[0] ?? null;
}

function deriveUnavailableReason(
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

export async function createMpCensusSession(
  input: MpCensusSessionInput,
  requestId?: string,
): Promise<MpCensusSessionDto> {
  const session = await exchangeMiniProgramCode2Session(
    input.jsCode,
    requestId,
  );
  const signed = signMpCensusToken(session.openid);
  logEvent({
    event: "census.mp.session_issued",
    request_id: requestId,
    result: "ok",
  });
  return signed;
}

export async function inspectMpCensusTask(
  input: MpCensusInspectInput,
): Promise<MpCensusTaskPublicSummary> {
  const task = await withTenantTransaction(
    { userId: "", readOnly: true },
    (db) => resolveTaskByCode(db, input.code),
  );

  if (!task) {
    throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
  }

  const now = new Date();
  const expiresAt = toDateOrNull(task.expires_at);
  const unavailableReason = deriveUnavailableReason(task, now);
  const accepting = isCensusTaskAcceptingSubmissions(
    { status: task.status, expiresAt },
    now.getTime(),
  );
  const requiresPasscode = Boolean(task.passcode_hash);
  let passcodeVerified = !requiresPasscode;

  if (requiresPasscode && input.passcode !== undefined) {
    passcodeVerified = verifyCensusPasscode(
      input.passcode,
      task.passcode_hash ?? "",
    );
    if (!passcodeVerified) {
      throw new AppError("FORBIDDEN", "填报口令不正确，请向修谱人核实", 403);
    }
  }

  return {
    taskId: task.task_id,
    code: task.code,
    title: task.title,
    status: task.status,
    accepting,
    unavailableReason,
    requiresPasscode,
    passcodeVerified,
    familyName: task.family_name,
    hallName: task.hall_name,
    lineageName: task.lineage_name,
    anchorPersonSummary: task.anchor_display_name
      ? {
          displayName: task.anchor_display_name,
          generationWord: task.anchor_generation_word,
        }
      : null,
    fieldConfig: normalizeCensusFieldConfig(task.field_config),
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
  };
}

export async function submitMpCensusHousehold(
  input: MpCensusSubmitInput,
  requestId?: string,
): Promise<MpCensusSubmissionReceipt> {
  const claims = verifyMpCensusToken(input.mpToken);
  if (!claims) {
    throw new AppError(
      "UNAUTHORIZED",
      "微信登录会话已过期，请重新打开小程序后再提交",
      401,
    );
  }

  const piiKeys = derivePiiKeys();

  const receipt = await withTenantTransaction({ userId: "" }, async (db) => {
    const task = await resolveTaskByCode(db, input.code);
    if (!task) {
      throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
    }

    const now = new Date();
    const expiresAt = toDateOrNull(task.expires_at);
    if (
      !isCensusTaskAcceptingSubmissions(
        { status: task.status, expiresAt },
        now.getTime(),
      )
    ) {
      const reason = deriveUnavailableReason(task, now);
      const message =
        reason === "paused"
          ? "该采丁任务已暂停收集，请联系修谱人"
          : reason === "closed"
            ? "该采丁任务已关闭，不再接受新申报"
            : "该采丁任务已过截止日期";
      throw new AppError("CONFLICT", message, 409);
    }

    if (task.passcode_hash) {
      const provided = input.passcode?.trim() ?? "";
      if (!provided || !verifyCensusPasscode(provided, task.passcode_hash)) {
        throw new AppError("FORBIDDEN", "填报口令不正确，请向修谱人核实", 403);
      }
    }

    const fieldConfig = normalizeCensusFieldConfig(task.field_config);
    const sealed = sealCensusHouseholdPayload(input.household, {
      collectIdCard: fieldConfig.collectIdCard,
      encryptionKey: piiKeys.encryptionKey,
    });

    const rawPhone = input.submitterPhone?.trim() || null;
    const submitterPhoneEnc = rawPhone
      ? encryptSensitiveValue(rawPhone, piiKeys.encryptionKey)
      : null;
    const submitterPhoneMasked = rawPhone
      ? maskSensitiveValue("phone", rawPhone)
      : null;

    const inserted = await db.execute<{
      id: string;
      task_id: string;
      status: MpCensusSubmissionReceipt["status"];
      created_at: Date | string;
    }>(
      sql`SELECT * FROM app.insert_census_submission(
        ${task.project_id}::uuid,
        ${task.lineage_id}::uuid,
        ${task.task_id}::uuid,
        ${claims.openid}::text,
        ${submitterPhoneEnc}::bytea,
        ${submitterPhoneMasked}::text,
        ${sealed.publicPayload.relationToAnchor}::text,
        ${sealed.publicPayload.relationNote ?? null}::text,
        ${JSON.stringify(sealed.publicPayload)}::jsonb,
        ${sealed.sensitivePayloadEnc}::bytea
      )`,
    );

    const row = inserted.rows[0];
    if (!row) {
      throw new Error("failed_to_insert_census_submission");
    }

    const createdAt = toDateOrNull(row.created_at) ?? new Date();
    return {
      id: row.id,
      taskId: row.task_id,
      status: row.status,
      memberCount: sealed.memberCount,
      submitterPhoneMasked,
      createdAt: createdAt.toISOString(),
    };
  });

  logEvent({
    event: "census.mp.submission_created",
    request_id: requestId,
    result: "ok",
  });

  return receipt;
}
