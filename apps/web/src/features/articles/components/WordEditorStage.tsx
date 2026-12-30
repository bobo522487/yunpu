import React, { type CSSProperties, type RefObject } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import type { ArticleContextMenuState } from './ArticleContextMenu';
import { BanxinPageOverlay } from './BanxinPageOverlay';
import type { BanxinSide } from '@/lib/banxinTypography';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  type ArticleSheetSpec,
} from '../domain/articleBookLayout';
import { resolveBookProseTypography } from '@yunpu/shared';
import { EDITOR_CSS_PX_PER_MM, ptToPx } from '@yunpu/book-engine';
import { getBookFontStack } from '../../books/domain/bookTypesettingSpec';
import {
  computeVerticalLayoutMetrics,
  computeVerticalStageHeight,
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
  volumeNo?: string;
  hallName: string;
  articleTitle: string;
  sheetSpec?: ArticleSheetSpec;
  startPageNo?: number;
  initialBanxinSide?: BanxinSide;
  showBanxinOverlay?: boolean;
  pageColor?: string;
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
  volumeNo = '卷一',
  hallName,
  articleTitle,
  sheetSpec,
  startPageNo = 1,
  initialBanxinSide,
  showBanxinOverlay = true,
  pageColor,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
  onCanvasScroll,
}) => {
  const effectiveDims = sheetSpec ?? DEFAULT_ARTICLE_SHEET_SPEC;
  const verticalMetrics = computeVerticalLayoutMetrics(effectiveDims);
  const verticalSideBox =
    writingMode === 'vertical' && initialBanxinSide
      ? effectiveDims.chromeGeometryBySide[initialBanxinSide].contentBox
      : null;
  const verticalProseWidth = verticalSideBox
    ? Math.max(180, verticalSideBox.w)
    : verticalMetrics.prosePageWidth;
  const verticalPadLeft = verticalSideBox
    ? verticalSideBox.x
    : effectiveDims.marginLeft + effectiveDims.oddExtraMarginLeft;
  const verticalPadRight = verticalSideBox
    ? Math.max(0, effectiveDims.pageWidth - (verticalSideBox.x + verticalSideBox.w))
    : effectiveDims.marginRight + effectiveDims.oddExtraMarginRight;
  const proseTypo = resolveBookProseTypography(sheetSpec?.layoutConfig);
  const ptToCssPx = (pt: number) => `${ptToPx(pt, EDITOR_CSS_PX_PER_MM)}px`;
  const normalizedPageColor = pageColor?.trim().toUpperCase();
  const hasCustomPageColor =
    Boolean(normalizedPageColor) &&
    /^#[0-9A-F]{6}$/.test(normalizedPageColor!) &&
    normalizedPageColor !== '#FFFFFF';
  const stageStyle = {
    ...(zoom !== 1 ? { zoom } : {}),
    width: `${effectiveDims.pageWidth}px`,
    ...(hasCustomPageColor ? { '--puwen-page-bg': normalizedPageColor } : {}),
    ...(writingMode === 'vertical'
      ? {
          minHeight: `${computeVerticalStageHeight(
            paginatedPageCount,
            effectiveDims,
          )}px`,
        }
      : {}),
    '--puwen-vertical-width': `${verticalProseWidth}px`,
    '--puwen-vertical-height': `${verticalMetrics.contentHeight}px`,
    '--puwen-vertical-gap': `${verticalMetrics.columnGap}px`,
    '--puwen-body-font-family': getBookFontStack(proseTypo.body.fontFamily),
    '--puwen-body-font-size': ptToCssPx(proseTypo.body.fontSizePt),
    '--puwen-body-line-height': String(proseTypo.lineHeight),
    '--puwen-h1-font-family': getBookFontStack(proseTypo.h1.fontFamily),
    '--puwen-h1-font-size': ptToCssPx(proseTypo.h1.fontSizePt),
    '--puwen-h2-font-family': getBookFontStack(proseTypo.h2.fontFamily),
    '--puwen-h2-font-size': ptToCssPx(proseTypo.h2.fontSizePt),
    '--puwen-h3-font-family': getBookFontStack(proseTypo.h3.fontFamily),
    '--puwen-h3-font-size': ptToCssPx(proseTypo.h3.fontSizePt),
  } as CSSProperties;

  return (
    <div
      ref={scrollContainerRef}
      onScroll={onCanvasScroll}
      className="flex-1 min-h-0 min-w-0 overflow-auto bg-[var(--article-stage-bg)] py-7 px-4 sm:px-8 flex flex-col"
    >
      {/* Unified Top-to-Bottom Paginated Book Sheets synced with active book margins & header (ADR-0128) */}
      <div
        style={{
          width: `${Math.round(effectiveDims.pageWidth * zoom)}px`,
          maxWidth: '100%',
        }}
        className="mx-auto transition-[width] duration-150 shrink-0"
      >
        <div
          ref={stageRef}
          data-article-paper="true"
          data-standalone-paper={!showBanxinOverlay ? 'true' : undefined}
          data-writing-mode={writingMode}
          style={stageStyle}
          className={`puwen-paginated-stage relative mx-auto ${
            !showBanxinOverlay && writingMode === 'horizontal'
              ? 'puwen-standalone-paper'
              : ''
          } ${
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
              style={{ width: `${effectiveDims.pageWidth}px` }}
            >
              {Array.from({ length: paginatedPageCount }, (_, idx) => (
                <div
                  key={idx + 1}
                  data-vertical-sheet={idx + 1}
                  style={{
                    position: 'absolute',
                    top: `${idx * verticalMetrics.stride}px`,
                    left: 0,
                    width: `${effectiveDims.pageWidth}px`,
                    height: `${effectiveDims.pageHeight}px`,
                    ...(hasCustomPageColor
                      ? { backgroundColor: normalizedPageColor }
                      : {}),
                  }}
                  className={`${
                    hasCustomPageColor ? '' : 'bg-white'
                  } dark:bg-card border border-[var(--border)] ${
                    !showBanxinOverlay ? 'shadow-[var(--shadow-card)]' : ''
                  } box-border`}
                />
              ))}
            </div>
          )}
          {showBanxinOverlay && (
            <BanxinPageOverlay
              pageCount={paginatedPageCount}
              bookName={bookName}
              volumeNo={volumeNo}
              articleTitle={articleTitle || '未命名谱文'}
              hallName={hallName}
              writingMode={writingMode}
              sheetSpec={sheetSpec}
              startPageNo={startPageNo}
              initialBanxinSide={initialBanxinSide}
            />
          )}
          {!readOnly && <ArticleBubbleMenu editor={editor} isPreview={isPreview} defaultLineHeight={proseTypo.lineHeight} />}
          <div
            className="relative z-10"
            style={
              writingMode === 'vertical'
                ? {
                    paddingTop: `${verticalMetrics.topInset}px`,
                    paddingLeft: `${verticalPadLeft}px`,
                    paddingRight: `${verticalPadRight}px`,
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
};
