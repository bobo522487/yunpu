import {
  type BookLayoutConfigInput,
  type BookPublishingMeta,
  type BookPrintJobDto,
  type BookSectionsInput,
  type CreateBookEditionInput,
  type CreateBookInput,
  type FolderDto,
  MAX_EDITIONS_PER_BOOK,
  type UpdateBookEditionInput,
  type UpdateBookInput,
} from '@yunpu/shared';
import { ApiError, apiUpload, errorMessage } from '../../../lib/api';
import { contractRequest } from '../../../lib/contract-client';
import { formatTimestampNow } from '../bookFormat';
import type {
  BookEdition,
  BookEditionSummary,
  BookQrCodeResponse,
  BookLayoutConfig,
  BookRecord,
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
  sections?: BookRecord['sections'];
  publishingMeta?: BookPublishingMeta;
  startPageNo?: number;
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
    options?: { publishedOnly?: boolean },
  ): Promise<{ editions: BookEditionSummary[] }>;
  fetchBookEdition(
    projectId: string,
    bookId: string,
    editionId: string,
  ): Promise<{ edition: BookEdition }>;
  fetchBookQrCode?(
    projectId: string,
    bookId: string,
  ): Promise<BookQrCodeResponse>;
  createBookEdition(
    projectId: string,
    bookId: string,
    payload: CreateBookEditionInput,
  ): Promise<{ edition: BookEditionSummary }>;
  updateBookEdition(
    projectId: string,
    bookId: string,
    editionId: string,
    payload: UpdateBookEditionInput,
  ): Promise<{ edition: BookEditionSummary }>;
  uploadBookEditionPdf?(
    projectId: string,
    bookId: string,
    editionId: string,
    blob: Blob,
  ): Promise<{ edition: BookEditionSummary }>;
  createBookPrintJob?(
    projectId: string,
    bookId: string,
    editionId: string,
    payload: {
      profile?: 'print' | 'digital';
      includeCropMarks: boolean;
      displayListGzipBase64?: string;
    },
  ): Promise<{ job: BookPrintJobDto }>;
  fetchBookPrintJob?(
    projectId: string,
    bookId: string,
    editionId: string,
    jobId: string,
  ): Promise<{ job: BookPrintJobDto }>;
  downloadBookEditionDigitalPdf?(
    projectId: string,
    bookId: string,
    editionId: string,
  ): Promise<Blob>;
  downloadBookEditionPrintPdf?(
    projectId: string,
    bookId: string,
    editionId: string,
  ): Promise<Blob>;
  deleteBookEdition(
    projectId: string,
    bookId: string,
    editionId: string,
  ): Promise<{ deleted: boolean }>;
}

export function createHttpBookTransport(): BookTransport {
  return {
    fetchBooks: (projectId) =>
      contractRequest('GET', '/api/v1/projects/{projectId}/books', {
        params: { projectId },
      }),
    createBook: (projectId, payload) =>
      contractRequest('POST', '/api/v1/projects/{projectId}/books', {
        params: { projectId },
        body: payload,
      }),
    updateBook: (projectId, bookId, payload) =>
      contractRequest('PATCH', '/api/v1/projects/{projectId}/books/{bookId}', {
        params: { projectId, bookId },
        body: payload,
        timeoutMs: 30_000,
      }),
    duplicateBook: (projectId, bookId) =>
      contractRequest(
        'POST',
        '/api/v1/projects/{projectId}/books/{bookId}/duplicate',
        {
          params: { projectId, bookId },
          timeoutMs: 30_000,
        },
      ),
    reorderBooks: (projectId, bookIds) =>
      contractRequest('PUT', '/api/v1/projects/{projectId}/books/reorder', {
        params: { projectId },
        body: { bookIds },
      }),
    deleteBook: (projectId, bookId) =>
      contractRequest('DELETE', '/api/v1/projects/{projectId}/books/{bookId}', {
        params: { projectId, bookId },
      }),
    fetchBookEditions: (projectId, bookId, options) =>
      contractRequest(
        'GET',
        '/api/v1/projects/{projectId}/books/{bookId}/editions',
        {
          params: { projectId, bookId },
          ...(options?.publishedOnly
            ? { query: { publishedOnly: 'true' } }
            : {}),
        },
      ),
    fetchBookEdition: (projectId, bookId, editionId) =>
      contractRequest(
        'GET',
        '/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}',
        {
          params: { projectId, bookId, editionId },
          timeoutMs: 60_000,
        },
      ),
    fetchBookQrCode: (projectId, bookId) =>
      contractRequest(
        'GET',
        '/api/v1/projects/{projectId}/books/{bookId}/qrcode',
        {
          params: { projectId, bookId },
        },
      ),
    createBookEdition: (projectId, bookId, payload) =>
      contractRequest(
        'POST',
        '/api/v1/projects/{projectId}/books/{bookId}/editions',
        {
          params: { projectId, bookId },
          body: payload,
          timeoutMs: 60_000,
        },
      ),
    updateBookEdition: (projectId, bookId, editionId, payload) =>
      contractRequest(
        'PATCH',
        '/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}',
        {
          params: { projectId, bookId, editionId },
          body: payload,
        },
      ),
    uploadBookEditionPdf: (projectId, bookId, editionId, blob) =>
      apiUpload<{ edition: BookEditionSummary }>(
        `/api/v1/projects/${encodeURIComponent(projectId)}/books/${encodeURIComponent(bookId)}/editions/${encodeURIComponent(editionId)}/pdf`,
        blob,
        'application/pdf',
        { method: 'PUT', timeoutMs: 120_000 },
      ),
    createBookPrintJob: (projectId, bookId, editionId, payload) =>
      contractRequest(
        'POST',
        '/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/print-jobs',
        {
          params: { projectId, bookId, editionId },
          body: payload,
        },
      ),
    fetchBookPrintJob: (projectId, bookId, editionId, jobId) =>
      contractRequest(
        'GET',
        '/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/print-jobs/{jobId}',
        {
          params: { projectId, bookId, editionId, jobId },
        },
      ),
    downloadBookEditionDigitalPdf: async (projectId, bookId, editionId) => {
      const path = `/api/v1/projects/${encodeURIComponent(projectId)}/books/${encodeURIComponent(bookId)}/editions/${encodeURIComponent(editionId)}/pdf`;
      const response = await fetch(path, {
        method: 'GET',
        credentials: 'include',
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        let message = `下载电子版 PDF 失败（HTTP ${response.status}）`;
        let code = 'INTERNAL';
        try {
          const payload = (await response.json()) as {
            ok?: boolean;
            code?: string;
            message?: string;
          };
          if (payload?.message) message = payload.message;
          if (payload?.code) code = payload.code;
        } catch {
          // non-JSON error body
        }
        throw new ApiError(message, code, response.status);
      }
      return response.blob();
    },
    downloadBookEditionPrintPdf: async (projectId, bookId, editionId) => {
      const path = `/api/v1/projects/${encodeURIComponent(projectId)}/books/${encodeURIComponent(bookId)}/editions/${encodeURIComponent(editionId)}/print-pdf`;
      const response = await fetch(path, {
        method: 'GET',
        credentials: 'include',
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        let message = `下载印刷级 PDF 失败（HTTP ${response.status}）`;
        let code = 'INTERNAL';
        try {
          const payload = (await response.json()) as {
            ok?: boolean;
            code?: string;
            message?: string;
          };
          if (payload && payload.ok === false && payload.message) {
            message = payload.message;
            if (payload.code) code = payload.code;
          }
        } catch {
          // ignore non-json error body
        }
        throw new ApiError(message, code, response.status);
      }
      return response.blob();
    },
    deleteBookEdition: (projectId, bookId, editionId) =>
      contractRequest(
        'DELETE',
        '/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}',
        {
          params: { projectId, bookId, editionId },
        },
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
    ...(patch.publishingMeta !== undefined
      ? { publishingMeta: patch.publishingMeta }
      : {}),
    ...(patch.startPageNo !== undefined
      ? { startPageNo: patch.startPageNo }
      : {}),
    ...(patch.layoutConfig !== undefined
      ? { layoutConfig: patch.layoutConfig as BookLayoutConfigInput }
      : {}),
  };
}

/**
 * 仅在引用完全一致时复用 liveEdition（flush 期间一旦发生写回或重新拉取，
 * 缓存中的 BookRecord 引用会替换，自动触发重新编译，避免同分钟时间戳碰撞）。
 */
function canReuseLiveEdition(
  snapshot: LiveEditionSnapshot | undefined,
  flushedBook: BookRecord,
): snapshot is LiveEditionSnapshot {
  return Boolean(snapshot && snapshot.book === flushedBook);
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
 * 统一封装按谱书串行的 CAS 写队列、保存状态机、FIFO 失败重试队列、
 * flush-then-snapshot 谱书版本生成（复用未变更的 liveEdition 避免二次编译）以及可注入的传输端口。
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
  const failedQueueByKey = new Map<string, PatchBookRequest[]>();
  const epochByKey = new Map<string, number>();

  const getEpoch = (key: string) => epochByKey.get(key) ?? 0;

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

  const finishSave = (
    key: string,
    outcome: { kind: 'saved' } | { kind: 'noop' } | { kind: 'error'; error: string },
  ) => {
    const current = saveStateByKey.get(key) ?? {
      status: 'saving' as const,
      pending: 1,
    };
    const pending = Math.max(0, current.pending - 1);
    const hasPendingFailures = (failedQueueByKey.get(key)?.length ?? 0) > 0;

    let next: BookSaveEntry;
    if (outcome.kind === 'error') {
      next = {
        status: 'error',
        pending,
        savedAt: current.savedAt,
        error: outcome.error,
      };
    } else if (hasPendingFailures) {
      next = {
        status: 'error',
        pending,
        savedAt: current.savedAt,
        error: current.error,
      };
    } else if (pending > 0) {
      next = {
        status: 'saving',
        pending,
        savedAt: current.savedAt,
      };
    } else if (outcome.kind === 'saved') {
      next = {
        status: 'saved',
        pending: 0,
        savedAt: clockNow(),
      };
    } else {
      // No-op: 恢复此前状态，不伪造 saved 时间戳
      next = current.savedAt
        ? { status: 'saved', pending: 0, savedAt: current.savedAt }
        : IDLE_SAVE_ENTRY;
    }

    if (next === IDLE_SAVE_ENTRY) {
      saveStateByKey.delete(key);
      notify(key);
      return;
    }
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
    epochByKey.set(key, getEpoch(key) + 1);
    failedQueueByKey.delete(key);
    saveStateByKey.delete(key);
    notify(key);
  };

  const pushFailedRequest = (key: string, request: PatchBookRequest) => {
    const queue = failedQueueByKey.get(key) ?? [];
    queue.push(request);
    failedQueueByKey.set(key, queue);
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
    const startEpoch = getEpoch(key);
    beginSave(key);

    return enqueueMutation(key, async () => {
      if (getEpoch(key) !== startEpoch) {
        return null;
      }

      // 若前序写入已失败并等待重试，暂停后续排队的写入并将其保留在 FIFO 重试队列中，
      // 防止后续写入基于回滚后的旧状态覆盖或静默抹除前序失败。
      if ((failedQueueByKey.get(key)?.length ?? 0) > 0) {
        pushFailedRequest(key, request);
        const existingError = saveStateByKey.get(key)?.error ?? '前序保存失败';
        finishSave(key, { kind: 'error', error: existingError });
        return null;
      }

      let outcome:
        | { kind: 'saved' }
        | { kind: 'noop' }
        | { kind: 'error'; error: string } = { kind: 'noop' };

      try {
        const current = getCurrent();
        if (!current) {
          return null;
        }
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
          if (getEpoch(key) !== startEpoch) {
            return null;
          }
          const normalized = normalizeBookRecord(book);
          applyServer(normalized);
          outcome = { kind: 'saved' };
          return normalized;
        } catch (error) {
          if (getEpoch(key) !== startEpoch) {
            return null;
          }
          try {
            await onFailureRollback?.();
          } catch {
            // 保留原始 updateBook 失败原因，避免回滚异常掩盖真实错误
          }
          throw error;
        }
      } catch (error) {
        if (getEpoch(key) !== startEpoch) {
          return null;
        }
        const message = errorMessage(error);
        outcome = { kind: 'error', error: message };
        pushFailedRequest(key, request);
        throw error;
      } finally {
        if (getEpoch(key) === startEpoch) {
          finishSave(key, outcome);
        }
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

  const retrySave = async (
    projectId: string,
    bookId: string,
  ): Promise<BookRecord | null> => {
    if (!projectId || !bookId) return null;
    const key = bookSaveKey(projectId, bookId);
    const pendingFailed = failedQueueByKey.get(key);
    if (!pendingFailed || pendingFailed.length === 0) return null;
    failedQueueByKey.delete(key);

    let lastResult: BookRecord | null = null;
    for (let i = 0; i < pendingFailed.length; i += 1) {
      const req = pendingFailed[i];
      if (!req) continue;
      try {
        lastResult = await patchBook(req);
      } catch {
        // patchBook 已将当前失败项入队，补回尚未执行的后续项保持 FIFO 顺序
        const remaining = pendingFailed.slice(i + 1);
        for (const item of remaining) {
          pushFailedRequest(key, item);
        }
        return null;
      }
    }
    return lastResult;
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
      const { edition: summary } = await transport.createBookEdition(
        projectId,
        bookId,
        {
          pageCount: compiled.pageCount,
          memberCount: compiled.memberCount,
          wordCount: compiled.wordCount,
          layoutSnapshot: compiled.layoutSnapshot,
          pages: compiled.pages as CreateBookEditionInput['pages'],
          ...(publishToMobile !== undefined ? { publishToMobile } : {}),
        },
      );
      const edition: BookEdition = {
        ...summary,
        pages: compiled.pages,
      };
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
