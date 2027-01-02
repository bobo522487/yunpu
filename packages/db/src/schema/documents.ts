import {
  ARTICLE_DOC_TYPES,
  ARTICLE_PRIVACIES,
  ARTICLE_REVISION_KINDS,
  ARTICLE_STATUSES,
  type ArticleCitationInput,
  type ArticleContentJson,
  BOOK_BINDING_STYLES,
  BOOK_EDITION_PRINT_STATUSES,
  BOOK_LINEAGE_STYLES,
  BOOK_PAPER_SIZES,
  type BookLayoutConfigInput,
  type BookPublishingMeta,
  type BookSectionsInput,
  type CompiledPage,
  type FamilyLayoutConfigInput,
  FOLDER_KINDS,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";
import { folder, lineage, person } from "./genealogy";
import { project } from "./tenant";

const createdAt = timestamp("created_at", { withTimezone: true })
  .notNull()
  .defaultNow();
const updatedAt = timestamp("updated_at", { withTimezone: true })
  .notNull()
  .defaultNow();

export const article = pgTable(
  "article",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    folderKind: text("folder_kind", { enum: FOLDER_KINDS })
      .notNull()
      .generatedAlwaysAs(sql`'article'`),
    folderId: uuid("folder_id"),
    seq: integer("seq").notNull().default(0),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    author: text("author").notNull().default(""),
    docType: text("doc_type", { enum: ARTICLE_DOC_TYPES })
      .notNull()
      .default("custom"),
    status: text("status", { enum: ARTICLE_STATUSES })
      .notNull()
      .default("draft"),
    privacy: text("privacy", { enum: ARTICLE_PRIVACIES })
      .notNull()
      .default("clan"),
    contentJson: jsonb("content_json")
      .$type<ArticleContentJson>()
      .notNull()
      .default(sql`'{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb`),
    citations: jsonb("citations")
      .$type<ArticleCitationInput[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    wordCount: integer("word_count").notNull().default(0),
    version: integer("version").notNull().default(1),
    updatedBy: uuid("updated_by"),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.id], name: "pk_article" }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_article_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.folderKind, table.folderId],
      foreignColumns: [folder.projectId, folder.kind, folder.id],
      name: "fk_article_folder",
    }).onDelete("set null"),
    check("ck_article_title_not_blank", sql`btrim(${table.title}) <> ''`),
    check(
      "ck_article_doc_type",
      sql`${table.docType} IN ('preface', 'rules', 'origin', 'motto', 'biography', 'inscription', 'custom')`,
    ),
    check(
      "ck_article_status",
      sql`${table.status} IN ('draft', 'review', 'approved')`,
    ),
    check(
      "ck_article_privacy",
      sql`${table.privacy} IN ('public', 'clan', 'editors')`,
    ),
    check("ck_article_word_count_non_negative", sql`${table.wordCount} >= 0`),
    check("ck_article_seq_non_negative", sql`${table.seq} >= 0`),
    check("ck_article_version_positive", sql`${table.version} > 0`),
    check(
      "ck_article_content_json_object",
      sql`jsonb_typeof(${table.contentJson}) = 'object'`,
    ),
    check(
      "ck_article_citations_array",
      sql`jsonb_typeof(${table.citations}) = 'array'`,
    ),
    index("idx_article_project_folder").on(table.projectId, table.folderId),
  ],
);

export const articleRevision = pgTable(
  "article_revision",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    articleId: uuid("article_id").notNull(),
    version: integer("version").notNull(),
    kind: text("kind", { enum: ARTICLE_REVISION_KINDS })
      .notNull()
      .default("manual"),
    title: text("title").notNull(),
    status: text("status", { enum: ARTICLE_STATUSES }).notNull(),
    contentJson: jsonb("content_json").$type<ArticleContentJson>().notNull(),
    wordCount: integer("word_count").notNull().default(0),
    summary: text("summary").notNull().default(""),
    authorName: text("author_name").notNull().default(""),
    createdBy: uuid("created_by"),
    createdAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_article_revision",
    }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_article_revision_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.articleId],
      foreignColumns: [article.projectId, article.id],
      name: "fk_article_revision_article",
    }).onDelete("cascade"),
    check(
      "ck_article_revision_title_not_blank",
      sql`btrim(${table.title}) <> ''`,
    ),
    check(
      "ck_article_revision_status",
      sql`${table.status} IN ('draft', 'review', 'approved')`,
    ),
    check("ck_article_revision_version_positive", sql`${table.version} > 0`),
    check(
      "ck_article_revision_word_count_non_negative",
      sql`${table.wordCount} >= 0`,
    ),
    check(
      "ck_article_revision_content_json_object",
      sql`jsonb_typeof(${table.contentJson}) = 'object'`,
    ),
    index("idx_article_revision_article").on(
      table.projectId,
      table.articleId,
      table.createdAt,
    ),
  ],
);

/** 家族级 1:1 版式设置表（ADR-0154）：全族谱书、谱文编辑器与排印切片唯一版式真源。 */
export const projectLayoutConfig = pgTable(
  "project_layout_config",
  {
    projectId: uuid("project_id")
      .primaryKey()
      .references(() => project.id, { onDelete: "cascade" }),
    layoutConfig: jsonb("layout_config")
      .$type<FamilyLayoutConfigInput>()
      .notNull(),
    version: integer("version").notNull().default(1),
    updatedBy: uuid("updated_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    createdAt,
    updatedAt,
  },
  (table) => [
    check(
      "ck_project_layout_config_object",
      sql`jsonb_typeof(${table.layoutConfig}) = 'object'`,
    ),
    check(
      "ck_project_layout_config_version_positive",
      sql`${table.version} > 0`,
    ),
  ],
);

export const book = pgTable(
  "book",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    folderKind: text("folder_kind", { enum: FOLDER_KINDS })
      .notNull()
      .generatedAlwaysAs(sql`'book'`),
    folderId: uuid("folder_id"),
    bookName: text("book_name").notNull(),
    headerName: text("header_name").notNull().default(""),
    hallName: text("hall_name").notNull().default(""),
    volumeNo: text("volume_no").notNull().default("卷一"),
    editor: text("editor").notNull().default(""),
    compilationDate: text("compilation_date").notNull().default(""),
    sections: jsonb("sections").$type<BookSectionsInput>().notNull(),
    publishingMeta: jsonb("publishing_meta")
      .$type<BookPublishingMeta>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    startPageNo: integer("start_page_no").notNull().default(1),
    lastEditionSeq: integer("last_edition_seq").notNull().default(0),
    seq: integer("seq").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.id], name: "pk_book" }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_book_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.folderKind, table.folderId],
      foreignColumns: [folder.projectId, folder.kind, folder.id],
      name: "fk_book_folder",
    }).onDelete("set null"),
    check("ck_book_name_not_blank", sql`btrim(${table.bookName}) <> ''`),
    check(
      "ck_book_last_edition_seq_non_negative",
      sql`${table.lastEditionSeq} >= 0`,
    ),
    check("ck_book_seq_non_negative", sql`${table.seq} >= 0`),
    check("ck_book_version_positive", sql`${table.version} > 0`),
    check(
      "ck_book_sections_object",
      sql`jsonb_typeof(${table.sections}) = 'object'`,
    ),
    check(
      "ck_book_publishing_meta_object",
      sql`jsonb_typeof(${table.publishingMeta}) = 'object'`,
    ),
    check(
      "ck_book_start_page_no_range",
      sql`${table.startPageNo} >= 1 AND ${table.startPageNo} <= 99999`,
    ),
    index("idx_book_project_folder").on(table.projectId, table.folderId),
  ],
);

export const bookEdition = pgTable(
  "book_edition",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    bookId: uuid("book_id").notNull(),
    editionSeq: integer("edition_seq").notNull().default(1),
    bindingStyle: text("binding_style", {
      enum: BOOK_BINDING_STYLES,
    })
      .notNull()
      .generatedAlwaysAs(sql`layout_snapshot->>'bindingStyle'`),
    lineageStyle: text("lineage_style", {
      enum: BOOK_LINEAGE_STYLES,
    })
      .notNull()
      .generatedAlwaysAs(sql`layout_snapshot->>'lineageStyle'`),
    paperSize: text("paper_size", { enum: BOOK_PAPER_SIZES })
      .notNull()
      .generatedAlwaysAs(sql`layout_snapshot->>'paperSize'`),
    pageCount: integer("page_count").notNull(),
    memberCount: integer("member_count").notNull(),
    wordCount: integer("word_count").notNull(),
    printStatus: text("print_status", { enum: BOOK_EDITION_PRINT_STATUSES })
      .notNull()
      .default("none"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    contentHash: text("content_hash"),
    pdfObjectKey: text("pdf_object_key"),
    printPdfObjectKey: text("print_pdf_object_key"),
    layoutSnapshot: jsonb("layout_snapshot")
      .$type<BookLayoutConfigInput>()
      .notNull(),
    pages: jsonb("pages").$type<CompiledPage[]>().notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_book_edition",
    }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_book_edition_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.bookId],
      foreignColumns: [book.projectId, book.id],
      name: "fk_book_edition_book",
    }).onDelete("cascade"),
    check(
      "ck_book_edition_binding_style",
      sql`${table.bindingStyle} IN ('thread', 'hardcover')`,
    ),
    check(
      "ck_book_edition_lineage_style",
      sql`${table.lineageStyle} IN ('euler', 'su', 'modern_double')`,
    ),
    check(
      "ck_book_edition_paper_size",
      sql`${table.paperSize} IN ('thread_185x290', 'd16_210x285', 'k16_185x260')`,
    ),
    check(
      "ck_book_edition_print_status",
      sql`${table.printStatus} IN ('none', 'finalized')`,
    ),
    check("ck_book_edition_seq_positive", sql`${table.editionSeq} > 0`),
    check(
      "ck_book_edition_page_count_non_negative",
      sql`${table.pageCount} >= 0`,
    ),
    check(
      "ck_book_edition_member_count_non_negative",
      sql`${table.memberCount} >= 0`,
    ),
    check(
      "ck_book_edition_word_count_non_negative",
      sql`${table.wordCount} >= 0`,
    ),
    check(
      "ck_book_edition_layout_snapshot_object",
      sql`jsonb_typeof(${table.layoutSnapshot}) = 'object'`,
    ),
    check(
      "ck_book_edition_pages_array",
      sql`jsonb_typeof(${table.pages}) = 'array'`,
    ),
    index("idx_book_edition_book").on(
      table.projectId,
      table.bookId,
      table.createdAt,
    ),
    uniqueIndex("uq_book_edition_single_published")
      .on(table.projectId, table.bookId)
      .where(sql`${table.publishedAt} IS NOT NULL`),
  ],
);

export const articlePersonRef = pgTable(
  "article_person_ref",
  {
    projectId: uuid("project_id").notNull(),
    articleId: uuid("article_id").notNull(),
    personId: uuid("person_id").notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.articleId, table.personId],
      name: "pk_article_person_ref",
    }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_article_person_ref_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.articleId],
      foreignColumns: [article.projectId, article.id],
      name: "fk_article_person_ref_article",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_article_person_ref_person",
    }).onDelete("cascade"),
    index("idx_article_person_ref_person").on(table.projectId, table.personId),
  ],
);

export const articleLineageRef = pgTable(
  "article_lineage_ref",
  {
    projectId: uuid("project_id").notNull(),
    articleId: uuid("article_id").notNull(),
    lineageId: uuid("lineage_id").notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.articleId, table.lineageId],
      name: "pk_article_lineage_ref",
    }),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [project.id],
      name: "fk_article_lineage_ref_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.articleId],
      foreignColumns: [article.projectId, article.id],
      name: "fk_article_lineage_ref_article",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.lineageId],
      foreignColumns: [lineage.projectId, lineage.id],
      name: "fk_article_lineage_ref_lineage",
    }).onDelete("cascade"),
    index("idx_article_lineage_ref_lineage").on(
      table.projectId,
      table.lineageId,
    ),
  ],
);
