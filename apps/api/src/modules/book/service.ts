import { gunzipSync } from "node:zlib";
import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
} from "@yunpu/book-engine";
import {
  type BookPrintJobDto,
  type CreateBookEditionInput,
  type CreateBookInput,
  type CreateBookPrintJobInput,
  MAX_EDITIONS_PER_BOOK,
  type UpdateBookEditionInput,
  type UpdateBookInput,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { AppError, notFound } from "../../lib/errors";
import {
  defaultWechatMpGateway,
  type MiniProgramSceneQrResult,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import {
  type FolderRecord,
  folderExistsInTx,
  listFoldersInTx,
} from "../folder/service";
import { recordBookPublishedActivity } from "../project/family-reminders";
import {
  buildBookEditionPdfFileName,
  buildBookEditionPdfObjectKey,
  buildBookEditionPrintPdfFileName,
  buildBookEditionPrintPdfObjectKey,
  isValidPdfBytes,
  MAX_BOOK_PDF_BYTES,
} from "./pdf-asset";
import {
  defaultPrintJobQueue,
  type PrintJobQueue,
  PrintJobQueueFullError,
  renderPrintReadyBookPdfInWorker,
} from "./print";

import {
  type BookEditionRecord,
  type BookEditionSummaryRecord,
  type BookRecord,
  casUpdateBook,
  countBookEditions,
  deleteBook,
  deleteBookEdition,
  getBook,
  getBookEdition,
  getBookEditionPdfMeta,
  insertBook,
  insertBookEdition,
  listBookEditions,
  listBookEditionsWithPages,
  listBooks,
  lockBookForUpdate,
  setBookEditionPdfObjectKey,
  setBookEditionPrintPdfObjectKey,
  updateBookEdition,
  updateBookSeq,
} from "./queries";

export type { BookEditionRecord, BookEditionSummaryRecord, BookRecord };

function bookVersionConflict(current: BookRecord): AppError {
  return new AppError(
    "VERSION_CONFLICT",
    "谱书已被他人修改，请刷新后重试",
    409,
    {
      book: current,
    },
  );
}

export interface BookVisibilityOptions {
  publishedOnly?: boolean;
}

/**
 * 谱书列表可见性（ADR-0099 / ADR-0116）：
 * - 所有者/编辑者默认可见全部草稿与版本；显式 `publishedOnly` 时仅返回含已发布版本的谱书；
 * - 查看者（viewer）由 PostgreSQL RLS `tenant_select` 在数据库层强制仅可见含已发布版本的谱书。
 */
export async function listBooksForProject(
  userId: string,
  projectId: string,
  options?: BookVisibilityOptions,
): Promise<{ books: BookRecord[]; folders: FolderRecord[] }> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const publishedOnly = Boolean(options?.publishedOnly);
    const books = await listBooks(db, projectId, { publishedOnly });
    const folders = await listFoldersInTx(db, projectId, "book");
    return { books, folders };
  });
}

export async function getBookForProject(
  userId: string,
  projectId: string,
  bookId: string,
): Promise<BookRecord> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const found = await getBook(db, projectId, bookId);
    if (!found) throw notFound();
    return found;
  });
}

export async function getBookQrCodeForProject(
  userId: string,
  projectId: string,
  bookId: string,
  requestId?: string,
  gateway: Pick<WechatMpGateway, "generateSceneQr"> = defaultWechatMpGateway,
): Promise<MiniProgramSceneQrResult> {
  await withProjectAction(userId, projectId, "read", async ({ db }) => {
    const found = await getBook(db, projectId, bookId);
    if (!found) throw notFound();
  });
  const scene = bookId.replace(/-/g, "").slice(0, 32);
  return gateway.generateSceneQr({
    scene,
    page: "pages/book/reader",
    fallbackPath: `/projects/${projectId}/books?bookId=${encodeURIComponent(bookId)}`,
    requestId,
  });
}

/** Caller-owned tx: insert a Book inside the caller transaction. */
export async function createBookInTx(
  db: TxDatabase,
  projectId: string,
  input: CreateBookInput,
): Promise<BookRecord> {
  return insertBook(db, projectId, input);
}

export async function createBookForProject(
  userId: string,
  projectId: string,
  input: CreateBookInput,
): Promise<BookRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    if (input.folderId) {
      const exists = await folderExistsInTx(
        db,
        projectId,
        input.folderId,
        "book",
      );
      if (!exists) throw notFound();
    }
    return insertBook(db, projectId, input);
  });
}

export async function updateBookForProject(
  userId: string,
  projectId: string,
  bookId: string,
  input: UpdateBookInput,
): Promise<BookRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const { version, ...values } = input;
    if (values.folderId) {
      const exists = await folderExistsInTx(
        db,
        projectId,
        values.folderId,
        "book",
      );
      if (!exists) throw notFound();
    }

    const updated = await casUpdateBook(db, projectId, bookId, version, values);
    if (updated) return updated;

    const existing = await getBook(db, projectId, bookId);
    if (existing) throw bookVersionConflict(existing);
    throw notFound();
  });
}

export async function duplicateBookForProject(
  userId: string,
  projectId: string,
  bookId: string,
): Promise<BookRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const source = await getBook(db, projectId, bookId);
    if (!source) throw notFound();

    const copy = await insertBook(db, projectId, {
      folderId: source.folderId,
      seq: source.seq + 1,
      bookName: `${source.bookName} (副本)`,
      headerName: source.headerName,
      hallName: source.hallName,
      volumeNo: source.volumeNo,
      editor: source.editor,
      compilationDate: source.compilationDate,
      sections: source.sections,
      publishingMeta: source.publishingMeta,
      startPageNo: source.startPageNo,
    });

    const sourceEditions = await listBookEditionsWithPages(
      db,
      projectId,
      bookId,
      MAX_EDITIONS_PER_BOOK,
    );
    for (const edition of [...sourceEditions].reverse()) {
      await insertBookEdition(db, projectId, copy.id, {
        pageCount: edition.pageCount,
        memberCount: edition.memberCount,
        wordCount: edition.wordCount,
        printStatus: edition.printStatus,
        // 复制谱书不继承移动端发布状态，新谱书需显式发布后才会出现在小程序。
        publishedAt: null,
        layoutSnapshot: edition.layoutSnapshot,
        pages: edition.pages,
      });
    }

    return copy;
  });
}

export async function reorderBooksForProject(
  userId: string,
  projectId: string,
  bookIds: string[],
): Promise<BookRecord[]> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    for (let idx = 0; idx < bookIds.length; idx += 1) {
      await updateBookSeq(db, projectId, bookIds[idx], idx);
    }
    return listBooks(db, projectId);
  });
}

export async function deleteBookForProject(
  userId: string,
  projectId: string,
  bookId: string,
  storage: Pick<ObjectStorageAdapter, "deleteObjects"> = defaultObjectStorage,
): Promise<void> {
  const pdfObjectKeys = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const result = await deleteBook(db, projectId, bookId);
      if (!result.deleted) throw notFound();
      return result.pdfObjectKeys;
    },
  );
  if (pdfObjectKeys.length > 0) {
    await storage.deleteObjects(pdfObjectKeys).catch((err) => {
      console.warn(
        "[book] failed to delete edition PDF objects on book delete",
        {
          projectId,
          bookId,
          keys: pdfObjectKeys,
          error: err instanceof Error ? err.message : String(err),
        },
      );
    });
  }
}

/** 谱书版本列表摘要（ADR-0099 / ADR-0116 / ADR-0118）：不含 pages，viewer 仅可见已发布版本。 */
export async function listBookEditionsForProject(
  userId: string,
  projectId: string,
  bookId: string,
  options?: BookVisibilityOptions,
): Promise<BookEditionSummaryRecord[]> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const found = await getBook(db, projectId, bookId);
    if (!found) throw notFound();
    const publishedOnly = Boolean(options?.publishedOnly);
    return listBookEditions(db, projectId, bookId, { publishedOnly });
  });
}

/** 单个谱书版本完整详情（ADR-0118）：含完整逐页载荷，viewer 越权读未发布版本由 RLS 拦截为 404。 */
export async function getBookEditionForProject(
  userId: string,
  projectId: string,
  bookId: string,
  editionId: string,
): Promise<BookEditionRecord> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const edition = await getBookEdition(db, projectId, bookId, editionId);
    if (!edition) throw notFound();
    return edition;
  });
}

export async function createBookEditionForProject(
  userId: string,
  projectId: string,
  bookId: string,
  input: CreateBookEditionInput,
): Promise<BookEditionSummaryRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const locked = await lockBookForUpdate(db, projectId, bookId);
    if (!locked) throw notFound();

    const existingCount = await countBookEditions(db, projectId, bookId);
    if (existingCount >= MAX_EDITIONS_PER_BOOK) {
      throw new AppError(
        "BOOK_EDITION_LIMIT_REACHED",
        `谱书版本已达上限（${MAX_EDITIONS_PER_BOOK} 份），请先删除旧谱书版本后再生成`,
        409,
      );
    }

    const edition = await insertBookEdition(db, projectId, bookId, {
      pageCount: input.pageCount,
      memberCount: input.memberCount,
      wordCount: input.wordCount,
      layoutSnapshot: input.layoutSnapshot,
      pages: input.pages,
      publishedAt: input.publishToMobile ? new Date() : null,
    });
    if (input.publishToMobile) {
      const bookRec = await getBook(db, projectId, bookId);
      await recordBookPublishedActivity(db, {
        projectId,
        bookId,
        bookName: bookRec?.bookName ?? "家族谱书",
        editionId: edition.id,
        actorUserId: userId,
      });
    }
    return edition;
  });
}

export async function updateBookEditionForProject(
  userId: string,
  projectId: string,
  bookId: string,
  editionId: string,
  input: UpdateBookEditionInput,
): Promise<BookEditionSummaryRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const values: {
      printStatus?: BookEditionRecord["printStatus"];
      publishedAt?: Date | null;
    } = {};
    if (input.printStatus !== undefined) {
      values.printStatus = input.printStatus;
    }
    if (input.publishToMobile !== undefined) {
      values.publishedAt = input.publishToMobile ? new Date() : null;
    }
    if (Object.keys(values).length === 0) {
      throw new AppError("VALIDATION", "至少提供一个要修改的字段", 400);
    }
    const existing =
      input.publishToMobile === true
        ? await getBookEdition(db, projectId, bookId, editionId)
        : null;
    const updated = await updateBookEdition(
      db,
      projectId,
      bookId,
      editionId,
      values,
    );
    if (!updated) throw notFound();
    if (input.publishToMobile === true && existing && !existing.publishedAt) {
      const bookRec = await getBook(db, projectId, bookId);
      await recordBookPublishedActivity(db, {
        projectId,
        bookId,
        bookName: bookRec?.bookName ?? "家族谱书",
        editionId: updated.id,
        actorUserId: userId,
      });
    }
    return updated;
  });
}

export async function deleteBookEditionForProject(
  userId: string,
  projectId: string,
  bookId: string,
  editionId: string,
  storage: Pick<ObjectStorageAdapter, "deleteObjects"> = defaultObjectStorage,
): Promise<void> {
  const objectKeys = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const result = await deleteBookEdition(db, projectId, bookId, editionId);
      if (!result.deleted) throw notFound();
      return [result.pdfObjectKey, result.printPdfObjectKey].filter(
        (key): key is string => Boolean(key),
      );
    },
  );
  if (objectKeys.length > 0) {
    await storage.deleteObjects(objectKeys).catch((err) => {
      console.warn(
        "[book] failed to delete edition PDF objects on edition delete",
        {
          projectId,
          bookId,
          editionId,
          keys: objectKeys,
          error: err instanceof Error ? err.message : String(err),
        },
      );
    });
  }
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

export async function uploadBookEditionPdfForProject(params: {
  userId: string;
  projectId: string;
  bookId: string;
  editionId: string;
  body: Uint8Array;
  contentType?: string | null;
  storage?: Pick<ObjectStorageAdapter, "putObject">;
}): Promise<BookEditionSummaryRecord> {
  const { userId, projectId, bookId, editionId, body } = params;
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

  // 先确认写权限与谱书版本存在，再写对象存储，最后落库 pdf_object_key。
  await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const meta = await getBookEditionPdfMeta(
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

  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const updated = await setBookEditionPdfObjectKey(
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

export async function downloadBookEditionPdfForProject(params: {
  userId: string;
  projectId: string;
  bookId: string;
  editionId: string;
  storage?: Pick<ObjectStorageAdapter, "getObject">;
}): Promise<{ bytes: Uint8Array; fileName: string }> {
  const { userId, projectId, bookId, editionId } = params;
  const meta = await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const found = await getBookEditionPdfMeta(
        db,
        projectId,
        bookId,
        editionId,
      );
      if (!found) throw notFound();
      return found;
    },
    { readOnly: true },
  );

  if (!meta.publishedAt) {
    throw new AppError("NOT_FOUND", "该谱书版本尚未发布", 404);
  }
  const objectKey = (meta.pdfObjectKey ?? "").trim();
  if (!objectKey) {
    throw new AppError("NOT_FOUND", "该谱书版本尚未生成 PDF", 404);
  }
  const storage = params.storage ?? defaultObjectStorage;
  const bytes = await storage.getObject(objectKey);
  if (!bytes) {
    throw new AppError("NOT_FOUND", "谱书 PDF 文件不存在", 404);
  }
  return {
    bytes,
    fileName: buildBookEditionPdfFileName(meta.bookName, meta.volumeNo),
  };
}

const MAX_DISPLAY_LIST_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;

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
    // Support gzip (magic 1f 8b) as well as plain UTF-8 JSON fallback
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

  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as BookDisplayList).version !== BOOK_DISPLAY_LIST_VERSION ||
    !Array.isArray((parsed as BookDisplayList).pages) ||
    typeof (parsed as BookDisplayList).trimWidthMm !== "number" ||
    typeof (parsed as BookDisplayList).trimHeightMm !== "number"
  ) {
    throw new AppError("VALIDATION", "矢量绘制指令流结构不合法", 400);
  }

  return parsed as BookDisplayList;
}

function createProjectMediaImageResolver(
  projectId: string,
  storage: Pick<ObjectStorageAdapter, "getObject">,
): (url: string) => Promise<Buffer | null> {
  const allowedPrefix = `projects/${projectId}/`;
  const projectMediaRoutePrefix = `/api/v1/projects/${projectId}/media/`;
  return async (url: string): Promise<Buffer | null> => {
    let trimmed = url.trim().split(/[?#]/, 1)[0] ?? "";
    if (!trimmed) return null;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      try {
        trimmed = new URL(trimmed).pathname;
      } catch {
        return null;
      }
    }
    let key = "";
    if (trimmed.startsWith("/api/media/")) {
      try {
        key = decodeURIComponent(trimmed.slice("/api/media/".length));
      } catch {
        return null;
      }
    } else if (trimmed.startsWith(projectMediaRoutePrefix)) {
      try {
        const fileName = decodeURIComponent(
          trimmed.slice(projectMediaRoutePrefix.length),
        );
        key = `${allowedPrefix}${fileName}`;
      } catch {
        return null;
      }
    } else if (trimmed.startsWith(allowedPrefix)) {
      key = trimmed;
    } else {
      return null;
    }
    if (
      !key.startsWith(allowedPrefix) ||
      key.includes("\\") ||
      key.includes("\0") ||
      key.includes("%")
    ) {
      return null;
    }
    const segments = key.split("/");
    if (segments.some((seg) => seg === ".." || seg === ".")) {
      return null;
    }
    const bytes = await storage.getObject(key);
    return bytes ? Buffer.from(bytes) : null;
  };
}

export async function createBookPrintJobForProject(params: {
  userId: string;
  projectId: string;
  bookId: string;
  editionId: string;
  input: CreateBookPrintJobInput;
  storage?: Pick<ObjectStorageAdapter, "getObject" | "putObject">;
  queue?: PrintJobQueue;
}): Promise<BookPrintJobDto> {
  const { userId, projectId, bookId, editionId, input } = params;
  const profile = input.profile ?? "print";
  const includeCropMarks =
    profile === "digital" ? false : Boolean(input.includeCropMarks);
  const storage = params.storage ?? defaultObjectStorage;
  const queue = params.queue ?? defaultPrintJobQueue;

  const displayList = decodeDisplayListFromInput(input.displayListGzipBase64);

  const { bookRec } = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const foundBook = await getBook(db, projectId, bookId);
      if (!foundBook) throw notFound();
      const foundEdition = await getBookEdition(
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

  const objectKey =
    profile === "digital"
      ? buildBookEditionPdfObjectKey(projectId, bookId, editionId)
      : buildBookEditionPrintPdfObjectKey(projectId, bookId, editionId);

  try {
    return queue.enqueue({
      projectId,
      bookId,
      editionId,
      profile,
      includeCropMarks,
      execute: async () => {
        const rendered = await renderPrintReadyBookPdfInWorker({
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

        await withProjectAction(userId, projectId, "write", async ({ db }) => {
          const updated =
            profile === "digital"
              ? await setBookEditionPdfObjectKey(
                  db,
                  projectId,
                  bookId,
                  editionId,
                  objectKey,
                )
              : await setBookEditionPrintPdfObjectKey(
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

export async function getBookPrintJobForProject(params: {
  userId: string;
  projectId: string;
  bookId: string;
  editionId: string;
  jobId: string;
  queue?: PrintJobQueue;
}): Promise<BookPrintJobDto> {
  const { userId, projectId, bookId, editionId, jobId } = params;
  await withProjectAction(userId, projectId, "write", async () => undefined, {
    readOnly: true,
  });
  const queue = params.queue ?? defaultPrintJobQueue;
  const job = queue.getJob({ projectId, bookId, editionId, jobId });
  if (!job) throw notFound();
  return job;
}

export async function downloadBookEditionPrintPdfForProject(params: {
  userId: string;
  projectId: string;
  bookId: string;
  editionId: string;
  storage?: Pick<ObjectStorageAdapter, "getObject">;
}): Promise<{ bytes: Uint8Array; fileName: string }> {
  const { userId, projectId, bookId, editionId } = params;
  const meta = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const found = await getBookEditionPdfMeta(
        db,
        projectId,
        bookId,
        editionId,
      );
      if (!found) throw notFound();
      return found;
    },
    { readOnly: true },
  );

  const objectKey = (meta.printPdfObjectKey ?? "").trim();
  if (!objectKey) {
    throw new AppError("NOT_FOUND", "该谱书版本尚未生成印刷级 PDF", 404);
  }
  const storage = params.storage ?? defaultObjectStorage;
  const bytes = await storage.getObject(objectKey);
  if (!bytes) {
    throw new AppError("NOT_FOUND", "印刷级 PDF 文件不存在", 404);
  }
  return {
    bytes,
    fileName: buildBookEditionPrintPdfFileName(meta.bookName, meta.volumeNo),
  };
}
