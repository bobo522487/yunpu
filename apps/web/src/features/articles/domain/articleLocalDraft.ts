import type { JSONContent } from '@tiptap/core';
import { makeArticleStorageKey } from '../articleData';
import type { ArticleDocument } from '../types';
import {
  extractArticleMetrics,
  persistableContentJson,
} from './articleContentCodec';

export interface ArticleLocalDraftRecord {
  key: string;
  projectId: string;
  articleId: string;
  baseVersion: number;
  title: string;
  contentJson: JSONContent;
  wordCount: number;
  savedAt: string;
}

export interface RecoverableLocalDraft {
  draft: ArticleLocalDraftRecord;
  /** 本地草稿基于的云端版本落后于当前云端最新版本（期间被他人或其他设备修改过） */
  isVersionBehind: boolean;
}

export interface ArticleLocalDraftStore {
  get(key: string): Promise<ArticleLocalDraftRecord | null>;
  put(record: ArticleLocalDraftRecord): Promise<void>;
  delete(key: string): Promise<void>;
}

const IDB_DB_NAME = 'yunpu_article_local_drafts';
const IDB_DB_VERSION = 1;
const IDB_STORE_NAME = 'drafts';
const LS_PREFIX = 'yunpu:article:local-draft:v1:';

/**
 * 键序无关的规范 JSON 序列化（跳过 undefined 字段）。
 * 防止 PostgreSQL jsonb 回包重排对象键序后导致内容指纹失配、
 * 误触发本地草稿恢复横幅或破坏无修改去重。
 */
export function stableStringifyJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : stableStringifyJson(item))).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringifyJson(record[k])}`).join(',')}}`;
}

export function buildArticleContentFingerprint(
  contentJson: JSONContent | undefined,
  meta?: {
    title?: string;
    subtitle?: string;
    author?: string;
    docType?: string;
    status?: string;
    privacy?: string;
    citations?: unknown;
  },
): string {
  const normalizedContent = contentJson
    ? persistableContentJson(contentJson)
    : null;
  if (!meta) {
    return stableStringifyJson(normalizedContent);
  }
  return stableStringifyJson({
    title: meta.title ?? '',
    subtitle: meta.subtitle ?? '',
    author: meta.author ?? '',
    docType: meta.docType ?? '',
    status: meta.status ?? '',
    privacy: meta.privacy ?? '',
    citations: meta.citations ?? [],
    contentJson: normalizedContent,
  });
}

export function buildLocalDraftRecord(input: {
  projectId: string;
  articleId: string;
  baseVersion: number;
  title: string;
  contentJson: JSONContent;
  savedAt?: string;
}): ArticleLocalDraftRecord {
  const normalized = persistableContentJson(input.contentJson);
  const metrics = extractArticleMetrics(normalized);
  return {
    key: makeArticleStorageKey(input.projectId, input.articleId),
    projectId: input.projectId,
    articleId: input.articleId,
    baseVersion: input.baseVersion,
    title: input.title || '未命名谱文',
    contentJson: normalized,
    wordCount: metrics.wordCount,
    savedAt: input.savedAt ?? new Date().toISOString(),
  };
}

export function evaluateRecoverableLocalDraft(
  draft: ArticleLocalDraftRecord | null,
  serverArticle: Pick<ArticleDocument, 'id' | 'version' | 'contentJson'> | undefined,
): RecoverableLocalDraft | null {
  if (!draft || !serverArticle) return null;
  if (draft.articleId !== serverArticle.id) return null;
  const draftFp = buildArticleContentFingerprint(draft.contentJson);
  const serverFp = buildArticleContentFingerprint(serverArticle.contentJson);
  if (draftFp === serverFp) {
    return null;
  }
  return {
    draft,
    isVersionBehind: draft.baseVersion < serverArticle.version,
  };
}

export function createMemoryLocalDraftStore(): ArticleLocalDraftStore {
  const map = new Map<string, ArticleLocalDraftRecord>();
  return {
    async get(key) {
      return map.get(key) ?? null;
    },
    async put(record) {
      map.set(record.key, record);
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

function readLocalStorageDraft(key: string): ArticleLocalDraftRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${LS_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ArticleLocalDraftRecord>;
    if (
      !parsed ||
      typeof parsed.key !== 'string' ||
      typeof parsed.articleId !== 'string' ||
      !parsed.contentJson ||
      typeof parsed.contentJson.type !== 'string'
    ) {
      return null;
    }
    return parsed as ArticleLocalDraftRecord;
  } catch {
    return null;
  }
}

function writeLocalStorageDraft(record: ArticleLocalDraftRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${LS_PREFIX}${record.key}`,
      JSON.stringify(record),
    );
  } catch {
    // QuotaExceededError or private mode — ignore gracefully
  }
}

function deleteLocalStorageDraft(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(`${LS_PREFIX}${key}`);
  } catch {
    // ignore
  }
}

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function createBrowserLocalDraftStore(): ArticleLocalDraftStore {
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  const getDb = () => {
    if (!dbPromise) {
      dbPromise = openDraftDb();
    }
    return dbPromise;
  };

  return {
    async get(key) {
      const db = await getDb();
      if (db) {
        try {
          const fromIdb = await new Promise<ArticleLocalDraftRecord | null>(
            (resolve) => {
              const tx = db.transaction(IDB_STORE_NAME, 'readonly');
              const req = tx.objectStore(IDB_STORE_NAME).get(key);
              req.onsuccess = () =>
                resolve((req.result as ArticleLocalDraftRecord | undefined) ?? null);
              req.onerror = () => resolve(null);
            },
          );
          if (fromIdb) return fromIdb;
        } catch {
          // fallback to localStorage below
        }
      }
      return readLocalStorageDraft(key);
    },

    async put(record) {
      const db = await getDb();
      if (db) {
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
            tx.objectStore(IDB_STORE_NAME).put(record);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          // Clean any legacy fallback copy to avoid stale divergence
          deleteLocalStorageDraft(record.key);
          return;
        } catch {
          // fallback to localStorage below
        }
      }
      writeLocalStorageDraft(record);
    },

    async delete(key) {
      deleteLocalStorageDraft(key);
      const db = await getDb();
      if (!db) return;
      try {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
          tx.objectStore(IDB_STORE_NAME).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      } catch {
        // ignore
      }
    },
  };
}

export const defaultArticleLocalDraftStore: ArticleLocalDraftStore =
  createBrowserLocalDraftStore();
