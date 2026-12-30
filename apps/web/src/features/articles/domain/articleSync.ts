import type { JSONContent } from '@tiptap/core';
import { type ArticleWriteRequest, saveArticleRemote } from '../api';
import { formatNowTimestamp, makeArticleStorageKey } from '../articleData';
import type { ArticleDocument, ArticleMetaInput } from '../types';
import {
  extractArticleMetrics,
  persistableContentJson,
} from './articleContentCodec';

export type ArticleSaveResult =
  | { ok: true; article: ArticleDocument }
  | { ok: false; status: 409; server: ArticleDocument };

export type ArticleSavePort = (
  request: ArticleWriteRequest,
) => Promise<ArticleSaveResult>;

export const httpArticleSaveAdapter: ArticleSavePort = (request) => {
  if (!request.projectId) {
    return Promise.reject(new Error('缺少 projectId'));
  }
  return saveArticleRemote(request.projectId, request);
};

export interface ArticleSyncOptions {
  delayMs?: number;
  schedule?: (fn: () => void, ms: number) => number;
  cancel?: (handle: number) => void;
}

export type ArticleSyncHandlers = {
  onOptimistic?: (article: ArticleDocument) => void;
  onSuccess: (article: ArticleDocument) => void;
  onConflict: (server: ArticleDocument, local: ArticleDocument) => void;
  onSupersededSuccess?: (article: ArticleDocument) => void;
  onError?: (expectedVersion: number, error?: unknown) => void;
};

export type ContentUpdates = Partial<ArticleMetaInput> & {
  contentJson?: JSONContent;
};

export type MetaUpdates = Partial<
  Omit<ArticleMetaInput, 'contentJson' | 'contentHtml'>
>;

export type NoteEditInput = {
  projectId: string;
  articleId: string;
  readJson: () => JSONContent;
  readCurrent: () => ArticleDocument | undefined;
  now?: () => string;
  handlers: ArticleSyncHandlers;
  onDispatched?: (doc: ArticleDocument) => void;
};

export type CommitContentInput = {
  projectId: string;
  articleId: string;
  existing: ArticleDocument | undefined;
  updates: ContentUpdates;
  updatedAt: string;
  readCurrent: () => ArticleDocument | undefined;
  handlers: ArticleSyncHandlers;
};

export type CommitMetaInput = {
  projectId: string;
  articleId: string;
  existing: ArticleDocument | undefined;
  meta: MetaUpdates;
  updatedAt: string;
  readCurrent: () => ArticleDocument | undefined;
  handlers: ArticleSyncHandlers;
};

export type ResolveConflictInput = {
  projectId: string;
  articleId: string;
  choice: 'keep-local' | 'take-server';
  local: ArticleDocument;
  server: ArticleDocument;
  readCurrent: () => ArticleDocument | undefined;
  handlers: ArticleSyncHandlers;
};

function buildNextDocument(
  existing: ArticleDocument | undefined,
  articleId: string,
  updates: ContentUpdates,
  updatedAt: string,
): ArticleDocument {
  // Sanitize AST and extract metrics at most once per save, only when contentJson changed.
  const hasNewContent = updates.contentJson !== undefined;
  const contentJson = hasNewContent
    ? persistableContentJson(updates.contentJson!)
    : existing?.contentJson;
  const metrics = hasNewContent && contentJson
    ? extractArticleMetrics(contentJson)
    : null;

  return {
    ...(existing ?? {}),
    id: articleId,
    title: updates.title ?? existing?.title ?? '未命名谱文',
    subtitle: updates.subtitle ?? existing?.subtitle ?? '',
    author: updates.author ?? existing?.author ?? '',
    docType: updates.docType ?? existing?.docType ?? 'custom',
    status: updates.status ?? existing?.status ?? 'draft',
    privacy: updates.privacy ?? existing?.privacy ?? 'clan',
    contentJson,
    linkedPersonIds: metrics?.linkedPersonIds ?? existing?.linkedPersonIds ?? [],
    linkedChartIds: metrics?.linkedChartIds ?? existing?.linkedChartIds ?? [],
    citations: updates.citations ?? existing?.citations ?? [],
    // Per ADR-0014, client never bumps version locally; server is authoritative.
    version: existing ? existing.version : 1,
    wordCount: metrics?.wordCount ?? existing?.wordCount ?? 0,
    updatedAt,
  };
}

function buildWriteRequest(
  projectId: string,
  articleId: string,
  fallback: ArticleDocument,
  readCurrent: () => ArticleDocument | undefined,
): ArticleWriteRequest {
  const current = readCurrent() ?? fallback;
  const acceptedVersion = current.version;
  return {
    projectId,
    articleId,
    expectedVersion: acceptedVersion,
    article: { ...current, version: acceptedVersion },
  };
}

export function createArticleSync(
  save: ArticleSavePort,
  options?: ArticleSyncOptions,
) {
  const delayMs = options?.delayMs ?? 800;
  const schedule =
    options?.schedule ??
    ((fn: () => void, ms: number) =>
      globalThis.setTimeout(fn, ms) as unknown as number);
  const cancel =
    options?.cancel ??
    ((handle: number) => {
      globalThis.clearTimeout(handle);
    });

  const attemptIdByKey = new Map<string, number>();
  const chainByKey = new Map<string, Promise<void>>();
  const latestByKey = new Map<
    string,
    {
      attemptId: number;
      fallback: ArticleDocument;
      readCurrent: () => ArticleDocument | undefined;
      readRequest: () => ArticleWriteRequest;
      handlers: ArticleSyncHandlers;
    }
  >();
  const pendingByKey = new Map<string, NoteEditInput>();
  const timerByKey = new Map<string, number>();
  const failedKeys = new Set<string>();

  function bump(key: string): number {
    const next = (attemptIdByKey.get(key) ?? 0) + 1;
    attemptIdByKey.set(key, next);
    return next;
  }

  function clearPendingTimer(key: string) {
    const handle = timerByKey.get(key);
    if (handle !== undefined) {
      cancel(handle);
      timerByKey.delete(key);
    }
  }

  function cancelPending(key: string) {
    clearPendingTimer(key);
    pendingByKey.delete(key);
  }

  function enqueue(
    key: string,
    attemptId: number,
    fallback: ArticleDocument,
    readCurrent: () => ArticleDocument | undefined,
    handlers: ArticleSyncHandlers,
    resolveRequest: () => ArticleWriteRequest,
  ) {
    attemptIdByKey.set(key, attemptId);
    latestByKey.set(key, {
      attemptId,
      fallback,
      readCurrent,
      readRequest: resolveRequest,
      handlers,
    });
    const previous = chainByKey.get(key) ?? Promise.resolve();
    const next = previous
      .then(async () => {
        if (attemptIdByKey.get(key) !== attemptId) return;
        const latest = latestByKey.get(key);
        if (!latest || latest.attemptId !== attemptId) return;
        const outbound = latest.readRequest();
        const expectedVersion = outbound.expectedVersion;
        let result: ArticleSaveResult;
        try {
          result = await save(outbound);
        } catch (error) {
          if (attemptIdByKey.get(key) === attemptId) {
            failedKeys.add(key);
            latest.handlers.onError?.(expectedVersion, error);
          }
          return;
        }
        const stillCurrent = attemptIdByKey.get(key) === attemptId;
        if (!stillCurrent) {
          if (result.ok) {
            failedKeys.delete(key);
            const newest = latestByKey.get(key);
            newest?.handlers.onSupersededSuccess?.(result.article);
          }
          return;
        }
        if (result.ok) {
          failedKeys.delete(key);
          latest.handlers.onSuccess(result.article);
          return;
        }
        failedKeys.delete(key);
        const local = latest.readCurrent() ?? latest.fallback;
        latest.handlers.onConflict(result.server, local);
      })
      .catch(() => undefined);
    chainByKey.set(key, next);
  }

  function commitContentInternal(input: CommitContentInput): ArticleDocument {
    const key = makeArticleStorageKey(input.projectId, input.articleId);
    if (input.updates.contentJson !== undefined) {
      cancelPending(key);
    } else if (pendingByKey.has(key)) {
      flushKey(key);
    }
    const base = input.readCurrent() ?? input.existing;
    const doc = buildNextDocument(
      base,
      input.articleId,
      input.updates,
      input.updatedAt,
    );
    input.handlers.onOptimistic?.(doc);
    const attemptId = bump(key);
    const resolveRequest = () =>
      buildWriteRequest(input.projectId, input.articleId, doc, input.readCurrent);
    enqueue(key, attemptId, doc, input.readCurrent, input.handlers, resolveRequest);
    return doc;
  }

  function flushKey(key: string): ArticleDocument | null {
    clearPendingTimer(key);
    const pending = pendingByKey.get(key);
    if (!pending) return null;
    pendingByKey.delete(key);
    const contentJson = pending.readJson();
    const doc = commitContentInternal({
      projectId: pending.projectId,
      articleId: pending.articleId,
      existing: pending.readCurrent(),
      updates: { contentJson },
      updatedAt: pending.now ? pending.now() : formatNowTimestamp(),
      readCurrent: pending.readCurrent,
      handlers: pending.handlers,
    });
    pending.onDispatched?.(doc);
    return doc;
  }

  return {
    noteEdit(input: NoteEditInput) {
      const key = makeArticleStorageKey(input.projectId, input.articleId);
      pendingByKey.set(key, input);
      clearPendingTimer(key);
      const handle = schedule(() => {
        timerByKey.delete(key);
        flushKey(key);
      }, delayMs);
      timerByKey.set(key, handle);
    },

    commitContent(input: CommitContentInput): ArticleDocument {
      return commitContentInternal(input);
    },

    commitMeta(input: CommitMetaInput): ArticleDocument {
      const key = makeArticleStorageKey(input.projectId, input.articleId);
      if (pendingByKey.has(key)) {
        flushKey(key);
      }
      const base = input.readCurrent() ?? input.existing;
      const normalizedMeta: MetaUpdates = {
        ...input.meta,
        ...(input.meta.title !== undefined
          ? { title: input.meta.title.trim() || base?.title || '未命名谱文' }
          : {}),
      };
      const doc = buildNextDocument(
        base,
        input.articleId,
        normalizedMeta,
        input.updatedAt,
      );
      input.handlers.onOptimistic?.(doc);
      const attemptId = bump(key);
      const resolveRequest = () =>
        buildWriteRequest(input.projectId, input.articleId, doc, input.readCurrent);
      enqueue(key, attemptId, doc, input.readCurrent, input.handlers, resolveRequest);
      return doc;
    },

    flush(projectId?: string, articleId?: string): ArticleDocument | null {
      if (projectId !== undefined && articleId !== undefined) {
        return flushKey(makeArticleStorageKey(projectId, articleId));
      }
      let last: ArticleDocument | null = null;
      for (const key of Array.from(pendingByKey.keys())) {
        const flushed = flushKey(key);
        if (flushed) last = flushed;
      }
      return last;
    },

    hasPending(projectId?: string, articleId?: string): boolean {
      if (projectId !== undefined && articleId !== undefined) {
        return pendingByKey.has(makeArticleStorageKey(projectId, articleId));
      }
      return pendingByKey.size > 0;
    },

    resolveConflict(input: ResolveConflictInput): ArticleDocument {
      const key = makeArticleStorageKey(input.projectId, input.articleId);
      cancelPending(key);
      if (input.choice === 'take-server') {
        bump(key);
        input.handlers.onOptimistic?.(input.server);
        return input.server;
      }
      const resolved: ArticleDocument = {
        ...input.local,
        version: input.server.version,
      };
      input.handlers.onOptimistic?.(resolved);
      const attemptId = bump(key);
      const resolveRequest = () =>
        buildWriteRequest(
          input.projectId,
          input.articleId,
          resolved,
          input.readCurrent,
        );
      enqueue(
        key,
        attemptId,
        resolved,
        input.readCurrent,
        input.handlers,
        resolveRequest,
      );
      return resolved;
    },

    retry(projectId?: string, articleId?: string): boolean {
      const keys =
        projectId !== undefined && articleId !== undefined
          ? [makeArticleStorageKey(projectId, articleId)]
          : Array.from(failedKeys);
      let triggered = false;
      for (const key of keys) {
        if (!failedKeys.has(key)) continue;
        const latest = latestByKey.get(key);
        if (!latest) {
          failedKeys.delete(key);
          continue;
        }
        failedKeys.delete(key);
        const attemptId = bump(key);
        enqueue(
          key,
          attemptId,
          latest.fallback,
          latest.readCurrent,
          latest.handlers,
          latest.readRequest,
        );
        triggered = true;
      }
      return triggered;
    },

    hasFailed(projectId?: string, articleId?: string): boolean {
      if (projectId !== undefined && articleId !== undefined) {
        return failedKeys.has(makeArticleStorageKey(projectId, articleId));
      }
      return failedKeys.size > 0;
    },

    invalidate(projectId: string, articleId: string) {
      const key = makeArticleStorageKey(projectId, articleId);
      cancelPending(key);
      failedKeys.delete(key);
      bump(key);
    },

    async whenIdle(projectId: string, articleId: string): Promise<void> {
      const key = makeArticleStorageKey(projectId, articleId);
      for (;;) {
        const current = chainByKey.get(key);
        if (!current) return;
        await current;
        if (chainByKey.get(key) === current) return;
      }
    },

    dispose() {
      for (const key of Array.from(timerByKey.keys())) {
        clearPendingTimer(key);
      }
      pendingByKey.clear();
    },
  };
}
