import {
  type BookLayoutConfigInput,
  type BookSectionsInput,
  type CreateBookEditionInput,
  type CreateBookInput,
  type FolderDto,
  MAX_EDITIONS_PER_BOOK,
  type UpdateBookEditionInput,
  type UpdateBookInput,
} from '@yunpu/shared';
import { ApiError, apiRequest, errorMessage } from '../../../lib/api';
import { formatTimestampNow } from '../bookFormat';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
  CatalogSectionCode,
  CatalogSectionState,
} from '../types';
import { normalizeBookCatalogSections } from './bookCatalog';

export type BookSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface BookSaveEntry {
  status: BookSaveStatus;
  pending: number;
  savedAt?: string;
  error?: string;
}

export interface BookPatchPayload {
  bookName?: string;
  headerName?: string;
  hallName?: string;
  volumeNo?: string;
  editor?: string;
  compilationDate?: string;
  sections?: Record<CatalogSectionCode, CatalogSectionState>;
  layoutConfig?: BookLayoutConfig;
}

export interface BookTransport {
  fetchBooks(
    projectId: string,
  ): Promise<{ books: BookRecord[]; folders?: FolderDto[] }>;
  createBook(
    projectId: string,
    payload: CreateBookInput,
  ): Promise<{ book: BookRecord }>;
  updateBook(
    projectId: string,
    bookId: string,
    payload: UpdateBookInput,
  ): Promise<{ book: BookRecord }>;
  duplicateBook(
    projectId: string,
    bookId: string,
  ): Promise<{ book: BookRecord }>;
  reorderBooks(
    projectId: string,
    bookIds: string[],
  ): Promise<{ books: BookRecord[] }>;
  deleteBook(
    projectId: string,
    bookId: string,
  ): Promise<{ deleted: boolean }>;
  fetchBookEditions(
    projectId: string,
    bookId: string,
  ): Promise<{ editions: BookEdition[] }>;
  createBookEdition(
    projectId: string,
    bookId: string,
    payload: CreateBookEditionInput,
  ): Promise<{ edition: BookEdition }>;
  updateBookEdition(
    projectId: string,
    bookId: string,
    editionId: string,
    payload: UpdateBookEditionInput,
  ): Promise<{ edition: BookEdition }>;
  deleteBookEdition(
    projectId: string,
    bookId: string,
    editionId: string,
  ): Promise<{ deleted: boolean }>;
}

export function createHttpBookTransport(): BookTransport {
  return {
    fetchBooks: (projectId) =>
      apiRequest<{ books: BookRecord[]; folders?: FolderDto[] }>(
        `/api/v1/projects/${projectId}/books`,
      ),
    createBook: (projectId, payload) =>
      apiRequest<{ book: BookRecord }>(`/api/v1/projects/${projectId}/books`, {
        method: 'POST',
        body: payload,
      }),
    updateBook: (projectId, bookId, payload) =>
      apiRequest<{ book: BookRecord }>(
        `/api/v1/projects/${projectId}/books/${bookId}`,
        { method: 'PATCH', body: payload },
      ),
    duplicateBook: (projectId, bookId) =>
      apiRequest<{ book: BookRecord }>(
        `/api/v1/projects/${projectId}/books/${bookId}/duplicate`,
        { method: 'POST' },
      ),
    reorderBooks: (projectId, bookIds) =>
      apiRequest<{ books: BookRecord[] }>(
        `/api/v1/projects/${projectId}/books/reorder`,
        { method: 'PUT', body: { bookIds } },
      ),
    deleteBook: (projectId, bookId) =>
      apiRequest<{ deleted: boolean }>(
        `/api/v1/projects/${projectId}/books/${bookId}`,
        { method: 'DELETE' },
      ),
    fetchBookEditions: (projectId, bookId) =>
      apiRequest<{ editions: BookEdition[] }>(
        `/api/v1/projects/${projectId}/books/${bookId}/editions`,
      ),
    createBookEdition: (projectId, bookId, payload) =>
      apiRequest<{ edition: BookEdition }>(
        `/api/v1/projects/${projectId}/books/${bookId}/editions`,
        { method: 'POST', body: payload },
      ),
    updateBookEdition: (projectId, bookId, editionId, payload) =>
      apiRequest<{ edition: BookEdition }>(
        `/api/v1/projects/${projectId}/books/${bookId}/editions/${editionId}`,
        { method: 'PATCH', body: payload },
      ),
    deleteBookEdition: (projectId, bookId, editionId) =>
      apiRequest<{ deleted: boolean }>(
        `/api/v1/projects/${projectId}/books/${bookId}/editions/${editionId}`,
        { method: 'DELETE' },
      ),
  };
}

export function normalizeBookRecord(book: BookRecord): BookRecord {
  const normalizedSections = normalizeBookCatalogSections(book.sections);
  if (normalizedSections === book.sections) return book;
  return {
    ...book,
    sections: normalizedSections,
  };
}

export function bookSaveKey(projectId: string, bookId: string): string {
  return `${projectId}::${bookId}`;
}

export interface PatchBookRequest {
  projectId: string;
  bookId: string;
  getCurrent: () => BookRecord | undefined;
  buildPatch: (current: BookRecord) => BookPatchPayload;
  applyOptimistic: (optimistic: BookRecord) => void;
  applyServer: (saved: BookRecord) => void;
  onFailureRollback?: () => Promise<void> | void;
}

export interface LiveEditionSnapshot {
  book: BookRecord;
  edition: BookEdition;
}

export interface GenerateEditionRequest {
  projectId: string;
  bookId: string;
  getCurrent: () => BookRecord | undefined;
  compileBook: (book: BookRecord) => BookEdition;
  liveEditionSnapshot?: LiveEditionSnapshot;
  publishToMobile?: boolean;
  onEditionCreated?: (edition: BookEdition) => Promise<void> | void;
  onEditionLimitReached?: () => Promise<void> | void;
}

export type GenerateEditionResult =
  | { ok: true; edition: BookEdition; reusedLiveEdition: boolean }
  | {
      ok: false;
      reason:
        | 'save_error'
        | 'save_pending'
        | 'book_not_found'
        | 'edition_limit_reached'
        | 'error';
      error?: unknown;
      message: string;
    };

export interface BookPersistenceOptions {
  formatClockNow?: () => string;
  formatTimestampNow?: () => string;
}

const IDLE_SAVE_ENTRY: BookSaveEntry = Object.freeze({
  status: 'idle',
  pending: 0,
});

function defaultFormatClockNow(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function hasPatchFields(patch: BookPatchPayload): boolean {
  return (
    patch.bookName !== undefined ||
    patch.headerName !== undefined ||
    patch.hallName !== undefined ||
    patch.volumeNo !== undefined ||
    patch.editor !== undefined ||
    patch.compilationDate !== undefined ||
    patch.sections !== undefined ||
    patch.layoutConfig !== undefined
  );
}

function buildUpdatePayload(
  currentVersion: number,
  patch: BookPatchPayload,
): UpdateBookInput {
  return {
    version: currentVersion,
    ...(patch.bookName !== undefined ? { bookName: patch.bookName } : {}),
    ...(patch.headerName !== undefined ? { headerName: patch.headerName } : {}),
    ...(patch.hallName !== undefined ? { hallName: patch.hallName } : {}),
    ...(patch.volumeNo !== undefined ? { volumeNo: patch.volumeNo } : {}),
    ...(patch.editor !== undefined ? { editor: patch.editor } : {}),
    ...(patch.compilationDate !== undefined
      ? { compilationDate: patch.compilationDate }
      : {}),
    ...(patch.sections !== undefined
      ? { sections: patch.sections as BookSectionsInput }
      : {}),
    ...(patch.layoutConfig !== undefined
      ? { layoutConfig: patch.layoutConfig as BookLayoutConfigInput }
      : {}),
  };
}

function canReuseLiveEdition(
  snapshot: LiveEditionSnapshot | undefined,
  flushedBook: BookRecord,
): snapshot is LiveEditionSnapshot {
  if (!snapshot) return false;
  if (snapshot.book.id !== flushedBook.id) return false;
  if (snapshot.book === flushedBook) return true;
  return (
    (snapshot.book.version ?? 1) === (flushedBook.version ?? 1) &&
    snapshot.book.updatedAt === flushedBook.updatedAt
  );
}

export interface BookPersistence {
  readonly transport: BookTransport;
  getSaveState(projectId: string, bookId: string): BookSaveEntry;
  subscribeSaveState(
    projectId: string,
    bookId: string,
    listener: () => void,
  ): () => void;
  resetSave(projectId: string, bookId: string): void;
  patchBook(request: PatchBookRequest): Promise<BookRecord | null>;
  waitForSave(projectId: string, bookId: string): Promise<BookSaveEntry>;
  retrySave(projectId: string, bookId: string): Promise<BookRecord | null>;
  generateEdition(
    request: GenerateEditionRequest,
  ): Promise<GenerateEditionResult>;
}

/**
 * 谱书持久化深模块：
 * 统一封装按谱书串行的 CAS 写队列、保存状态机、失败重试闭包、
 * flush-then-snapshot 版本生成（复用未变更的 liveEdition 避免二次编译）以及可注入的传输端口。
 */
export function createBookPersistence(
  transport: BookTransport,
  options: BookPersistenceOptions = {},
): BookPersistence {
  const clockNow = options.formatClockNow ?? defaultFormatClockNow;
  const timestampNow = options.formatTimestampNow ?? formatTimestampNow;

  const saveStateByKey = new Map<string, BookSaveEntry>();
  const listenersByKey = new Map<string, Set<() => void>>();
  const writeChains = new Map<string, Promise<unknown>>();
  const failedRetries = new Map<string, () => Promise<BookRecord | null>>();

  const notify = (key: string) => {
    const listeners = listenersByKey.get(key);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  };

  const setSaveState = (key: string, next: BookSaveEntry) => {
    saveStateByKey.set(key, next);
    notify(key);
  };

  const beginSave = (key: string) => {
    const current = saveStateByKey.get(key) ?? IDLE_SAVE_ENTRY;
    setSaveState(key, {
      status: 'saving',
      pending: current.pending + 1,
      savedAt: current.savedAt,
    });
  };

  const finishSave = (key: string, error?: string) => {
    const current = saveStateByKey.get(key) ?? {
      status: 'saving' as const,
      pending: 1,
    };
    const pending = Math.max(0, current.pending - 1);
    const next: BookSaveEntry = error
      ? {
          status: 'error',
          pending,
          savedAt: current.savedAt,
          error,
        }
      : pending > 0
        ? { status: 'saving', pending, savedAt: current.savedAt }
        : { status: 'saved', pending: 0, savedAt: clockNow() };
    setSaveState(key, next);
  };

  const enqueueMutation = <T>(
    key: string,
    task: () => Promise<T>,
  ): Promise<T> => {
    const prev = writeChains.get(key) ?? Promise.resolve();
    const next = prev.then(task, task);
    const settled = next.catch(() => undefined);
    writeChains.set(key, settled);
    void settled.finally(() => {
      if (writeChains.get(key) === settled) {
        writeChains.delete(key);
      }
    });
    return next;
  };

  const getSaveState = (projectId: string, bookId: string): BookSaveEntry => {
    if (!projectId || !bookId) return IDLE_SAVE_ENTRY;
    return saveStateByKey.get(bookSaveKey(projectId, bookId)) ?? IDLE_SAVE_ENTRY;
  };

  const subscribeSaveState = (
    projectId: string,
    bookId: string,
    listener: () => void,
  ): (() => void) => {
    if (!projectId || !bookId) return () => {};
    const key = bookSaveKey(projectId, bookId);
    let set = listenersByKey.get(key);
    if (!set) {
      set = new Set();
      listenersByKey.set(key, set);
    }
    set.add(listener);
    return () => {
      const current = listenersByKey.get(key);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        listenersByKey.delete(key);
      }
    };
  };

  const resetSave = (projectId: string, bookId: string): void => {
    if (!projectId || !bookId) return;
    const key = bookSaveKey(projectId, bookId);
    failedRetries.delete(key);
    setSaveState(key, IDLE_SAVE_ENTRY);
  };

  const patchBook = (request: PatchBookRequest): Promise<BookRecord | null> => {
    const {
      projectId,
      bookId,
      getCurrent,
      buildPatch,
      applyOptimistic,
      applyServer,
      onFailureRollback,
    } = request;
    if (!projectId || !bookId) return Promise.resolve(null);
    const key = bookSaveKey(projectId, bookId);
    beginSave(key);
    return enqueueMutation(key, async () => {
      let failure: string | undefined;
      try {
        const current = getCurrent();
        if (!current) return null;
        const patch = buildPatch(current);
        if (!hasPatchFields(patch)) {
          return current;
        }
        const optimistic: BookRecord = {
          ...current,
          ...patch,
          updatedAt: timestampNow(),
        };
        applyOptimistic(optimistic);

        try {
          const { book } = await transport.updateBook(
            projectId,
            bookId,
            buildUpdatePayload(current.version ?? 1, patch),
          );
          const normalized = normalizeBookRecord(book);
          applyServer(normalized);
          failedRetries.delete(key);
          return normalized;
        } catch (error) {
          await onFailureRollback?.();
          throw error;
        }
      } catch (error) {
        failure = errorMessage(error);
        failedRetries.set(key, () => patchBook(request));
        throw error;
      } finally {
        finishSave(key, failure);
      }
    });
  };

  const waitForSave = async (
    projectId: string,
    bookId: string,
  ): Promise<BookSaveEntry> => {
    if (!projectId || !bookId) return IDLE_SAVE_ENTRY;
    const key = bookSaveKey(projectId, bookId);
    let chain = writeChains.get(key);
    while (chain) {
      const current = chain;
      await current;
      const latest = writeChains.get(key);
      if (latest === current) break;
      chain = latest;
    }
    return getSaveState(projectId, bookId);
  };

  const retrySave = (
    projectId: string,
    bookId: string,
  ): Promise<BookRecord | null> => {
    if (!projectId || !bookId) return Promise.resolve(null);
    const key = bookSaveKey(projectId, bookId);
    const retry = failedRetries.get(key);
    if (!retry) return Promise.resolve(null);
    failedRetries.delete(key);
    return retry().catch(() => null);
  };

  const generateEdition = async (
    request: GenerateEditionRequest,
  ): Promise<GenerateEditionResult> => {
    const {
      projectId,
      bookId,
      getCurrent,
      compileBook,
      liveEditionSnapshot,
      publishToMobile,
      onEditionCreated,
      onEditionLimitReached,
    } = request;

    if (!projectId || !bookId) {
      return {
        ok: false,
        reason: 'book_not_found',
        message: '未找到目标谱书',
      };
    }

    const finalSaveState = await waitForSave(projectId, bookId);
    if (finalSaveState.status === 'error') {
      return {
        ok: false,
        reason: 'save_error',
        message: '当前修改保存失败，请先重试保存后再生成谱书版本',
      };
    }
    if (finalSaveState.status === 'saving' || finalSaveState.pending > 0) {
      return {
        ok: false,
        reason: 'save_pending',
        message: '正在保存当前修改，请稍候再生成谱书版本',
      };
    }

    const book = getCurrent();
    if (!book) {
      return {
        ok: false,
        reason: 'book_not_found',
        message: '未找到目标谱书',
      };
    }

    const reusedLiveEdition = canReuseLiveEdition(liveEditionSnapshot, book);
    const compiled = reusedLiveEdition
      ? liveEditionSnapshot.edition
      : compileBook(book);

    try {
      const { edition } = await transport.createBookEdition(projectId, bookId, {
        pageCount: compiled.pageCount,
        memberCount: compiled.memberCount,
        wordCount: compiled.wordCount,
        layoutSnapshot: compiled.layoutSnapshot,
        pages: compiled.pages as CreateBookEditionInput['pages'],
        ...(publishToMobile !== undefined ? { publishToMobile } : {}),
      });
      await onEditionCreated?.(edition);
      return { ok: true, edition, reusedLiveEdition };
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'BOOK_EDITION_LIMIT_REACHED'
      ) {
        await onEditionLimitReached?.();
        return {
          ok: false,
          reason: 'edition_limit_reached',
          error,
          message: `谱书版本已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧谱书版本后再生成`,
        };
      }
      return {
        ok: false,
        reason: 'error',
        error,
        message: `生成谱书版本失败：${errorMessage(error)}`,
      };
    }
  };

  return {
    transport,
    getSaveState,
    subscribeSaveState,
    resetSave,
    patchBook,
    waitForSave,
    retrySave,
    generateEdition,
  };
}

let activeBookPersistence: BookPersistence = createBookPersistence(
  createHttpBookTransport(),
);

export function getBookPersistence(): BookPersistence {
  return activeBookPersistence;
}

/** 仅供测试替换默认传输实现，生产环境默认使用 HTTP 适配器。 */
export function setBookPersistenceForTest(
  persistence: BookPersistence | null,
): void {
  activeBookPersistence =
    persistence ?? createBookPersistence(createHttpBookTransport());
}
