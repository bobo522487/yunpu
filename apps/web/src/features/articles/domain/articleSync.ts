import type { JSONContent } from '@tiptap/core';
import {
  type ArticleWriteRequest,
  saveArticleKeepalive,
  saveArticleRemote,
} from '../api';
import { formatNowTimestamp, makeArticleStorageKey } from '../articleData';
import type { ArticleDocument, ArticleMetaInput } from '../types';
import {
  extractArticleMetrics,
  persistableContentJson,
} from './articleContentCodec';
import {
  type ArticleLocalDraftStore,
  buildArticleContentFingerprint,
  buildLocalDraftRecord,
} from './articleLocalDraft';

export type ArticleSaveResult =
  | { ok: true; article: ArticleDocument }
  | { ok: false; status: 409; server: ArticleDocument };

export type ArticleSavePort = (
  request: ArticleWriteRequest,
) => Promise<ArticleSaveResult>;

export type ArticleKeepaliveSavePort = (
  request: ArticleWriteRequest,
) => boolean;

export const httpArticleSaveAdapter: ArticleSavePort = (request) => {
  if (!request.projectId) {
    return Promise.reject(new Error('缺少 projectId'));
  }
  return saveArticleRemote(request.projectId, request);
};

export const httpArticleKeepaliveAdapter: ArticleKeepaliveSavePort = (
  request,
) => {
  if (!request.projectId) return false;
  return saveArticleKeepalive(request.projectId, request);
};

export const DEFAULT_ARTICLE_CLOUD_DEBOUNCE_MS = 1500;
export const DEFAULT_ARTICLE_CLOUD_MAX_WAIT_MS = 10_000;
export const DEFAULT_ARTICLE_LOCAL_DRAFT_DEBOUNCE_MS = 300;

export interface ArticleSyncOptions {
  /** 云端自动保存防抖间隔，默认 1500ms（ADR-0247） */
  delayMs?: number;
  /** 连续编辑时的云端最大等待上限，默认 10000ms（ADR-0247） */
  maxWaitMs?: number;
  /** 浏览器本地草稿防抖落盘间隔，默认 300ms（ADR-0247） */
  localDraftDelayMs?: number;
  /** 可选本地草稿存储适配器（IndexedDB / 内存测试桩） */
  localDraftStore?: ArticleLocalDraftStore;
  /** 可选离页 keepalive 写回适配器 */
  saveKeepalive?: ArticleKeepaliveSavePort;
  schedule?: (fn: () => void, ms: number) => number;
  cancel?: (handle: number) => void;
}

export type ArticleSyncHandlers = {
  onOptimistic?: (article: ArticleDocument) => void;
  onSuccess: (article: ArticleDocument) => void;
  onConflict: (server: ArticleDocument, local: ArticleDocument) => void;
  onSupersededSuccess?: (article: ArticleDocument) => void;
  onError?: (expectedVersion: number, error?: unknown) => void;
  /** 内容与上次已保存快照一致、跳过网络请求时触发 */
  onNoopSaved?: () => void;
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
  const metrics =
    hasNewContent && contentJson ? extractArticleMetrics(contentJson) : null;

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
  const delayMs = options?.delayMs ?? DEFAULT_ARTICLE_CLOUD_DEBOUNCE_MS;
  const useMaxWait =
    options?.maxWaitMs !== undefined || options?.schedule === undefined;
  const maxWaitMs = options?.maxWaitMs ?? DEFAULT_ARTICLE_CLOUD_MAX_WAIT_MS;
  const localDraftDelayMs =
    options?.localDraftDelayMs ?? DEFAULT_ARTICLE_LOCAL_DRAFT_DEBOUNCE_MS;
  const localDraftStore = options?.localDraftStore;
  const saveKeepalive = options?.saveKeepalive;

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
  const maxWaitTimerByKey = new Map<string, number>();
  const localDraftTimerByKey = new Map<string, number>();
  const lastSavedContentFpByKey = new Map<string, string>();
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

  function clearMaxWaitTimer(key: string) {
    const handle = maxWaitTimerByKey.get(key);
    if (handle !== undefined) {
      cancel(handle);
      maxWaitTimerByKey.delete(key);
    }
  }

  function clearLocalDraftTimer(key: string) {
    const handle = localDraftTimerByKey.get(key);
    if (handle !== undefined) {
      cancel(handle);
      localDraftTimerByKey.delete(key);
    }
  }

  function clearAllTimers(key: string) {
    clearPendingTimer(key);
    clearMaxWaitTimer(key);
    clearLocalDraftTimer(key);
  }

  function cancelPending(key: string) {
    clearAllTimers(key);
    pendingByKey.delete(key);
  }

  function persistLocalDraftNow(input: NoteEditInput) {
    if (!localDraftStore) return;
    try {
      const current = input.readCurrent();
      const record = buildLocalDraftRecord({
        projectId: input.projectId,
        articleId: input.articleId,
        baseVersion: current?.version ?? 1,
        title: current?.title ?? '未命名谱文',
        contentJson: input.readJson(),
      });
      void localDraftStore.put(record).catch(() => undefined);
    } catch {
      // ignore local draft read/write errors
    }
  }

  function clearLocalDraftAsync(key: string) {
    if (!localDraftStore) return;
    void localDraftStore.delete(key).catch(() => undefined);
  }

  function recordSavedFingerprint(key: string, doc: ArticleDocument) {
    if (doc.contentJson) {
      lastSavedContentFpByKey.set(
        key,
        buildArticleContentFingerprint(doc.contentJson),
      );
    }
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
            recordSavedFingerprint(key, result.article);
            const newest = latestByKey.get(key);
            newest?.handlers.onSupersededSuccess?.(result.article);
          }
          return;
        }
        if (result.ok) {
          failedKeys.delete(key);
          recordSavedFingerprint(key, result.article);
          if (!pendingByKey.has(key)) {
            clearLocalDraftAsync(key);
          }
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
    enqueue(
      key,
      attemptId,
      doc,
      input.readCurrent,
      input.handlers,
      resolveRequest,
    );
    return doc;
  }

  function flushKey(key: string): ArticleDocument | null {
    clearAllTimers(key);
    const pending = pendingByKey.get(key);
    if (!pending) return null;
    pendingByKey.delete(key);
    const contentJson = pending.readJson();
    const existing = pending.readCurrent();

    // 内容指纹去重（ADR-0247）：正文与上次已确认版本完全一致且无失败重发时，跳过无效网络请求
    const nextFp = buildArticleContentFingerprint(contentJson);
    const knownSavedFp =
      lastSavedContentFpByKey.get(key) ??
      (existing?.contentJson
        ? buildArticleContentFingerprint(existing.contentJson)
        : undefined);
    if (knownSavedFp && nextFp === knownSavedFp && !failedKeys.has(key)) {
      clearLocalDraftAsync(key);
      if (existing) {
        pending.onDispatched?.(existing);
      }
      pending.handlers.onNoopSaved?.();
      return existing ?? null;
    }

    const doc = commitContentInternal({
      projectId: pending.projectId,
      articleId: pending.articleId,
      existing,
      updates: { contentJson },
      updatedAt: pending.now ? pending.now() : formatNowTimestamp(),
      readCurrent: pending.readCurrent,
      handlers: pending.handlers,
    });
    pending.onDispatched?.(doc);
    return doc;
  }

  function flushKeyKeepalive(key: string): boolean {
    const pending = pendingByKey.get(key);
    if (!pending) return false;

    // 无论 keepalive 是否发出，先尽最大努力写入本地草稿防崩
    persistLocalDraftNow(pending);

    if (!saveKeepalive) {
      return flushKey(key) !== null;
    }

    clearAllTimers(key);
    pendingByKey.delete(key);
    const contentJson = pending.readJson();
    const existing = pending.readCurrent();
    const nextFp = buildArticleContentFingerprint(contentJson);
    const knownSavedFp =
      lastSavedContentFpByKey.get(key) ??
      (existing?.contentJson
        ? buildArticleContentFingerprint(existing.contentJson)
        : undefined);
    if (knownSavedFp && nextFp === knownSavedFp && !failedKeys.has(key)) {
      clearLocalDraftAsync(key);
      return false;
    }

    const doc = buildNextDocument(
      existing,
      pending.articleId,
      { contentJson },
      pending.now ? pending.now() : formatNowTimestamp(),
    );
    const request: ArticleWriteRequest = {
      projectId: pending.projectId,
      articleId: pending.articleId,
      expectedVersion: doc.version,
      article: doc,
    };
    const dispatched = saveKeepalive(request);
    if (!dispatched) {
      // Payload 超过 60KB keepalive 限制时，降级走普通异步队列（本地草稿已落盘兜底）
      const attemptId = bump(key);
      enqueue(
        key,
        attemptId,
        doc,
        pending.readCurrent,
        pending.handlers,
        () =>
          buildWriteRequest(
            pending.projectId,
            pending.articleId,
            doc,
            pending.readCurrent,
          ),
      );
    }
    pending.onDispatched?.(doc);
    return true;
  }

  return {
    noteEdit(input: NoteEditInput) {
      const key = makeArticleStorageKey(input.projectId, input.articleId);
      const existing = input.readCurrent();
      if (!lastSavedContentFpByKey.has(key) && existing?.contentJson) {
        recordSavedFingerprint(key, existing);
      }

      pendingByKey.set(key, input);
      clearPendingTimer(key);
      const handle = schedule(() => {
        timerByKey.delete(key);
        flushKey(key);
      }, delayMs);
      timerByKey.set(key, handle);

      if (useMaxWait && maxWaitMs > delayMs && !maxWaitTimerByKey.has(key)) {
        const maxHandle = schedule(() => {
          maxWaitTimerByKey.delete(key);
          flushKey(key);
        }, maxWaitMs);
        maxWaitTimerByKey.set(key, maxHandle);
      }

      if (localDraftStore) {
        clearLocalDraftTimer(key);
        const draftHandle = schedule(() => {
          localDraftTimerByKey.delete(key);
          const latestPending = pendingByKey.get(key);
          if (latestPending) {
            persistLocalDraftNow(latestPending);
          }
        }, localDraftDelayMs);
        localDraftTimerByKey.set(key, draftHandle);
      }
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
        buildWriteRequest(
          input.projectId,
          input.articleId,
          doc,
          input.readCurrent,
        );
      enqueue(
        key,
        attemptId,
        doc,
        input.readCurrent,
        input.handlers,
        resolveRequest,
      );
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

    flushKeepalive(projectId?: string, articleId?: string): boolean {
      if (projectId !== undefined && articleId !== undefined) {
        return flushKeyKeepalive(makeArticleStorageKey(projectId, articleId));
      }
      let any = false;
      for (const key of Array.from(pendingByKey.keys())) {
        if (flushKeyKeepalive(key)) any = true;
      }
      return any;
    },

    hasPending(projectId?: string, articleId?: string): boolean {
      if (projectId !== undefined && articleId !== undefined) {
        return pendingByKey.has(makeArticleStorageKey(projectId, articleId));
      }
      return pendingByKey.size > 0;
    },

    seedSavedFingerprint(
      projectId: string,
      articleId: string,
      doc: Pick<ArticleDocument, 'contentJson'>,
    ) {
      const key = makeArticleStorageKey(projectId, articleId);
      if (doc.contentJson) {
        lastSavedContentFpByKey.set(
          key,
          buildArticleContentFingerprint(doc.contentJson),
        );
      }
    },

    clearLocalDraft(projectId: string, articleId: string) {
      const key = makeArticleStorageKey(projectId, articleId);
      clearLocalDraftAsync(key);
    },

    resolveConflict(input: ResolveConflictInput): ArticleDocument {
      const key = makeArticleStorageKey(input.projectId, input.articleId);
      cancelPending(key);
      if (input.choice === 'take-server') {
        bump(key);
        recordSavedFingerprint(key, input.server);
        clearLocalDraftAsync(key);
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
      lastSavedContentFpByKey.delete(key);
      clearLocalDraftAsync(key);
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
      for (const key of Array.from(maxWaitTimerByKey.keys())) {
        clearMaxWaitTimer(key);
      }
      for (const key of Array.from(localDraftTimerByKey.keys())) {
        clearLocalDraftTimer(key);
      }
      pendingByKey.clear();
    },
  };
}
