import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { BookListPanel } from '../features/books/components/BookListPanel';
import {
  createBookPersistence,
  setBookPersistenceForTest,
} from '../features/books/domain/bookPersistence';
import { booksKeys, useReorderBooksMutation } from '../features/books/queries';
import type { BookRecord } from '../features/books/types';

const mocks = vi.hoisted(() => ({
  selectBook: vi.fn(),
  reorderBooksRequest: vi.fn(),
  toastError: vi.fn(),
  fetchBooks: vi.fn(async () => ({ books: [] as unknown[] })),
}));

function installMockBookTransport() {
  setBookPersistenceForTest(
    createBookPersistence({
      fetchBooks: (...args: Parameters<typeof mocks.fetchBooks>) =>
        mocks.fetchBooks(...args) as Promise<{ books: BookRecord[] }>,
      createBook: vi.fn(),
      updateBook: vi.fn(),
      duplicateBook: vi.fn(),
      reorderBooks: mocks.reorderBooksRequest,
      deleteBook: vi.fn(),
      fetchBookEditions: vi.fn(),
      fetchBookEdition: vi.fn(),
      createBookEdition: vi.fn(),
      updateBookEdition: vi.fn(),
      deleteBookEdition: vi.fn(),
    }),
  );
}

vi.mock('../hooks/useActiveProject', () => ({
  useActiveProject: () => ({
    projectId: 'p1',
    project: { name: '测试家族' },
    surname: '王',
    canWrite: true,
  }),
}));

vi.mock('../store/useBookStore', () => ({
  useBookStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      selectedBookIdByProject: {},
      selectBook: mocks.selectBook,
      setActiveStep: vi.fn(),
    }),
}));

vi.mock('../features/books/components/BookCoverThumb', () => ({
  BookCoverThumb: () => null,
}));
vi.mock('../features/books/components/BookBasicInfoModal', () => ({
  BookBasicInfoModal: () => null,
}));
vi.mock('../dashboard/components/ConfirmDialog', () => ({
  default: () => null,
}));
vi.mock('sonner', () => ({
  toast: { error: mocks.toastError },
}));
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => '/projects/p1/books',
}));
vi.mock('../features/dashboard/queries', () => ({
  useFamilyLayoutConfigQuery: () => ({ data: undefined }),
  invalidateVisibleProjects: vi.fn(),
  syncVisibleProjectLatestBookCover: vi.fn(),
}));

const makeBooks = (): BookRecord[] =>
  ['甲谱', '乙谱', '丙谱'].map((name, index) =>
    ({
      id: `b${index + 1}`,
      bookName: name,
      headerName: name,
      hallName: '',
      volumeNo: `卷${index + 1}`,
      editor: '',
      compilationDate: '2026-01-01',
      sections: {},
      layoutConfig: {},
      seq: index,
    }) as unknown as BookRecord,
  );

const cardIds = () =>
  Array.from(document.querySelectorAll('[data-testid^="book-card-"]')).map(
    (element) => element.getAttribute('data-testid')?.replace('book-card-', ''),
  );

function makeClient(books: BookRecord[]) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  client.setQueryData(booksKeys.list('p1'), books);
  return client;
}

function renderWithClient(client: QueryClient, children: ReactNode) {
  mocks.fetchBooks.mockResolvedValue({
    books: client.getQueryData<BookRecord[]>(booksKeys.list('p1')) ?? [],
  });
  return render(
    <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  );
}

describe('BookListPanel sortable tree', () => {
  afterEach(() => {
    setBookPersistenceForTest(null);
  });

  beforeEach(() => {
    installMockBookTransport();
    vi.clearAllMocks();
    mocks.reorderBooksRequest.mockReset();
    mocks.reorderBooksRequest.mockResolvedValue({ books: makeBooks() });
  });

  it('renders books inside the unified sortable tree and selects a book on click', async () => {
    const client = makeClient(makeBooks());
    await renderWithClient(client, <BookListPanel />);

    expect(cardIds()).toEqual(['b1', 'b2', 'b3']);
    await userEvent.click(page.getByRole('button', { name: '乙谱 · 卷2' }));
    expect(mocks.selectBook).toHaveBeenCalledWith('p1', 'b2');
  });

  it('reorders books via the row overflow menu 下移 action', async () => {
    const books = makeBooks();
    const reordered = [
      { ...books[1], seq: 0 },
      { ...books[0], seq: 1 },
      { ...books[2], seq: 2 },
    ];
    mocks.reorderBooksRequest.mockResolvedValueOnce({ books: reordered });
    const client = makeClient(books);
    await renderWithClient(client, <BookListPanel />);
    mocks.fetchBooks.mockResolvedValue({ books: reordered });

    await userEvent.click(
      page.getByRole('button', { name: '更多操作：甲谱' }),
    );
    await userEvent.click(page.getByRole('menuitem', { name: '下移' }));

    await vi.waitFor(() =>
      expect(mocks.reorderBooksRequest).toHaveBeenCalledWith('p1', [
        'b2',
        'b1',
        'b3',
      ]),
    );
    await vi.waitFor(() => expect(cardIds()).toEqual(['b2', 'b1', 'b3']));
  });

  it('rolls back the optimistic order and invalidates when reorder fails', async () => {
    const books = makeBooks();
    const client = makeClient(books);
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    let rejectRequest: (reason?: unknown) => void = () => undefined;
    mocks.reorderBooksRequest.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );

    function Harness() {
      const mutation = useReorderBooksMutation('p1');
      return (
        <button
          type="button"
          data-testid="trigger-reorder"
          onClick={() => {
            mutation.mutate(['b3', 'b1', 'b2']);
          }}
        >
          重排
        </button>
      );
    }

    await renderWithClient(client, <Harness />);

    await userEvent.click(page.getByTestId('trigger-reorder'));
    await vi.waitFor(() => {
      expect(
        client
          .getQueryData<BookRecord[]>(booksKeys.list('p1'))
          ?.map((b) => b.id),
      ).toEqual(['b3', 'b1', 'b2']);
    });

    rejectRequest(new Error('排序失败'));
    await vi.waitFor(() => {
      expect(
        client
          .getQueryData<BookRecord[]>(booksKeys.list('p1'))
          ?.map((b) => b.id),
      ).toEqual(['b1', 'b2', 'b3']);
    });
    expect(invalidateSpy).toHaveBeenCalled();
  });
});
