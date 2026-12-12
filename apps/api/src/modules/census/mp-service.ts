import { randomUUID } from "node:crypto";
import type {
  CensusAnchorRelation,
  CensusHouseholdPayload,
  CensusMemberPayload,
  CensusSubmissionStatus,
  CensusTaskStatus,
  MpCensusAvatarPreviewInput,
  MpCensusAvatarPreviewResult,
  MpCensusAvatarUploadInput,
  MpCensusAvatarUploadResult,
  MpCensusInspectInput,
  MpCensusMyListInput,
  MpCensusMySubmissionDto,
  MpCensusMyUpdateInput,
  MpCensusMyWithdrawInput,
  MpCensusMyWithdrawResult,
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
import { defaultWechatMpGateway } from "../../lib/wechat-mp-gateway";
import { deleteObjects, getObject, putObject } from "../../storage";
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  maskSensitiveValue,
} from "../person/pii";
import { derivePiiKeys } from "../person/pii-keys";
import {
  buildCensusStagingObjectKey,
  decodeAndValidateCensusAvatar,
} from "./avatar-media";
import {
  type CensusHouseholdPublicPayload,
  type CensusMemberPublicPayload,
  type CensusMemberSensitiveFields,
  openCensusSensitivePayload,
  sealCensusHouseholdPayload,
  signMpCensusToken,
  verifyMpCensusToken,
} from "./submission-codec";
import {
  computeMpSubmissionCapabilities,
  evaluateMpSubmissionTransition,
  isSubmissionOwnedByOpenid,
} from "./submission-lifecycle";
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

interface MySubmissionListRow extends Record<string, unknown> {
  id: string;
  task_id: string;
  task_code: string;
  task_title: string;
  task_status: CensusTaskStatus;
  task_expires_at: Date | string | null;
  task_field_config: { collectIdCard?: boolean } | null;
  family_name: string;
  hall_name: string | null;
  lineage_name: string;
  anchor_display_name: string | null;
  relation_to_anchor: CensusAnchorRelation;
  relation_note: string | null;
  submitter_phone_enc: Buffer | null;
  submitter_phone_masked: string | null;
  household_payload: Record<string, unknown>;
  sensitive_payload_enc: Buffer | null;
  status: CensusSubmissionStatus;
  reject_reason: string | null;
  reviewed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MySubmissionLookupRow extends Record<string, unknown> {
  id: string;
  task_id: string;
  task_code: string;
  task_status: CensusTaskStatus;
  task_expires_at: Date | string | null;
  task_passcode_hash: string | null;
  task_field_config: { collectIdCard?: boolean } | null;
  submitter_openid: string;
  status: CensusSubmissionStatus;
  reject_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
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

function rehydrateMemberPayload(
  pub: CensusMemberPublicPayload,
  sens?: CensusMemberSensitiveFields,
): CensusMemberPayload {
  return {
    displayName: pub.displayName,
    sex: pub.sex,
    generationWord: pub.generationWord ?? null,
    courtesyName: pub.courtesyName ?? null,
    artName: pub.artName ?? null,
    isLiving: pub.isLiving ?? true,
    birthDate: pub.birthDate ?? null,
    deathDate: pub.deathDate ?? null,
    education: pub.education ?? null,
    occupation: pub.occupation ?? null,
    currentResidence: sens?.currentResidence ?? null,
    biography: pub.biography ?? null,
    phone: sens?.phone ?? null,
    idCard: sens?.idCard ?? null,
    avatarMediaId: pub.avatarMediaId ?? null,
  };
}

function rehydrateHouseholdPayload(
  rawPublic: Record<string, unknown>,
  sensitivePayloadEnc: Buffer | null,
  encryptionKey: Buffer,
  fallbackRelation: CensusAnchorRelation,
  fallbackNote: string | null,
): { household: CensusHouseholdPayload; memberCount: number } {
  const pub = rawPublic as Partial<CensusHouseholdPublicPayload>;
  const sens = openCensusSensitivePayload(sensitivePayloadEnc, encryptionKey);
  const fallbackMain: CensusMemberPublicPayload = {
    displayName: "未命名",
    sex: "unknown",
    isLiving: true,
    hasPhone: false,
    hasIdCard: false,
    hasCurrentResidence: false,
  };
  const mainPerson = rehydrateMemberPayload(
    pub.mainPerson ?? fallbackMain,
    sens.mainPerson,
  );
  const spouse = pub.spouse
    ? rehydrateMemberPayload(pub.spouse, sens.spouse)
    : null;
  const children = Array.isArray(pub.children)
    ? pub.children.map((child, idx) =>
        rehydrateMemberPayload(child, sens.children?.[String(idx)]),
      )
    : [];

  return {
    household: {
      relationToAnchor: pub.relationToAnchor ?? fallbackRelation,
      relationNote: pub.relationNote ?? fallbackNote,
      mainPerson,
      spouse,
      children,
    },
    memberCount: 1 + (spouse ? 1 : 0) + children.length,
  };
}

function requireValidMpToken(mpToken: string): { openid: string } {
  const claims = verifyMpCensusToken(mpToken);
  if (!claims) {
    throw new AppError(
      "UNAUTHORIZED",
      "微信登录会话已过期，请重新打开小程序后再操作",
      401,
    );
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
  const claims = requireValidMpToken(input.mpToken);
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

export async function listMyMpCensusSubmissions(
  input: MpCensusMyListInput,
): Promise<MpCensusMySubmissionDto[]> {
  const claims = requireValidMpToken(input.mpToken);
  const piiKeys = derivePiiKeys();

  const rows = await withTenantTransaction(
    { userId: "", readOnly: true },
    async (db) => {
      const res = await db.execute<MySubmissionListRow>(
        sql`SELECT * FROM app.list_my_census_submissions(${claims.openid}::text, ${input.code?.trim() || null}::text)`,
      );
      return res.rows;
    },
  );

  const nowMs = Date.now();
  return rows.map((row) => {
    const taskExpiresAt = toDateOrNull(row.task_expires_at);
    const taskAccepting = isCensusTaskAcceptingSubmissions(
      { status: row.task_status, expiresAt: taskExpiresAt },
      nowMs,
    );
    const fieldConfig = normalizeCensusFieldConfig(row.task_field_config);
    const submitterPhone =
      row.submitter_phone_enc && row.submitter_phone_enc.length > 0
        ? decryptSensitiveValue(row.submitter_phone_enc, piiKeys.encryptionKey)
        : null;
    const { household, memberCount } = rehydrateHouseholdPayload(
      row.household_payload,
      row.sensitive_payload_enc,
      piiKeys.encryptionKey,
      row.relation_to_anchor,
      row.relation_note ?? null,
    );
    const caps = computeMpSubmissionCapabilities(row.status);
    const createdAt = toDateOrNull(row.created_at) ?? new Date();
    const updatedAt = toDateOrNull(row.updated_at) ?? createdAt;
    const reviewedAt = toDateOrNull(row.reviewed_at);

    return {
      id: row.id,
      taskId: row.task_id,
      taskCode: row.task_code,
      taskTitle: row.task_title,
      taskAccepting,
      familyName: row.family_name,
      hallName: row.hall_name ?? null,
      lineageName: row.lineage_name,
      anchorPersonName: row.anchor_display_name ?? null,
      status: row.status,
      rejectReason: row.reject_reason ?? null,
      submitterPhone,
      submitterPhoneMasked: row.submitter_phone_masked ?? null,
      memberCount,
      household,
      collectIdCard: fieldConfig.collectIdCard,
      canEdit: caps.canEdit && taskAccepting,
      canWithdraw: caps.canWithdraw,
      isLockedReadOnly: caps.isLockedReadOnly,
      reviewedAt: reviewedAt ? reviewedAt.toISOString() : null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    };
  });
}

export async function updateMyMpCensusSubmission(
  input: MpCensusMyUpdateInput,
  requestId?: string,
): Promise<MpCensusSubmissionReceipt> {
  const claims = requireValidMpToken(input.mpToken);
  const piiKeys = derivePiiKeys();

  const receipt = await withTenantTransaction({ userId: "" }, async (db) => {
    const lookupRes = await db.execute<MySubmissionLookupRow>(
      sql`SELECT * FROM app.get_my_census_submission(${input.submissionId}::uuid, ${claims.openid}::text)`,
    );
    const existing = lookupRes.rows[0];
    if (
      !existing ||
      !isSubmissionOwnedByOpenid(existing.submitter_openid, claims.openid)
    ) {
      throw new AppError("NOT_FOUND", "未找到该申报记录或无权操作", 404);
    }

    const transition = evaluateMpSubmissionTransition(
      existing.status,
      "update",
    );
    if (!transition.allowed) {
      throw new AppError("CONFLICT", transition.message, 409);
    }

    const now = new Date();
    const taskExpiresAt = toDateOrNull(existing.task_expires_at);
    if (
      !isCensusTaskAcceptingSubmissions(
        { status: existing.task_status, expiresAt: taskExpiresAt },
        now.getTime(),
      )
    ) {
      throw new AppError(
        "CONFLICT",
        "该采丁任务当前已暂停、关闭或过期，暂不支持修改提交",
        409,
      );
    }

    if (existing.task_passcode_hash && input.passcode !== undefined) {
      if (!verifyCensusPasscode(input.passcode, existing.task_passcode_hash)) {
        throw new AppError("FORBIDDEN", "填报口令不正确，请向修谱人核实", 403);
      }
    }

    const fieldConfig = normalizeCensusFieldConfig(existing.task_field_config);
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

    const updatedRes = await db.execute<{
      id: string;
      task_id: string;
      status: CensusSubmissionStatus;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      sql`SELECT * FROM app.update_my_census_submission(
        ${input.submissionId}::uuid,
        ${claims.openid}::text,
        ${submitterPhoneEnc}::bytea,
        ${submitterPhoneMasked}::text,
        ${sealed.publicPayload.relationToAnchor}::text,
        ${sealed.publicPayload.relationNote ?? null}::text,
        ${JSON.stringify(sealed.publicPayload)}::jsonb,
        ${sealed.sensitivePayloadEnc}::bytea
      )`,
    );

    const updated = updatedRes.rows[0];
    if (!updated) {
      throw new AppError(
        "CONFLICT",
        "申报状态已变化，请刷新「我的申报」后重试",
        409,
      );
    }

    const createdAt = toDateOrNull(updated.created_at) ?? now;
    return {
      id: updated.id,
      taskId: updated.task_id,
      status: updated.status,
      memberCount: sealed.memberCount,
      submitterPhoneMasked,
      createdAt: createdAt.toISOString(),
    };
  });

  logEvent({
    event: "census.mp.submission_updated",
    request_id: requestId,
    result: "ok",
  });

  return receipt;
}

export async function withdrawMyMpCensusSubmission(
  input: MpCensusMyWithdrawInput,
  requestId?: string,
): Promise<MpCensusMyWithdrawResult> {
  const claims = requireValidMpToken(input.mpToken);

  const result = await withTenantTransaction({ userId: "" }, async (db) => {
    const lookupRes = await db.execute<MySubmissionLookupRow>(
      sql`SELECT * FROM app.get_my_census_submission(${input.submissionId}::uuid, ${claims.openid}::text)`,
    );
    const existing = lookupRes.rows[0];
    if (
      !existing ||
      !isSubmissionOwnedByOpenid(existing.submitter_openid, claims.openid)
    ) {
      throw new AppError("NOT_FOUND", "未找到该申报记录或无权操作", 404);
    }

    const transition = evaluateMpSubmissionTransition(
      existing.status,
      "withdraw",
    );
    if (!transition.allowed) {
      throw new AppError("CONFLICT", transition.message, 409);
    }

    const withdrawnRes = await db.execute<{
      id: string;
      task_id: string;
      status: CensusSubmissionStatus;
      updated_at: Date | string;
    }>(
      sql`SELECT * FROM app.withdraw_my_census_submission(
        ${input.submissionId}::uuid,
        ${claims.openid}::text
      )`,
    );

    const withdrawn = withdrawnRes.rows[0];
    if (!withdrawn) {
      throw new AppError(
        "CONFLICT",
        "申报状态已变化，请刷新「我的申报」后重试",
        409,
      );
    }

    const updatedAt = toDateOrNull(withdrawn.updated_at) ?? new Date();
    return {
      id: withdrawn.id,
      taskId: withdrawn.task_id,
      status: withdrawn.status,
      updatedAt: updatedAt.toISOString(),
    };
  });

  logEvent({
    event: "census.mp.submission_withdrawn",
    request_id: requestId,
    result: "ok",
  });

  return result;
}

export async function uploadMpCensusAvatar(
  input: MpCensusAvatarUploadInput,
  requestId?: string,
): Promise<MpCensusAvatarUploadResult> {
  requireValidMpToken(input.mpToken);

  const decoded = decodeAndValidateCensusAvatar({
    contentType: input.contentType,
    dataBase64: input.dataBase64,
  });

  const task = await withTenantTransaction(
    { userId: "", readOnly: true },
    (db) => resolveTaskByCode(db, input.code),
  );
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
        ? "该采丁任务已暂停收集，暂不支持上传头像"
        : reason === "closed"
          ? "该采丁任务已关闭，暂不支持上传头像"
          : "该采丁任务已过截止日期，暂不支持上传头像";
    throw new AppError("CONFLICT", message, 409);
  }

  if (task.passcode_hash) {
    const provided = input.passcode?.trim() ?? "";
    if (!provided || !verifyCensusPasscode(provided, task.passcode_hash)) {
      throw new AppError("FORBIDDEN", "填报口令不正确，请向修谱人核实", 403);
    }
  }

  const { objectKey } = buildCensusStagingObjectKey(
    task.project_id,
    randomUUID(),
    decoded.ext,
  );
  await putObject(objectKey, decoded.bytes, decoded.mimeType);

  let upserted:
    | {
        id: string;
        object_key: string;
        mime_type: string;
        size_bytes: string | number;
        deduplicated: boolean;
      }
    | undefined;
  try {
    upserted = await withTenantTransaction({ userId: "" }, async (db) => {
      const res = await db.execute<{
        id: string;
        object_key: string;
        mime_type: string;
        size_bytes: string | number;
        deduplicated: boolean;
      }>(
        sql`SELECT * FROM app.upsert_census_staging_media_asset(
          ${task.project_id}::uuid,
          ${objectKey}::text,
          ${decoded.mimeType}::text,
          ${decoded.sizeBytes}::bigint,
          ${decoded.sha256}::text,
          ${"采丁暂存头像"}::text
        )`,
      );
      return res.rows[0];
    });
  } catch (error) {
    await deleteObjects([objectKey]).catch(() => {});
    throw error;
  }

  if (!upserted) {
    await deleteObjects([objectKey]).catch(() => {});
    throw new AppError("NOT_FOUND", "所属家族不存在或已删除", 404);
  }

  if (upserted.deduplicated && upserted.object_key !== objectKey) {
    await deleteObjects([objectKey]).catch(() => {});
  }

  logEvent({
    event: "census.mp.avatar_uploaded",
    request_id: requestId,
    result: "ok",
  });

  return {
    assetId: upserted.id,
    mimeType: upserted.mime_type,
    sizeBytes: Number(upserted.size_bytes),
    deduplicated: Boolean(upserted.deduplicated),
  };
}

export async function previewMpCensusAvatar(
  input: MpCensusAvatarPreviewInput,
): Promise<MpCensusAvatarPreviewResult> {
  requireValidMpToken(input.mpToken);

  const asset = await withTenantTransaction(
    { userId: "", readOnly: true },
    async (db) => {
      const task = await resolveTaskByCode(db, input.code);
      if (!task) {
        throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
      }
      if (task.passcode_hash && input.passcode !== undefined) {
        if (!verifyCensusPasscode(input.passcode, task.passcode_hash)) {
          throw new AppError(
            "FORBIDDEN",
            "填报口令不正确，请向修谱人核实",
            403,
          );
        }
      }
      const res = await db.execute<{
        id: string;
        object_key: string;
        mime_type: string;
        size_bytes: string | number;
      }>(
        sql`SELECT * FROM app.get_census_staging_media_asset(
          ${task.project_id}::uuid,
          ${input.assetId}::uuid
        )`,
      );
      return res.rows[0] ?? null;
    },
  );

  if (!asset) {
    throw new AppError("NOT_FOUND", "暂存头像不存在或已回收", 404);
  }

  const bytes = await getObject(asset.object_key);
  if (!bytes) {
    throw new AppError("NOT_FOUND", "暂存头像文件不存在或已回收", 404);
  }

  const base64 = Buffer.from(bytes).toString("base64");
  return {
    assetId: asset.id,
    mimeType: asset.mime_type,
    dataUrl: `data:${asset.mime_type};base64,${base64}`,
  };
}
