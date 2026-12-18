import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildBookCoverThumbModel } from '../domain/bookCoverThumbModel';
import type {
  BookBindingStyle,
  BookEdition,
  BookEditionSummary,
  BookFishtailStyle,
  BookRecord,
  CompiledPage,
} from '../types';
import { FrontMatterPage } from './FrontMatterPage';

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

const THUMB_DIMENSIONS = {
  sm: { width: 50, height: 70, className: 'w-[50px] h-[70px]' },
  md: { width: 76, height: 106, className: 'w-[76px] h-[106px]' },
} as const;

export interface BookCoverThumbProps {
  book?: BookRecord;
  edition?: BookEdition | BookEditionSummary;
  resolvedHall?: string;
  bookName?: string;
  volumeNo?: string;
  bindingStyle?: BookBindingStyle;
  size?: 'sm' | 'md';
}

export const BookCoverThumb: React.FC<BookCoverThumbProps> = ({
  book,
  edition,
  resolvedHall,
  bookName,
  volumeNo,
  bindingStyle,
  size = 'sm',
}) => {
  const dim = THUMB_DIMENSIONS[size];
  const scale = Math.round((dim.width / COVER_BASE_WIDTH) * 10000) / 10000;

  const { book: resolvedBook, coverPage } = useMemo(
    () =>
      buildBookCoverThumbModel({
        book,
        edition,
        resolvedHall,
        bookName,
        volumeNo,
        bindingStyle,
      }),
    [book, edition, resolvedHall, bookName, volumeNo, bindingStyle],
  );

  return (
    <div
      title={resolvedBook.bookName}
      className={`relative shrink-0 overflow-hidden select-none rounded-[2px] border border-black/15 shadow-xs ${dim.className}`}
    >
      <div
        className="pointer-events-none absolute top-0 left-0 flex will-change-transform"
        style={{
          width: `${COVER_BASE_WIDTH}px`,
          height: `${COVER_BASE_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <FrontMatterPage
          page={coverPage}
          book={resolvedBook}
          resolvedHall={resolvedHall ?? resolvedBook.hallName}
        />
      </div>
    </div>
  );
};

export interface FrontMatterThumbProps {
  page: CompiledPage;
  book: BookRecord;
  resolvedHall?: string;
}

/**
 * 响应式等比缩放的前置/封底页真实缩略图（用于排版预览右侧页面栏，与封面编辑器 100% 同源）。
 */
export const FrontMatterThumb: React.FC<FrontMatterThumbProps> = ({
  page,
  book,
  resolvedHall,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.38);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) {
        const next = Math.round((width / COVER_BASE_WIDTH) * 10000) / 10000;
        setScale((prev) => (prev === next ? prev : next));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={boxRef}
      className="relative flex-1 overflow-hidden select-none"
      style={{ aspectRatio: `${COVER_BASE_WIDTH} / ${COVER_BASE_HEIGHT}` }}
    >
      <div
        className="pointer-events-none absolute top-0 left-0 flex will-change-transform"
        style={{
          width: `${COVER_BASE_WIDTH}px`,
          height: `${COVER_BASE_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <FrontMatterPage
          page={page}
          book={book}
          resolvedHall={resolvedHall}
        />
      </div>
    </div>
  );
};

interface FishtailOrnamentProps {
  style: BookFishtailStyle;
  flipped?: boolean;
  className?: string;
}

export const FishtailOrnament: React.FC<FishtailOrnamentProps> = ({
  style,
  flipped = false,
  className = '',
}) => {
  if (style === 'none') return null;

  const renderSingle = (key: string, flip: boolean) => (
    <svg
      key={key}
      viewBox="0 0 28 16"
      className={`w-5 h-3 ${flip ? 'rotate-180' : ''} ${className}`}
      aria-hidden="true"
    >
      <path
        d="M2 2 H26 V14 L14 8.5 L2 14 Z"
        fill={style === 'white' ? 'none' : 'currentColor'}
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );

  if (style === 'double') {
    return (
      <span className="inline-flex flex-col items-center gap-0.5 text-[#057091]">
        {renderSingle('top', false)}
        {renderSingle('bottom', true)}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center text-[#057091]">
      {renderSingle('single', flipped)}
    </span>
  );
};
