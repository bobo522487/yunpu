import {
  type CreateBookEditionInput,
  type CreateBookInput,
  computeBookEditionFingerprint,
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
  allocateNextBookEditionSeq,
  type BookEditionRecord,
  type BookEditionSummaryRecord,
  type BookRecord,
  cascadePruneBookSectionsInTx,
  casUpdateBook,
  countBookEditions,
  deleteBook,
  deleteBookEdition,
  getBook,
  getBookEdition,
  insertBook,
  insertBookEdition,
  listBookEditions,
  listBookEditionsWithPages,
  listBooks,
  lockBookForUpdate,
  unpublishOtherBookEditions,
  updateBookEdition,
  updateBookSeq,
} from "./queries";

export { cascadePruneBookSectionsInTx };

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
      const nextEditionSeq = await allocateNextBookEditionSeq(
        db,
        projectId,
        copy.id,
      );
      await insertBookEdition(db, projectId, copy.id, {
        editionSeq: nextEditionSeq,
        pageCount: edition.pageCount,
        memberCount: edition.memberCount,
        wordCount: edition.wordCount,
        printStatus: edition.printStatus,
        // 复制谱书不继承移动端发布状态，新谱书需显式发布后才会出现在小程序。
        publishedAt: null,
        contentHash:
          edition.contentHash ??
          computeBookEditionFingerprint({
            layoutSnapshot: edition.layoutSnapshot,
            pages: edition.pages,
          }),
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

/**
 * 单一线上发布不变式（ADR-0116 / ADR-0173）深模块事务编排：
 * 在已持有谱书行锁的事务内，先取消同书其余已发布版本，执行目标写入后按需落库家族动态。
 */
async function transitionSinglePublishedEditionInTx<
  T extends Pick<BookEditionSummaryRecord, "id">,
>(
  db: TxDatabase,
  params: {
    projectId: string;
    bookId: string;
    bookName: string;
    actorUserId: string;
    excludeEditionId?: string;
    shouldRecordActivity: boolean;
    commit: () => Promise<T>;
  },
): Promise<T> {
  await unpublishOtherBookEditions(
    db,
    params.projectId,
    params.bookId,
    params.excludeEditionId,
  );
  const edition = await params.commit();
  if (params.shouldRecordActivity) {
    await recordBookPublishedActivity(db, {
      projectId: params.projectId,
      bookId: params.bookId,
      bookName: params.bookName || "家族谱书",
      editionId: edition.id,
      actorUserId: params.actorUserId,
    });
  }
  return edition;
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

    const contentHash = computeBookEditionFingerprint({
      layoutSnapshot: input.layoutSnapshot,
      pages: input.pages,
    });
    const nextEditionSeq = await allocateNextBookEditionSeq(
      db,
      projectId,
      bookId,
    );
    const insertCurrent = () =>
      insertBookEdition(db, projectId, bookId, {
        editionSeq: nextEditionSeq,
        pageCount: input.pageCount,
        memberCount: input.memberCount,
        wordCount: input.wordCount,
        layoutSnapshot: input.layoutSnapshot,
        pages: input.pages,
        publishedAt: input.publishToMobile ? new Date() : null,
        contentHash,
      });

    if (!input.publishToMobile) {
      return insertCurrent();
    }
    return transitionSinglePublishedEditionInTx(db, {
      projectId,
      bookId,
      bookName: locked.bookName,
      actorUserId: userId,
      shouldRecordActivity: true,
      commit: insertCurrent,
    });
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

    if (input.publishToMobile !== true) {
      const updated = await updateBookEdition(
        db,
        projectId,
        bookId,
        editionId,
        values,
      );
      if (!updated) throw notFound();
      return updated;
    }

    const locked = await lockBookForUpdate(db, projectId, bookId);
    if (!locked) throw notFound();

    const existing = await getBookEdition(db, projectId, bookId, editionId);
    if (!existing) throw notFound();

    return transitionSinglePublishedEditionInTx(db, {
      projectId,
      bookId,
      bookName: locked.bookName,
      actorUserId: userId,
      excludeEditionId: editionId,
      shouldRecordActivity: !existing.publishedAt,
      commit: async () => {
        const updated = await updateBookEdition(
          db,
          projectId,
          bookId,
          editionId,
          values,
        );
        if (!updated) throw notFound();
        return updated;
      },
    });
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

export {
  buildBookEditionPdfFileName,
  buildBookEditionPdfObjectKey,
  buildBookEditionPrintPdfFileName,
  buildBookEditionPrintPdfObjectKey,
  createBookPrintJobForProject,
  downloadBookEditionPdfForProject,
  downloadBookEditionPrintPdfForProject,
  getBookPrintJobForProject,
  isValidPdfBytes,
  MAX_BOOK_PDF_BYTES,
  readBoundedPdfUploadBody,
  uploadBookEditionPdfForProject,
} from "./edition-pdf";
