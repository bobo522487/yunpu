import { createHash } from "node:crypto";
import type { MediaImageMimeType } from "@yunpu/shared";
import { notFound, validationError } from "../../lib/errors";
import type { ObjectStorageAdapter } from "../../storage";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

/** ADR-0019: strictly isolate `projects/` (for media-gc) from `article-assets/`. */
export type MediaNamespace = "projects" | "article-assets";

export const SUPPORTED_IMAGE_MIME_TO_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;

export type SupportedImageExt =
  (typeof SUPPORTED_IMAGE_MIME_TO_EXT)[keyof typeof SUPPORTED_IMAGE_MIME_TO_EXT];

const EXT_TO_IMAGE_CONTENT_TYPE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const GIF87A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const;
const GIF89A_MAGIC = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const;

function matchesBytesAt(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[],
): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

/**
 * Inspect leading magic bytes to identify real PNG/JPEG/WEBP/GIF payloads.
 * Returns null for unrecognized or truncated payloads.
 */
export function detectImageExtension(
  bytes: Uint8Array,
): SupportedImageExt | null {
  if (matchesBytesAt(bytes, 0, PNG_MAGIC)) {
    return "png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    matchesBytesAt(bytes, 0, GIF87A_MAGIC) ||
    matchesBytesAt(bytes, 0, GIF89A_MAGIC)
  ) {
    return "gif";
  }
  if (
    bytes.length >= 12 &&
    matchesBytesAt(bytes, 0, RIFF_MAGIC) &&
    matchesBytesAt(bytes, 8, WEBP_MAGIC)
  ) {
    return "webp";
  }
  return null;
}

export function resolveDeclaredImageType(rawContentType: string | undefined): {
  ext: SupportedImageExt;
  contentType: string;
} {
  const mime = (rawContentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const ext =
    SUPPORTED_IMAGE_MIME_TO_EXT[
      mime as keyof typeof SUPPORTED_IMAGE_MIME_TO_EXT
    ];
  if (!ext) {
    throw validationError({
      contentType: "仅支持 PNG、JPEG、WEBP 或 GIF 图片",
    });
  }
  return { ext, contentType: mime };
}

export function assertValidImageMagicBytes(
  body: Uint8Array,
  expectedExt: SupportedImageExt,
): SupportedImageExt {
  const detected = detectImageExtension(body);
  if (!detected) {
    throw validationError({
      body: "文件内容不是有效的 PNG、JPEG、WEBP 或 GIF 图片",
    });
  }
  if (detected !== expectedExt) {
    throw validationError({
      body: "图片文件头签名与 Content-Type 不匹配",
    });
  }
  return detected;
}

export function buildMediaResponseHeaders(
  fileName: string,
): Record<string, string> {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const contentType =
    EXT_TO_IMAGE_CONTENT_TYPE[ext] ?? "application/octet-stream";
  return {
    "content-type": contentType,
    "cache-control": "private, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "content-disposition": `inline; filename="${fileName}"`,
  };
}

export type BoundedBodyReadResult =
  | { ok: true; body: Uint8Array }
  | { ok: false; reason: "exceeded" | "missing_body" };

/**
 * Stream-read a request body with a strict byte ceiling.
 * Rejects oversized declared `content-length` immediately and cancels the
 * stream reader as soon as actual received bytes exceed `maxBytes`.
 */
export async function readBoundedBody(
  request: Request,
  maxBytes: number,
): Promise<BoundedBodyReadResult> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, reason: "exceeded" };
  }

  const stream = request.body;
  if (!stream) {
    return { ok: false, reason: "missing_body" };
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let exceeded = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        exceeded = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (exceeded) {
    return { ok: false, reason: "exceeded" };
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, body };
}

export async function readBoundedImageBody(
  request: Request,
  maxBytes = MAX_MEDIA_BYTES,
): Promise<{ body: Uint8Array } | { exceeded: true }> {
  const read = await readBoundedBody(request, maxBytes);
  if (!read.ok) {
    if (read.reason === "exceeded") return { exceeded: true };
    throw validationError({ body: "图片内容不能为空" });
  }
  if (read.body.byteLength === 0) {
    throw validationError({ body: "图片内容不能为空" });
  }
  return { body: read.body };
}

export function buildMediaObjectKey(
  namespace: MediaNamespace,
  projectId: string,
  fileName: string,
): string {
  return `${namespace}/${projectId}/${fileName}`;
}

export function buildMediaPublicUrl(
  namespace: MediaNamespace,
  projectId: string,
  fileName: string,
): string {
  const routeSegment = namespace === "projects" ? "media" : "article-assets";
  return `/api/v1/projects/${projectId}/${routeSegment}/${fileName}`;
}

export type MediaUploadResult =
  | {
      ok: true;
      key: string;
      url: string;
      objectKey: string;
      mimeType: MediaImageMimeType;
      sizeBytes: number;
      sha256: string;
    }
  | { ok: false; exceeded: true };

export async function uploadMediaWithAdapter(params: {
  namespace: MediaNamespace;
  projectId: string;
  request: Request;
  storage: Pick<ObjectStorageAdapter, "putObject">;
  maxBytes?: number;
  generateId?: () => string;
}): Promise<MediaUploadResult> {
  const { ext, contentType } = resolveDeclaredImageType(
    params.request.headers.get("content-type") ?? undefined,
  );
  const read = await readBoundedImageBody(params.request, params.maxBytes);
  if ("exceeded" in read) {
    return { ok: false, exceeded: true };
  }
  assertValidImageMagicBytes(read.body, ext);

  const fileName = `${(params.generateId ?? (() => crypto.randomUUID()))()}.${ext}`;
  const objectKey = buildMediaObjectKey(
    params.namespace,
    params.projectId,
    fileName,
  );
  await params.storage.putObject(objectKey, read.body, contentType);
  const sha256 = createHash("sha256").update(read.body).digest("hex");

  return {
    ok: true,
    key: fileName,
    url: buildMediaPublicUrl(params.namespace, params.projectId, fileName),
    objectKey,
    mimeType: contentType as MediaImageMimeType,
    sizeBytes: read.body.byteLength,
    sha256,
  };
}

export async function downloadMediaWithAdapter(params: {
  namespace: MediaNamespace;
  projectId: string;
  fileName: string;
  storage: Pick<ObjectStorageAdapter, "getObject">;
}): Promise<Response> {
  const objectKey = buildMediaObjectKey(
    params.namespace,
    params.projectId,
    params.fileName,
  );
  const bytes = await params.storage.getObject(objectKey);
  if (!bytes) throw notFound();

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: buildMediaResponseHeaders(params.fileName),
  });
}
