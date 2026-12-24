import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import { useProjectQuery } from '../../dashboard/queries';
import { useBookEditionQuery, useBooksQuery } from '../queries';
import type { BookEdition, BookRecord } from '../types';
import { BookUnifiedReaderStage } from './BookUnifiedReaderStage';

interface BookFlipReaderStageProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
}

export const BookFlipReaderStage: React.FC<BookFlipReaderStageProps> = ({
  book,
  edition,
  resolvedHall,
}) => {
  const title = book.volumeNo
    ? `${book.bookName} ${book.volumeNo}`
    : book.bookName;
  const pdfFileName = `${book.bookName}${book.volumeNo ? `-${book.volumeNo}` : ''}-${edition.createdAt.slice(0, 10)}.pdf`;

  return (
    <BookUnifiedReaderStage
      title={title}
      book={book}
      pages={edition.pages ?? []}
      layout={edition.layoutSnapshot ?? book.layoutConfig}
      resolvedHall={resolvedHall}
      pdfFileName={pdfFileName}
      pdfMode="print"
      defaultProofWatermark={!edition.publishedAt}
    />
  );
};

interface BookFlipReaderPageProps {
  projectId: string;
  bookId: string;
  editionId: string;
}

export const BookFlipReaderPage: React.FC<BookFlipReaderPageProps> = ({
  projectId,
  bookId,
  editionId,
}) => {
  const { data: project } = useProjectQuery(projectId);
  const { data: books = [], isLoading: booksLoading } =
    useBooksQuery(projectId);
  const {
    data: edition,
    isLoading: editionLoading,
    error,
    refetch,
  } = useBookEditionQuery(projectId, bookId, editionId);

  const book = books.find((b) => b.id === bookId);
  const resolvedHall =
    (book?.hallName || '').trim() || (project?.hallName || '').trim() || '';

  if (booksLoading || editionLoading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[var(--lineage-canvas-bg)] text-foreground">
        <Loader2 size={24} className="animate-spin text-primary" />
        <p className="text-sm">正在加载谱书页面…</p>
      </div>
    );
  }

  if (error || !edition || !book) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[var(--lineage-canvas-bg)] px-6 text-center text-foreground">
        <p className="text-base font-semibold">无法打开谱书预览</p>
        <p className="max-w-md text-xs text-muted-foreground">
          {error
            ? errorMessage(error)
            : '该谱书版本可能已被删除，或当前账号无权限查看。'}
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            重试加载
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => window.close()}
            className="text-muted-foreground hover:text-foreground"
          >
            关闭页面
          </Button>
        </div>
      </div>
    );
  }

  return (
    <BookFlipReaderStage
      book={book}
      edition={edition}
      resolvedHall={resolvedHall}
    />
  );
};
