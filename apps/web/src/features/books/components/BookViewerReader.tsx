import React from 'react';
import type { BookEdition, BookRecord } from '../types';
import { BookUnifiedReaderStage } from './BookUnifiedReaderStage';

export interface BookViewerReaderProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
}

/**
 * 查看者（viewer）专属纯在线谱书阅读器（ADR-0138）：
 * 复用统一 Chrome 原生风格阅读器舞台，但严格隐藏下载 PDF、打印与版式切换入口，守住只读权限红线。
 */
export const BookViewerReader: React.FC<BookViewerReaderProps> = ({
  book,
  edition,
  resolvedHall,
}) => {
  const title = book.volumeNo
    ? `${book.bookName} ${book.volumeNo}`
    : book.bookName;

  return (
    <BookUnifiedReaderStage
      title={title}
      book={book}
      pages={edition.pages ?? []}
      layout={edition.layoutSnapshot ?? book.layoutConfig}
      resolvedHall={resolvedHall}
      pdfFileName={`${book.bookName}.pdf`}
      embedded
      readOnlyViewer
      defaultProofWatermark={false}
    />
  );
};
