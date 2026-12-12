import type {
  CensusTaskStatus,
  MpCensusInspectInput,
  MpCensusSessionDto,
  MpCensusSessionInput,
  MpCensusSubmissionReceipt,
  MpCensusSubmitInput,
  MpCensusTaskPublicSummary,
} from "@yunpu/shared";
import type { PoolClient } from "pg";
import { businessPool } from "../../db/with-tenant-transaction";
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

interface ResolvedCensusTaskRow {
  task_id: string;
  project_id: string;
  lineage_id: string;
  anchor_person_id: string | null;
  code: string;
  title: string;
  status: CensusTaskStatus;
  expires_at: Date | null;
  passcode_hash: string | null;
  field_config: { collectIdCard?: boolean } | null;
  family_name: string;
  hall_name: string | null;
  lineage_name: string;
  anchor_display_name: string | null;
  anchor_generation_word: string | null;
}

async function withPublicGenealogyTx<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await businessPool.connect();
  try {
    await client.query("BEGIN; SET LOCAL ROLE genealogy_app");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw error;
  } finally {
    client.release();
  }
}

async function resolveTaskByCode(
  client: PoolClient,
  code: string,
): Promise<ResolvedCensusTaskRow | null> {
  const res = await client.query<ResolvedCensusTaskRow>(
    "SELECT * FROM app.resolve_census_task_by_code($1)",
    [code.trim()],
  );
  return res.rows[0] ?? null;
}

function deriveUnavailableReason(
  task: Pick<ResolvedCensusTaskRow, "status" | "expires_at">,
  now: Date = new Date(),
): "paused" | "closed" | "expired" | null {
  if (task.status === "closed") return "closed";
  if (task.status === "paused") return "paused";
  if (task.expires_at && task.expires_at.getTime() <= now.getTime()) {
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
  const task = await withPublicGenealogyTx((client) =>
    resolveTaskByCode(client, input.code),
  );

  if (!task) {
    throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
  }

  const now = new Date();
  const unavailableReason = deriveUnavailableReason(task, now);
  const accepting = isCensusTaskAcceptingSubmissions(
    { status: task.status, expiresAt: task.expires_at },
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
    expiresAt: task.expires_at ? task.expires_at.toISOString() : null,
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

  const receipt = await withPublicGenealogyTx(async (client) => {
    const task = await resolveTaskByCode(client, input.code);
    if (!task) {
      throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
    }

    const now = new Date();
    if (
      !isCensusTaskAcceptingSubmissions(
        { status: task.status, expiresAt: task.expires_at },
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

    const inserted = await client.query<{
      id: string;
      task_id: string;
      status: MpCensusSubmissionReceipt["status"];
      created_at: Date;
    }>(
      `SELECT * FROM app.insert_census_submission(
        $1::uuid,
        $2::uuid,
        $3::uuid,
        $4::text,
        $5::bytea,
        $6::text,
        $7::text,
        $8::text,
        $9::jsonb,
        $10::bytea
      )`,
      [
        task.project_id,
        task.lineage_id,
        task.task_id,
        claims.openid,
        submitterPhoneEnc,
        submitterPhoneMasked,
        sealed.publicPayload.relationToAnchor,
        sealed.publicPayload.relationNote ?? null,
        JSON.stringify(sealed.publicPayload),
        sealed.sensitivePayloadEnc,
      ],
    );

    const row = inserted.rows[0];
    if (!row) {
      throw new Error("failed_to_insert_census_submission");
    }

    return {
      id: row.id,
      taskId: row.task_id,
      status: row.status,
      memberCount: sealed.memberCount,
      submitterPhoneMasked,
      createdAt: row.created_at.toISOString(),
    };
  });

  logEvent({
    event: "census.mp.submission_created",
    request_id: requestId,
    result: "ok",
  });

  return receipt;
}
