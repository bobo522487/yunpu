import { book, bookEdition } from "@yunpu/db";
import {
  type BookDto,
  type BookEditionDto,
  type BookEditionPrintStatus,
  type BookEditionSummaryDto,
  type BookPublishingMeta,
  type CreateBookEditionInput,
  type CreateBookInput,
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  extractBookPublishingPayload,
  type FamilyLayoutConfigInput,
  type PruneBookSectionRefsTarget,
  pruneDeletedBookSectionRefs,
  type UpdateBookInput,
} from "@yunpu/shared";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { nullableIsoTimestamp, isoTimestamp as timestamp } from "../../lib/sql";
import { getFamilyLayoutConfigInTx } from "../project/layout-config";

export { createEmptyBookSections, DEFAULT_BOOK_LAYOUT };

export type BookRecord = BookDto;
export type BookEditionSummaryRecord = BookEditionSummaryDto;
export type BookEditionRecord = BookEditionDto;

const bookColumns = {
  id: book.id,
  projectId: book.projectId,
  folderId: book.folderId,
  bookName: book.bookName,
  headerName: book.headerName,
  hallName: book.hallName,
  volumeNo: book.volumeNo,
  editor: book.editor,
  compilationDate: book.compilationDate,
  sections: book.sections,
  publishingMeta: book.publishingMeta,
  startPageNo: book.startPageNo,
  seq: book.seq,
  version: book.version,
  createdAt: timestamp(book.createdAt),
  updatedAt: timestamp(book.updatedAt),
};

interface RawBookRow {
  id: string;
  projectId: string;
  folderId: string | null;
  bookName: string;
  headerName: string;
  hallName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  sections: BookDto["sections"];
  publishingMeta: BookPublishingMeta;
  startPageNo: number;
  seq: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

function hydrateBookRecord(
  row: RawBookRow,
  familyLayout: FamilyLayoutConfigInput,
): BookRecord {
  return {
    ...row,
    layoutConfig: composeBookLayoutConfig(
      familyLayout,
      row.publishingMeta,
      row.startPageNo,
    ),
  };
}

async function hydrateBooksInTx(
  db: TxDatabase,
  projectId: string,
  rows: RawBookRow[],
): Promise<BookRecord[]> {
  if (rows.length === 0) return [];
  const familyLayoutRecord = await getFamilyLayoutConfigInTx(db, projectId);
  return rows.map((row) =>
    hydrateBookRecord(row, familyLayoutRecord.layoutConfig),
  );
}

async function hydrateBookInTx(
  db: TxDatabase,
  projectId: string,
  row: RawBookRow,
): Promise<BookRecord> {
  const [hydrated] = await hydrateBooksInTx(db, projectId, [row]);
  return hydrated;
}

const hasPdfSql = sql<boolean>`${bookEdition.pdfObjectKey} IS NOT NULL AND btrim(${bookEdition.pdfObjectKey}) <> ''`;
const hasPrintPdfSql = sql<boolean>`${bookEdition.printPdfObjectKey} IS NOT NULL AND btrim(${bookEdition.printPdfObjectKey}) <> ''`;

const editionSummaryColumns = {
  id: bookEdition.id,
  projectId: bookEdition.projectId,
  bookId: bookEdition.bookId,
  editionSeq: bookEdition.editionSeq,
  bindingStyle: bookEdition.bindingStyle,
  lineageStyle: bookEdition.lineageStyle,
  paperSize: bookEdition.paperSize,
  pageCount: bookEdition.pageCount,
  memberCount: bookEdition.memberCount,
  wordCount: bookEdition.wordCount,
  printStatus: bookEdition.printStatus,
  publishedAt: nullableIsoTimestamp(bookEdition.publishedAt),
  contentHash: bookEdition.contentHash,
  hasPdf: hasPdfSql,
  hasPrintPdf: hasPrintPdfSql,
  layoutSnapshot: bookEdition.layoutSnapshot,
  createdAt: timestamp(bookEdition.createdAt),
};

const editionColumns = {
  ...editionSummaryColumns,
  pages: bookEdition.pages,
};

export interface BookVisibilityOptions {
  publishedOnly?: boolean;
}

export async function listBooks(
  db: TxDatabase,
  projectId: string,
  options?: BookVisibilityOptions,
): Promise<BookRecord[]> {
  const conditions = [eq(book.projectId, projectId)];
  if (options?.publishedOnly) {
    conditions.push(
      inArray(
        book.id,
        db
          .select({ bookId: bookEdition.bookId })
          .from(bookEdition)
          .where(
            and(
              eq(bookEdition.projectId, projectId),
              isNotNull(bookEdition.publishedAt),
            ),
          ),
      ),
    );
  }
  const books = await db
    .select(bookColumns)
    .from(book)
    .where(and(...conditions))
    .orderBy(asc(book.seq), asc(book.createdAt), asc(book.id));
  if (books.length === 0) return [];

  const hydratedBooks = await hydrateBooksInTx(db, projectId, books);
  const bookIds = hydratedBooks.map((b) => b.id);
  const publishedRows = await db
    .select({
      bookId: bookEdition.bookId,
      id: bookEdition.id,
      hasPdf: hasPdfSql,
    })
    .from(bookEdition)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        inArray(bookEdition.bookId, bookIds),
        isNotNull(bookEdition.publishedAt),
      ),
    )
    .orderBy(
      desc(bookEdition.publishedAt),
      desc(bookEdition.createdAt),
      desc(bookEdition.id),
    );

  const latestByBookId = new Map<string, { id: string; hasPdf: boolean }>();
  for (const row of publishedRows) {
    if (!latestByBookId.has(row.bookId)) {
      latestByBookId.set(row.bookId, {
        id: row.id,
        hasPdf: Boolean(row.hasPdf),
      });
    }
  }

  return hydratedBooks.map((b) => {
    const latest = latestByBookId.get(b.id);
    return {
      ...b,
      latestPublishedEditionId: latest ? latest.id : null,
      latestPublishedHasPdf: latest ? latest.hasPdf : false,
    };
  });
}

export async function getBook(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<BookRecord | null> {
  const rows = await db
    .select(bookColumns)
    .from(book)
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .limit(1);
  if (!rows[0]) return null;
  return hydrateBookInTx(db, projectId, rows[0]);
}

export async function insertBook(
  db: TxDatabase,
  projectId: string,
  values: CreateBookInput,
): Promise<BookRecord> {
  const { publishingMeta, startPageNo } = extractBookPublishingPayload(values);
  const rows = await db
    .insert(book)
    .values({
      projectId,
      folderId: values.folderId ?? null,
      seq: values.seq ?? 0,
      bookName: values.bookName,
      headerName: values.headerName ?? values.bookName,
      hallName: values.hallName ?? "",
      volumeNo: values.volumeNo ?? "卷一",
      editor: values.editor ?? "",
      compilationDate:
        values.compilationDate ?? new Date().toISOString().slice(0, 10),
      sections: values.sections ?? createEmptyBookSections(),
      publishingMeta,
      startPageNo,
    })
    .returning(bookColumns);
  return hydrateBookInTx(db, projectId, rows[0]);
}

export async function casUpdateBook(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  expectedVersion: number,
  values: Omit<UpdateBookInput, "version">,
): Promise<BookRecord | null> {
  const set: Record<string, unknown> = {
    version: sql`${book.version} + 1`,
    updatedAt: sql`clock_timestamp()`,
  };
  if (values.folderId !== undefined) set.folderId = values.folderId;
  if (values.seq !== undefined) set.seq = values.seq;
  if (values.bookName !== undefined) set.bookName = values.bookName;
  if (values.headerName !== undefined) set.headerName = values.headerName;
  if (values.hallName !== undefined) set.hallName = values.hallName;
  if (values.volumeNo !== undefined) set.volumeNo = values.volumeNo;
  if (values.editor !== undefined) set.editor = values.editor;
  if (values.compilationDate !== undefined) {
    set.compilationDate = values.compilationDate;
  }
  if (values.sections !== undefined) set.sections = values.sections;
  if (values.publishingMeta !== undefined) {
    set.publishingMeta = values.publishingMeta;
  } else if (values.layoutConfig !== undefined) {
    set.publishingMeta = extractBookPublishingPayload({
      layoutConfig: values.layoutConfig,
    }).publishingMeta;
  }
  if (values.startPageNo !== undefined) {
    set.startPageNo = values.startPageNo;
  } else if (values.layoutConfig?.startPageNo !== undefined) {
    set.startPageNo = values.layoutConfig.startPageNo;
  }

  const rows = await db
    .update(book)
    .set(set)
    .where(
      and(
        eq(book.projectId, projectId),
        eq(book.id, bookId),
        eq(book.version, expectedVersion),
      ),
    )
    .returning(bookColumns);
  if (!rows[0]) return null;
  return hydrateBookInTx(db, projectId, rows[0]);
}

export async function updateBookSeq(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  seq: number,
): Promise<void> {
  await db
    .update(book)
    .set({ seq, updatedAt: sql`clock_timestamp()` })
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)));
}

export async function deleteBook(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<{ deleted: boolean; pdfObjectKeys: string[] }> {
  const editionPdfRows = await db
    .select({
      pdfObjectKey: bookEdition.pdfObjectKey,
      printPdfObjectKey: bookEdition.printPdfObjectKey,
    })
    .from(bookEdition)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        or(
          isNotNull(bookEdition.pdfObjectKey),
          isNotNull(bookEdition.printPdfObjectKey),
        ),
      ),
    );
  const rows = await db
    .delete(book)
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .returning({ id: book.id });
  const pdfObjectKeys =
    rows.length > 0
      ? editionPdfRows
          .flatMap((r) => [
            (r.pdfObjectKey ?? "").trim(),
            (r.printPdfObjectKey ?? "").trim(),
          ])
          .filter((k) => k.length > 0)
      : [];
  return { deleted: rows.length > 0, pdfObjectKeys };
}

export async function listBookEditions(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  options?: BookVisibilityOptions,
): Promise<BookEditionSummaryRecord[]> {
  const conditions = [
    eq(bookEdition.projectId, projectId),
    eq(bookEdition.bookId, bookId),
  ];
  if (options?.publishedOnly) {
    conditions.push(isNotNull(bookEdition.publishedAt));
  }
  const query = db
    .select(editionSummaryColumns)
    .from(bookEdition)
    .where(and(...conditions));
  // 已发布视图按最近发布时间倒序，首个元素即“最新已发布版本”。
  if (options?.publishedOnly) {
    return query.orderBy(
      desc(bookEdition.publishedAt),
      desc(bookEdition.createdAt),
      desc(bookEdition.id),
    );
  }
  return query.orderBy(desc(bookEdition.createdAt), desc(bookEdition.id));
}

/** 仅供服务端复制谱书时批量读取完整版本快照（不对外暴露于列表接口）。 */
export async function listBookEditionsWithPages(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  limit: number,
): Promise<BookEditionRecord[]> {
  return db
    .select(editionColumns)
    .from(bookEdition)
    .where(
      and(eq(bookEdition.projectId, projectId), eq(bookEdition.bookId, bookId)),
    )
    .orderBy(desc(bookEdition.createdAt), desc(bookEdition.id))
    .limit(limit);
}

export async function getBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
): Promise<BookEditionRecord | null> {
  const rows = await db
    .select(editionColumns)
    .from(bookEdition)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    );
  return rows[0] ?? null;
}

/** 原子分配该谱书下一个固定递增版本编号（须在 lockBookForUpdate 事务内调用）。 */
export async function allocateNextBookEditionSeq(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<number> {
  const rows = await db
    .update(book)
    .set({
      lastEditionSeq: sql`GREATEST(${book.lastEditionSeq}, COALESCE((SELECT MAX(${bookEdition.editionSeq}) FROM ${bookEdition} WHERE ${bookEdition.projectId} = ${book.projectId} AND ${bookEdition.bookId} = ${book.id}), 0)) + 1`,
    })
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .returning({ lastEditionSeq: book.lastEditionSeq });
  return rows[0]?.lastEditionSeq ?? 1;
}

export async function insertBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  values: CreateBookEditionInput & {
    editionSeq: number;
    printStatus?: BookEditionPrintStatus;
    publishedAt?: Date | null;
    contentHash?: string | null;
  },
): Promise<BookEditionSummaryRecord> {
  const rows = await db
    .insert(bookEdition)
    .values({
      projectId,
      bookId,
      editionSeq: values.editionSeq,
      pageCount: values.pageCount,
      memberCount: values.memberCount,
      wordCount: values.wordCount,
      printStatus: values.printStatus ?? "none",
      publishedAt: values.publishedAt ?? null,
      contentHash: values.contentHash ?? null,
      layoutSnapshot: values.layoutSnapshot,
      pages: values.pages,
    })
    .returning(editionSummaryColumns);
  return rows[0];
}

/** 同一本谱书仅保留单一线上已发布版本：将其他已发布版本的 publishedAt 置空。 */
export async function unpublishOtherBookEditions(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  excludeEditionId?: string,
): Promise<void> {
  const conditions = [
    eq(bookEdition.projectId, projectId),
    eq(bookEdition.bookId, bookId),
    isNotNull(bookEdition.publishedAt),
  ];
  if (excludeEditionId) {
    conditions.push(ne(bookEdition.id, excludeEditionId));
  }
  await db
    .update(bookEdition)
    .set({ publishedAt: null })
    .where(and(...conditions));
}

export interface LockedBookMeta {
  id: string;
  bookName: string;
}

export async function lockBookForUpdate(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<LockedBookMeta | null> {
  const rows = await db
    .select({ id: book.id, bookName: book.bookName })
    .from(book)
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .for("update");
  return rows[0] ?? null;
}

/**
 * 事务内锁定并级联清理本家族所有谱书 `sections` 中对已删除谱文、谱系或结束族人的悬空引用，
 * 变更时同步递增 `book.version`，确保不破坏 CAS 并发语义。
 */
export async function cascadePruneBookSectionsInTx(
  db: TxDatabase,
  projectId: string,
  target: PruneBookSectionRefsTarget,
): Promise<number> {
  const rows = await db
    .select({ id: book.id, sections: book.sections })
    .from(book)
    .where(eq(book.projectId, projectId))
    .orderBy(asc(book.id))
    .for("update");

  let updatedCount = 0;
  for (const row of rows) {
    const pruned = pruneDeletedBookSectionRefs(row.sections, target);
    if (!pruned.changed) continue;
    await db
      .update(book)
      .set({
        sections: pruned.sections,
        version: sql`${book.version} + 1`,
      })
      .where(and(eq(book.projectId, projectId), eq(book.id, row.id)));
    updatedCount += 1;
  }
  return updatedCount;
}

export async function countBookEditions(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(bookEdition)
    .where(
      and(eq(bookEdition.projectId, projectId), eq(bookEdition.bookId, bookId)),
    );
  return rows[0]?.count ?? 0;
}

export async function updateBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
  values: {
    printStatus?: BookEditionPrintStatus;
    publishedAt?: Date | null;
  },
): Promise<BookEditionSummaryRecord | null> {
  const set: Record<string, unknown> = {};
  if (values.printStatus !== undefined) set.printStatus = values.printStatus;
  if (values.publishedAt !== undefined) set.publishedAt = values.publishedAt;
  if (Object.keys(set).length === 0) return null;
  const rows = await db
    .update(bookEdition)
    .set(set)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .returning(editionSummaryColumns);
  return rows[0] ?? null;
}

export interface BookEditionPdfMeta {
  id: string;
  bookName: string;
  volumeNo: string;
  publishedAt: string | null;
  pdfObjectKey: string | null;
  printPdfObjectKey: string | null;
}

export async function getBookEditionPdfMeta(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
): Promise<BookEditionPdfMeta | null> {
  const rows = await db
    .select({
      id: bookEdition.id,
      bookName: book.bookName,
      volumeNo: book.volumeNo,
      publishedAt: nullableIsoTimestamp(bookEdition.publishedAt),
      pdfObjectKey: bookEdition.pdfObjectKey,
      printPdfObjectKey: bookEdition.printPdfObjectKey,
    })
    .from(bookEdition)
    .innerJoin(
      book,
      and(
        eq(book.projectId, bookEdition.projectId),
        eq(book.id, bookEdition.bookId),
      ),
    )
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function setBookEditionPdfObjectKey(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
  pdfObjectKey: string | null,
): Promise<BookEditionSummaryRecord | null> {
  const rows = await db
    .update(bookEdition)
    .set({ pdfObjectKey })
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .returning(editionSummaryColumns);
  return rows[0] ?? null;
}

export async function setBookEditionPrintPdfObjectKey(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
  printPdfObjectKey: string | null,
): Promise<BookEditionSummaryRecord | null> {
  const rows = await db
    .update(bookEdition)
    .set({ printPdfObjectKey })
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .returning(editionSummaryColumns);
  return rows[0] ?? null;
}

export async function deleteBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
): Promise<{
  deleted: boolean;
  pdfObjectKey: string | null;
  printPdfObjectKey: string | null;
}> {
  const rows = await db
    .delete(bookEdition)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .returning({
      id: bookEdition.id,
      pdfObjectKey: bookEdition.pdfObjectKey,
      printPdfObjectKey: bookEdition.printPdfObjectKey,
    });
  if (rows.length === 0) {
    return { deleted: false, pdfObjectKey: null, printPdfObjectKey: null };
  }
  const key = (rows[0]?.pdfObjectKey ?? "").trim();
  const printKey = (rows[0]?.printPdfObjectKey ?? "").trim();
  return {
    deleted: true,
    pdfObjectKey: key.length > 0 ? key : null,
    printPdfObjectKey: printKey.length > 0 ? printKey : null,
  };
}
