import { createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/features/auth/useAuthStore';
import { BookUnifiedReaderStage } from '@/features/books/components/BookUnifiedReaderStage';
import { useTypesetSlicePreviewStore } from '@/store/useTypesetSlicePreviewStore';

export const Route = createFileRoute('/book-reader/slice')({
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
  const router = useRouter();
  const navigate = useNavigate();
  const session = useTypesetSlicePreviewStore((s) => s.session);
  const updateSlice = useTypesetSlicePreviewStore((s) => s.updateSlice);

  if (status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-[#525659] text-sm text-[#E8EAED]">
        正在检查登录状态...
      </div>
    );
  }

  const handleBack = () => {
    if (window.history.length > 1) {
      router.history.back();
    } else {
      void navigate({ to: (session?.returnTo || '/books') as '/books' });
    }
  };

  if (!session) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#525659] px-6 text-center text-[#F1F3F4]">
        <p className="text-base font-semibold">即时排印预览已失效</p>
        <p className="max-w-md text-xs text-[#DADCE0]">
          封面、谱文与谱系切片预览为内存即时生成，页面刷新后需返回原编辑界面重新点击「预览」。
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleBack}
        >
          返回工作台
        </Button>
      </div>
    );
  }

  const { slice, availableBooks, selectedBookId, onSelectBook } = session;

  const handleSelectBook = onSelectBook
    ? (bookId: string) => {
        const nextSlice = onSelectBook(bookId);
        if (nextSlice) {
          updateSlice(nextSlice, bookId);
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
      onBack={handleBack}
      availableBooks={availableBooks}
      selectedBookId={selectedBookId}
      onSelectBook={handleSelectBook}
    />
  );
}
