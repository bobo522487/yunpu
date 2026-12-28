import React, { useEffect, useState } from 'react';
import {
  getFocusedSubPageLabel,
  type FocusedCanvasSlice,
} from '../domain/bookFocusedCanvas';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
  FixedBookPageKey,
} from '../types';
import { BookCanvasEmptyStage } from './BookCanvasEmptyStage';
import { BookCanvasFloatingBar } from './BookCanvasFloatingBar';
import { BookFocusedFlowStream } from './BookFocusedFlowStream';
import {
  BookUnifiedReaderStage,
  type BookReaderToolbarState,
  type BookUnifiedReaderStageHandle,
} from './BookUnifiedReaderStage';

export interface BookFocusedCanvasStageProps {
  book: BookRecord;
  readerTitle: string;
  layout: BookLayoutConfig;
  resolvedHall: string;
  totalPages: number;
  allPages?: CompiledPage[];
  enabledFixedPages: readonly FixedBookPageKey[];
  familyAssetCounts: {
    articleCount: number;
    chartCount: number;
    totalCount: number;
  };
  focusedSlice: FocusedCanvasSlice;
  focusedSubIndex: number;
  onChangeSubIndex: (nextIndex: number) => void;
  canWrite: boolean;
  designMode: boolean;
  stageHandleRef: React.MutableRefObject<BookUnifiedReaderStageHandle | null>;
  readerToolbarState: BookReaderToolbarState;
  onToolbarStateChange: (next: BookReaderToolbarState) => void;
  targetPageNumber: number | null;
  targetPageSeq: number;
  onActivePagesChange?: (pages1Based: number[]) => void;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string | null) => void;
  onCommitComponentText: (componentId: string, nextValue: string) => void;
  onHideComponent: (componentId: string) => void;
  onResetComponentStyle: (componentId: string) => void;
  onUpdateComponentBox?: (
    componentId: string,
    boxPatch: { x?: number; y?: number; width?: number; height?: number },
  ) => void;
  onReorderCanvasWidgets: (
    nodeId: string,
    activeWidgetId: string,
    overWidgetId: string,
  ) => void;
  onCopyCanvasWidget: (widgetId: string) => void;
  onAddFixedPage: (pageKey: FixedBookPageKey) => void;
  onAddArticle: () => void;
  onAddLineage: () => void;
  onAddCanvasPage: () => void;
  onAutoAssemble: () => void;
  onOpenLaunchPreview: () => void;
}

/**
 * 谱书工作台中央编辑画布（ADR-0204 / ADR-0205）：
 * - 空谱书或空页面时展示低代码引导舞台；
 * - 定页（封面、扉页、封底、组件页）采用单页聚焦画布；
 * - 多页流式篇目（长谱文、世系等）默认进入篇内连续滚动流（含页签标尺与按需挂载），支持随时切回单页模式。
 */
export const BookFocusedCanvasStage: React.FC<BookFocusedCanvasStageProps> = ({
  book,
  readerTitle,
  layout,
  resolvedHall,
  totalPages,
  allPages,
  enabledFixedPages,
  familyAssetCounts,
  focusedSlice,
  focusedSubIndex,
  onChangeSubIndex,
  canWrite,
  designMode,
  stageHandleRef,
  readerToolbarState,
  onToolbarStateChange,
  targetPageNumber,
  targetPageSeq,
  onActivePagesChange,
  selectedComponentId,
  onSelectComponent,
  onCommitComponentText,
  onHideComponent,
  onResetComponentStyle,
  onUpdateComponentBox,
  onReorderCanvasWidgets,
  onCopyCanvasWidget,
  onAddFixedPage,
  onAddArticle,
  onAddLineage,
  onAddCanvasPage,
  onAutoAssemble,
  onOpenLaunchPreview,
}) => {
  const isMultiPageFlow =
    focusedSlice.isFlowSection && focusedSlice.pages.length > 1;
  const [flowViewMode, setFlowViewMode] = useState<'continuous' | 'single'>(
    'continuous',
  );
  const [flowZoomScale, setFlowZoomScale] = useState(0.92);
  const [flowJumpSeq, setFlowJumpSeq] = useState(0);

  // Reset to continuous mode when switching between different flow sections
  const sliceIdentity = `${focusedSlice.pages[0]?.sourceNodeId ?? focusedSlice.pages[0]?.type ?? ''}:${focusedSlice.isFlowSection ? 'flow' : 'fixed'}`;
  useEffect(() => {
    setFlowViewMode('continuous');
  }, [sliceIdentity]);

  const clampedSubIndex =
    focusedSlice.pages.length > 0
      ? Math.max(0, Math.min(focusedSubIndex, focusedSlice.pages.length - 1))
      : 0;
  const activeFocusedPage = focusedSlice.pages[clampedSubIndex] ?? null;
  const useContinuousFlow = isMultiPageFlow && flowViewMode === 'continuous';

  const jumpToSubIndex = (nextIndex: number) => {
    const clamped = Math.max(
      0,
      Math.min(focusedSlice.pages.length - 1, nextIndex),
    );
    onChangeSubIndex(clamped);
    setFlowJumpSeq((s) => s + 1);
  };

  if (!activeFocusedPage) {
    return (
      <BookCanvasEmptyStage
        bookName={book.bookName}
        enabledFixedPages={enabledFixedPages}
        canWrite={canWrite}
        familyAssetCounts={familyAssetCounts}
        pageEmptyHint={
          totalPages > 0 && focusedSlice.emptyHint
            ? {
                title: focusedSlice.label,
                description: focusedSlice.emptyHint,
              }
            : null
        }
        onAddFixedPage={onAddFixedPage}
        onAddArticle={onAddArticle}
        onAddLineage={onAddLineage}
        onAddCanvasPage={onAddCanvasPage}
        onAutoAssemble={onAutoAssemble}
      />
    );
  }

  return (
    <>
      <div
        data-testid="book-focused-canvas-bar"
        className="shrink-0 h-9 px-3 border-b border-border/70 bg-background/90 flex items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary shrink-0">
            {isMultiPageFlow
              ? `流式画布 · 共 ${focusedSlice.pages.length} 页`
              : '编辑画布'}
          </span>
          <span className="truncate font-medium text-foreground">
            {focusedSlice.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isMultiPageFlow && (
            <div
              role="group"
              aria-label="篇内画布浏览模式"
              className="inline-flex items-center rounded-md border border-border/80 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                data-testid="book-focused-view-mode-continuous"
                aria-pressed={flowViewMode === 'continuous'}
                onClick={() => setFlowViewMode('continuous')}
                className={`h-5 rounded px-2 text-xs transition-colors cursor-pointer ${
                  flowViewMode === 'continuous'
                    ? 'bg-background text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                连续
              </button>
              <button
                type="button"
                data-testid="book-focused-view-mode-single"
                aria-pressed={flowViewMode === 'single'}
                onClick={() => setFlowViewMode('single')}
                className={`h-5 rounded px-2 text-xs transition-colors cursor-pointer ${
                  flowViewMode === 'single'
                    ? 'bg-background text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                单页
              </button>
            </div>
          )}

          {focusedSlice.pages.length > 1 && (
            <div
              data-testid="book-focused-subpage-switcher"
              className="flex items-center gap-1 shrink-0"
            >
              {!focusedSlice.isFlowSection && focusedSlice.pages.length <= 2 ? (
                focusedSlice.pages.map((pg, idx) => (
                  <button
                    key={`${pg.type}-${idx}`}
                    type="button"
                    data-testid={`book-focused-subpage-btn-${idx}`}
                    onClick={() => jumpToSubIndex(idx)}
                    className={`h-6 rounded px-2 text-xs transition-colors cursor-pointer ${
                      idx === clampedSubIndex
                        ? 'bg-primary text-primary-foreground font-medium'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {getFocusedSubPageLabel(pg, idx, focusedSlice.pages.length)}
                  </button>
                ))
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={clampedSubIndex <= 0}
                    onClick={() => jumpToSubIndex(clampedSubIndex - 1)}
                    className="h-6 px-1.5 rounded border border-border/80 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                  >
                    上一页
                  </button>
                  <span className="px-1.5 tabular-nums text-xs text-muted-foreground">
                    {clampedSubIndex + 1} / {focusedSlice.pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={clampedSubIndex >= focusedSlice.pages.length - 1}
                    onClick={() => jumpToSubIndex(clampedSubIndex + 1)}
                    className="h-6 px-1.5 rounded border border-border/80 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                  >
                    下一页
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {useContinuousFlow ? (
        <BookFocusedFlowStream
          book={book}
          pages={focusedSlice.pages}
          globalPageNumbers={focusedSlice.globalPageNumbers}
          allPages={allPages}
          layout={layout}
          resolvedHall={resolvedHall}
          activeSubIndex={clampedSubIndex}
          onActiveSubIndexChange={onChangeSubIndex}
          jumpSeq={flowJumpSeq}
          zoomScale={flowZoomScale}
        />
      ) : (
        <BookUnifiedReaderStage
          key={`${book.id}:${activeFocusedPage.type}:${activeFocusedPage.sourceNodeId ?? ''}:${clampedSubIndex}`}
          title={readerTitle}
          book={book}
          pages={[activeFocusedPage]}
          layout={layout}
          resolvedHall={resolvedHall}
          pdfFileName={`${book.bookName}.pdf`}
          embedded
          compactWorkbench
          hideTopBar
          stageHandleRef={stageHandleRef}
          onToolbarStateChange={onToolbarStateChange}
          defaultSpreadMode={false}
          defaultProofWatermark={false}
          targetPageNumber={targetPageNumber ? 1 : 1}
          targetPageSeq={targetPageSeq}
          onActivePagesChange={onActivePagesChange}
          designMode={designMode}
          canWrite={canWrite}
          selectedComponentId={selectedComponentId}
          onSelectComponent={onSelectComponent}
          onCommitComponentText={onCommitComponentText}
          onHideComponent={onHideComponent}
          onResetComponentStyle={onResetComponentStyle}
          onUpdateComponentBox={onUpdateComponentBox}
          onReorderCanvasWidgets={onReorderCanvasWidgets}
          onCopyCanvasWidget={onCopyCanvasWidget}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-4">
        <BookCanvasFloatingBar
          readerState={{
            ...readerToolbarState,
            zoomPct: useContinuousFlow
              ? Math.round(flowZoomScale * 100)
              : readerToolbarState.zoomPct,
            currentPageNumber: clampedSubIndex + 1,
            totalPages: focusedSlice.pages.length,
          }}
          onJumpToPageNumber={(pageNo) => jumpToSubIndex(pageNo - 1)}
          onZoomIn={() => {
            if (useContinuousFlow) {
              setFlowZoomScale((s) => Math.min(1.5, Number((s + 0.1).toFixed(2))));
            } else {
              stageHandleRef.current?.zoomIn();
            }
          }}
          onZoomOut={() => {
            if (useContinuousFlow) {
              setFlowZoomScale((s) => Math.max(0.55, Number((s - 0.1).toFixed(2))));
            } else {
              stageHandleRef.current?.zoomOut();
            }
          }}
          onToggleFitMode={() => {
            if (useContinuousFlow) {
              setFlowZoomScale(0.92);
            } else {
              stageHandleRef.current?.toggleFitMode();
            }
          }}
          onToggleSpreadMode={onOpenLaunchPreview}
          onToggleProofWatermark={() =>
            stageHandleRef.current?.toggleProofWatermark()
          }
          onOpenSearch={onOpenLaunchPreview}
          onToggleFullscreen={onOpenLaunchPreview}
        />
      </div>
    </>
  );
};
