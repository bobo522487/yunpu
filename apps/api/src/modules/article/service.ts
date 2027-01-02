import type {
  ArticleContentJson,
  CreateArticleInput,
  CreateArticleRevisionInput,
  ListArticlesQuery,
  RestoreArticleRevisionInput,
  UpdateArticleInput,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { AppError, notFound } from "../../lib/errors";
import { cascadePruneBookSectionsInTx } from "../book/service";
import {
  type FolderRecord,
  folderExistsInTx,
  listFoldersInTx,
} from "../folder/service";
import { recordArticlePublishedActivity } from "../project/family-reminders";
import {
  AUTO_REVISION_INTERVAL_MS,
  MAX_AUTO_REVISIONS_PER_ARTICLE,
  shouldCreateAutoRevision,
} from "./auto-revision";
import {
  type ArticleRecord,
  type ArticleRevisionRecord,
  casUpdateArticle,
  deleteArticle,
  getArticle,
  getArticleRevision,
  getLatestArticleRevision,
  insertArticle,
  insertArticleRevision,
  listArticleRevisions,
  listArticles,
  pruneOldAutoArticleRevisions,
} from "./queries";

export type { ArticleRecord, ArticleRevisionRecord };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 从谱文 AST（content_json）提取合法的人物与世系 UUID 引用，作为关联表唯一真源。 */
function extractArticleRefIds(contentJson: ArticleContentJson | undefined): {
  personIds: string[];
  lineageIds: string[];
} {
  const personSet = new Set<string>();
  const lineageSet = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (
      record.type === "personMention" &&
      record.attrs &&
      typeof record.attrs === "object"
    ) {
      const attrs = record.attrs as Record<string, unknown>;
      const personId =
        typeof attrs.personId === "string" ? attrs.personId.trim() : "";
      const chartId =
        typeof attrs.chartId === "string" ? attrs.chartId.trim() : "";
      if (UUID_RE.test(personId)) personSet.add(personId);
      if (UUID_RE.test(chartId)) lineageSet.add(chartId);
    }
    if (Array.isArray(record.content)) {
      for (const child of record.content) visit(child);
    }
  };
  visit(contentJson);
  return {
    personIds: [...personSet],
    lineageIds: [...lineageSet],
  };
}

export {
  AUTO_REVISION_INTERVAL_MS,
  MAX_AUTO_REVISIONS_PER_ARTICLE,
  shouldCreateAutoRevision,
};

async function maybeRecordAutoRevisionInTx(
  db: TxDatabase,
  projectId: string,
  articleId: string,
  userId: string,
  updated: ArticleRecord,
): Promise<void> {
  const latest = await getLatestArticleRevision(db, projectId, articleId);
  if (
    !shouldCreateAutoRevision({
      latest,
      nextContentJson: updated.contentJson,
    })
  ) {
    return;
  }
  await insertArticleRevision(db, projectId, articleId, userId, {
    version: updated.version,
    kind: "auto",
    title: updated.title,
    status: updated.status,
    contentJson: updated.contentJson,
    wordCount: updated.wordCount,
    summary: "自动快照",
    authorName: "自动保存",
  });
  await pruneOldAutoArticleRevisions(
    db,
    projectId,
    articleId,
    MAX_AUTO_REVISIONS_PER_ARTICLE,
  );
}

function articleVersionConflict(current: ArticleRecord): AppError {
  return new AppError(
    "VERSION_CONFLICT",
    "谱文已被他人修改，请刷新后重试",
    409,
    {
      article: current,
    },
  );
}

export async function listArticleDirectoryForProject(
  userId: string,
  projectId: string,
  query?: ListArticlesQuery,
): Promise<{ folders: FolderRecord[]; articles: ArticleRecord[] }> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const folders = await listFoldersInTx(db, projectId, "article");
    const articles = await listArticles(db, projectId, query);
    return { folders, articles };
  });
}

export async function getArticleForProject(
  userId: string,
  projectId: string,
  articleId: string,
): Promise<ArticleRecord> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const found = await getArticle(db, projectId, articleId);
    if (!found) throw notFound();
    return found;
  });
}

/** Caller-owned tx: insert an Article and sync its AST person/lineage refs. */
export async function createArticleInTx(
  db: TxDatabase,
  projectId: string,
  userId: string,
  input: CreateArticleInput,
): Promise<ArticleRecord> {
  const refs = extractArticleRefIds(input.contentJson);
  return insertArticle(db, projectId, userId, input, refs);
}

export async function createArticleForProject(
  userId: string,
  projectId: string,
  input: CreateArticleInput,
): Promise<ArticleRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    if (input.folderId) {
      const exists = await folderExistsInTx(
        db,
        projectId,
        input.folderId,
        "article",
      );
      if (!exists) throw notFound();
    }
    const refs = extractArticleRefIds(input.contentJson);
    const created = await insertArticle(db, projectId, userId, input, refs);
    await recordArticlePublishedActivity(db, {
      projectId,
      articleId: created.id,
      articleTitle: created.title,
      actorUserId: userId,
    });
    return created;
  });
}

export async function updateArticleForProject(
  userId: string,
  projectId: string,
  articleId: string,
  input: UpdateArticleInput,
): Promise<ArticleRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const { version, ...values } = input;
    if (values.folderId) {
      const exists = await folderExistsInTx(
        db,
        projectId,
        values.folderId,
        "article",
      );
      if (!exists) throw notFound();
    }

    const refs =
      values.contentJson !== undefined
        ? extractArticleRefIds(values.contentJson)
        : undefined;
    const updated = await casUpdateArticle(
      db,
      projectId,
      articleId,
      userId,
      version,
      values,
      refs,
    );
    if (updated) {
      if (values.contentJson !== undefined) {
        await maybeRecordAutoRevisionInTx(
          db,
          projectId,
          articleId,
          userId,
          updated,
        );
      }
      return updated;
    }

    const existing = await getArticle(db, projectId, articleId);
    if (existing) {
      throw articleVersionConflict(existing);
    }
    throw notFound();
  });
}

export async function duplicateArticleForProject(
  userId: string,
  projectId: string,
  articleId: string,
): Promise<ArticleRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const source = await getArticle(db, projectId, articleId);
    if (!source) throw notFound();

    return insertArticle(
      db,
      projectId,
      userId,
      {
        folderId: source.folderId,
        seq: source.seq + 1,
        title: `${source.title} (副本)`,
        subtitle: source.subtitle,
        author: source.author,
        docType: source.docType,
        status: source.status,
        privacy: source.privacy,
        contentJson: source.contentJson,
        citations: source.citations,
        wordCount: source.wordCount,
      },
      extractArticleRefIds(source.contentJson),
    );
  });
}

export async function deleteArticleForProject(
  userId: string,
  projectId: string,
  articleId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", async ({ db }) => {
    const deleted = await deleteArticle(db, projectId, articleId);
    if (!deleted) throw notFound();
    await cascadePruneBookSectionsInTx(db, projectId, { articleId });
  });
}

export async function listArticleRevisionsForProject(
  userId: string,
  projectId: string,
  articleId: string,
): Promise<ArticleRevisionRecord[]> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const found = await getArticle(db, projectId, articleId);
    if (!found) throw notFound();
    return listArticleRevisions(db, projectId, articleId);
  });
}

export async function createArticleRevisionForProject(
  userId: string,
  projectId: string,
  articleId: string,
  input: CreateArticleRevisionInput,
): Promise<ArticleRevisionRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const current = await getArticle(db, projectId, articleId);
    if (!current) throw notFound();

    return insertArticleRevision(db, projectId, articleId, userId, {
      version: current.version,
      kind: "manual",
      title: current.title,
      status: current.status,
      contentJson: current.contentJson,
      wordCount: current.wordCount,
      summary: input.summary?.trim() || "手动记入修订",
      authorName: input.authorName?.trim() || "家族编委会",
    });
  });
}

export async function restoreArticleRevisionForProject(
  userId: string,
  projectId: string,
  articleId: string,
  revisionId: string,
  input: RestoreArticleRevisionInput,
): Promise<{ article: ArticleRecord; revision: ArticleRevisionRecord }> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const targetRev = await getArticleRevision(
      db,
      projectId,
      articleId,
      revisionId,
    );
    if (!targetRev) throw notFound();

    const restored = await casUpdateArticle(
      db,
      projectId,
      articleId,
      userId,
      input.version,
      {
        title: targetRev.title,
        status: targetRev.status,
        contentJson: targetRev.contentJson,
        wordCount: targetRev.wordCount,
      },
      extractArticleRefIds(targetRev.contentJson),
    );
    if (!restored) {
      const existing = await getArticle(db, projectId, articleId);
      if (existing) throw articleVersionConflict(existing);
      throw notFound();
    }

    const revision = await insertArticleRevision(
      db,
      projectId,
      articleId,
      userId,
      {
        version: restored.version,
        kind: "manual",
        title: restored.title,
        status: restored.status,
        contentJson: restored.contentJson,
        wordCount: restored.wordCount,
        summary: `回滚至版本 ${targetRev.version}`,
        authorName: input.authorName?.trim() || "家族编委会",
      },
    );

    return { article: restored, revision };
  });
}
