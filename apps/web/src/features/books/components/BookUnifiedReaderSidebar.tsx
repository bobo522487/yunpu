import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileText, GitFork, Image as ImageIcon, List, Search, X } from 'lucide-react';
import { NocoFolderIcon } from '@/components/icons/nocodb-tree-icons';
import { StaticTree } from '@/components/common/Tree/StaticTree';
import type { TreeItem } from '@/components/common/Tree/types';
import {
  resolvePageBanxinSide,
  type BookOpenDirection,
  type FlipTocItem,
} from '../domain/bookFlipReaderModel';
import type { ReaderSearchHit } from '../domain/bookReaderSearch';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export type UnifiedReaderSidebarTab = 'thumbnails' | 'outline' | 'search';

export interface BookUnifiedReaderSidebarProps {
  open: boolean;
  activeTab: UnifiedReaderSidebarTab;
  onChangeTab: (tab: UnifiedReaderSidebarTab) => void;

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
const THUMB_DISPLAY_WIDTH = 148;
const THUMB_SCALE = THUMB_DISPLAY_WIDTH / THUMB_BASE_WIDTH;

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
    const paperMm = resolvePaperDimensionsMm(layout.paperSize);
    const thumbBaseHeight = Math.round(
      (THUMB_BASE_WIDTH * paperMm.heightMm) / paperMm.widthMm,
    );
    const thumbDisplayHeight = Math.round(thumbBaseHeight * THUMB_SCALE);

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
            height: `${thumbDisplayHeight}px`,
          }}
          className={`relative overflow-hidden bg-white shadow-md transition-all ${
            active
              ? 'ring-2 ring-primary ring-offset-2 ring-offset-card'
              : 'ring-1 ring-border group-hover:ring-primary/50'
          }`}
        >
          {visible ? (
            <div
              style={{
                width: `${THUMB_BASE_WIDTH}px`,
                height: `${thumbBaseHeight}px`,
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
                  allPages,
                )}
              />
            </div>
          ) : (
            <div className="w-full h-full bg-[var(--surface-subtle)] flex items-center justify-center text-[12px] text-muted-foreground">
              {pageIndex + 1}
            </div>
          )}
        </div>
        <span
          className={`text-[12px] tabular-nums ${
            active ? 'text-primary font-medium' : 'text-muted-foreground'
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
  const activeSet = useMemo(
    () => new Set(activePageIndices),
    [activePageIndices],
  );

  const outlineTreeItems = useMemo<TreeItem[]>(
    () =>
      tocItems.map((item, idx) => ({
        id: `outline:${idx}:${item.pageIndex}`,
        type: item.kind,
        data: {
          name: item.label,
          pageIndex: item.pageIndex,
          kind: item.kind,
        },
        children: [],
      })),
    [tocItems],
  );

  const activeOutlineId = useMemo(() => {
    const matched = outlineTreeItems.find((item) =>
      activeSet.has(Number(item.data?.pageIndex)),
    );
    return matched ? String(matched.id) : null;
  }, [outlineTreeItems, activeSet]);

  if (!open) return null;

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
      className="flex h-full w-[300px] shrink-0 bg-card text-foreground border-r border-border/80 select-none z-20"
    >
      {/* Chrome Native Left Icon Rail */}
      <nav
        aria-label="侧栏视图切换"
        className="w-12 shrink-0 flex flex-col items-center py-2.5 gap-1.5 border-r border-border/60"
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
              className={`yp-touch-target relative w-12 h-10 flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                isActive
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/70'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-primary"
                />
              )}
              {item.icon}
            </button>
          );
        })}
      </nav>

      {/* Right Content Pane */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Tab Panel Body */}
        {activeTab === 'outline' && (
          <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
            {outlineTreeItems.length === 0 ? (
              <div className="px-3 py-8 text-center text-[12px] text-muted-foreground">
                当前文档无大纲目录
              </div>
            ) : (
              <StaticTree
                items={outlineTreeItems}
                onItemsChange={() => {}}
                activeId={activeOutlineId}
                onSelect={(item) => {
                  const idx = Number(item.data?.pageIndex);
                  if (!Number.isNaN(idx)) onJumpToPageIndex(idx);
                }}
                renderIcon={(item) => {
                  const kind = String(item.data?.kind ?? '');
                  if (kind === 'front' || kind === 'back') {
                    return <NocoFolderIcon size={16} tinted />;
                  }
                  if (kind === 'lineage') {
                    return <GitFork size={15} />;
                  }
                  if (kind === 'toc') {
                    return <BookOpen size={15} />;
                  }
                  return <FileText size={15} />;
                }}
                renderTrailing={(item) => {
                  const pageIndex = Number(item.data?.pageIndex);
                  if (Number.isNaN(pageIndex)) return null;
                  const isActive = activeSet.has(pageIndex);
                  return (
                    <span
                      className={`text-[12px] font-mono tabular-nums ${
                        isActive ? 'text-primary' : 'text-muted-foreground/75'
                      }`}
                    >
                      {pageIndex + 1}
                    </span>
                  );
                }}
              />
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
            <div className="p-3 border-b border-border/70 shrink-0">
              <div className="relative flex items-center">
                <Search
                  size={14}
                  className="absolute left-2.5 text-muted-foreground pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="搜索族人姓名、谱文或章节…"
                  aria-label="搜索全书关键词"
                  data-testid="unified-reader-search-input"
                  className="w-full h-8 pl-8 pr-7 rounded-md bg-[var(--surface-subtle)] border border-border text-[12px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange('')}
                    aria-label="清空搜索"
                    className="absolute right-1.5 h-5 w-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              {searchQuery.trim() && (
                <div className="mt-1.5 text-[12px] text-muted-foreground tabular-nums">
                  找到 {searchHits.length} 页匹配
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-1">
              {!searchQuery.trim() ? (
                <div className="px-3 py-8 text-center text-[12px] text-muted-foreground leading-relaxed">
                  输入关键词检索全书正文、族人姓名与章节标题
                </div>
              ) : searchHits.length === 0 ? (
                <div className="px-3 py-8 text-center text-[12px] text-muted-foreground">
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
                      className={`w-full text-left px-2.5 py-2 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                        isActive
                          ? 'bg-primary/10 ring-1 ring-primary/30'
                          : 'hover:bg-accent/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[12px] font-medium text-foreground truncate">
                          {hit.sectionLabel}
                        </span>
                        <span className="text-[12px] text-primary tabular-nums shrink-0">
                          第 {hit.pageIndex + 1} 页
                        </span>
                      </div>
                      <p className="text-[12px] text-muted-foreground leading-relaxed break-all line-clamp-2">
                        {before}
                        <mark className="bg-amber-300/45 dark:bg-amber-400/25 text-foreground rounded-[2px] px-0.5">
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
