import React, { useCallback, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import '../../articles/styles/puwen-prose.css';
import {
  resolveBookProseTypography,
  resolveDefaultArticleDirection,
} from '@yunpu/shared';
import type { BanxinSide } from '@/lib/banxinTypography';
import type { ArticleDocument } from '../../articles/types';
import type { ArticleWritingMode } from '../../articles/extensions/ArticleDocument';
import {
  getArticleSheetSpecKey,
  resolveArticleSheetSpec,
} from '../../articles/domain/articleBookLayout';
import { WordEditorStage } from '../../articles/components/WordEditorStage';
import { WordToolbar } from '../../articles/components/WordToolbar';
import { ArticleOutlineSidebar } from '../../articles/components/ArticleOutlineSidebar';
import { ArticleContextMenu } from '../../articles/components/ArticleContextMenu';
import { ArticleImageLibraryModal } from '../../articles/components/ArticleImageLibraryModal';
import { ArticleZoomPill } from '../../articles/components/ArticleZoomPill';
import {
  useArticleEditorSession,
  type ArticleEditorZoomConfig,
} from '../../articles/hooks/useArticleEditorSession';
import { resolveBookHeaderMeta } from '../domain/bookResolution';
import type { BookLayoutConfig, BookRecord } from '../types';

export type BookArticleViewMode = 'paginated' | 'pageless';

export interface BookInlineArticleEditorProps {
  projectId: string;
  article: ArticleDocument;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  startPageNo: number;
  initialBanxinSide: BanxinSide;
  onOpenLaunchPreview?: () => void;
}

const BOOK_INLINE_ZOOM_CONFIG: ArticleEditorZoomConfig = {
  defaultZoom: 0.88,
  minZoom: 0.55,
  maxZoom: 1.6,
  fitMinZoom: 0.5,
};

/**
 * 谱书编辑器内嵌谱文实时编辑画布（ADR-0219 / ADR-0227）：
 * - 默认进入「分页模式」（复用 WordEditorStage + StablePaginationPlus + 版心/页眉覆层），
 *   继承当前谱书的纸张尺寸、页边距、字体字号、整书真实起始页码（startPageNo）与奇偶版心；
 * - 通过 useArticleEditorSession 与独立谱文编辑器共享同一套 TipTap 生命周期、IME 保护与防重入同步；
 * - 直接写回家族谱文库同一篇谱文（单一真相源），防抖自动保存并自动刷新整书目录与页码。
 */
export const BookInlineArticleEditor: React.FC<
  BookInlineArticleEditorProps
> = ({
  projectId,
  article,
  book,
  layout,
  resolvedHall,
  startPageNo,
  initialBanxinSide,
}) => {
  const [outlineOpen, setOutlineOpen] = useState(false);

  const inheritedWritingMode: ArticleWritingMode =
    resolveDefaultArticleDirection(layout);

  const sheetSpec = useMemo(
    () => resolveArticleSheetSpec(layout, initialBanxinSide),
    [layout, initialBanxinSide],
  );
  const sheetSpecKey = useMemo(
    () => getArticleSheetSpecKey(sheetSpec),
    [sheetSpec],
  );
  const headerMeta = useMemo(
    () =>
      resolveBookHeaderMeta({
        bookName: book.bookName,
        volumeNo: book.volumeNo,
        hallName: resolvedHall,
      }),
    [book.bookName, book.volumeNo, resolvedHall],
  );

  const {
    editor,
    scrollContainerRef,
    stageRef,
    writingModeOverride,
    effectiveWritingMode,
    zoom,
    setZoom,
    paginatedPageCount,
    selectionTick,
    isSaving,
    contextMenu,
    setContextMenu,
    imageLibraryOpen,
    setImageLibraryOpen,
    handleCanvasScroll,
    handleFitWidth,
    handleResetZoom,
    handleChangeWritingModeOverride,
    handleConvertScript,
    handleInsertLibraryAssets,
  } = useArticleEditorSession({
    projectId,
    article,
    isPagesMode: true,
    sheetSpec,
    sheetSpecKey,
    inheritedWritingMode,
    flushOnBlur: true,
    zoomConfig: BOOK_INLINE_ZOOM_CONFIG,
  });

  const handleToggleOutline = useCallback(() => {
    setOutlineOpen((prev) => !prev);
  }, []);

  const defaultLineHeight = resolveBookProseTypography(
    sheetSpec.layoutConfig,
  ).lineHeight;

  const saveStatusSlot = (
    <span
      data-testid="book-article-save-status"
      className="inline-flex items-center gap-1 px-1.5 text-[11.5px] text-muted-foreground whitespace-nowrap shrink-0"
    >
      {isSaving ? (
        <>
          <Loader2 size={12} className="animate-spin text-primary" />
          <span>保存中…</span>
        </>
      ) : (
        <>
          <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
          <span>已保存</span>
        </>
      )}
    </span>
  );

  return (
    <div
      data-testid="book-inline-article-editor"
      data-view-mode="paginated"
      className="flex flex-1 flex-col h-full min-h-0 min-w-0 overflow-hidden bg-card"
    >
      {/* Always-visible single-row minimalist toolbar (ADR-0220 parity) */}
      <WordToolbar
        editor={editor}
        isPreview={false}
        defaultLineHeight={defaultLineHeight}
        writingMode={effectiveWritingMode}
        writingModeOverride={writingModeOverride}
        allowVerticalWritingMode
        onChangeWritingModeOverride={handleChangeWritingModeOverride}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
        showOutlineToggle
        outlineOpen={outlineOpen}
        onToggleOutline={handleToggleOutline}
        toolbarTrailingSlot={saveStatusSlot}
      />

      {/* Stage: Paginated live editing + floating zoom pill + right-side floating outline drawer */}
      <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
        <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
          <WordEditorStage
            editor={editor}
            scrollContainerRef={scrollContainerRef}
            stageRef={stageRef}
            zoom={zoom}
            writingMode={effectiveWritingMode}
            paginatedPageCount={paginatedPageCount}
            isPreview={false}
            readOnly={false}
            bookName={headerMeta.bookName}
            volumeNo={headerMeta.volumeNo}
            hallName={headerMeta.hallName}
            articleTitle={article.title || '未命名谱文'}
            sheetSpec={sheetSpec}
            startPageNo={startPageNo}
            initialBanxinSide={initialBanxinSide}
            contextMenu={contextMenu}
            onDismissContextMenu={() => setContextMenu(null)}
            onOpenContextMenu={setContextMenu}
            onCanvasScroll={handleCanvasScroll}
          />

          <ArticleZoomPill
            zoom={zoom}
            minZoom={BOOK_INLINE_ZOOM_CONFIG.minZoom}
            maxZoom={BOOK_INLINE_ZOOM_CONFIG.maxZoom}
            resetTitle="恢复默认缩放"
            outlineOpen={outlineOpen}
            onChangeZoom={setZoom}
            onResetZoom={handleResetZoom}
            onFitWidth={handleFitWidth}
          />
        </div>

        {outlineOpen && (
          <ArticleOutlineSidebar
            editor={editor}
            revisionTick={selectionTick}
            scrollContainerRef={scrollContainerRef}
            onClose={handleToggleOutline}
          />
        )}
      </div>

      <ArticleContextMenu
        editor={editor}
        isPreview={false}
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      />

      <ArticleImageLibraryModal
        open={imageLibraryOpen}
        projectId={projectId}
        onClose={() => setImageLibraryOpen(false)}
        onInsertAssets={handleInsertLibraryAssets}
      />
    </div>
  );
};
