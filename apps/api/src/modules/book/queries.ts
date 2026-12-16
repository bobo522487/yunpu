import { book, bookEdition } from "@yunpu/db";
import type {
  BookDto,
  BookEditionDto,
  BookEditionPrintStatus,
  BookLayoutConfigInput,
  BookSectionsInput,
  CreateBookEditionInput,
  CreateBookInput,
  UpdateBookInput,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { nullableIsoTimestamp, isoTimestamp as timestamp } from "../../lib/sql";

export const DEFAULT_BOOK_LAYOUT: BookLayoutConfigInput = {
  bindingStyle: "thread",
  lineageStyle: "euler",
  paperSize: "thread_185x290",
  borderStyle: "double",
  fontFamily: "song",
  density: "standard",
  fishtailStyle: "black",
  showHallName: true,
  showHeaderName: true,
  pageNumberStyle: "chinese",
};

export function createEmptyBookSections(): BookSectionsInput {
  return {
    preface: {
      code: "preface",
      label: "卷首",
      hint: "(显示在目录之前的内容)",
      collapsed: false,
      items: [],
    },
    body: {
      code: "body",
      label: "正文",
      hint: "(建议放源流、字辈、碑文等)",
      collapsed: false,
      items: [],
    },
    lineage: {
      code: "lineage",
      label: "谱系",
      hint: "(族丁检索表、吊线图、谱系表)",
      collapsed: false,
      items: [],
    },
    appendix: {
      code: "appendix",
      label: "附录",
      hint: "",
      collapsed: false,
      items: [],
    },
  };
}

export type BookRecord = BookDto;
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
  layoutConfig: book.layoutConfig,
  seq: book.seq,
  version: book.version,
  createdAt: timestamp(book.createdAt),
  updatedAt: timestamp(book.updatedAt),
};

const editionColumns = {
  id: bookEdition.id,
  projectId: bookEdition.projectId,
  bookId: bookEdition.bookId,
  bindingStyle: bookEdition.bindingStyle,
  lineageStyle: bookEdition.lineageStyle,
  paperSize: bookEdition.paperSize,
  pageCount: bookEdition.pageCount,
  memberCount: bookEdition.memberCount,
  wordCount: bookEdition.wordCount,
  printStatus: bookEdition.printStatus,
  publishedAt: nullableIsoTimestamp(bookEdition.publishedAt),
  layoutSnapshot: bookEdition.layoutSnapshot,
  pages: bookEdition.pages,
  createdAt: timestamp(bookEdition.createdAt),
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
  return db
    .select(bookColumns)
    .from(book)
    .where(and(...conditions))
    .orderBy(asc(book.seq), asc(book.createdAt), asc(book.id));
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
  return rows[0] ?? null;
}

export async function insertBook(
  db: TxDatabase,
  projectId: string,
  values: CreateBookInput,
): Promise<BookRecord> {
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
      layoutConfig: values.layoutConfig ?? DEFAULT_BOOK_LAYOUT,
    })
    .returning(bookColumns);
  return rows[0];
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
  if (values.layoutConfig !== undefined) set.layoutConfig = values.layoutConfig;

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
  return rows[0] ?? null;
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
): Promise<boolean> {
  const rows = await db
    .delete(book)
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .returning({ id: book.id });
  return rows.length > 0;
}

export async function listBookEditions(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  options?: BookVisibilityOptions,
): Promise<BookEditionRecord[]> {
  const conditions = [
    eq(bookEdition.projectId, projectId),
    eq(bookEdition.bookId, bookId),
  ];
  if (options?.publishedOnly) {
    conditions.push(isNotNull(bookEdition.publishedAt));
  }
  const query = db
    .select(editionColumns)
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

export async function insertBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  values: CreateBookEditionInput & {
    printStatus?: BookEditionPrintStatus;
    publishedAt?: Date | null;
  },
): Promise<BookEditionRecord> {
  const rows = await db
    .insert(bookEdition)
    .values({
      projectId,
      bookId,
      pageCount: values.pageCount,
      memberCount: values.memberCount,
      wordCount: values.wordCount,
      printStatus: values.printStatus ?? "none",
      publishedAt: values.publishedAt ?? null,
      layoutSnapshot: values.layoutSnapshot,
      pages: values.pages,
    })
    .returning(editionColumns);
  return rows[0];
}

export async function lockBookForUpdate(
  db: TxDatabase,
  projectId: string,
  bookId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: book.id })
    .from(book)
    .where(and(eq(book.projectId, projectId), eq(book.id, bookId)))
    .for("update");
  return rows.length > 0;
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
): Promise<BookEditionRecord | null> {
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
    .returning(editionColumns);
  return rows[0] ?? null;
}

export async function deleteBookEdition(
  db: TxDatabase,
  projectId: string,
  bookId: string,
  editionId: string,
): Promise<boolean> {
  const rows = await db
    .delete(bookEdition)
    .where(
      and(
        eq(bookEdition.projectId, projectId),
        eq(bookEdition.bookId, bookId),
        eq(bookEdition.id, editionId),
      ),
    )
    .returning({ id: bookEdition.id });
  return rows.length > 0;
}
