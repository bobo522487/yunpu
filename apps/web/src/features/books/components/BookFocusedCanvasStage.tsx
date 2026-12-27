import React from 'react';
import {
  getFocusedSubPageLabel,
  type FocusedCanvasSlice,
} from '../domain/bookFocusedCanvas';
import type {
  BookLayoutConfig,
  BookRecord,
  FixedBookPageKey,
} from '../types';
import { BookCanvasEmptyStage } from './BookCanvasEmptyStage';
import { BookCanvasFloatingBar } from './BookCanvasFloatingBar';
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
  onReorderCanvasWidgets: (
    nodeId: string,
    activeWidgetId: string,
    overWidgetId: string,
  ) => void;
  onCopyCanvasWidget: (nodeId: string, widgetId: string) => void;
  onAddFixedPage: (pageKey: FixedBookPageKey) => void;
  onAddArticle: () => void;
  onAddLineage: () => void;
  onAddCanvasPage: () => void;
  onAutoAssemble: () => void;
  onOpenLaunchPreview: () => void;
}

/**
 * 谱书工作台中央「单页聚焦编辑画布」（ADR-0204）：
 * - 空谱书或空页面时展示低代码引导舞台；
 * - 选中具体页面节点时仅聚焦渲染该页，并在双面/多页节点顶部提供轻量面/页切换条。
 */
export const BookFocusedCanvasStage: React.FC<BookFocusedCanvasStageProps> = ({
  book,
  readerTitle,
  layout,
  resolvedHall,
  totalPages,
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
  onReorderCanvasWidgets,
  onCopyCanvasWidget,
  onAddFixedPage,
  onAddArticle,
  onAddLineage,
  onAddCanvasPage,
  onAutoAssemble,
  onOpenLaunchPreview,
}) => {
  const clampedSubIndex =
    focusedSlice.pages.length > 0
      ? Math.max(0, Math.min(focusedSubIndex, focusedSlice.pages.length - 1))
      : 0;
  const activeFocusedPage = focusedSlice.pages[clampedSubIndex] ?? null;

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
        className="shrink-0 h-9 px-3 border-b border-border/70 bg-background/90 flex items-center justify-between gap-2 text-[12px]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary shrink-0">
            编辑画布
          </span>
          <span className="truncate font-medium text-foreground">
            {focusedSlice.label}
          </span>
        </div>

        {focusedSlice.pages.length > 1 && (
          <div
            data-testid="book-focused-subpage-switcher"
            className="flex items-center gap-1 shrink-0"
          >
            {focusedSlice.pages.length <= 2 ? (
              focusedSlice.pages.map((pg, idx) => (
                <button
                  key={`${pg.type}-${idx}`}
                  type="button"
                  data-testid={`book-focused-subpage-btn-${idx}`}
                  onClick={() => onChangeSubIndex(idx)}
                  className={`h-6 rounded px-2 text-[11.5px] transition-colors cursor-pointer ${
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
                  onClick={() =>
                    onChangeSubIndex(Math.max(0, clampedSubIndex - 1))
                  }
                  className="h-6 px-1.5 rounded border border-border/80 text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                >
                  上一页
                </button>
                <span className="px-1.5 tabular-nums text-muted-foreground">
                  {clampedSubIndex + 1} / {focusedSlice.pages.length}
                </span>
                <button
                  type="button"
                  disabled={clampedSubIndex >= focusedSlice.pages.length - 1}
                  onClick={() =>
                    onChangeSubIndex(
                      Math.min(focusedSlice.pages.length - 1, clampedSubIndex + 1),
                    )
                  }
                  className="h-6 px-1.5 rounded border border-border/80 text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        )}
      </div>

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
        onReorderCanvasWidgets={onReorderCanvasWidgets}
        onCopyCanvasWidget={onCopyCanvasWidget}
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-4">
        <BookCanvasFloatingBar
          readerState={{
            ...readerToolbarState,
            currentPageNumber: clampedSubIndex + 1,
            totalPages: focusedSlice.pages.length,
          }}
          onJumpToPageNumber={(pageNo) => {
            const nextIdx = Math.max(
              0,
              Math.min(focusedSlice.pages.length - 1, pageNo - 1),
            );
            onChangeSubIndex(nextIdx);
          }}
          onZoomIn={() => stageHandleRef.current?.zoomIn()}
          onZoomOut={() => stageHandleRef.current?.zoomOut()}
          onToggleFitMode={() => stageHandleRef.current?.toggleFitMode()}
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
