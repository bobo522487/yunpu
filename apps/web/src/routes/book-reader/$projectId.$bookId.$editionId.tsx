import { createFileRoute, redirect } from '@tanstack/react-router';
import { useAuthStore } from '@/features/auth/useAuthStore';
import { BookFlipReaderPage } from '@/features/books/components/BookFlipReaderPage';

export const Route = createFileRoute(
  '/book-reader/$projectId/$bookId/$editionId',
)({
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
  component: BookFlipReaderRoute,
});

function BookFlipReaderRoute() {
  const status = useAuthStore((s) => s.status);
  const { projectId, bookId, editionId } = Route.useParams();

  if (status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-[#525659] text-sm text-[#E8EAED]">
        正在检查登录状态...
      </div>
    );
  }

  return (
    <BookFlipReaderPage
      projectId={projectId}
      bookId={bookId}
      editionId={editionId}
    />
  );
}
