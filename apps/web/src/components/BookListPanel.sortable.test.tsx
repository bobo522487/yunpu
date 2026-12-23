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

describe('BookListPanel sortable cards', () => {
  afterEach(() => {
    setBookPersistenceForTest(null);
  });

  beforeEach(() => {
    installMockBookTransport();
    vi.clearAllMocks();
    mocks.reorderBooksRequest.mockReset();
    mocks.reorderBooksRequest.mockResolvedValue({ books: makeBooks() });
  });

  it('exposes an accessible drag handle on a card that still opens on click / Enter', async () => {
    const client = makeClient(makeBooks());
    await renderWithClient(client, <BookListPanel />);

    const card = page.getByTestId('book-card-b1').element();
    expect(card.getAttribute('role')).toBe('button');
    expect(card.getAttribute('tabindex')).toBe('0');

    const handle = page.getByTestId('book-drag-handle-b1').element();
    expect(handle.tagName).toBe('BUTTON');
    expect(handle.getAttribute('aria-label')).toBe('拖动排序《甲谱》');
    expect(handle.getAttribute('role')).toBe('button');
    expect(handle.getAttribute('tabindex')).toBe('0');
    expect(handle.className).toContain('touch-none');
    expect(handle.getAttribute('aria-roledescription')).toBeTruthy();

    await userEvent.click(page.getByTestId('book-card-b2'));
    expect(mocks.selectBook).toHaveBeenCalledWith('p1', 'b2');

    mocks.selectBook.mockClear();
    await userEvent.click(page.getByTestId('book-drag-handle-b1'));
    expect(mocks.selectBook).not.toHaveBeenCalled();

    await page.getByTestId('book-card-b3').element().focus();
    await userEvent.keyboard('{Enter}');
    expect(mocks.selectBook).toHaveBeenCalledWith('p1', 'b3');
  });

  it('keeps 上移/下移 fallback buttons functional', async () => {
    const books = makeBooks();
    mocks.reorderBooksRequest.mockResolvedValueOnce({
      books: [books[1], books[0], books[2]],
    });
    const client = makeClient(books);
    await renderWithClient(client, <BookListPanel />);

    await userEvent.click(
      page.getByRole('button', { name: '下移' }).nth(0).element(),
    );
    expect(mocks.reorderBooksRequest).toHaveBeenCalledWith('p1', [
      'b2',
      'b1',
      'b3',
    ]);
    await vi.waitFor(() => expect(cardIds()).toEqual(['b2', 'b1', 'b3']));
  });

  it('supports keyboard sorting via the handle listeners', async () => {
    const books = makeBooks();
    mocks.reorderBooksRequest.mockResolvedValueOnce({
      books: [books[1], books[0], books[2]],
    });
    const client = makeClient(books);
    await renderWithClient(client, <BookListPanel />);
    mocks.fetchBooks.mockResolvedValue({
      books: [books[1], books[0], books[2]],
    });

    await page.getByTestId('book-drag-handle-b1').element().focus();
    await userEvent.keyboard(' ');
    await expect.element(page.getByText('甲谱 · 卷1')).toBeInTheDocument();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard(' ');

    await vi.waitFor(() =>
      expect(mocks.reorderBooksRequest).toHaveBeenCalledWith('p1', [
        'b2',
        'b1',
        'b3',
      ]),
    );
    await vi.waitFor(() => expect(cardIds()).toEqual(['b2', 'b1', 'b3']));
  });

  it('cancels a keyboard drag with Escape and announces in Chinese', async () => {
    const client = makeClient(makeBooks());
    await renderWithClient(client, <BookListPanel />);

    await page.getByTestId('book-drag-handle-b1').element().focus();
    await userEvent.keyboard(' ');
    await expect.element(page.getByText('甲谱 · 卷1')).toBeInTheDocument();
    expect(document.body.textContent).toContain('的位置');
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByText('甲谱 · 卷1')).not.toBeInTheDocument();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('已取消拖拽排序'),
    );
    expect(mocks.reorderBooksRequest).not.toHaveBeenCalled();
  });

  it('supports pointer sorting via the handle listeners', async () => {
    const books = makeBooks();
    mocks.reorderBooksRequest.mockResolvedValueOnce({
      books: [books[1], books[0], books[2]],
    });
    const client = makeClient(books);
    await renderWithClient(client, <BookListPanel />);
    mocks.fetchBooks.mockResolvedValue({
      books: [books[1], books[0], books[2]],
    });

    const handle = page.getByTestId('book-drag-handle-b1').element();
    const rect = handle.getBoundingClientRect();
    await userEvent.pointer({ keys: '[MouseLeft>]', target: handle });
    await userEvent.pointer({
      coords: { x: rect.left + rect.width / 2, y: rect.top + 180 },
    });
    await userEvent.pointer({ keys: '[/MouseLeft]' });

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
      expect(client.getQueryData<BookRecord[]>(booksKeys.list('p1'))?.map((b) => b.id)).toEqual([
        'b3',
        'b1',
        'b2',
      ]);
    });

    rejectRequest(new Error('排序失败'));
    await vi.waitFor(() => {
      expect(
        client.getQueryData<BookRecord[]>(booksKeys.list('p1'))?.map((b) => b.id),
      ).toEqual(['b1', 'b2', 'b3']);
    });
    expect(invalidateSpy).toHaveBeenCalled();
  });
});
