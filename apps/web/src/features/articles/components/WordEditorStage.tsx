import React, { type RefObject } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import type { ArticleContextMenuState } from './ArticleContextMenu';
import { BanxinPageOverlay } from './BanxinPageOverlay';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';
import {
  computeVerticalStageHeight,
  VERTICAL_PAGE_STRIDE,
  VERTICAL_PAGE_TOP_INSET,
} from '../domain/articleVerticalLayout';

interface WordEditorStageProps {
  editor: Editor | null;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  writingMode: ArticleWritingMode;
  paginatedPageCount: number;
  isPreview: boolean;
  readOnly: boolean;
  bookName: string;
  hallName: string;
  articleTitle: string;
  contextMenu: ArticleContextMenuState | null;
  onDismissContextMenu: () => void;
  onOpenContextMenu: (position: ArticleContextMenuState) => void;
  onCanvasScroll: () => void;
}

export const WordEditorStage: React.FC<WordEditorStageProps> = ({
  editor,
  scrollContainerRef,
  stageRef,
  zoom,
  writingMode,
  paginatedPageCount,
  isPreview,
  readOnly,
  bookName,
  hallName,
  articleTitle,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
  onCanvasScroll,
}) => (
  <div
    ref={scrollContainerRef}
    onScroll={onCanvasScroll}
    className="flex-1 min-h-0 min-w-0 overflow-auto bg-[var(--surface-subtle)] py-7 px-4 sm:px-8 flex flex-col"
  >
    {/* Unified Top-to-Bottom Paginated Book Sheets (720x1020px per page, both horizontal & vertical) */}
    <div
      style={{
        width: `${Math.round(PAGINATED_SHEET_SPEC.pageWidth * zoom)}px`,
        maxWidth: '100%',
      }}
      className="mx-auto transition-[width] duration-150 shrink-0"
    >
      <div
        ref={stageRef}
        data-article-paper="true"
        data-writing-mode={writingMode}
        style={{
          ...(zoom !== 1 ? { zoom } : {}),
          width: `${PAGINATED_SHEET_SPEC.pageWidth}px`,
          ...(writingMode === 'vertical'
            ? { minHeight: `${computeVerticalStageHeight(paginatedPageCount)}px` }
            : {}),
        }}
        className={`puwen-paginated-stage relative mx-auto ${
          isPreview ? 'cursor-default' : 'cursor-text'
        }`}
        onClick={() => {
          if (contextMenu) onDismissContextMenu();
          if (!isPreview && editor && !editor.isFocused) {
            editor.commands.focus();
          }
        }}
        onContextMenu={
          readOnly
            ? undefined
            : (e) => {
                e.preventDefault();
                onOpenContextMenu({ x: e.clientX, y: e.clientY });
              }
        }
      >
        {writingMode === 'vertical' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-0 select-none"
            style={{ width: `${PAGINATED_SHEET_SPEC.pageWidth}px` }}
          >
            {Array.from({ length: paginatedPageCount }, (_, idx) => (
              <div
                key={idx + 1}
                data-vertical-sheet={idx + 1}
                style={{
                  position: 'absolute',
                  top: `${idx * VERTICAL_PAGE_STRIDE}px`,
                  left: 0,
                  width: `${PAGINATED_SHEET_SPEC.pageWidth}px`,
                  height: `${PAGINATED_SHEET_SPEC.pageHeight}px`,
                }}
                className="bg-white dark:bg-card border border-[var(--border)] box-border"
              />
            ))}
          </div>
        )}
        <BanxinPageOverlay
          pageCount={paginatedPageCount}
          bookName={bookName}
          volumeNo="卷一"
          articleTitle={articleTitle || '未命名谱文'}
          hallName={hallName}
        />
        {!readOnly && <ArticleBubbleMenu editor={editor} isPreview={isPreview} />}
        <div
          className="relative z-10"
          style={
            writingMode === 'vertical'
              ? {
                  paddingTop: `${VERTICAL_PAGE_TOP_INSET}px`,
                  paddingLeft: `${PAGINATED_SHEET_SPEC.marginLeft}px`,
                  paddingRight: `${PAGINATED_SHEET_SPEC.marginRight}px`,
                }
              : undefined
          }
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  </div>
);
