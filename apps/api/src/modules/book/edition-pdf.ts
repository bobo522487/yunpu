import { gunzipSync } from "node:zlib";
import {
  type BookDisplayList,
  validateBookDisplayList,
} from "@yunpu/book-engine";
import type {
  BookPrintJobDto,
  CreateBookPrintJobInput,
  ProjectAction,
} from "@yunpu/shared";
import { type ProjectActionTx, withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { AppError, notFound } from "../../lib/errors";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import type {
  ReplayDisplayListInput,
  ReplayDisplayListResult,
} from "./print/display-list-replay";
import {
  defaultPrintJobQueue,
  type PrintJobQueue,
  PrintJobQueueFullError,
} from "./print/print-job-queue";
import { createProjectMediaImageResolver } from "./print/project-media-resolver";
import { renderPrintReadyBookPdfInWorker } from "./print/render-worker-runner";
import {
  type BookEditionPdfMeta,
  type BookEditionSummaryRecord,
  getBook,
  getBookEdition,
  getBookEditionPdfMeta,
  setBookEditionPdfObjectKey,
  setBookEditionPrintPdfObjectKey,
} from "./queries";

export const MAX_BOOK_PDF_BYTES = 50 * 1024 * 1024;
const MAX_DISPLAY_LIST_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

export type PdfTrack = "digital" | "print";

/**
 * Injectable rendering executor seam for edition PDF jobs.
 * Production uses `renderPrintReadyBookPdfInWorker` (2C1G memory-capped worker_threads);
 * tests inject an in-process replay or stub executor.
 */
export type PdfRenderExecutor = (
  input: ReplayDisplayListInput,
) => Promise<ReplayDisplayListResult>;

export type EditionPdfActionRunner = <T>(
  userId: string,
  projectId: string,
  action: ProjectAction,
  fn: (ctx: ProjectActionTx) => Promise<T>,
  options?: { readOnly?: boolean },
) => Promise<T>;

export interface EditionPdfStore {
  getBook: typeof getBook;
  getBookEdition: typeof getBookEdition;
  getBookEditionPdfMeta: typeof getBookEditionPdfMeta;
  setBookEditionPdfObjectKey: typeof setBookEditionPdfObjectKey;
  setBookEditionPrintPdfObjectKey: typeof setBookEditionPrintPdfObjectKey;
}

const DEFAULT_STORE: EditionPdfStore = {
  getBook,
  getBookEdition,
  getBookEditionPdfMeta,
  setBookEditionPdfObjectKey,
  setBookEditionPrintPdfObjectKey,
};

export interface EditionPdfDeps {
  storage?: Pick<ObjectStorageAdapter, "getObject" | "putObject">;
  queue?: PrintJobQueue;
  renderExecutor?: PdfRenderExecutor;
  runAction?: EditionPdfActionRunner;
  store?: EditionPdfStore;
}

export function buildBookEditionPdfObjectKey(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `projects/${projectId}/books/${bookId}/editions/${editionId}.pdf`;
}

export function buildBookEditionPrintPdfObjectKey(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `projects/${projectId}/books/${bookId}/editions/${editionId}-print.pdf`;
}

function sanitizePdfBaseName(
  bookName: string,
  volumeNo?: string | null,
): string {
  const baseName = volumeNo ? `${bookName}-${volumeNo}` : bookName;
  return baseName.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "谱书";
}

export function buildBookEditionPdfFileName(
  bookName: string,
  volumeNo?: string | null,
): string {
  return `${sanitizePdfBaseName(bookName, volumeNo)}.pdf`;
}

export function buildBookEditionPrintPdfFileName(
  bookName: string,
  volumeNo?: string | null,
): string {
  return `${sanitizePdfBaseName(bookName, volumeNo)}-印刷级.pdf`;
}

export function isValidPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PDF_MAGIC_BYTES.length) return false;
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i += 1) {
    if (bytes[i] !== PDF_MAGIC_BYTES[i]) return false;
  }
  return true;
}

interface PdfTrackPolicy {
  buildObjectKey: (
    projectId: string,
    bookId: string,
    editionId: string,
  ) => string;
  buildFileName: (bookName: string, volumeNo?: string | null) => string;
  getObjectKey: (meta: BookEditionPdfMeta) => string | null;
  setObjectKey: (
    store: EditionPdfStore,
    db: TxDatabase,
    projectId: string,
    bookId: string,
    editionId: string,
    objectKey: string,
  ) => Promise<BookEditionSummaryRecord | null>;
  downloadAction: ProjectAction;
  requirePublishedForViewer: boolean;
  missingAssetMessage: string;
  missingObjectMessage: string;
}

const PDF_TRACK_POLICY: Readonly<Record<PdfTrack, PdfTrackPolicy>> = {
  digital: {
    buildObjectKey: buildBookEditionPdfObjectKey,
    buildFileName: buildBookEditionPdfFileName,
    getObjectKey: (meta) => meta.pdfObjectKey,
    setObjectKey: (store, db, projectId, bookId, editionId, objectKey) =>
      store.setBookEditionPdfObjectKey(
        db,
        projectId,
        bookId,
        editionId,
        objectKey,
      ),
    downloadAction: "read",
    requirePublishedForViewer: true,
    missingAssetMessage: "该谱书版本尚未生成 PDF",
    missingObjectMessage: "谱书 PDF 文件不存在",
  },
  print: {
    buildObjectKey: buildBookEditionPrintPdfObjectKey,
    buildFileName: buildBookEditionPrintPdfFileName,
    getObjectKey: (meta) => meta.printPdfObjectKey,
    setObjectKey: (store, db, projectId, bookId, editionId, objectKey) =>
      store.setBookEditionPrintPdfObjectKey(
        db,
        projectId,
        bookId,
        editionId,
        objectKey,
      ),
    downloadAction: "write",
    requirePublishedForViewer: false,
    missingAssetMessage: "该谱书版本尚未生成印刷级 PDF",
    missingObjectMessage: "印刷级 PDF 文件不存在",
  },
};

function decodeDisplayListFromInput(
  displayListGzipBase64: string | undefined,
): BookDisplayList {
  if (!displayListGzipBase64 || displayListGzipBase64.trim().length === 0) {
    throw new AppError(
      "VALIDATION",
      "缺少矢量绘制指令流（displayListGzipBase64），请刷新页面后重试导出印刷级 PDF",
      400,
    );
  }
  let rawText: string;
  try {
    const compressed = Buffer.from(displayListGzipBase64, "base64");
    const rawBuf =
      compressed.length >= 2 && compressed[0] === 0x1f && compressed[1] === 0x8b
        ? gunzipSync(compressed, {
            maxOutputLength: MAX_DISPLAY_LIST_UNCOMPRESSED_BYTES,
          })
        : compressed;
    if (rawBuf.byteLength > MAX_DISPLAY_LIST_UNCOMPRESSED_BYTES) {
      throw new Error("DisplayList exceeds max size");
    }
    rawText = rawBuf.toString("utf8");
  } catch {
    throw new AppError("VALIDATION", "矢量绘制指令流解压失败，请重新导出", 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError("VALIDATION", "矢量绘制指令流 JSON 格式无效", 400);
  }

  const validated = validateBookDisplayList(parsed);
  if (!validated.ok) {
    throw new AppError(
      "VALIDATION",
      `矢量绘制指令流结构不合法：${validated.reason}`,
      400,
    );
  }

  return validated.value;
}

export async function readBoundedPdfUploadBody(
  request: Request,
): Promise<Uint8Array> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BOOK_PDF_BYTES) {
      throw new AppError("VALIDATION", "谱书 PDF 大小不能超过 50MB");
    }
  }
  const stream = request.body;
  if (!stream) {
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.byteLength > MAX_BOOK_PDF_BYTES) {
      throw new AppError("VALIDATION", "谱书 PDF 大小不能超过 50MB");
    }
    return buf;
  }
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_BOOK_PDF_BYTES) {
        await reader.cancel().catch(() => {});
        throw new AppError("VALIDATION", "谱书 PDF 大小不能超过 50MB");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function uploadBookEditionPdfForProject(
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    body: Uint8Array;
    contentType?: string | null;
    storage?: Pick<ObjectStorageAdapter, "putObject">;
  } & Pick<EditionPdfDeps, "runAction" | "store">,
): Promise<BookEditionSummaryRecord> {
  const { userId, projectId, bookId, editionId, body } = params;
  const runAction = params.runAction ?? withProjectAction;
  const store = params.store ?? DEFAULT_STORE;
  const contentType = (params.contentType ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (
    contentType &&
    contentType !== "application/pdf" &&
    contentType !== "application/octet-stream"
  ) {
    throw new AppError(
      "VALIDATION",
      "仅支持上传 PDF 文件（application/pdf）",
      400,
    );
  }
  if (body.byteLength === 0) {
    throw new AppError("VALIDATION", "PDF 文件内容不能为空", 400);
  }
  if (body.byteLength > MAX_BOOK_PDF_BYTES) {
    throw new AppError("VALIDATION", "谱书 PDF 大小不能超过 50MB");
  }
  if (!isValidPdfBytes(body)) {
    throw new AppError("VALIDATION", "上传内容不是有效的 PDF 文件", 400);
  }

  await runAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const meta = await store.getBookEditionPdfMeta(
        db,
        projectId,
        bookId,
        editionId,
      );
      if (!meta) throw notFound();
    },
    { readOnly: true },
  );

  const objectKey = buildBookEditionPdfObjectKey(projectId, bookId, editionId);
  const storage = params.storage ?? defaultObjectStorage;
  await storage.putObject(objectKey, body, "application/pdf");

  return runAction(userId, projectId, "write", async ({ db }) => {
    const updated = await store.setBookEditionPdfObjectKey(
      db,
      projectId,
      bookId,
      editionId,
      objectKey,
    );
    if (!updated) throw notFound();
    return updated;
  });
}

async function downloadBookEditionPdfByTrack(
  track: PdfTrack,
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    storage?: Pick<ObjectStorageAdapter, "getObject">;
  } & Pick<EditionPdfDeps, "runAction" | "store">,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const { userId, projectId, bookId, editionId } = params;
  const policy = PDF_TRACK_POLICY[track];
  const runAction = params.runAction ?? withProjectAction;
  const store = params.store ?? DEFAULT_STORE;

  const { meta, role } = await runAction(
    userId,
    projectId,
    policy.downloadAction,
    async ({ db, role: actorRole }) => {
      const found = await store.getBookEditionPdfMeta(
        db,
        projectId,
        bookId,
        editionId,
      );
      if (!found) throw notFound();
      return { meta: found, role: actorRole };
    },
    { readOnly: true },
  );

  // 电子版未发布时仅拦截只读 viewer；具备写权限的编修角色允许下载刚导出的电子版。
  if (
    policy.requirePublishedForViewer &&
    !meta.publishedAt &&
    role === "viewer"
  ) {
    throw new AppError("NOT_FOUND", "该谱书版本尚未发布", 404);
  }

  const objectKey = (policy.getObjectKey(meta) ?? "").trim();
  if (!objectKey) {
    throw new AppError("NOT_FOUND", policy.missingAssetMessage, 404);
  }
  const storage = params.storage ?? defaultObjectStorage;
  const bytes = await storage.getObject(objectKey);
  if (!bytes) {
    throw new AppError("NOT_FOUND", policy.missingObjectMessage, 404);
  }
  return {
    bytes,
    fileName: policy.buildFileName(meta.bookName, meta.volumeNo),
  };
}

export function downloadBookEditionPdfForProject(
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    storage?: Pick<ObjectStorageAdapter, "getObject">;
  } & Pick<EditionPdfDeps, "runAction" | "store">,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  return downloadBookEditionPdfByTrack("digital", params);
}

export function downloadBookEditionPrintPdfForProject(
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    storage?: Pick<ObjectStorageAdapter, "getObject">;
  } & Pick<EditionPdfDeps, "runAction" | "store">,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  return downloadBookEditionPdfByTrack("print", params);
}

export async function createBookPrintJobForProject(
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    input: CreateBookPrintJobInput;
  } & EditionPdfDeps,
): Promise<BookPrintJobDto> {
  const { userId, projectId, bookId, editionId, input } = params;
  const profile: PdfTrack = input.profile ?? "print";
  const policy = PDF_TRACK_POLICY[profile];
  const includeCropMarks =
    profile === "digital" ? false : Boolean(input.includeCropMarks);
  const storage = params.storage ?? defaultObjectStorage;
  const queue = params.queue ?? defaultPrintJobQueue;
  const renderExecutor =
    params.renderExecutor ?? renderPrintReadyBookPdfInWorker;
  const runAction = params.runAction ?? withProjectAction;
  const store = params.store ?? DEFAULT_STORE;

  const displayList = decodeDisplayListFromInput(input.displayListGzipBase64);

  const { bookRec } = await runAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const foundBook = await store.getBook(db, projectId, bookId);
      if (!foundBook) throw notFound();
      const foundEdition = await store.getBookEdition(
        db,
        projectId,
        bookId,
        editionId,
      );
      if (!foundEdition) throw notFound();
      return { bookRec: foundBook };
    },
    { readOnly: true },
  );

  const objectKey = policy.buildObjectKey(projectId, bookId, editionId);

  try {
    return queue.enqueue({
      projectId,
      bookId,
      editionId,
      profile,
      includeCropMarks,
      execute: async () => {
        const rendered = await renderExecutor({
          bookName: bookRec.bookName,
          editor: bookRec.editor,
          displayList,
          profile,
          includeCropMarks,
          resolveImageBytes: createProjectMediaImageResolver(
            projectId,
            storage,
          ),
        });

        await storage.putObject(
          objectKey,
          new Uint8Array(rendered.pdfBuffer),
          "application/pdf",
        );

        await runAction(userId, projectId, "write", async ({ db }) => {
          const updated = await policy.setObjectKey(
            store,
            db,
            projectId,
            bookId,
            editionId,
            objectKey,
          );
          if (!updated) throw notFound();
        });

        return {
          pageCount: rendered.pageCount,
          fallbackGlyphs: rendered.fallbackGlyphs,
          missingImages: rendered.missingImages,
        };
      },
    });
  } catch (err) {
    if (err instanceof PrintJobQueueFullError) {
      throw new AppError("CONFLICT", err.message, 429);
    }
    throw err;
  }
}

export async function getBookPrintJobForProject(
  params: {
    userId: string;
    projectId: string;
    bookId: string;
    editionId: string;
    jobId: string;
    queue?: PrintJobQueue;
  } & Pick<EditionPdfDeps, "runAction">,
): Promise<BookPrintJobDto> {
  const { userId, projectId, bookId, editionId, jobId } = params;
  const runAction = params.runAction ?? withProjectAction;
  await runAction(userId, projectId, "write", async () => undefined, {
    readOnly: true,
  });
  const queue = params.queue ?? defaultPrintJobQueue;
  const job = queue.getJob({ projectId, bookId, editionId, jobId });
  if (!job) throw notFound();
  return job;
}
