import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, List, Search, X } from 'lucide-react';
import { PAPER_SIZE_SHORT_LABELS } from '../bookFormat';
import {
  resolvePageBanxinSide,
  type BookOpenDirection,
  type FlipTocItem,
} from '../domain/bookFlipReaderModel';
import type {
  BookLayoutSpecSummary,
  ReaderSearchHit,
} from '../domain/bookReaderSearch';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export type UnifiedReaderSidebarTab = 'thumbnails' | 'outline' | 'search';

export interface BookUnifiedReaderSidebarProps {
  open: boolean;
  activeTab: UnifiedReaderSidebarTab;
  onChangeTab: (tab: UnifiedReaderSidebarTab) => void;

  /** Layout spec info (binding, style, dimensions) */
  specSummary: BookLayoutSpecSummary;
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  onSelectBook?: (bookId: string) => void;
  readOnlyViewer?: boolean;

  /** Outline & pages */
  tocItems: FlipTocItem[];
  pages: CompiledPage[];
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  openDirection: BookOpenDirection;
  activePageIndices: number[];
  onJumpToPageIndex: (pageIndex: number) => void;

  /** Search */
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  searchHits: ReaderSearchHit[];
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

const THUMB_BASE_WIDTH = 560;
const THUMB_BASE_HEIGHT = 792;
const THUMB_DISPLAY_WIDTH = 148;
const THUMB_SCALE = THUMB_DISPLAY_WIDTH / THUMB_BASE_WIDTH;
const THUMB_DISPLAY_HEIGHT = Math.round(THUMB_BASE_HEIGHT * THUMB_SCALE);

interface LazyThumbnailItemProps {
  page: CompiledPage;
  pageIndex: number;
  totalPages: number;
  book: BookRecord;
  layout: BookLayoutConfig;
  allPages: CompiledPage[];
  resolvedHall: string;
  openDirection: BookOpenDirection;
  active: boolean;
  onSelect: () => void;
}

const LazyThumbnailItem: React.FC<LazyThumbnailItemProps> = React.memo(
  ({
    page,
    pageIndex,
    totalPages,
    book,
    layout,
    allPages,
    resolvedHall,
    openDirection,
    active,
    onSelect,
  }) => {
    const holderRef = useRef<HTMLButtonElement | null>(null);
    const [visible, setVisible] = useState(pageIndex < 6);

    useEffect(() => {
      if (visible) return;
      const el = holderRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setVisible(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setVisible(true);
            observer.disconnect();
          }
        },
        { rootMargin: '260px 0px' },
      );
      observer.observe(el);
      return () => observer.disconnect();
    }, [visible]);

    return (
      <button
        ref={holderRef}
        type="button"
        onClick={onSelect}
        className="w-full flex flex-col items-center gap-1.5 py-1.5 group cursor-pointer focus-visible:outline-none"
      >
        <div
          style={{
            width: `${THUMB_DISPLAY_WIDTH}px`,
            height: `${THUMB_DISPLAY_HEIGHT}px`,
          }}
          className={`relative overflow-hidden bg-white shadow-md transition-all ${
            active
              ? 'ring-2 ring-[#8AB4F8] ring-offset-2 ring-offset-[#2A2D30]'
              : 'ring-1 ring-black/40 group-hover:ring-white/40'
          }`}
        >
          {visible ? (
            <div
              style={{
                width: `${THUMB_BASE_WIDTH}px`,
                height: `${THUMB_BASE_HEIGHT}px`,
                transform: `scale(${THUMB_SCALE})`,
                transformOrigin: 'top left',
              }}
              className="pointer-events-none select-none overflow-hidden text-[#1c1917]"
            >
              <CompiledPageRenderer
                page={page}
                book={book}
                layout={layout}
                allPages={allPages}
                resolvedHall={resolvedHall}
                banxinSide={resolvePageBanxinSide(
                  pageIndex,
                  totalPages,
                  openDirection,
                )}
              />
            </div>
          ) : (
            <div className="w-full h-full bg-[#f8f6f2] flex items-center justify-center text-[12px] text-[#9AA0A6]">
              {pageIndex + 1}
            </div>
          )}
        </div>
        <span
          className={`text-[12px] tabular-nums ${
            active ? 'text-[#8AB4F8] font-medium' : 'text-[#BDC1C6]'
          }`}
        >
          {pageIndex + 1}
        </span>
      </button>
    );
  },
);

LazyThumbnailItem.displayName = 'LazyThumbnailItem';

export const BookUnifiedReaderSidebar: React.FC<
  BookUnifiedReaderSidebarProps
> = ({
  open,
  activeTab,
  onChangeTab,
  specSummary,
  availableBooks,
  selectedBookId,
  onSelectBook,
  readOnlyViewer = false,
  tocItems,
  pages,
  book,
  layout,
  resolvedHall,
  openDirection,
  activePageIndices,
  onJumpToPageIndex,
  searchQuery,
  onSearchQueryChange,
  searchHits,
  searchInputRef,
}) => {
  if (!open) return null;

  const canSwitchBook =
    !readOnlyViewer &&
    Boolean(onSelectBook) &&
    Array.isArray(availableBooks) &&
    availableBooks.length > 0;

  const activeSet = new Set(activePageIndices);

  const railItems: Array<{
    id: UnifiedReaderSidebarTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'thumbnails', label: '缩略图', icon: <ImageIcon size={18} /> },
    { id: 'outline', label: '大纲目录', icon: <List size={18} /> },
    { id: 'search', label: '搜索全文', icon: <Search size={18} /> },
  ];

  return (
    <aside
      aria-label="文档导航侧边栏"
      data-testid="unified-reader-sidebar"
      className="flex h-full w-[300px] shrink-0 bg-[#2A2D30] text-[#E8EAED] border-r border-black/35 select-none z-20"
    >
      {/* Chrome Native Left Icon Rail */}
      <nav
        aria-label="侧栏视图切换"
        className="w-12 shrink-0 bg-[#282A2D] border-r border-white/[0.06] flex flex-col items-center py-2.5 gap-1.5"
      >
        {railItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-pressed={isActive}
              data-testid={`unified-reader-tab-${item.id}`}
              className={`yp-touch-target relative w-12 h-10 flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#8AB4F8] ${
                isActive
                  ? 'text-[#8AB4F8]'
                  : 'text-[#9AA0A6] hover:text-[#E8EAED] hover:bg-white/[0.05]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#8AB4F8]"
                />
              )}
              {item.icon}
            </button>
          );
        })}
      </nav>

      {/* Right Content Pane */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Compact Layout Spec Info Bar (版式信息) */}
        <div
          data-testid="unified-reader-spec-bar"
          className="px-3.5 py-2.5 border-b border-white/[0.08] bg-[#242629] shrink-0 space-y-1.5"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded-[3px] bg-[#8AB4F8]/15 border border-[#8AB4F8]/30 text-[#8AB4F8] text-[12px] font-medium shrink-0">
              {specSummary.bindingLabel}
            </span>
            <span className="text-[12px] text-[#E8EAED] truncate">
              {specSummary.styleLabel}
            </span>
          </div>
          <div className="text-[12px] text-[#9AA0A6] tabular-nums">
            谱书尺寸[宽×高]: {specSummary.dimensionsCm} (厘米)
          </div>

          {canSwitchBook && (
            <div className="pt-1">
              <label className="block text-[12px] text-[#9AA0A6] mb-1">
                套用谱书版式
              </label>
              <select
                aria-label="套用谱书版式"
                value={selectedBookId || book.id}
                onChange={(e) => onSelectBook?.(e.target.value)}
                className="w-full h-7 rounded bg-[#1F2124] border border-white/12 px-2 text-[12px] text-[#F1F3F4] focus:border-[#8AB4F8] focus:outline-none"
              >
                {availableBooks.map((b) => {
                  const paperLabel =
                    PAPER_SIZE_SHORT_LABELS[b.layoutConfig.paperSize as keyof typeof PAPER_SIZE_SHORT_LABELS] ??
                    b.layoutConfig.paperSize;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.bookName} ({paperLabel})
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {/* Tab Panel Body */}
        {activeTab === 'outline' && (
          <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2.5 space-y-0.5">
            {tocItems.length === 0 ? (
              <div className="px-3 py-8 text-center text-[12px] text-[#9AA0A6]">
                当前文档无大纲目录
              </div>
            ) : (
              tocItems.map((item) => {
                const isActive = activeSet.has(item.pageIndex);
                const isSectionHeader =
                  item.kind === 'front' || item.kind === 'back';
                return (
                  <button
                    key={`${item.label}-${item.pageIndex}`}
                    type="button"
                    onClick={() => onJumpToPageIndex(item.pageIndex)}
                    className={`w-full text-left px-3 py-1.5 rounded text-[13px] leading-snug flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8AB4F8] ${
                      isActive
                        ? 'bg-[#8AB4F8]/14 text-[#8AB4F8] font-medium'
                        : isSectionHeader
                          ? 'text-[#F1F3F4] hover:bg-white/[0.06]'
                          : 'text-[#DADCE0] hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span
                      className={`text-[12px] tabular-nums shrink-0 ${
                        isActive ? 'text-[#8AB4F8]' : 'text-[#9AA0A6]'
                      }`}
                    >
                      {item.pageIndex + 1}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'thumbnails' && (
          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2.5">
            {pages.map((page, idx) => (
              <LazyThumbnailItem
                key={`thumb-${idx}-${page.pageNo}`}
                page={page}
                pageIndex={idx}
                totalPages={pages.length}
                book={book}
                layout={layout}
                allPages={pages}
                resolvedHall={resolvedHall}
                openDirection={openDirection}
                active={activeSet.has(idx)}
                onSelect={() => onJumpToPageIndex(idx)}
              />
            ))}
          </div>
        )}

        {activeTab === 'search' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-white/[0.08] shrink-0">
              <div className="relative flex items-center">
                <Search
                  size={14}
                  className="absolute left-2.5 text-[#9AA0A6] pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="搜索族人姓名、谱文或章节…"
                  aria-label="搜索全书关键词"
                  data-testid="unified-reader-search-input"
                  className="w-full h-8 pl-8 pr-7 rounded bg-[#1F2124] border border-white/12 text-[12px] text-[#F1F3F4] placeholder:text-[#80868B] focus:border-[#8AB4F8] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange('')}
                    aria-label="清空搜索"
                    className="absolute right-1.5 h-5 w-5 rounded-full flex items-center justify-center text-[#9AA0A6] hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              {searchQuery.trim() && (
                <div className="mt-1.5 text-[12px] text-[#9AA0A6] tabular-nums">
                  找到 {searchHits.length} 页匹配
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-1">
              {!searchQuery.trim() ? (
                <div className="px-3 py-8 text-center text-[12px] text-[#9AA0A6] leading-relaxed">
                  输入关键词检索全书正文、族人姓名与章节标题
                </div>
              ) : searchHits.length === 0 ? (
                <div className="px-3 py-8 text-center text-[12px] text-[#9AA0A6]">
                  未找到包含「{searchQuery.trim()}」的页面
                </div>
              ) : (
                searchHits.map((hit) => {
                  const isActive = activeSet.has(hit.pageIndex);
                  const before = hit.snippet.slice(0, hit.matchStart);
                  const matched = hit.snippet.slice(
                    hit.matchStart,
                    hit.matchEnd,
                  );
                  const after = hit.snippet.slice(hit.matchEnd);
                  return (
                    <button
                      key={`hit-${hit.pageIndex}`}
                      type="button"
                      onClick={() => onJumpToPageIndex(hit.pageIndex)}
                      className={`w-full text-left px-2.5 py-2 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8AB4F8] ${
                        isActive
                          ? 'bg-[#8AB4F8]/14 ring-1 ring-[#8AB4F8]/40'
                          : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[12px] font-medium text-[#E8EAED] truncate">
                          {hit.sectionLabel}
                        </span>
                        <span className="text-[12px] text-[#8AB4F8] tabular-nums shrink-0">
                          第 {hit.pageIndex + 1} 页
                        </span>
                      </div>
                      <p className="text-[12px] text-[#BDC1C6] leading-relaxed break-all line-clamp-2">
                        {before}
                        <mark className="bg-[#FDD663]/28 text-[#FDD663] rounded-[2px] px-0.5">
                          {matched}
                        </mark>
                        {after}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
