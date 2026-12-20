import { useMemo, useState } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/features/auth/useAuthStore';
import { BookUnifiedReaderStage } from '@/features/books/components/BookUnifiedReaderStage';
import {
  compileTypesetSlice,
  type TypesetSliceResult,
} from '@/features/books/domain/typesetSliceCompiler';
import {
  loadTypesetSliceSession,
  useTypesetSlicePreviewStore,
} from '@/store/useTypesetSlicePreviewStore';

export const Route = createFileRoute('/book-reader/slice')({
  validateSearch: (search: Record<string, unknown>): { key?: string } => ({
    key: typeof search.key === 'string' && search.key.length > 0 ? search.key : undefined,
  }),
  beforeLoad: ({ location }) => {
    const { status } = useAuthStore.getState();
    if (status === 'anonymous') {
      throw redirect({
        to: '/login',
        search: { redirect: location.href },
        replace: true,
      });
    }
  },
  component: BookSliceReaderRoute,
});

function BookSliceReaderRoute() {
  const status = useAuthStore((s) => s.status);
  const { key } = Route.useSearch();
  const memorySession = useTypesetSlicePreviewStore((s) => s.session);
  const updateSlice = useTypesetSlicePreviewStore((s) => s.updateSlice);

  const persistedSession = useMemo(() => loadTypesetSliceSession(key), [key]);
  const baseSession = persistedSession ?? memorySession;

  const [overrideSlice, setOverrideSlice] = useState<TypesetSliceResult | null>(
    null,
  );
  const [overrideBookId, setOverrideBookId] = useState<string | null>(null);

  if (status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-[#282828] text-sm text-[#E8EAED]">
        正在检查登录状态...
      </div>
    );
  }

  if (!baseSession) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#282828] px-6 text-center text-[#F1F3F4]">
        <p className="text-base font-semibold">即时排印预览已失效</p>
        <p className="max-w-md text-xs text-[#DADCE0]">
          封面、谱文与谱系切片预览为即时生成，请返回原编辑页面重新点击「预览」。
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.close()}
        >
          关闭页面
        </Button>
      </div>
    );
  }

  const slice = overrideSlice ?? baseSession.slice;
  const availableBooks = baseSession.availableBooks;
  const selectedBookId = overrideBookId ?? baseSession.selectedBookId;
  const canRecompile =
    Boolean(baseSession.onSelectBook) ||
    (Boolean(baseSession.recompileInput) &&
      Array.isArray(availableBooks) &&
      availableBooks.length > 0);

  const handleSelectBook = canRecompile
    ? (bookId: string) => {
        if (baseSession.onSelectBook) {
          const nextSlice = baseSession.onSelectBook(bookId);
          if (nextSlice) {
            updateSlice(nextSlice, bookId);
            setOverrideSlice(nextSlice);
            setOverrideBookId(bookId);
          }
          return;
        }
        if (baseSession.recompileInput && availableBooks) {
          const nextBook = availableBooks.find((b) => b.id === bookId);
          if (!nextBook) return;
          const nextSlice = compileTypesetSlice({
            ...baseSession.recompileInput,
            book: nextBook,
          });
          setOverrideSlice(nextSlice);
          setOverrideBookId(bookId);
        }
      }
    : undefined;

  return (
    <BookUnifiedReaderStage
      title={slice.title}
      book={slice.book}
      pages={slice.pages}
      layout={slice.book.layoutConfig}
      resolvedHall={slice.resolvedHall}
      pdfFileName={slice.fileName}
      pdfMode="proof"
      defaultProofWatermark
      availableBooks={availableBooks}
      selectedBookId={selectedBookId}
      onSelectBook={handleSelectBook}
    />
  );
}
