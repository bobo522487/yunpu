import { useMemo } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/features/auth/useAuthStore';
import { BookUnifiedReaderStage } from '@/features/books/components/BookUnifiedReaderStage';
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
  const persistedSession = useMemo(() => loadTypesetSliceSession(key), [key]);
  const baseSession = persistedSession ?? memorySession;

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

  const { slice } = baseSession;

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
    />
  );
}
