import { gunzipSync } from "node:zlib";
import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
} from "@yunpu/book-engine";
import type {
  BookPrintJobDto,
  CreateBookPrintJobInput,
} from "@yunpu/shared";
import { withProjectAction } from "../../../access";
import { AppError, notFound } from "../../../lib/errors";
import {
  defaultObjectStorage,
  type ObjectStorageAdapter,
} from "../../../storage";
import {
  buildBookEditionPdfObjectKey,
  buildBookEditionPrintPdfFileName,
  buildBookEditionPrintPdfObjectKey,
} from "../pdf-asset";
import {
  getBook,
  getBookEdition,
  getBookEditionPdfMeta,
  setBookEditionPdfObjectKey,
  setBookEditionPrintPdfObjectKey,
} from "../queries";
import {
  defaultPrintJobQueue,
  type PrintJobQueue,
  PrintJobQueueFullError,
} from "./print-job-queue";
import { createProjectMediaImageResolver } from "./project-media-resolver";
import { renderPrintReadyBookPdfInWorker } from "./render-worker-runner";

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
