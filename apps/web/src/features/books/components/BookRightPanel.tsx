import React, { useMemo } from 'react';
import { formatBanxinPageNumber } from '../bookFormat';
import { buildBookCoverThumbModel } from '../domain/bookCoverThumbModel';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { FrontMatterThumb } from './BookCoverThumb';

export interface BookRightPanelProps {
  book?: BookRecord;
  bookName: string;
  volumeNo: string;
  hallName: string;
  layoutConfig: BookLayoutConfig;
  pages: CompiledPage[];
  activePageIndex: number;
  onSelectPage: (index: number) => void;
  className?: string;
}

const PAGE_TYPE_LABELS: Record<CompiledPage['type'], string> = {
  cover: '封面',
  cover_inside: '封二',
  title_page: '扉页',
  copyright: '牌记',
  back_cover_inside: '封三',
  back_cover: '封底',
  blank_spacer: '衬页',
  toc: '总目',
  article: '谱文',
  lineage_index: '检索表',
  lineage_tree: '世系图',
  lineage_table: '世系表',
  canvas_page: '组件页',
};

export const BookRightPanel: React.FC<BookRightPanelProps> = ({
  book,
  bookName,
  volumeNo,
  hallName,
  layoutConfig,
  pages,
  activePageIndex,
  onSelectPage,
  className = 'flex',
}) => {
  const isThread = layoutConfig.bindingStyle === 'thread';
  const resolvedBook = useMemo(
    () =>
      book ??
      buildBookCoverThumbModel({
        bookName,
        volumeNo,
        hallName,
        layoutConfig,
      }).book,
    [book, bookName, volumeNo, hallName, layoutConfig],
  );

  return (
    <aside
      aria-label="谱书页面"
      className={`w-[248px] shrink-0 border-l border-border bg-background flex-col min-h-0 select-none ${className}`}
    >
      <div className="px-3.5 py-2.5 border-b border-border text-[12px] font-semibold text-foreground shrink-0">
        页面 ({pages.length})
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
        {pages.map((page, index) => {
          const isActive = index === activePageIndex;
          const isFrontMatter =
            page.type === 'cover' ||
            page.type === 'cover_inside' ||
            page.type === 'title_page' ||
            page.type === 'copyright' ||
            page.type === 'back_cover_inside' ||
            page.type === 'back_cover' ||
            page.type === 'blank_spacer';
          const pageCode =
            layoutConfig.pageNumberStyle === 'arabic'
              ? String(page.pageNo).padStart(3, '0')
              : formatBanxinPageNumber(page.pageNo);
          return (
            <button
              key={`${page.type}-${page.pageNo}-${index}`}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectPage(index)}
              className={`yp-touch-target w-full text-left rounded-lg p-2 border transition-all cursor-pointer group ${
                isActive
                  ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                  : 'border-border/80 bg-[var(--surface-subtle)]/40 hover:border-[var(--border-strong)] hover:bg-muted/40'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5 px-0.5">
                <span
                  className={`text-[12px] font-semibold tabular-nums ${
                    isActive ? 'text-primary' : 'text-foreground/80'
                  }`}
                >
                  {page.pageNo}
                </span>
                <span className="text-[12px] text-muted-foreground">
                  {PAGE_TYPE_LABELS[page.type]} · {pageCode}
                </span>
              </div>

              {/* Miniature Book Page */}
              <div
                className={`w-full aspect-[185/260] rounded-[3px] border border-border shadow-[0_1px_4px_rgba(0,0,0,0.06)] flex overflow-hidden ${
                  isFrontMatter
                    ? 'p-0'
                    : 'bg-[#fffdf8] dark:bg-card p-2 text-[#1f1a14] dark:text-foreground'
                }`}
              >
                {isFrontMatter ? (
                  <FrontMatterThumb
                    page={page}
                    book={resolvedBook}
                    resolvedHall={hallName}
                  />
                ) : (
                  <div className="flex-1 border border-current/35 flex min-w-0">
                    <div className="flex-1 p-1.5 min-w-0 flex flex-col gap-1 overflow-hidden">
                      <div className="text-[8px] font-bold truncate border-b border-current/20 pb-0.5">
                        {page.title ||
                          page.eyebrowTitle ||
                          PAGE_TYPE_LABELS[page.type]}
                      </div>
                      <div className="space-y-1 opacity-55">
                        <div className="h-[3px] w-full bg-current/30 rounded-full" />
                        <div className="h-[3px] w-11/12 bg-current/25 rounded-full" />
                        <div className="h-[3px] w-4/5 bg-current/25 rounded-full" />
                        <div className="h-[3px] w-full bg-current/20 rounded-full" />
                        <div className="h-[3px] w-3/4 bg-current/20 rounded-full" />
                      </div>
                    </div>
                    {isThread && (
                      <div className="w-3.5 border-l border-current/35 flex flex-col items-center justify-between py-1 text-[6px] leading-none opacity-75 shrink-0">
                        <span style={{ writingMode: 'vertical-rl' }}>
                          {(bookName || '').slice(0, 4)}
                        </span>
                        <span style={{ writingMode: 'vertical-rl' }}>
                          {pageCode}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
};
