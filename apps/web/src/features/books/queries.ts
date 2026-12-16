import { useCallback } from 'react';
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
  type BookLayoutConfigInput,
  type BookSectionsInput,
  type CreateBookEditionInput,
  type FolderDto,
} from '@yunpu/shared';
import type { TreeItem } from '../../components/common/Tree/types';
import { errorMessage } from '../../lib/api';
import {
  type BookSaveEntry,
  useBookStore,
} from '../../store/useBookStore';
import type { ArticleDocument } from '../articles/types';
import type { PersonDto } from '../lineage/api';
import type { LineageGraphIndex } from '../lineage/domain/lineageGraphIndex';
import {
  createBookEditionRequest,
  createBookRequest,
  deleteBookEditionRequest,
  deleteBookRequest,
  duplicateBookRequest,
  fetchBookEditions,
  fetchBooks,
  finalizeBookEditionPrintRequest,
  reorderBooksRequest,
  updateBookEditionRequest,
  updateBookRequest,
} from './api';
import { compileBookEdition } from './bookCompiler';
import { formatTimestampNow, sanitizeVolumeNo } from './bookFormat';
import {
  applyBookCatalogCommand,
  normalizeBookCatalogSections,
  type BookCatalogCommand,
} from './domain/bookCatalog';
import type {
  BookEdition,
  BookLayoutConfig,
  BookMetaInput,
  BookRecord,
  CatalogSectionCode,
  CatalogSectionState,
} from './types';

export const booksKeys = {
  all: ['books'] as const,
  list: (projectId: string) => ['books', 'list', projectId] as const,
  directory: (projectId: string) => ['books', 'directory', projectId] as const,
  editions: (projectId: string, bookId: string) =>
    ['books', 'editions', projectId, bookId] as const,
};

function normalizeBookRecord(book: BookRecord): BookRecord {
  const normalizedSections = normalizeBookCatalogSections(book.sections);
  if (normalizedSections === book.sections) return book;
  return {
    ...book,
    sections: normalizedSections,
  };
}

const bookWriteChains = new Map<string, Promise<unknown>>();
const failedBookSaveRetries = new Map<string, () => Promise<unknown>>();

export function bookSaveKey(projectId: string, bookId: string): string {
  return `${projectId}::${bookId}`;
}

export function useBookSaveState(
  projectId: string,
  bookId: string,
): BookSaveEntry | undefined {
  const key = projectId && bookId ? bookSaveKey(projectId, bookId) : '';
  return useBookStore((s) => (key ? s.bookSaveByKey[key] : undefined));
}

/** 等待当前谱书的自动保存队列全部结束，返回最终保存状态。 */
export async function waitForBookSave(
  projectId: string,
  bookId: string,
): Promise<BookSaveEntry> {
  const key = bookSaveKey(projectId, bookId);
  let chain = bookWriteChains.get(key);
  while (chain) {
    const current = chain;
    await current;
    const latest = bookWriteChains.get(key);
    if (latest === current) break;
    chain = latest;
  }
  return (
    useBookStore.getState().bookSaveByKey[key] ?? {
      status: 'idle',
      pending: 0,
    }
  );
}

/** 重试最近一次失败的自动保存（同一编辑动作重新入队）。 */
export function retryBookSave(projectId: string, bookId: string): void {
  const key = bookSaveKey(projectId, bookId);
  const retry = failedBookSaveRetries.get(key);
  if (!retry) return;
  failedBookSaveRetries.delete(key);
  void retry().catch(() => undefined);
}

function enqueueBookMutation<T>(
  bookKey: string,
  task: () => Promise<T>,
): Promise<T> {
  const prev = bookWriteChains.get(bookKey) ?? Promise.resolve();
  const next = prev.then(task, task);
  bookWriteChains.set(
    bookKey,
    next.catch(() => undefined),
  );
  return next;
}

export function useBooksQuery(projectId: string) {
  return useQuery<BookRecord[]>({
    queryKey: booksKeys.list(projectId),
    queryFn: async () => {
      const data = await fetchBooks(projectId);
      return data.books.map(normalizeBookRecord);
    },
    enabled: Boolean(projectId),
  });
}

export function useBooksDirectoryQuery(projectId: string) {
  return useQuery<{ books: BookRecord[]; folders: FolderDto[] }>({
    queryKey: booksKeys.directory(projectId),
    queryFn: async () => {
      const data = await fetchBooks(projectId);
      return {
        books: data.books.map(normalizeBookRecord),
        folders: data.folders ?? [],
      };
    },
    enabled: Boolean(projectId),
  });
}

export function useBookEditionsQuery(projectId: string, bookId: string) {
  return useQuery<BookEdition[]>({
    queryKey: booksKeys.editions(projectId, bookId),
    queryFn: async () => {
      const data = await fetchBookEditions(projectId, bookId);
      return data.editions;
    },
    enabled: Boolean(projectId && bookId),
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

export interface BookListSnapshot {
  queryKey: ReturnType<typeof booksKeys.list>;
  books: BookRecord[] | undefined;
}

export function captureBookListSnapshot(
  queryClient: QueryClient,
  projectId: string,
): BookListSnapshot {
  return {
    queryKey: booksKeys.list(projectId),
    books: queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)),
  };
}

export function restoreBookListSnapshot(
  queryClient: QueryClient,
  snapshot: BookListSnapshot,
): void {
  queryClient.setQueryData(snapshot.queryKey, snapshot.books);
}

/**
 * Optimistically reorders the cached book list, restoring the pre-drag snapshot
 * on failure. Invalidation on settle keeps the server order authoritative.
 */
export function useReorderBooksMutation(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookIds: string[]) => reorderBooksRequest(projectId, bookIds),
    onMutate: async (bookIds) => {
      await queryClient.cancelQueries({ queryKey: booksKeys.list(projectId) });
      const snapshot = captureBookListSnapshot(queryClient, projectId);
      const current = snapshot.books ?? [];
      const positions = new Map(bookIds.map((id, index) => [id, index]));
      const optimistic = [...current].sort(
        (a, b) =>
          (positions.get(a.id) ?? bookIds.length) -
          (positions.get(b.id) ?? bookIds.length),
      );
      queryClient.setQueryData<BookRecord[]>(
        booksKeys.list(projectId),
        optimistic,
      );
      return { snapshot };
    },
    onSuccess: ({ books }) => {
      queryClient.setQueryData<BookRecord[]>(
        booksKeys.list(projectId),
        books.map(normalizeBookRecord),
      );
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

export function useBookActions(projectId: string) {
  const queryClient = useQueryClient();
  const selectBook = useBookStore((s) => s.selectBook);

  const patchBook = useCallback(
    function patchBookImpl(
      bookId: string,
      buildPatch: (current: BookRecord) => {
        bookName?: string;
        headerName?: string;
        hallName?: string;
        volumeNo?: string;
        editor?: string;
        compilationDate?: string;
        sections?: Record<CatalogSectionCode, CatalogSectionState>;
        layoutConfig?: BookLayoutConfig;
      },
    ): Promise<BookRecord | null> {
      if (!projectId) return Promise.resolve(null);
      const saveKey = bookSaveKey(projectId, bookId);
      useBookStore.getState().beginBookSave(saveKey);
      return enqueueBookMutation(saveKey, async () => {
        let failure: string | undefined;
        try {
          const list =
            queryClient.getQueryData<BookRecord[]>(
              booksKeys.list(projectId),
            ) ?? [];
          const current = list.find((b) => b.id === bookId);
          if (!current) return null;
          const patch = buildPatch(current);
          const optimistic: BookRecord = {
            ...current,
            ...patch,
            updatedAt: formatTimestampNow(),
          };
          queryClient.setQueryData<BookRecord[]>(
            booksKeys.list(projectId),
            (prev) =>
              (prev ?? []).map((b) => (b.id === bookId ? optimistic : b)),
          );

          try {
            const { book } = await updateBookRequest(projectId, bookId, {
              version: current.version ?? 1,
              ...(patch.bookName !== undefined
                ? { bookName: patch.bookName }
                : {}),
              ...(patch.headerName !== undefined
                ? { headerName: patch.headerName }
                : {}),
              ...(patch.hallName !== undefined
                ? { hallName: patch.hallName }
                : {}),
              ...(patch.volumeNo !== undefined
                ? { volumeNo: patch.volumeNo }
                : {}),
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
            });
            const normalized = normalizeBookRecord(book);
            queryClient.setQueryData<BookRecord[]>(
              booksKeys.list(projectId),
              (prev) =>
                (prev ?? []).map((b) => (b.id === bookId ? normalized : b)),
            );
            failedBookSaveRetries.delete(saveKey);
            return normalized;
          } catch (error) {
            await invalidateBooksList(queryClient, projectId);
            throw error;
          }
        } catch (error) {
          failure = errorMessage(error);
          failedBookSaveRetries.set(saveKey, () =>
            patchBookImpl(bookId, buildPatch),
          );
          throw error;
        } finally {
          useBookStore.getState().finishBookSave(saveKey, failure);
        }
      });
    },
    [projectId, queryClient],
  );

  const createBook = useCallback(
    async (meta: BookMetaInput, folderId?: string | null) => {
      if (!projectId) return null;
      const list =
        queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)) ?? [];
      const bookName = meta.bookName.trim() || '新建谱书';
      const { book } = await createBookRequest(projectId, {
        folderId: folderId ?? null,
        bookName,
        headerName: meta.headerName.trim() || bookName || '谱书',
        hallName: meta.hallName.trim(),
        volumeNo: sanitizeVolumeNo(meta.volumeNo),
        editor: meta.editor.trim(),
        compilationDate:
          meta.compilationDate || new Date().toISOString().slice(0, 10),
        sections: createEmptySections() as BookSectionsInput,
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          ...(meta.publishingMeta ? { publishingMeta: meta.publishingMeta } : {}),
        },
        seq: list.length,
      });
      await invalidateBooksList(queryClient, projectId);
      selectBook(projectId, book.id);
      return book.id;
    },
    [projectId, queryClient, selectBook],
  );

  const updateBookMeta = useCallback(
    (bookId: string, meta: BookMetaInput) =>
      patchBook(bookId, (b) => ({
        bookName: meta.bookName.trim() || b.bookName,
        headerName: meta.headerName.trim() || b.headerName,
        hallName: meta.hallName.trim(),
        volumeNo: sanitizeVolumeNo(meta.volumeNo),
        editor: meta.editor.trim(),
        compilationDate: meta.compilationDate || b.compilationDate,
        ...(meta.publishingMeta !== undefined
          ? {
              layoutConfig: {
                ...b.layoutConfig,
                publishingMeta: meta.publishingMeta,
              },
            }
          : {}),
      })),
    [patchBook],
  );

  const duplicateBook = useCallback(
    async (bookId: string) => {
      if (!projectId) return;
      const { book } = await duplicateBookRequest(projectId, bookId);
      await invalidateBooksList(queryClient, projectId);
      selectBook(projectId, book.id);
    },
    [projectId, queryClient, selectBook],
  );

  const deleteBook = useCallback(
    async (bookId: string) => {
      if (!projectId) return;
      const list =
        queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)) ?? [];
      const idx = list.findIndex((b) => b.id === bookId);
      await deleteBookRequest(projectId, bookId);
      await invalidateBooksList(queryClient, projectId);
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
  const dispatchCatalogCommand = useCallback(
    (
      bookId: string,
      command: BookCatalogCommand,
    ): { blockedReason?: string } => {
      const list =
        queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)) ?? [];
      const current = list.find((b) => b.id === bookId);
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
      });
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
        generationWords?: string[];
      },
      options?: { publishToMobile?: boolean },
    ): Promise<BookEdition | null> => {
      if (!projectId) return null;
      const list =
        queryClient.getQueryData<BookRecord[]>(booksKeys.list(projectId)) ?? [];
      const book = list.find((b) => b.id === bookId);
      if (!book) return null;

      const compiled = compileBookEdition({
        projectId,
        book,
        articlesByKey: ctx.articlesByKey,
        lineageTree: ctx.lineageTree,
        personsByChart: ctx.personsByChart,
        graphIndexByChart: ctx.graphIndexByChart,
        projectSurname: ctx.projectSurname,
        generationWords: ctx.generationWords,
      });

      const { edition } = await createBookEditionRequest(projectId, bookId, {
        pageCount: compiled.pageCount,
        memberCount: compiled.memberCount,
        wordCount: compiled.wordCount,
        layoutSnapshot: compiled.layoutSnapshot,
        pages: compiled.pages as CreateBookEditionInput['pages'],
        ...(options?.publishToMobile !== undefined
          ? { publishToMobile: options.publishToMobile }
          : {}),
      });
      await invalidateBookEditions(queryClient, projectId, bookId);
      return edition;
    },
    [projectId, queryClient],
  );

  const deleteEdition = useCallback(
    async (bookId: string, editionId: string) => {
      if (!projectId) return;
      await deleteBookEditionRequest(projectId, bookId, editionId);
      await invalidateBookEditions(queryClient, projectId, bookId);
    },
    [projectId, queryClient],
  );

  const finalizeEditionPrint = useCallback(
    async (bookId: string, editionId: string) => {
      if (!projectId) return;
      await finalizeBookEditionPrintRequest(projectId, bookId, editionId);
      await invalidateBookEditions(queryClient, projectId, bookId);
    },
    [projectId, queryClient],
  );

  const setEditionPublished = useCallback(
    async (
      bookId: string,
      editionId: string,
      publishToMobile: boolean,
    ): Promise<BookEdition | null> => {
      if (!projectId) return null;
      const { edition } = await updateBookEditionRequest(
        projectId,
        bookId,
        editionId,
        { publishToMobile },
      );
      await invalidateBookEditions(queryClient, projectId, bookId);
      return edition;
    },
    [projectId, queryClient],
  );

  return {
    createBook,
    updateBookMeta,
    duplicateBook,
    deleteBook,
    dispatchCatalogCommand,
    toggleTitlePage,
    updateLayoutConfig,
    generateEdition,
    setEditionPublished,
    deleteEdition,
    finalizeEditionPrint,
  };
}
