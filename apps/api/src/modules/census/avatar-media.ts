import { createHash } from "node:crypto";
import { AppError } from "../../lib/errors";

export type CensusAvatarSubmissionStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "withdrawn";

import {
  assertValidImageMagicBytes,
  resolveDeclaredImageType,
  type SupportedImageExt,
} from "../media/core";
import { toProjectMediaObjectKey } from "../project/media-gc";

/**
 * 小程序经云函数中继上传采丁暂存头像的单图上限（2 MiB）。
 * 兼顾微信小程序云函数请求体上限与清晰人像画质。
 */
export const MAX_CENSUS_AVATAR_BYTES = 2 * 1024 * 1024;

/**
 * 待审核采丁暂存头像的默认最长保留期（30 天）。
 * 超过保留期仍未入谱、或已驳回/已撤回的采丁暂存图片将不再受 GC 保护，
 * 并在超过 media-gc 宽限期后作为孤儿对象回收。
 */
export const DEFAULT_CENSUS_STAGING_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const CENSUS_STAGING_FILE_PREFIX = "census-";

const DATA_URL_PREFIX_RE = /^data:([^;,]+);base64,/i;
const BASE64_BODY_RE = /^[A-Za-z0-9+/]*={0,2}$/;

export interface DecodedCensusAvatar {
  bytes: Uint8Array;
  ext: SupportedImageExt;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

/**
 * 解码并校验小程序上传的 Base64 头像图片：
 * 1. 白名单校验 MIME 类型（PNG/JPEG/WEBP/GIF）
 * 2. 校验 Base64 编码与字节大小上限（默认 2 MiB）
 * 3. 魔数头校验，防止伪造扩展名或脚本注入
 * 4. 计算 SHA-256 用于项目内去重
 */
export function decodeAndValidateCensusAvatar(input: {
  contentType: string;
  dataBase64: string;
  maxBytes?: number;
}): DecodedCensusAvatar {
  const maxBytes = input.maxBytes ?? MAX_CENSUS_AVATAR_BYTES;
  const rawBase64Input = input.dataBase64.trim();
  const dataUrlMatch = DATA_URL_PREFIX_RE.exec(rawBase64Input);
  const declaredContentType =
    input.contentType.trim() || dataUrlMatch?.[1]?.trim() || "";

  const { contentType: mimeType, ext } =
    resolveDeclaredImageType(declaredContentType);

  const stripped = dataUrlMatch
    ? rawBase64Input.slice(dataUrlMatch[0].length)
    : rawBase64Input;
  const compact = stripped.replace(/\s+/g, "");

  if (
    compact.length === 0 ||
    compact.length % 4 !== 0 ||
    !BASE64_BODY_RE.test(compact)
  ) {
    throw new AppError("VALIDATION", "头像图片编码无效，请重新选择图片", 400);
  }

  // 快速估算解码后大小，避免超大 Base64 分配过多内存
  const estimatedBytes = Math.floor((compact.length * 3) / 4);
  if (estimatedBytes > maxBytes + 3) {
    throw new AppError(
      "VALIDATION",
      `头像图片不能超过 ${Math.round(maxBytes / (1024 * 1024))} MB`,
      413,
    );
  }

  const buffer = Buffer.from(compact, "base64");
  if (buffer.byteLength === 0) {
    throw new AppError("VALIDATION", "头像图片内容为空", 400);
  }
  if (buffer.byteLength > maxBytes) {
    throw new AppError(
      "VALIDATION",
      `头像图片不能超过 ${Math.round(maxBytes / (1024 * 1024))} MB`,
      413,
    );
  }

  const bytes = new Uint8Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  assertValidImageMagicBytes(bytes, ext);

  return {
    bytes,
    ext,
    mimeType,
    sizeBytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function buildCensusStagingObjectKey(
  projectId: string,
  fileId: string,
  ext: SupportedImageExt,
): { fileName: string; objectKey: string } {
  const fileName = `${CENSUS_STAGING_FILE_PREFIX}${fileId}.${ext}`;
  return {
    fileName,
    objectKey: `projects/${projectId}/${fileName}`,
  };
}

export function extractMediaFileNameFromObjectKey(
  projectId: string,
  objectKey: string,
): string | null {
  const prefix = `projects/${projectId}/`;
  if (!objectKey.startsWith(prefix)) return null;
  const fileName = objectKey.slice(prefix.length).trim();
  if (!fileName || fileName.includes("/")) return null;
  return fileName;
}

/**
 * 从采丁申报的 household_payload 中提取所有成员引用的 avatarMediaId。
 */
export function extractHouseholdAvatarMediaIds(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as {
    mainPerson?: { avatarMediaId?: unknown } | null;
    spouse?: { avatarMediaId?: unknown } | null;
    children?: Array<{ avatarMediaId?: unknown } | null> | null;
  };
  const ids: string[] = [];
  const pushIfString = (val: unknown) => {
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.length > 0) ids.push(trimmed);
    }
  };
  pushIfString(obj.mainPerson?.avatarMediaId);
  pushIfString(obj.spouse?.avatarMediaId);
  if (Array.isArray(obj.children)) {
    for (const child of obj.children) {
      pushIfString(child?.avatarMediaId);
    }
  }
  return ids;
}

export interface CensusSubmissionMediaGcRecord {
  projectId: string;
  status: CensusAvatarSubmissionStatus;
  updatedAt: Date | string;
  householdPayload: unknown;
}

/**
 * 判断一条采丁申报是否仍应保护其暂存头像免被 GC 回收：
 * - 仅 `pending` 状态且在保留窗口内（默认 30 天）的申报需要保护；
 * - `approved` 状态的头像已通过 `media_link` 正式挂载到谱系人物，不再依赖暂存保护；
 * - `rejected` / `withdrawn` / 超期未审的 `pending` 申报均返回 false，纳入回收范围。
 */
export function isCensusSubmissionRetainingStagingMedia(
  record: Pick<CensusSubmissionMediaGcRecord, "status" | "updatedAt">,
  options?: { nowMs?: number; retentionMs?: number },
): boolean {
  if (record.status !== "pending") return false;
  const nowMs = options?.nowMs ?? Date.now();
  const retentionMs =
    options?.retentionMs ?? DEFAULT_CENSUS_STAGING_RETENTION_MS;
  const updatedMs =
    record.updatedAt instanceof Date
      ? record.updatedAt.getTime()
      : new Date(record.updatedAt).getTime();
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs <= retentionMs;
}

/**
 * 汇总当前所有受保护的采丁暂存头像 S3 对象键集合，供 media-gc 对账保留。
 */
export function collectActiveCensusStagingMediaKeys(
  submissions: ReadonlyArray<CensusSubmissionMediaGcRecord>,
  assets: ReadonlyArray<{ id: string; projectId: string; objectKey: string }>,
  options?: { nowMs?: number; retentionMs?: number },
): Set<string> {
  const assetKeyMap = new Map<string, string>();
  for (const asset of assets) {
    const normalized = toProjectMediaObjectKey(
      asset.projectId,
      asset.objectKey,
    );
    if (normalized) {
      assetKeyMap.set(`${asset.projectId}:${asset.id}`, normalized);
    }
  }

  const protectedKeys = new Set<string>();
  for (const sub of submissions) {
    if (!isCensusSubmissionRetainingStagingMedia(sub, options)) {
      continue;
    }
    const avatarIds = extractHouseholdAvatarMediaIds(sub.householdPayload);
    for (const assetId of avatarIds) {
      const key = assetKeyMap.get(`${sub.projectId}:${assetId}`);
      if (key) protectedKeys.add(key);
    }
  }
  return protectedKeys;
}
