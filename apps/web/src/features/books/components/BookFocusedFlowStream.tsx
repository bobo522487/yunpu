import React, { useEffect, useMemo, useRef } from 'react';
import {
  getFocusedPageRoleLabel,
  shouldMountFlowPage,
} from '../domain/bookFocusedCanvas';
import { resolvePageBanxinSide } from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export interface BookFocusedFlowStreamProps {
  book: BookRecord;
  pages: CompiledPage[];
  globalPageNumbers: number[];
  allPages?: CompiledPage[];
  layout: BookLayoutConfig;
  resolvedHall: string;
  activeSubIndex: number;
  onActiveSubIndexChange: (nextIndex: number) => void;
  jumpSeq: number;
  zoomScale: number;
  windowRadius?: number;
}

const BASE_FLOW_PAGE_WIDTH = 560;

/**
 * 流式篇目「篇内连续滚动编辑画布」（ADR-0205）：
 * - 严格隔离在当前选中篇目内，垂直连续排布第 1~N 页；
 * - 每页上方展示轻量页签标尺（第 X 页 · 起首页/续页 · 全书 P.Y）；
 * - 采用视口窗口按需挂载（默认可见页 ±2 页），超长谱文（50+ 页）保持零卡顿。
 */
export const BookFocusedFlowStream: React.FC<BookFocusedFlowStreamProps> = ({
  book,
  pages,
  globalPageNumbers,
  allPages,
  layout,
  resolvedHall,
  activeSubIndex,
  onActiveSubIndexChange,
  jumpSeq,
  zoomScale,
  windowRadius = 2,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeSubIndexRef = useRef(activeSubIndex);
  activeSubIndexRef.current = activeSubIndex;
  const lastJumpSeqRef = useRef(jumpSeq);

  const layoutOpts = useMemo(() => resolveBookLayoutOptions(layout), [layout]);
  const paperMm = useMemo(
    () => resolvePaperDimensionsMm(layout.paperSize),
    [layout.paperSize],
  );
  const basePageHeight = useMemo(
    () => Math.round((BASE_FLOW_PAGE_WIDTH * paperMm.heightMm) / paperMm.widthMm),
    [paperMm.heightMm, paperMm.widthMm],
  );

  const clampedScale = Math.max(0.55, Math.min(1.5, zoomScale));
  const scaledWidth = Math.round(BASE_FLOW_PAGE_WIDTH * clampedScale);
  const scaledHeight = Math.round(basePageHeight * clampedScale);

  // Sync visible page index while scrolling via IntersectionObserver
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idxAttr = (entry.target as HTMLElement).dataset.flowPageIndex;
          if (idxAttr === undefined) continue;
          const idx = Number(idxAttr);
          if (!Number.isNaN(idx)) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let bestIdx = -1;
        let bestRatio = 0;
        for (const [idx, ratio] of ratios.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0 && bestIdx !== activeSubIndexRef.current) {
          onActiveSubIndexChange(bestIdx);
        }
      },
      {
        root: container,
        threshold: [0.1, 0.35, 0.65],
      },
    );

    for (let i = 0; i < pages.length; i += 1) {
      const el = pageRefs.current[i];
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [pages.length, onActiveSubIndexChange]);

  // Smooth scroll to target page when user explicitly clicks pager / enters page number
  useEffect(() => {
    if (jumpSeq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpSeq;
    const el = pageRefs.current[activeSubIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [jumpSeq, activeSubIndex]);

  return (
    <div
      ref={scrollContainerRef}
      data-testid="book-focused-flow-stream"
      className="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-[#F0F1F4] dark:bg-muted/30 px-6 pt-5 pb-20"
    >
      <div className="mx-auto flex flex-col items-center gap-6">
        {pages.map((page, idx) => {
          const globalPageNo = globalPageNumbers[idx] ?? page.pageNo;
          const roleLabel = getFocusedPageRoleLabel(page, idx, pages.length, true);
          const isCurrent = idx === activeSubIndex;
          const isMounted = shouldMountFlowPage(idx, activeSubIndex, windowRadius);
          const banxinSide = resolvePageBanxinSide(
            globalPageNo - 1,
            allPages?.length ?? pages.length,
            layoutOpts.openDirection,
            allPages ?? pages,
          );

          return (
            <div
              key={`${page.sourceNodeId ?? page.type}-${idx}`}
              ref={(el) => {
                pageRefs.current[idx] = el;
              }}
              data-flow-page-index={idx}
              data-testid={`flow-page-card-${idx}`}
              onClick={() => {
                if (idx !== activeSubIndex) onActiveSubIndexChange(idx);
              }}
              className="flex flex-col items-center gap-1.5 scroll-mt-4"
            >
              {/* 轻量页签标尺：第 X 页 · 起首页/续页 · 全书 P.Y */}
              <div
                data-testid={`flow-page-ruler-${idx}`}
                style={{ width: scaledWidth }}
                className="flex items-center justify-between px-1 text-xs text-muted-foreground select-none"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-foreground tabular-nums">
                    第 {idx + 1} 页
                  </span>
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${
                      idx === 0
                        ? 'bg-primary/10 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {roleLabel}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-xs text-muted-foreground">
                  全书 P.{globalPageNo}
                </span>
              </div>

              {/* 锁定纸张比例外框：视口附近 ±2 页完整渲染，视口外轻量骨架占位 */}
              <div
                style={{
                  width: scaledWidth,
                  height: scaledHeight,
                }}
                className={`relative overflow-hidden rounded-[3px] bg-white shadow-sm transition-shadow ${
                  isCurrent
                    ? 'ring-2 ring-primary/50 shadow-md'
                    : 'ring-1 ring-border/70 hover:ring-primary/30'
                }`}
              >
                {isMounted ? (
                  <div
                    style={{
                      width: BASE_FLOW_PAGE_WIDTH,
                      height: basePageHeight,
                      transform: `scale(${clampedScale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    <CompiledPageRenderer
                      page={page}
                      book={book}
                      layout={layout}
                      allPages={allPages ?? pages}
                      resolvedHall={resolvedHall}
                      banxinSide={banxinSide}
                      basePageWidth={BASE_FLOW_PAGE_WIDTH}
                    />
                  </div>
                ) : (
                  <div
                    data-testid={`flow-page-skeleton-${idx}`}
                    className="h-full w-full flex flex-col justify-between p-8 bg-white/95"
                  >
                    <div className="space-y-3">
                      <div className="h-3 w-1/3 rounded bg-muted/60" />
                      <div className="h-2.5 w-full rounded bg-muted/40" />
                      <div className="h-2.5 w-11/12 rounded bg-muted/40" />
                      <div className="h-2.5 w-4/5 rounded bg-muted/40" />
                    </div>
                    <div className="text-center text-xs text-muted-foreground/70 tabular-nums">
                      第 {idx + 1} 页 · 全书 P.{globalPageNo}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
