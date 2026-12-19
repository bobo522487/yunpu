import { randomUUID } from "node:crypto";
import type {
  MpCensusAvatarPreviewInput,
  MpCensusAvatarPreviewResult,
  MpCensusAvatarUploadInput,
  MpCensusAvatarUploadResult,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import { withAnonymousDefinerTx } from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import {
  buildCensusStagingObjectKey,
  decodeAndValidateCensusAvatar,
} from "./avatar-media";
import {
  deriveUnavailableReason,
  requireValidMpToken,
  resolveTaskByCode,
  toDateOrNull,
} from "./mp-session";
import {
  isCensusTaskAcceptingSubmissions,
  verifyCensusPasscode,
} from "./task-policy";

export type StagedCensusAvatarRecord = {
  id: string;
  object_key: string;
  mime_type: string;
  size_bytes: string | number;
  deduplicated: boolean;
};

/**
 * Upload a staging avatar object to storage, persist its DB record, and roll
 * back (delete) the newly written object on error, missing project, or SHA-256
 * deduplication onto an existing object key.
 */
export async function stageCensusAvatarObject(params: {
  objectKey: string;
  bytes: Uint8Array;
  mimeType: string;
  storage: Pick<ObjectStorageAdapter, "putObject" | "deleteObjects">;
  persistRecord: () => Promise<StagedCensusAvatarRecord | undefined>;
}): Promise<StagedCensusAvatarRecord> {
  await params.storage.putObject(
    params.objectKey,
    params.bytes,
    params.mimeType,
  );

  let upserted: StagedCensusAvatarRecord | undefined;
  try {
    upserted = await params.persistRecord();
  } catch (error) {
    await params.storage.deleteObjects([params.objectKey]).catch(() => {});
    throw error;
  }

  if (!upserted) {
    await params.storage.deleteObjects([params.objectKey]).catch(() => {});
    throw new AppError("NOT_FOUND", "所属家族不存在或已删除", 404);
  }

  if (upserted.deduplicated && upserted.object_key !== params.objectKey) {
    await params.storage.deleteObjects([params.objectKey]).catch(() => {});
  }

  return upserted;
}

export async function uploadMpCensusAvatar(
  input: MpCensusAvatarUploadInput,
  requestId?: string,
  storage: Pick<
    ObjectStorageAdapter,
    "putObject" | "deleteObjects"
  > = defaultObjectStorage,
): Promise<MpCensusAvatarUploadResult> {
  requireValidMpToken(input.mpToken);

  const decoded = decodeAndValidateCensusAvatar({
    contentType: input.contentType,
    dataBase64: input.dataBase64,
  });

  const task = await withAnonymousDefinerTx({ readOnly: true }, (db) =>
    resolveTaskByCode(db, input.code),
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
  const upserted = await stageCensusAvatarObject({
    objectKey,
    bytes: decoded.bytes,
    mimeType: decoded.mimeType,
    storage,
    persistRecord: () =>
      withAnonymousDefinerTx({}, async (db) => {
        const res = await db.execute<StagedCensusAvatarRecord>(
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
      }),
  });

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
  storage: Pick<ObjectStorageAdapter, "getObject"> = defaultObjectStorage,
): Promise<MpCensusAvatarPreviewResult> {
  requireValidMpToken(input.mpToken);

  const asset = await withAnonymousDefinerTx({ readOnly: true }, async (db) => {
    const task = await resolveTaskByCode(db, input.code);
    if (!task) {
      throw new AppError("NOT_FOUND", "采丁任务不存在或已失效", 404);
    }
    if (task.passcode_hash && input.passcode !== undefined) {
      if (!verifyCensusPasscode(input.passcode, task.passcode_hash)) {
        throw new AppError("FORBIDDEN", "填报口令不正确，请向修谱人核实", 403);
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
  });

  if (!asset) {
    throw new AppError("NOT_FOUND", "暂存头像不存在或已回收", 404);
  }

  const bytes = await storage.getObject(asset.object_key);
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
