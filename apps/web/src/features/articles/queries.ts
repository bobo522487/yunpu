import { useCallback, useMemo } from 'react';
import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/core';
import type { CreateArticleInput } from '@yunpu/shared';
import { errorMessage } from '../../lib/api';
import { invalidateBooksList } from '../books/queries';
import { useArticleStore } from '../../store/useArticleStore';
import {
  createFolderRequest,
  deleteFolderRequest,
  type FolderDto,
  updateFolderRequest,
} from '../lineage/api';
import { articleDirectoryToTreeItems, buildArticlesByKey } from './adapter';
import {
  type ArticlesDirectoryPayload,
  createArticleRequest,
  createArticleRevisionRequest,
  deleteArticleRequest,
  duplicateArticleRequest,
  fetchArticleRevisions,
  fetchArticlesDirectory,
  restoreArticleRevisionRequest,
} from './api';
import { formatNowTimestamp, makeArticleStorageKey } from './articleData';
import { htmlToContentJson } from './domain/articleContentCodec';
import { defaultArticleLocalDraftStore } from './domain/articleLocalDraft';
import {
  type ArticleSyncHandlers,
  createArticleSync,
  httpArticleKeepaliveAdapter,
  httpArticleSaveAdapter,
} from './domain/articleSync';
import type {
  ArticleDocument,
  ArticleMetaInput,
  ArticleRevision,
} from './types';

export const articlesKeys = {
  all: ['articles'] as const,
  directory: (projectId: string) =>
    ['articles', 'directory', projectId] as const,
  revisions: (projectId: string, articleId: string) =>
    ['articles', 'revisions', projectId, articleId] as const,
};

const EMPTY_COLLAPSED: Record<string, boolean> = {};

const articleSync = createArticleSync(httpArticleSaveAdapter, {
  localDraftStore: defaultArticleLocalDraftStore,
  saveKeepalive: httpArticleKeepaliveAdapter,
});

export function useArticlesDirectoryQuery(projectId: string) {
  return useQuery<ArticlesDirectoryPayload>({
    queryKey: articlesKeys.directory(projectId),
    queryFn: () => fetchArticlesDirectory(projectId),
    enabled: Boolean(projectId),
  });
}

export function useArticleRevisionsQuery(
  projectId: string,
  articleId: string,
  enabled = true,
) {
  return useQuery<ArticleRevision[]>({
    queryKey: articlesKeys.revisions(projectId, articleId),
    queryFn: async () => {
      const data = await fetchArticleRevisions(projectId, articleId);
      return data.revisions;
    },
    enabled: Boolean(projectId && articleId && enabled),
  });
}

export async function invalidateArticlesDirectory(
  queryClient: QueryClient,
  projectId: string,
) {
  await queryClient.invalidateQueries({
    queryKey: articlesKeys.directory(projectId),
  });
}

export async function invalidateArticleRevisions(
  queryClient: QueryClient,
  projectId: string,
  articleId: string,
) {
  await queryClient.invalidateQueries({
    queryKey: articlesKeys.revisions(projectId, articleId),
  });
}

export function useProjectArticlesSnapshot(projectId: string) {
  const collapsedByProject = useArticleStore(
    (s) => s.collapsedFoldersByProject[projectId] ?? EMPTY_COLLAPSED,
  );
  const directoryQuery = useArticlesDirectoryQuery(projectId);

  const folders = useMemo(
    () => directoryQuery.data?.folders ?? [],
    [directoryQuery.data],
  );
  const articles = useMemo(
    () => directoryQuery.data?.articles ?? [],
    [directoryQuery.data],
  );
  const articleTree = useMemo(
    () => articleDirectoryToTreeItems(folders, articles, collapsedByProject),
    [folders, articles, collapsedByProject],
  );
  const articlesByKey = useMemo(
    () => buildArticlesByKey(projectId, articles),
    [projectId, articles],
  );
  const articlesById = useMemo(
    () => new Map<string, ArticleDocument>(articles.map((a) => [a.id, a])),
    [articles],
  );
  const foldersById = useMemo(
    () => new Map<string, FolderDto>(folders.map((f) => [f.id, f])),
    [folders],
  );

  return {
    directory: directoryQuery.data,
    folders,
    articles,
    articleTree,
    articlesByKey,
    articlesById,
    foldersById,
    isLoading: directoryQuery.isPending,
    isError: directoryQuery.isError,
    error: directoryQuery.error,
    refetch: directoryQuery.refetch,
  };
}

function patchArticleInCache(
  queryClient: QueryClient,
  projectId: string,
  nextDoc: ArticleDocument,
  onlyBumpVersionIfNewer = false,
) {
  queryClient.setQueryData<ArticlesDirectoryPayload>(
    articlesKeys.directory(projectId),
    (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        articles: prev.articles.map((item) => {
          if (item.id !== nextDoc.id) return item;
          if (onlyBumpVersionIfNewer) {
            return nextDoc.version > item.version
              ? { ...item, version: nextDoc.version }
              : item;
          }
          return {
            ...item,
            ...nextDoc,
            projectId,
            folderId: nextDoc.folderId ?? item.folderId ?? null,
            contentJson:
              nextDoc.contentJson && typeof nextDoc.contentJson.type === 'string'
                ? { ...nextDoc.contentJson, type: nextDoc.contentJson.type }
                : item.contentJson,
          };
        }),
      };
    },
  );
}

function readArticleFromCache(
  queryClient: QueryClient,
  projectId: string,
  articleId: string,
): ArticleDocument | undefined {
  const cached = queryClient.getQueryData<ArticlesDirectoryPayload>(
    articlesKeys.directory(projectId),
  );
  return cached?.articles.find((a) => a.id === articleId);
}

function nextDefaultArticleFolderName(existing: FolderDto[]): string {
  const taken = new Set(existing.map((f) => f.name));
  const base = '新建文件夹';
  if (!taken.has(base)) return base;
  let seq = 2;
  while (taken.has(`${base} ${seq}`)) {
    seq += 1;
  }
  return `${base} ${seq}`;
}

export function useArticleActions(projectId: string) {
  const queryClient = useQueryClient();
  const selectNode = useArticleStore((s) => s.selectNode);
  const setArticleConflict = useArticleStore((s) => s.setArticleConflict);
  const setSaveError = useArticleStore((s) => s.setSaveError);
  const setSaveStatus = useArticleStore((s) => s.setSaveStatus);
  const setLastSavedAt = useArticleStore((s) => s.setLastSavedAt);

  const buildSyncHandlers = useCallback(
    (targetProjectId: string, articleId: string): ArticleSyncHandlers => ({
      onOptimistic: (article) => {
        patchArticleInCache(queryClient, targetProjectId, article);
        setSaveStatus('saving');
      },
      onSuccess: (article) => {
        patchArticleInCache(queryClient, targetProjectId, article);
        setArticleConflict(null);
        setSaveError(null);
        setSaveStatus('saved');
        setLastSavedAt(article.updatedAt || new Date().toISOString());
        void invalidateArticleRevisions(queryClient, targetProjectId, articleId);
      },
      onNoopSaved: () => {
        setSaveError(null);
        setSaveStatus('saved');
      },
      onSupersededSuccess: (article) => {
        patchArticleInCache(queryClient, targetProjectId, article, true);
      },
      onConflict: (server, local) => {
        setArticleConflict({
          projectId: targetProjectId,
          articleId,
          local,
          server,
        });
        setSaveError(null);
        setSaveStatus('conflict');
      },
      onError: (_expectedVersion, error) => {
        const offline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        setSaveStatus(offline ? 'offline-local' : 'error');
        setSaveError(errorMessage(error));
      },
    }),
    [queryClient, setArticleConflict, setSaveError, setSaveStatus, setLastSavedAt],
  );

  const addFolder = useCallback(
    async (name?: string) => {
      if (!projectId) return null;
      const current =
        queryClient.getQueryData<ArticlesDirectoryPayload>(
          articlesKeys.directory(projectId),
        )?.folders ?? [];
      const folderName = name?.trim() || nextDefaultArticleFolderName(current);
      const { folder } = await createFolderRequest(projectId, {
        name: folderName,
        kind: 'article',
        seq: current.length,
      });
      await invalidateArticlesDirectory(queryClient, projectId);
      return folder.id;
    },
    [projectId, queryClient],
  );

  const addArticle = useCallback(
    async (parentId?: string, meta?: ArticleMetaInput) => {
      if (!projectId) return null;
      const title = meta?.title?.trim() || '未命名谱文';
      const contentHtml =
        meta?.contentHtml ?? `<p>请在此处开始撰写「${title}」正文内容……</p>`;
      const contentJson = meta?.contentJson ?? htmlToContentJson(contentHtml);
      const current =
        queryClient.getQueryData<ArticlesDirectoryPayload>(
          articlesKeys.directory(projectId),
        )?.articles ?? [];

      const payload: CreateArticleInput = {
        folderId: parentId ?? null,
        seq: current.length,
        title,
        subtitle: meta?.subtitle ?? '',
        author: meta?.author ?? '',
        docType: meta?.docType ?? 'custom',
        status: meta?.status ?? 'draft',
        privacy: meta?.privacy ?? 'clan',
        contentJson: contentJson as CreateArticleInput['contentJson'],
        citations: meta?.citations ?? [],
      };
      const { article } = await createArticleRequest(projectId, payload);
      await invalidateArticlesDirectory(queryClient, projectId);
      selectNode(projectId, article.id);
      return article.id;
    },
    [projectId, queryClient, selectNode],
  );

  const noteArticleEdit = useCallback(
    (
      articleId: string,
      readJson: () => JSONContent,
      onDispatched?: () => void,
    ) => {
      if (!projectId) return;
      articleSync.noteEdit({
        projectId,
        articleId,
        readJson,
        readCurrent: () =>
          readArticleFromCache(queryClient, projectId, articleId),
        now: formatNowTimestamp,
        handlers: buildSyncHandlers(projectId, articleId),
        onDispatched: () => {
          onDispatched?.();
        },
      });
    },
    [buildSyncHandlers, projectId, queryClient],
  );

  const flushArticleEdit = useCallback(
    (articleId?: string) => {
      if (projectId && articleId) {
        articleSync.flush(projectId, articleId);
        return;
      }
      articleSync.flush();
    },
    [projectId],
  );

  const flushArticleEditKeepalive = useCallback(
    (articleId?: string) => {
      if (projectId && articleId) {
        return articleSync.flushKeepalive(projectId, articleId);
      }
      return articleSync.flushKeepalive();
    },
    [projectId],
  );

  const clearArticleLocalDraft = useCallback(
    (articleId: string) => {
      if (!projectId) return;
      articleSync.clearLocalDraft(projectId, articleId);
    },
    [projectId],
  );

  const hasPendingArticleEdit = useCallback(
    (articleId?: string) => {
      if (projectId && articleId) {
        return articleSync.hasPending(projectId, articleId);
      }
      return articleSync.hasPending();
    },
    [projectId],
  );

  const retryArticleSave = useCallback(
    (articleId?: string) => {
      if (projectId && articleId) {
        return articleSync.retry(projectId, articleId);
      }
      return articleSync.retry();
    },
    [projectId],
  );

  const hasFailedArticleSave = useCallback(
    (articleId?: string) => {
      if (projectId && articleId) {
        return articleSync.hasFailed(projectId, articleId);
      }
      return articleSync.hasFailed();
    },
    [projectId],
  );

  const updateArticleContent = useCallback(
    (
      articleId: string,
      updates: Partial<ArticleMetaInput> & {
        contentJson?: JSONContent;
      },
    ) => {
      if (!projectId) return;
      const existing = readArticleFromCache(queryClient, projectId, articleId);
      if (!existing) return;

      const mergedUpdates = {
        ...updates,
        title:
          updates.title !== undefined
            ? updates.title
            : existing.title || '未命名谱文',
      };

      articleSync.commitContent({
        projectId,
        articleId,
        existing,
        updates: mergedUpdates,
        updatedAt: formatNowTimestamp(),
        readCurrent: () =>
          readArticleFromCache(queryClient, projectId, articleId),
        handlers: buildSyncHandlers(projectId, articleId),
      });
    },
    [buildSyncHandlers, projectId, queryClient],
  );

  const chooseArticleConflictResolution = useCallback(
    (choice: 'keep-local' | 'take-server') => {
      const conflict = useArticleStore.getState().articleConflict;
      if (!conflict || conflict.projectId !== projectId) return;

      articleSync.resolveConflict({
        projectId: conflict.projectId,
        articleId: conflict.articleId,
        choice,
        local: conflict.local,
        server: conflict.server,
        readCurrent: () =>
          readArticleFromCache(
            queryClient,
            conflict.projectId,
            conflict.articleId,
          ),
        handlers: buildSyncHandlers(conflict.projectId, conflict.articleId),
      });

      setArticleConflict(null);
    },
    [buildSyncHandlers, projectId, queryClient, setArticleConflict],
  );

  const updateArticleMeta = useCallback(
    async (articleId: string, meta: ArticleMetaInput) => {
      if (!projectId) return;
      const existing = readArticleFromCache(queryClient, projectId, articleId);
      if (!existing) return;

      articleSync.commitMeta({
        projectId,
        articleId,
        existing,
        meta: {
          title: meta.title?.trim() || existing.title || '未命名谱文',
          ...(meta.subtitle !== undefined ? { subtitle: meta.subtitle } : {}),
          ...(meta.author !== undefined ? { author: meta.author } : {}),
          ...(meta.status !== undefined ? { status: meta.status } : {}),
          ...(meta.privacy !== undefined ? { privacy: meta.privacy } : {}),
          ...(meta.citations !== undefined ? { citations: meta.citations } : {}),
          ...(meta.docType !== undefined ? { docType: meta.docType } : {}),
        },
        updatedAt: formatNowTimestamp(),
        readCurrent: () =>
          readArticleFromCache(queryClient, projectId, articleId),
        handlers: buildSyncHandlers(projectId, articleId),
      });

      await articleSync.whenIdle(projectId, articleId);
    },
    [buildSyncHandlers, projectId, queryClient],
  );

  const renameNode = useCallback(
    async (id: string, name: string) => {
      const clean = name.trim();
      if (!clean || !projectId) return;
      const cached = queryClient.getQueryData<ArticlesDirectoryPayload>(
        articlesKeys.directory(projectId),
      );
      const isFolder = cached?.folders.some((f) => f.id === id);
      if (isFolder) {
        await updateFolderRequest(projectId, id, { name: clean });
        await invalidateArticlesDirectory(queryClient, projectId);
        return;
      }
      const existing = cached?.articles.find((a) => a.id === id);
      if (!existing) return;

      articleSync.commitMeta({
        projectId,
        articleId: id,
        existing,
        meta: { title: clean },
        updatedAt: formatNowTimestamp(),
        readCurrent: () => readArticleFromCache(queryClient, projectId, id),
        handlers: buildSyncHandlers(projectId, id),
      });

      await articleSync.whenIdle(projectId, id);
    },
    [buildSyncHandlers, projectId, queryClient],
  );

  const duplicateNode = useCallback(
    async (id: string) => {
      if (!projectId) return;
      const cached = queryClient.getQueryData<ArticlesDirectoryPayload>(
        articlesKeys.directory(projectId),
      );
      const isArticle = cached?.articles.some((a) => a.id === id);
      if (!isArticle) return;
      const { article } = await duplicateArticleRequest(projectId, id);
      await invalidateArticlesDirectory(queryClient, projectId);
      selectNode(projectId, article.id);
    },
    [projectId, queryClient, selectNode],
  );

  const removeNode = useCallback(
    async (id: string) => {
      if (!projectId) return;
      const cached = queryClient.getQueryData<ArticlesDirectoryPayload>(
        articlesKeys.directory(projectId),
      );
      const isFolder = cached?.folders.some((f) => f.id === id);
      if (isFolder) {
        await deleteFolderRequest(projectId, id);
        // 同步将夹内谱文在本地缓存中移回根目录，避免刷新前短暂消失 (#691)
        queryClient.setQueryData<ArticlesDirectoryPayload>(
          articlesKeys.directory(projectId),
          (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              folders: prev.folders.filter((f) => f.id !== id),
              articles: prev.articles.map((a) =>
                a.folderId === id ? { ...a, folderId: null } : a,
              ),
            };
          },
        );
        await invalidateArticlesDirectory(queryClient, projectId);
      } else {
        articleSync.invalidate(projectId, id);
        await deleteArticleRequest(projectId, id);
        await Promise.all([
          invalidateArticlesDirectory(queryClient, projectId),
          invalidateBooksList(queryClient, projectId),
        ]);
      }
    },
    [projectId, queryClient],
  );

  const recordRevision = useCallback(
    async (articleId: string, summary: string, authorName: string) => {
      if (!projectId) return;
      await createArticleRevisionRequest(projectId, articleId, {
        summary,
        authorName,
      });
      await invalidateArticleRevisions(queryClient, projectId, articleId);
    },
    [projectId, queryClient],
  );

  const restoreRevision = useCallback(
    async (articleId: string, revisionId: string, authorName: string) => {
      if (!projectId) return;
      const existing = readArticleFromCache(queryClient, projectId, articleId);
      if (!existing) return;
      articleSync.invalidate(projectId, articleId);
      const res = await restoreArticleRevisionRequest(
        projectId,
        articleId,
        revisionId,
        {
          version: existing.version,
          authorName,
        },
      );
      patchArticleInCache(queryClient, projectId, res.article);
      await Promise.all([
        invalidateArticlesDirectory(queryClient, projectId),
        invalidateArticleRevisions(queryClient, projectId, articleId),
      ]);
    },
    [projectId, queryClient],
  );

  return {
    addFolder,
    addArticle,
    noteArticleEdit,
    flushArticleEdit,
    flushArticleEditKeepalive,
    clearArticleLocalDraft,
    hasPendingArticleEdit,
    retryArticleSave,
    hasFailedArticleSave,
    updateArticleContent,
    chooseArticleConflictResolution,
    updateArticleMeta,
    renameNode,
    duplicateNode,
    removeNode,
    recordRevision,
    restoreRevision,
  };
}

export { makeArticleStorageKey };
