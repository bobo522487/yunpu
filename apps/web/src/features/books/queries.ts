import { useCallback, useSyncExternalStore } from 'react';
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type BookPrintJobDto,
  createEmptyBookSections as createEmptySections,
  type FolderDto,
  type ProjectLatestBookCover,
} from '@yunpu/shared';
import type { TreeItem } from '../../components/common/Tree/types';
import { useBookStore } from '../../store/useBookStore';
import type { ArticleDocument } from '../articles/types';
import {
  invalidateVisibleProjects,
  syncVisibleProjectLatestBookCover,
} from '../dashboard/queries';
import type { PersonDto } from '../lineage/api';
import type { LineageGraphIndex } from '../lineage/domain/lineageGraphIndex';
import { compileBookEdition } from './bookCompiler';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './domain/bookMiniProgramQr';
import { sanitizeVolumeNo } from './bookFormat';
import {
  applyBookCatalogCommand,
  type BookCatalogCommand,
} from './domain/bookCatalog';
import {
  type BookPatchPayload,
  type BookSaveEntry,
  bookSaveKey,
  type GenerateEditionResult,
  getBookPersistence,
  type LiveEditionSnapshot,
  normalizeBookRecord,
} from './domain/bookPersistence';
import type {
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookMetaInput,
  BookQrCodeResponse,
  BookRecord,
} from './types';

export { bookSaveKey, type BookSaveEntry, type GenerateEditionResult };

export interface BookDirectoryData {
  books: BookRecord[];
  folders: FolderDto[];
}

export const booksKeys = {
  all: ['books'] as const,
  list: (projectId: string) => ['books', 'list', projectId] as const,
  directory: (projectId: string) => ['books', 'directory', projectId] as const,
  editions: (
    projectId: string,
    bookId: string,
    options?: { publishedOnly?: boolean },
  ) =>
    options?.publishedOnly
      ? (['books', 'editions', projectId, bookId, 'publishedOnly'] as const)
      : (['books', 'editions', projectId, bookId] as const),
  edition: (projectId: string, bookId: string, editionId: string) =>
    ['books', 'edition', projectId, bookId, editionId] as const,
  qrcode: (projectId: string, bookId: string) =>
    ['books', 'qrcode', projectId, bookId] as const,
};

/** 统一从 list 或 directory 缓存读取当前项目的谱书列表。 */
export function getCachedBooks(
  queryClient: QueryClient,
  projectId: string,
): BookRecord[] {
  return (
    queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)) ??
    queryClient.getQueryData<BookDirectoryData>(booksKeys.directory(projectId))
      ?.books ??
    []
  );
}

export function useBookSaveState(
  projectId: string,
  bookId: string,
): BookSaveEntry {
  const persistence = getBookPersistence();
  return useSyncExternalStore(
    useCallback(
      (onStoreChange) =>
        persistence.subscribeSaveState(projectId, bookId, onStoreChange),
      [persistence, projectId, bookId],
    ),
    useCallback(
      () => persistence.getSaveState(projectId, bookId),
      [persistence, projectId, bookId],
    ),
    useCallback(
      () => persistence.getSaveState(projectId, bookId),
      [persistence, projectId, bookId],
    ),
  );
}

/** 等待当前谱书的自动保存队列全部结束，返回最终保存状态。 */
export function waitForBookSave(
  projectId: string,
  bookId: string,
): Promise<BookSaveEntry> {
  return getBookPersistence().waitForSave(projectId, bookId);
}

/** 重试最近一次失败的自动保存（同一编辑动作重新入队）。 */
export function retryBookSave(projectId: string, bookId: string): void {
  void getBookPersistence().retrySave(projectId, bookId);
}

/** 重置指定谱书的保存状态并清理失败重试队列。 */
export function resetBookSave(projectId: string, bookId: string): void {
  getBookPersistence().resetSave(projectId, bookId);
}

export function useBooksQuery(projectId: string) {
  return useQuery<BookRecord[]>({
    queryKey: booksKeys.list(projectId),
    queryFn: async () => {
      const data = await getBookPersistence().transport.fetchBooks(projectId);
      return data.books.map(normalizeBookRecord);
    },
    enabled: Boolean(projectId),
  });
}

export function useBooksDirectoryQuery(projectId: string) {
  return useQuery<BookDirectoryData>({
    queryKey: booksKeys.directory(projectId),
    queryFn: async () => {
      const data = await getBookPersistence().transport.fetchBooks(projectId);
      return {
        books: data.books.map(normalizeBookRecord),
        folders: data.folders ?? [],
      };
    },
    enabled: Boolean(projectId),
  });
}

export function useBookEditionsQuery(
  projectId: string,
  bookId: string,
  options?: { publishedOnly?: boolean },
) {
  return useQuery<BookEditionSummary[]>({
    queryKey: booksKeys.editions(projectId, bookId, options),
    queryFn: async () => {
      const data = await getBookPersistence().transport.fetchBookEditions(
        projectId,
        bookId,
        options,
      );
      return data.editions;
    },
    enabled: Boolean(projectId && bookId),
  });
}

export function useBookEditionQuery(
  projectId: string,
  bookId: string,
  editionId: string,
  options?: { enabled?: boolean },
) {
  return useQuery<BookEdition>({
    queryKey: booksKeys.edition(projectId, bookId, editionId),
    queryFn: async () => {
      const data = await getBookPersistence().transport.fetchBookEdition(
        projectId,
        bookId,
        editionId,
      );
      return data.edition;
    },
    enabled:
      (options?.enabled ?? true) && Boolean(projectId && bookId && editionId),
  });
}


export interface ResolvedBookQrCode extends BookQrCodeResponse {
  resolvedDataUrl?: string;
}

export function useBookQrCodeQuery(projectId: string, bookId: string) {
  return useQuery<ResolvedBookQrCode>({
    queryKey: booksKeys.qrcode(projectId, bookId),
    queryFn: async () => ({
      code: bookId.replace(/-/g, '').slice(0, 32),
      qrUrl: '',
      qrImageDataUrl: BOOK_MINIPROGRAM_QR_DATA_URL,
      resolvedDataUrl: BOOK_MINIPROGRAM_QR_DATA_URL,
      mode: 'miniprogram',
      fallbackReason: null,
    }),
    enabled: Boolean(projectId && bookId),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
}

export async function invalidateBooksList(
  queryClient: QueryClient,
  projectId: string,
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: booksKeys.list(projectId) }),
    queryClient.invalidateQueries({ queryKey: booksKeys.directory(projectId) }),
  ]);
}

/** 原子同步 list 与 directory 两份缓存中的谱书列表，避免侧栏与工作台漂移。 */
export function updateBooksCaches(
  queryClient: QueryClient,
  projectId: string,
  updater: (prev: BookRecord[]) => BookRecord[],
): void {
  queryClient.setQueryData<BookRecord[]>(booksKeys.list(projectId), (prev) =>
    prev ? updater(prev) : prev,
  );
  queryClient.setQueryData<BookDirectoryData>(
    booksKeys.directory(projectId),
    (prev) => (prev ? { ...prev, books: updater(prev.books) } : prev),
  );
}

export function setBooksCaches(
  queryClient: QueryClient,
  projectId: string,
  books: BookRecord[],
): void {
  queryClient.setQueryData<BookRecord[]>(booksKeys.list(projectId), (prev) =>
    prev !== undefined ? books : prev,
  );
  queryClient.setQueryData<BookDirectoryData>(
    booksKeys.directory(projectId),
    (prev) => (prev ? { ...prev, books } : prev),
  );
}

export interface BookListSnapshot {
  queryKey: ReturnType<typeof booksKeys.list>;
  directoryKey: ReturnType<typeof booksKeys.directory>;
  books: BookRecord[] | undefined;
  directory: BookDirectoryData | undefined;
}

export function captureBookListSnapshot(
  queryClient: QueryClient,
  projectId: string,
): BookListSnapshot {
  const queryKey = booksKeys.list(projectId);
  const directoryKey = booksKeys.directory(projectId);
  return {
    queryKey,
    directoryKey,
    books: queryClient.getQueryData<BookRecord[]>(queryKey),
    directory: queryClient.getQueryData<BookDirectoryData>(directoryKey),
  };
}

export function restoreBookListSnapshot(
  queryClient: QueryClient,
  snapshot: BookListSnapshot,
): void {
  if (snapshot.books === undefined) {
    queryClient.removeQueries({ queryKey: snapshot.queryKey, exact: true });
  } else {
    queryClient.setQueryData(snapshot.queryKey, snapshot.books);
  }
  if (snapshot.directory === undefined) {
    queryClient.removeQueries({
      queryKey: snapshot.directoryKey,
      exact: true,
    });
  } else {
    queryClient.setQueryData(snapshot.directoryKey, snapshot.directory);
  }
}

/**
 * Optimistically reorders the cached book list & directory, restoring the
 * pre-drag snapshot on failure. Invalidation on settle keeps server order authoritative.
 */
export function useReorderBooksMutation(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookIds: string[]) =>
      getBookPersistence().transport.reorderBooks(projectId, bookIds),
    onMutate: async (bookIds) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: booksKeys.list(projectId) }),
        queryClient.cancelQueries({ queryKey: booksKeys.directory(projectId) }),
      ]);
      const snapshot = captureBookListSnapshot(queryClient, projectId);
      const current = snapshot.books ?? snapshot.directory?.books ?? [];
      const positions = new Map(bookIds.map((id, index) => [id, index]));
      const optimistic = [...current].sort(
        (a, b) =>
          (positions.get(a.id) ?? bookIds.length) -
          (positions.get(b.id) ?? bookIds.length),
      );
      setBooksCaches(queryClient, projectId, optimistic);
      return { snapshot };
    },
    onSuccess: ({ books }) => {
      setBooksCaches(queryClient, projectId, books.map(normalizeBookRecord));
    },
    onError: (_error, _bookIds, context) => {
      if (context?.snapshot) {
        restoreBookListSnapshot(queryClient, context.snapshot);
      }
    },
    onSettled: () => {
      void invalidateBooksList(queryClient, projectId);
    },
  });
}

export async function invalidateBookEditions(
  queryClient: QueryClient,
  projectId: string,
  bookId: string,
) {
  await queryClient.invalidateQueries({
    queryKey: booksKeys.editions(projectId, bookId),
  });
}

function toLatestBookCover(book: BookRecord): ProjectLatestBookCover {
  return {
    bookName: book.bookName,
    hallName: book.hallName,
    compilationDate: book.compilationDate,
    layoutConfig: book.layoutConfig as Record<string, unknown>,
  };
}

export function useBookActions(projectId: string) {
  const queryClient = useQueryClient();
  const selectBook = useBookStore((s) => s.selectBook);

  const patchBook = useCallback(
    (
      bookId: string,
      buildPatch: (current: BookRecord) => BookPatchPayload,
    ): Promise<BookRecord | null> => {
      if (!projectId) return Promise.resolve(null);
      return getBookPersistence().patchBook({
        projectId,
        bookId,
        getCurrent: () =>
          getCachedBooks(queryClient, projectId).find((b) => b.id === bookId),
        buildPatch,
        applyOptimistic: (optimistic) => {
          updateBooksCaches(queryClient, projectId, (prev) =>
            prev.map((b) => (b.id === bookId ? optimistic : b)),
          );
          syncVisibleProjectLatestBookCover(
            queryClient,
            projectId,
            toLatestBookCover(optimistic),
          );
        },
        applyServer: (saved) => {
          updateBooksCaches(queryClient, projectId, (prev) =>
            prev.map((b) => (b.id === bookId ? saved : b)),
          );
          syncVisibleProjectLatestBookCover(
            queryClient,
            projectId,
            toLatestBookCover(saved),
          );
          void invalidateVisibleProjects(queryClient);
        },
        onFailureRollback: async () => {
          await Promise.all([
            invalidateBooksList(queryClient, projectId),
            invalidateVisibleProjects(queryClient),
          ]);
        },
      });
    },
    [projectId, queryClient],
  );

  const createBook = useCallback(
    async (meta: BookMetaInput, folderId?: string | null) => {
      if (!projectId) return null;
      const list = getCachedBooks(queryClient, projectId);
      const bookName = meta.bookName.trim() || '新建谱书';
      const { book } = await getBookPersistence().transport.createBook(
        projectId,
        {
          folderId: folderId ?? null,
          bookName,
          headerName: meta.headerName.trim() || bookName || '谱书',
          hallName: meta.hallName.trim(),
          volumeNo: sanitizeVolumeNo(meta.volumeNo),
          editor: meta.editor.trim(),
          compilationDate:
            meta.compilationDate || new Date().toISOString().slice(0, 10),
          sections: meta.sections ?? createEmptySections(),
          publishingMeta: meta.publishingMeta ?? {},
          startPageNo: meta.startPageNo ?? 1,
          seq: list.length,
        },
      );
      syncVisibleProjectLatestBookCover(
        queryClient,
        projectId,
        toLatestBookCover(normalizeBookRecord(book)),
      );
      await Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
      ]);
      selectBook(projectId, book.id);
      return book.id;
    },
    [projectId, queryClient, selectBook],
  );

  const updateBookMeta = useCallback(
    (bookId: string, meta: Partial<BookMetaInput>) =>
      patchBook(bookId, (b) => ({
        ...(meta.bookName !== undefined
          ? { bookName: meta.bookName.trim() || b.bookName }
          : {}),
        ...(meta.headerName !== undefined
          ? { headerName: meta.headerName.trim() || b.bookName }
          : {}),
        ...(meta.hallName !== undefined
          ? { hallName: meta.hallName.trim() }
          : {}),
        ...(meta.volumeNo !== undefined
          ? { volumeNo: sanitizeVolumeNo(meta.volumeNo) }
          : {}),
        ...(meta.editor !== undefined ? { editor: meta.editor.trim() } : {}),
        ...(meta.compilationDate !== undefined
          ? { compilationDate: meta.compilationDate }
          : {}),
        ...(meta.publishingMeta !== undefined
          ? {
              publishingMeta: meta.replacePublishingMeta
                ? meta.publishingMeta
                : {
                    ...(b.publishingMeta ?? {}),
                    ...meta.publishingMeta,
                  },
            }
          : {}),
        ...(meta.startPageNo !== undefined
          ? { startPageNo: meta.startPageNo }
          : {}),
        ...(meta.publishingMeta !== undefined ||
        meta.bindingStyle !== undefined ||
        meta.openDirection !== undefined ||
        meta.paperSize !== undefined ||
        meta.startPageNo !== undefined
          ? {
              layoutConfig: {
                ...b.layoutConfig,
                ...(meta.bindingStyle !== undefined
                  ? { bindingStyle: meta.bindingStyle }
                  : {}),
                ...(meta.openDirection !== undefined
                  ? { openDirection: meta.openDirection }
                  : {}),
                ...(meta.paperSize !== undefined
                  ? { paperSize: meta.paperSize }
                  : {}),
                ...(meta.startPageNo !== undefined
                  ? { startPageNo: meta.startPageNo }
                  : {}),
                ...(meta.publishingMeta !== undefined
                  ? {
                      publishingMeta: meta.replacePublishingMeta
                        ? meta.publishingMeta
                        : {
                            ...(b.layoutConfig.publishingMeta ?? {}),
                            ...meta.publishingMeta,
                          },
                    }
                  : {}),
              },
            }
          : {}),
      })),
    [patchBook],
  );

  const duplicateBook = useCallback(
    async (bookId: string) => {
      if (!projectId) return;
      const { book } = await getBookPersistence().transport.duplicateBook(
        projectId,
        bookId,
      );
      syncVisibleProjectLatestBookCover(
        queryClient,
        projectId,
        toLatestBookCover(normalizeBookRecord(book)),
      );
      await Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
      ]);
      selectBook(projectId, book.id);
    },
    [projectId, queryClient, selectBook],
  );

  const deleteBook = useCallback(
    async (bookId: string) => {
      if (!projectId) return;
      const list = getCachedBooks(queryClient, projectId);
      const idx = list.findIndex((b) => b.id === bookId);
      await getBookPersistence().transport.deleteBook(projectId, bookId);
      getBookPersistence().resetSave(projectId, bookId);
      await Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
      ]);
      const remaining = list.filter((b) => b.id !== bookId);
      const selected = useBookStore.getState().selectedBookIdByProject[projectId];
      if (selected === bookId) {
        const fallback =
          remaining[Math.min(idx, remaining.length - 1)]?.id ?? '';
        selectBook(projectId, fallback);
      }
    },
    [projectId, queryClient, selectBook],
  );

  /**
   * 谱书目录持久化接缝：所有目录编排命令经纯领域模块 `applyBookCatalogCommand` 校验与归约后再落库。
   */
  const replaceBookSections = useCallback(
    (bookId: string, sections: BookRecord['sections']) => {
      patchBook(bookId, () => ({ sections }));
    },
    [patchBook],
  );

  const dispatchCatalogCommand = useCallback(
    (
      bookId: string,
      command: BookCatalogCommand,
    ): { blockedReason?: string } => {
      const current = getCachedBooks(queryClient, projectId).find(
        (b) => b.id === bookId,
      );
      if (current) {
        const preview = applyBookCatalogCommand(current.sections, command);
        if (preview.blockedReason) {
          return { blockedReason: preview.blockedReason };
        }
        if (!preview.changed) return {};
      }
      void patchBook(bookId, (b) => {
        const next = applyBookCatalogCommand(b.sections, command);
        return next.changed ? { sections: next.sections } : {};
      }).catch(() => undefined);
      return {};
    },
    [patchBook, projectId, queryClient],
  );

  const toggleTitlePage = useCallback(
    (bookId: string, enabled: boolean) =>
      patchBook(bookId, (b) => ({
        layoutConfig: {
          ...b.layoutConfig,
          publishingMeta: {
            ...(b.layoutConfig.publishingMeta ?? {}),
            showTitlePage: enabled,
          },
        },
      })),
    [patchBook],
  );

  const updateLayoutConfig = useCallback(
    (bookId: string, updates: Partial<BookLayoutConfig>) =>
      patchBook(bookId, (b) => ({
        layoutConfig: { ...b.layoutConfig, ...updates },
      })),
    [patchBook],
  );

  const generateEdition = useCallback(
    async (
      bookId: string,
      ctx: {
        articlesByKey: Record<string, ArticleDocument>;
        lineageTree: TreeItem[];
        personsByChart: Record<string, PersonDto[]>;
        graphIndexByChart: Record<string, LineageGraphIndex>;
        projectSurname?: string;
        resolvedHall?: string;
        generationWords?: string[];
        qrImageDataUrl?: string;
        qrUrl?: string;
        liveEditionSnapshot?: LiveEditionSnapshot;
      },
      options?: { publishToMobile?: boolean },
    ): Promise<GenerateEditionResult> =>
      getBookPersistence().generateEdition({
        projectId,
        bookId,
        getCurrent: () =>
          getCachedBooks(queryClient, projectId).find((b) => b.id === bookId),
        compileBook: (book) =>
          compileBookEdition({
            projectId,
            book,
            articlesByKey: ctx.articlesByKey,
            lineageTree: ctx.lineageTree,
            personsByChart: ctx.personsByChart,
            graphIndexByChart: ctx.graphIndexByChart,
            projectSurname: ctx.projectSurname,
            resolvedHall: ctx.resolvedHall,
            generationWords: ctx.generationWords,
            qrImageDataUrl: ctx.qrImageDataUrl,
            qrUrl: ctx.qrUrl,
          }),
        liveEditionSnapshot: ctx.liveEditionSnapshot,
        publishToMobile: options?.publishToMobile,
        onEditionCreated: (edition) => {
          queryClient.setQueryData<BookEdition>(
            booksKeys.edition(projectId, bookId, edition.id),
            edition,
          );
          return invalidateBookEditions(queryClient, projectId, bookId);
        },
        onEditionLimitReached: () =>
          invalidateBookEditions(queryClient, projectId, bookId),
      }),
    [projectId, queryClient],
  );

  const deleteEdition = useCallback(
    async (bookId: string, editionId: string) => {
      if (!projectId) return;
      await getBookPersistence().transport.deleteBookEdition(
        projectId,
        bookId,
        editionId,
      );
      queryClient.removeQueries({
        queryKey: booksKeys.edition(projectId, bookId, editionId),
      });
      await invalidateBookEditions(queryClient, projectId, bookId);
    },
    [projectId, queryClient],
  );

  const loadEditionDetail = useCallback(
    (bookId: string, editionId: string): Promise<BookEdition> => {
      if (!projectId || !bookId || !editionId) {
        return Promise.reject(new Error('缺少谱书版本参数'));
      }
      return queryClient.fetchQuery({
        queryKey: booksKeys.edition(projectId, bookId, editionId),
        queryFn: async () => {
          const data = await getBookPersistence().transport.fetchBookEdition(
            projectId,
            bookId,
            editionId,
          );
          return data.edition;
        },
      });
    },
    [projectId, queryClient],
  );

  const finalizeEditionPrint = useCallback(
    async (bookId: string, editionId: string) => {
      if (!projectId) return;
      const { edition } =
        await getBookPersistence().transport.updateBookEdition(
          projectId,
          bookId,
          editionId,
          { printStatus: 'finalized' },
        );
      queryClient.setQueryData<BookEdition>(
        booksKeys.edition(projectId, bookId, editionId),
        (prev) => (prev ? { ...prev, ...edition } : prev),
      );
      await invalidateBookEditions(queryClient, projectId, bookId);
    },
    [projectId, queryClient],
  );

  const setEditionPublished = useCallback(
    async (
      bookId: string,
      editionId: string,
      publishToMobile: boolean,
    ): Promise<BookEditionSummary | null> => {
      if (!projectId) return null;
      const { edition } =
        await getBookPersistence().transport.updateBookEdition(
          projectId,
          bookId,
          editionId,
          { publishToMobile },
        );
      queryClient.setQueryData<BookEdition>(
        booksKeys.edition(projectId, bookId, editionId),
        (prev) => (prev ? { ...prev, ...edition } : prev),
      );
      await invalidateBookEditions(queryClient, projectId, bookId);
      return edition;
    },
    [projectId, queryClient],
  );

  const uploadEditionPdf = useCallback(
    async (
      bookId: string,
      editionId: string,
      blob: Blob,
    ): Promise<BookEditionSummary | null> => {
      if (!projectId) return null;
      const uploader = getBookPersistence().transport.uploadBookEditionPdf;
      if (!uploader) {
        throw new Error('当前环境不支持上传谱书 PDF');
      }
      const { edition } = await uploader(projectId, bookId, editionId, blob);
      queryClient.setQueryData<BookEdition>(
        booksKeys.edition(projectId, bookId, editionId),
        (prev) => (prev ? { ...prev, ...edition } : prev),
      );
      await invalidateBookEditions(queryClient, projectId, bookId);
      return edition;
    },
    [projectId, queryClient],
  );

  const createEditionPrintJob = useCallback(
    async (
      bookId: string,
      editionId: string,
      options: {
        profile?: 'print' | 'digital';
        includeCropMarks: boolean;
        displayListGzipBase64?: string;
      },
    ): Promise<BookPrintJobDto> => {
      if (!projectId) {
        throw new Error('缺少项目参数');
      }
      const creator = getBookPersistence().transport.createBookPrintJob;
      if (!creator) {
        throw new Error('当前环境不支持导出印刷级 PDF');
      }
      const { job } = await creator(projectId, bookId, editionId, options);
      return job;
    },
    [projectId],
  );

  const fetchEditionPrintJob = useCallback(
    async (
      bookId: string,
      editionId: string,
      jobId: string,
    ): Promise<BookPrintJobDto> => {
      if (!projectId) {
        throw new Error('缺少项目参数');
      }
      const fetcher = getBookPersistence().transport.fetchBookPrintJob;
      if (!fetcher) {
        throw new Error('当前环境不支持查询印刷任务状态');
      }
      const { job } = await fetcher(projectId, bookId, editionId, jobId);
      return job;
    },
    [projectId],
  );

  const downloadEditionDigitalPdf = useCallback(
    async (bookId: string, editionId: string): Promise<Blob> => {
      if (!projectId) {
        throw new Error('缺少项目参数');
      }
      const downloader =
        getBookPersistence().transport.downloadBookEditionDigitalPdf;
      if (!downloader) {
        throw new Error('当前环境不支持下载电子版 PDF');
      }
      const blob = await downloader(projectId, bookId, editionId);
      await invalidateBookEditions(queryClient, projectId, bookId);
      return blob;
    },
    [projectId, queryClient],
  );

  const downloadEditionPrintPdf = useCallback(
    async (bookId: string, editionId: string): Promise<Blob> => {
      if (!projectId) {
        throw new Error('缺少项目参数');
      }
      const downloader =
        getBookPersistence().transport.downloadBookEditionPrintPdf;
      if (!downloader) {
        throw new Error('当前环境不支持下载印刷级 PDF');
      }
      const blob = await downloader(projectId, bookId, editionId);
      await invalidateBookEditions(queryClient, projectId, bookId);
      return blob;
    },
    [projectId, queryClient],
  );

  return {
    createBook,
    updateBookMeta,
    duplicateBook,
    deleteBook,
    replaceBookSections,
    dispatchCatalogCommand,
    toggleTitlePage,
    updateLayoutConfig,
    generateEdition,
    setEditionPublished,
    uploadEditionPdf,
    createEditionPrintJob,
    fetchEditionPrintJob,
    downloadEditionDigitalPdf,
    downloadEditionPrintPdf,
    deleteEdition,
    finalizeEditionPrint,
    loadEditionDetail,
  };
}
