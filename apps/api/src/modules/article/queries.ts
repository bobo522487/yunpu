import {
  article,
  articleLineageRef,
  articlePersonRef,
  articleRevision,
  lineage,
  person,
} from "@yunpu/db";
import type {
  ArticleContentJson,
  ArticleDto,
  ArticleRevisionDto,
  ArticleStatus,
  CreateArticleInput,
  ListArticlesQuery,
  UpdateArticleInput,
} from "@yunpu/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { isoTimestamp as timestamp } from "../../lib/sql";

export type ArticleRecord = ArticleDto;
export type ArticleRevisionRecord = ArticleRevisionDto;

const articleBaseColumns = {
  id: article.id,
  projectId: article.projectId,
  folderId: article.folderId,
  seq: article.seq,
  title: article.title,
  subtitle: article.subtitle,
  author: article.author,
  docType: article.docType,
  status: article.status,
  privacy: article.privacy,
  contentJson: article.contentJson,
  citations: article.citations,
  wordCount: article.wordCount,
  version: article.version,
  updatedBy: article.updatedBy,
  createdAt: timestamp(article.createdAt),
  updatedAt: timestamp(article.updatedAt),
};

type ArticleBaseRow = Omit<ArticleRecord, "linkedPersonIds" | "linkedChartIds">;

const revisionColumns = {
  id: articleRevision.id,
  projectId: articleRevision.projectId,
  articleId: articleRevision.articleId,
  version: articleRevision.version,
  title: articleRevision.title,
  status: articleRevision.status,
  contentJson: articleRevision.contentJson,
  wordCount: articleRevision.wordCount,
  summary: articleRevision.summary,
  authorName: articleRevision.authorName,
  createdBy: articleRevision.createdBy,
  createdAt: timestamp(articleRevision.createdAt),
};

const DEFAULT_CONTENT_JSON: ArticleContentJson = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

async function hydrateArticleRefs(
  db: TxDatabase,
  projectId: string,
  rows: ArticleBaseRow[],
): Promise<ArticleRecord[]> {
  if (rows.length === 0) return [];
  const articleIds = rows.map((row) => row.id);

  const [personRefs, lineageRefs] = await Promise.all([
    db
      .select({
        articleId: articlePersonRef.articleId,
        personId: articlePersonRef.personId,
      })
      .from(articlePersonRef)
      .where(
        and(
          eq(articlePersonRef.projectId, projectId),
          inArray(articlePersonRef.articleId, articleIds),
        ),
      )
      .orderBy(asc(articlePersonRef.personId)),
    db
      .select({
        articleId: articleLineageRef.articleId,
        lineageId: articleLineageRef.lineageId,
      })
      .from(articleLineageRef)
      .where(
        and(
          eq(articleLineageRef.projectId, projectId),
          inArray(articleLineageRef.articleId, articleIds),
        ),
      )
      .orderBy(asc(articleLineageRef.lineageId)),
  ]);

  const personMap = new Map<string, string[]>();
  for (const ref of personRefs) {
    const list = personMap.get(ref.articleId);
    if (list) list.push(ref.personId);
    else personMap.set(ref.articleId, [ref.personId]);
  }

  const lineageMap = new Map<string, string[]>();
  for (const ref of lineageRefs) {
    const list = lineageMap.get(ref.articleId);
    if (list) list.push(ref.lineageId);
    else lineageMap.set(ref.articleId, [ref.lineageId]);
  }

  return rows.map((row) => ({
    ...row,
    linkedPersonIds: personMap.get(row.id) ?? [],
    linkedChartIds: lineageMap.get(row.id) ?? [],
  }));
}

export async function syncArticleRefs(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  articleId: string,
  refs: { personIds: string[]; lineageIds: string[] },
): Promise<{ linkedPersonIds: string[]; linkedChartIds: string[] }> {
  await Promise.all([
    db
      .delete(articlePersonRef)
      .where(
        and(
          eq(articlePersonRef.projectId, projectId),
          eq(articlePersonRef.articleId, articleId),
        ),
      ),
    db
      .delete(articleLineageRef)
      .where(
        and(
          eq(articleLineageRef.projectId, projectId),
          eq(articleLineageRef.articleId, articleId),
        ),
      ),
  ]);

  let validPersonIds: string[] = [];
  if (refs.personIds.length > 0) {
    const existingPersons = await db
      .select({ id: person.id })
      .from(person)
      .where(
        and(
          eq(person.projectId, projectId),
          inArray(person.id, refs.personIds),
        ),
      )
      .orderBy(asc(person.id));
    validPersonIds = existingPersons.map((row) => row.id);
    if (validPersonIds.length > 0) {
      await db
        .insert(articlePersonRef)
        .values(
          validPersonIds.map((personId) => ({
            organizationId,
            projectId,
            articleId,
            personId,
          })),
        )
        .onConflictDoNothing();
    }
  }

  let validLineageIds: string[] = [];
  if (refs.lineageIds.length > 0) {
    const existingLineages = await db
      .select({ id: lineage.id })
      .from(lineage)
      .where(
        and(
          eq(lineage.projectId, projectId),
          inArray(lineage.id, refs.lineageIds),
        ),
      )
      .orderBy(asc(lineage.id));
    validLineageIds = existingLineages.map((row) => row.id);
    if (validLineageIds.length > 0) {
      await db
        .insert(articleLineageRef)
        .values(
          validLineageIds.map((lineageId) => ({
            organizationId,
            projectId,
            articleId,
            lineageId,
          })),
        )
        .onConflictDoNothing();
    }
  }

  return {
    linkedPersonIds: validPersonIds,
    linkedChartIds: validLineageIds,
  };
}

export async function listArticles(
  db: TxDatabase,
  projectId: string,
  filter?: ListArticlesQuery,
): Promise<ArticleRecord[]> {
  let query = db.select(articleBaseColumns).from(article).$dynamic();

  if (filter?.personId) {
    query = query.innerJoin(
      articlePersonRef,
      and(
        eq(articlePersonRef.projectId, article.projectId),
        eq(articlePersonRef.articleId, article.id),
        eq(articlePersonRef.personId, filter.personId),
      ),
    );
  }
  if (filter?.lineageId) {
    query = query.innerJoin(
      articleLineageRef,
      and(
        eq(articleLineageRef.projectId, article.projectId),
        eq(articleLineageRef.articleId, article.id),
        eq(articleLineageRef.lineageId, filter.lineageId),
      ),
    );
  }

  const rows = await query
    .where(eq(article.projectId, projectId))
    .orderBy(asc(article.seq), asc(article.createdAt), asc(article.id));
  return hydrateArticleRefs(db, projectId, rows);
}

export async function getArticle(
  db: TxDatabase,
  projectId: string,
  articleId: string,
): Promise<ArticleRecord | null> {
  const rows = await db
    .select(articleBaseColumns)
    .from(article)
    .where(and(eq(article.projectId, projectId), eq(article.id, articleId)))
    .limit(1);
  if (rows.length === 0) return null;
  const [hydrated] = await hydrateArticleRefs(db, projectId, rows);
  return hydrated ?? null;
}

export async function insertArticle(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  userId: string,
  values: CreateArticleInput,
  refs: { personIds: string[]; lineageIds: string[] },
): Promise<ArticleRecord> {
  const rows = await db
    .insert(article)
    .values({
      organizationId,
      projectId,
      folderId: values.folderId ?? null,
      seq: values.seq ?? 0,
      title: values.title,
      subtitle: values.subtitle ?? "",
      author: values.author ?? "",
      docType: values.docType ?? "custom",
      status: values.status ?? "draft",
      privacy: values.privacy ?? "clan",
      contentJson: values.contentJson ?? DEFAULT_CONTENT_JSON,
      citations: values.citations ?? [],
      wordCount: values.wordCount ?? 0,
      updatedBy: userId,
    })
    .returning(articleBaseColumns);
  const created = rows[0];
  const synced = await syncArticleRefs(
    db,
    organizationId,
    projectId,
    created.id,
    refs,
  );
  return { ...created, ...synced };
}

export async function casUpdateArticle(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  articleId: string,
  userId: string,
  expectedVersion: number,
  values: Omit<UpdateArticleInput, "version">,
  refs?: { personIds: string[]; lineageIds: string[] },
): Promise<ArticleRecord | null> {
  const set: Record<string, unknown> = {
    version: sql`${article.version} + 1`,
    updatedBy: userId,
    updatedAt: sql`clock_timestamp()`,
  };
  if (values.folderId !== undefined) set.folderId = values.folderId;
  if (values.seq !== undefined) set.seq = values.seq;
  if (values.title !== undefined) set.title = values.title;
  if (values.subtitle !== undefined) set.subtitle = values.subtitle;
  if (values.author !== undefined) set.author = values.author;
  if (values.docType !== undefined) set.docType = values.docType;
  if (values.status !== undefined) set.status = values.status;
  if (values.privacy !== undefined) set.privacy = values.privacy;
  if (values.contentJson !== undefined) set.contentJson = values.contentJson;
  if (values.citations !== undefined) set.citations = values.citations;
  if (values.wordCount !== undefined) set.wordCount = values.wordCount;

  const rows = await db
    .update(article)
    .set(set)
    .where(
      and(
        eq(article.projectId, projectId),
        eq(article.id, articleId),
        eq(article.version, expectedVersion),
      ),
    )
    .returning(articleBaseColumns);
  const updated = rows[0];
  if (!updated) return null;

  if (refs) {
    const synced = await syncArticleRefs(
      db,
      organizationId,
      projectId,
      articleId,
      refs,
    );
    return { ...updated, ...synced };
  }

  const [hydrated] = await hydrateArticleRefs(db, projectId, [updated]);
  return hydrated ?? null;
}

export async function deleteArticle(
  db: TxDatabase,
  projectId: string,
  articleId: string,
): Promise<boolean> {
  const rows = await db
    .delete(article)
    .where(and(eq(article.projectId, projectId), eq(article.id, articleId)))
    .returning({ id: article.id });
  return rows.length > 0;
}

export async function listArticleRevisions(
  db: TxDatabase,
  projectId: string,
  articleId: string,
): Promise<ArticleRevisionRecord[]> {
  return db
    .select(revisionColumns)
    .from(articleRevision)
    .where(
      and(
        eq(articleRevision.projectId, projectId),
        eq(articleRevision.articleId, articleId),
      ),
    )
    .orderBy(asc(articleRevision.createdAt), asc(articleRevision.id));
}

export async function getArticleRevision(
  db: TxDatabase,
  projectId: string,
  articleId: string,
  revisionId: string,
): Promise<ArticleRevisionRecord | null> {
  const rows = await db
    .select(revisionColumns)
    .from(articleRevision)
    .where(
      and(
        eq(articleRevision.projectId, projectId),
        eq(articleRevision.articleId, articleId),
        eq(articleRevision.id, revisionId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function insertArticleRevision(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  articleId: string,
  userId: string,
  values: {
    version: number;
    title: string;
    status: ArticleStatus;
    contentJson: ArticleContentJson;
    wordCount: number;
    summary: string;
    authorName: string;
  },
): Promise<ArticleRevisionRecord> {
  const rows = await db
    .insert(articleRevision)
    .values({
      organizationId,
      projectId,
      articleId,
      version: values.version,
      title: values.title,
      status: values.status,
      contentJson: values.contentJson,
      wordCount: values.wordCount,
      summary: values.summary,
      authorName: values.authorName,
      createdBy: userId,
    })
    .returning(revisionColumns);
  return rows[0];
}
