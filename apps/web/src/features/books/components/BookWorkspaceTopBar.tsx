import React, { useEffect, useState } from 'react';
import {
  BookCheck,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  ListTree,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCw,
  Search,
  Settings,
  SlidersHorizontal,
  Stamp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookSaveEntry } from '../queries';
import type { BookRecord } from '../types';
import type { BookReaderToolbarState } from './BookUnifiedReaderStage';

export interface BookWorkspaceTopBarProps {
  book: BookRecord;
  books: readonly BookRecord[];
  onSelectBook: (bookId: string) => void;
  saveState?: BookSaveEntry;
  onRetrySave?: () => void;
  onResetSave?: () => void;
  publishedEditionSeq?: number | null;
  readerState: BookReaderToolbarState;
  onJumpToPageNumber: (pageNo: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFitMode: () => void;
  onToggleSpreadMode: () => void;
  onToggleProofWatermark: () => void;
  onOpenSearch: () => void;
  onToggleFullscreen: () => void;
  isGlobalSettingsActive: boolean;
  onOpenGlobalSettings: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onOpenBuildModal: () => void;
}

/**
 * 谱书工作台唯一 48px 极简单行顶栏（ADR-0196）：
 * - 左：当前谱书切换 + 静默保存状态 + 已发布版次；
 * - 中：页码跳转、单页/对开分段切换、缩放、校样水印、搜索与全屏；
 * - 右：全书设置、右侧属性栏开关、唯一主按钮「制作与导出」。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  book,
  books,
  onSelectBook,
  saveState,
  onRetrySave,
  onResetSave,
  publishedEditionSeq = null,
  readerState,
  onJumpToPageNumber,
  onZoomIn,
  onZoomOut,
  onToggleFitMode,
  onToggleSpreadMode,
  onToggleProofWatermark,
  onOpenSearch,
  onToggleFullscreen,
  isGlobalSettingsActive,
  onOpenGlobalSettings,
  inspectorOpen,
  onToggleInspector,
  onOpenBuildModal,
}) => {
  const [pageDraft, setPageDraft] = useState(
    String(readerState.currentPageNumber),
  );

  useEffect(() => {
    setPageDraft(String(readerState.currentPageNumber));
  }, [readerState.currentPageNumber]);

  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (
      Number.isFinite(parsed) &&
      parsed >= 1 &&
      parsed <= Math.max(1, readerState.totalPages)
    ) {
      onJumpToPageNumber(parsed);
    } else {
      setPageDraft(String(readerState.currentPageNumber));
    }
  };

  return (
    <header
      data-testid="book-workspace-topbar"
      className="h-12 px-3 lg:px-4 border-b border-border/75 bg-card/95 flex items-center justify-between gap-3 shrink-0"
    >
      {/* Left: Book identity / switcher & quiet save status */}
      <div className="flex items-center gap-2.5 min-w-0">
        {books.length > 1 ? (
          <select
            aria-label="切换谱书"
            data-testid="book-topbar-switcher"
            value={book.id}
            onChange={(e) => onSelectBook(e.target.value)}
            className="h-8 max-w-[200px] rounded-md border border-transparent bg-transparent px-1.5 text-[14px] font-semibold text-foreground hover:bg-accent/60 focus:border-border focus:outline-none focus:ring-2 focus:ring-ring truncate cursor-pointer transition-colors"
          >
            {books.map((item) => (
              <option key={item.id} value={item.id}>
                {item.volumeNo
                  ? `${item.bookName} · ${item.volumeNo}`
                  : item.bookName}
              </option>
            ))}
          </select>
        ) : (
          <h1 className="text-[14px] font-semibold text-foreground truncate max-w-[220px]">
            {book.volumeNo
              ? `${book.bookName} · ${book.volumeNo}`
              : book.bookName}
          </h1>
        )}

        {publishedEditionSeq != null && (
          <button
            type="button"
            data-testid="book-published-status-pill"
            onClick={onOpenBuildModal}
            className="hidden xl:inline-flex items-center gap-1 text-[12px] text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer tabular-nums whitespace-nowrap shrink-0"
          >
            <CheckCircle2 size={12} aria-hidden />
            <span>已发 #{publishedEditionSeq}</span>
          </button>
        )}

        {saveState?.status === 'saving' && (
          <span
            data-testid="book-save-status"
            role="status"
            aria-live="polite"
            className="text-[12px] text-muted-foreground shrink-0"
          >
            保存中…
          </span>
        )}
        {saveState?.status === 'error' && (
          <span
            data-testid="book-save-status"
            role="status"
            aria-live="polite"
            title={saveState.error}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-destructive shrink-0"
          >
            <span>保存失败</span>
            {onRetrySave && (
              <button
                type="button"
                onClick={onRetrySave}
                className="inline-flex items-center gap-0.5 h-6 px-1.5 rounded border border-destructive/40 hover:bg-destructive/10 cursor-pointer"
              >
                <RotateCw size={11} aria-hidden />
                <span>重试</span>
              </button>
            )}
            {onResetSave && (
              <button
                type="button"
                onClick={onResetSave}
                className="inline-flex items-center h-6 px-1.5 rounded border border-border hover:bg-muted cursor-pointer text-foreground"
              >
                刷新
              </button>
            )}
          </span>
        )}
      </div>

      {/* Center: Canvas navigation, single/spread toggle & zoom controls */}
      <div className="hidden lg:flex items-center gap-2 shrink-0">
        {/* Page jump */}
        <div className="flex items-center gap-1 text-[12px] text-muted-foreground tabular-nums">
          <input
            type="text"
            inputMode="numeric"
            aria-label="当前页码"
            data-testid="book-topbar-page-input"
            value={pageDraft}
            onChange={(e) => setPageDraft(e.target.value)}
            onBlur={commitPageDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitPageDraft();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="w-11 h-7 rounded-md border border-border/80 bg-background px-1.5 text-center text-[12px] text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <span>/ {readerState.totalPages}</span>
        </div>

        <span className="h-4 w-px bg-border/80" aria-hidden />

        {/* Single / Spread segmented control */}
        <div
          role="group"
          aria-label="阅览模式"
          className="inline-flex items-center rounded-md border border-border/80 bg-[var(--surface-subtle)] p-0.5"
        >
          <button
            type="button"
            data-testid="book-topbar-single-page-btn"
            aria-pressed={!readerState.spreadMode}
            onClick={() => {
              if (readerState.spreadMode) onToggleSpreadMode();
            }}
            className={`h-6 px-2 rounded text-[12px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
              !readerState.spreadMode
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileText size={12} aria-hidden />
            <span>单页</span>
          </button>
          <button
            type="button"
            data-testid="book-topbar-spread-page-btn"
            aria-pressed={readerState.spreadMode}
            onClick={() => {
              if (!readerState.spreadMode) onToggleSpreadMode();
            }}
            className={`h-6 px-2 rounded text-[12px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
              readerState.spreadMode
                ? 'bg-card text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen size={12} aria-hidden />
            <span>对开</span>
          </button>
        </div>

        <span className="h-4 w-px bg-border/80" aria-hidden />

        {/* Zoom controls */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onZoomOut}
            title="缩小"
            aria-label="缩小"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            <Minus size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={onToggleFitMode}
            title={readerState.fitMode === 'page' ? '切换适宽' : '切换适页'}
            className="h-7 min-w-[46px] px-1.5 rounded-md text-[12px] text-foreground hover:bg-accent tabular-nums transition-colors cursor-pointer"
          >
            {readerState.zoomPct}%
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            title="放大"
            aria-label="放大"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            <Plus size={13} aria-hidden />
          </button>
        </div>

        <span className="h-4 w-px bg-border/80" aria-hidden />

        {/* Proof watermark, search, fullscreen */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            data-testid="book-topbar-proof-btn"
            aria-pressed={readerState.showProofWatermark}
            onClick={onToggleProofWatermark}
            title="校样水印"
            aria-label="校样水印"
            className={`h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
              readerState.showProofWatermark
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:text-foreground hover:bg-accent'
            }`}
          >
            <Stamp size={14} aria-hidden />
          </button>
          <button
            type="button"
            data-testid="book-topbar-search-btn"
            onClick={onOpenSearch}
            title="搜索谱书内容 (Ctrl+F)"
            aria-label="搜索谱书内容"
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            <Search size={14} aria-hidden />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={readerState.isFullscreen ? '退出全屏' : '全屏校样'}
            aria-label={readerState.isFullscreen ? '退出全屏' : '全屏校样'}
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
          >
            {readerState.isFullscreen ? (
              <Minimize2 size={14} aria-hidden />
            ) : (
              <Maximize2 size={14} aria-hidden />
            )}
          </button>
        </div>
      </div>

      {/* Right: Global settings, inspector toggle & sole primary CTA */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="book-global-settings-btn"
          aria-pressed={isGlobalSettingsActive}
          onClick={onOpenGlobalSettings}
          title="全书设置"
          className={`h-8 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            isGlobalSettingsActive
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:text-foreground hover:bg-accent'
          }`}
        >
          <Settings size={14} aria-hidden />
          <span className="hidden sm:inline">全书设置</span>
        </button>

        <button
          type="button"
          data-testid="book-inspector-toggle-btn"
          aria-pressed={inspectorOpen}
          onClick={onToggleInspector}
          title={inspectorOpen ? '收起右侧属性栏' : '展开右侧属性栏'}
          aria-label={inspectorOpen ? '收起右侧属性栏' : '展开右侧属性栏'}
          className="hidden lg:inline-flex h-8 w-8 rounded-md items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer"
        >
          {inspectorOpen ? (
            <PanelRightClose size={15} aria-hidden />
          ) : (
            <PanelRightOpen size={15} aria-hidden />
          )}
        </button>

        <Button
          type="button"
          size="sm"
          data-testid="book-publish-open-btn"
          onClick={onOpenBuildModal}
          className="h-8 px-3 gap-1.5 text-[12px]"
        >
          <BookCheck size={14} aria-hidden />
          <span>制作与导出</span>
        </Button>
      </div>
    </header>
  );
};

export interface BookWorkspaceMobileBarProps {
  mobilePane: 'outline' | 'edit' | 'preview';
  totalPages: number;
  onSelectPane: (pane: 'outline' | 'edit' | 'preview') => void;
}

/**
 * 移动端（<1024px）谱书工作台三段切换条（大纲 | 预览 | 属性）。
 */
export const BookWorkspaceMobileBar: React.FC<BookWorkspaceMobileBarProps> = ({
  mobilePane,
  totalPages,
  onSelectPane,
}) => (
  <div className="lg:hidden flex items-center gap-1 px-2.5 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
    {(
      [
        { id: 'outline', label: '大纲', icon: ListTree },
        { id: 'preview', label: `预览(${totalPages})`, icon: Eye },
        { id: 'edit', label: '属性', icon: SlidersHorizontal },
      ] as const
    ).map((tab) => {
      const Icon = tab.icon;
      const active = mobilePane === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectPane(tab.id)}
          className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground'
          }`}
        >
          <Icon size={13} aria-hidden />
          <span>{tab.label}</span>
        </button>
      );
    })}
  </div>
);
