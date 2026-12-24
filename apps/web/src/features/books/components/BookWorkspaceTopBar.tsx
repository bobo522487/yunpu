import React from 'react';
import { BookCheck, CheckCircle2, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookWorkspacePanel } from '../domain/bookWorkspaceStep';
import type { BookSaveEntry } from '../queries';
import {
  BOOK_WORKSPACE_MODE_OPTIONS,
  BookModeMobileBar,
  BookModeSegmentedBar,
} from './BookModeSegmentedBar';

export interface BookWorkspaceTopBarProps {
  bookName: string;
  volumeNo?: string;
  totalPages: number;
  activePanel: BookWorkspacePanel;
  onPanelChange: (panel: BookWorkspacePanel) => void;
  saveState: BookSaveEntry;
  publishedEditionSeq?: number | null;
  onRetrySave: () => void;
  onResetSave: () => void;
  onOpenBuildModal: () => void;
}

/**
 * 一体化谱书工作台顶栏：
 * - 左侧：谱书名、卷号、页数与自动保存微状态；
 * - 正中：常驻「选择封面 | 编辑内容 | 设置版式」三段 Segmented 切换条，原地切换左栏且共享右侧实时预览；
 * - 右侧：已发布状态徽标（若有线上版）+「制作谱书」主入口（所有草稿制作、发布、PDF 下载统一收口至制作中心）。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  bookName,
  volumeNo,
  totalPages,
  activePanel,
  onPanelChange,
  saveState,
  publishedEditionSeq,
  onRetrySave,
  onResetSave,
  onOpenBuildModal,
}) => {
  const renderSaveStatus = () => {
    if (saveState.status === 'idle') {
      return (
        <span className="text-[12px] text-muted-foreground hidden xl:inline">
          已自动保存
        </span>
      );
    }
    if (saveState.status === 'saving') {
      return (
        <span
          role="status"
          aria-live="polite"
          className="text-[12px] text-muted-foreground"
        >
          保存中…
        </span>
      );
    }
    if (saveState.status === 'error') {
      return (
        <span
          role="status"
          aria-live="polite"
          title={saveState.error}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-destructive"
        >
          <span className="max-w-[140px] truncate">保存失败</span>
          <button
            type="button"
            onClick={onRetrySave}
            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-destructive/40 hover:bg-destructive/10 cursor-pointer"
          >
            <RotateCw size={11} /> 重试
          </button>
          <button
            type="button"
            onClick={onResetSave}
            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border hover:bg-muted cursor-pointer text-foreground"
          >
            刷新
          </button>
        </span>
      );
    }
    return (
      <span
        role="status"
        aria-live="polite"
        className="text-[12px] text-emerald-700 dark:text-emerald-400 hidden xl:inline"
      >
        已保存 {saveState.savedAt}
      </span>
    );
  };

  return (
    <header
      data-testid="book-workspace-topbar"
      className="h-12 px-3 sm:px-4 border-b border-border/80 bg-card/80 backdrop-blur-xs flex items-center justify-between lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 shrink-0"
    >
      {/* 左侧：谱书信息与保存状态 */}
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-[14px] font-semibold text-foreground truncate">
          {bookName}
        </h1>
        {volumeNo && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground shrink-0">
            {volumeNo}
          </span>
        )}
        <span className="text-[12px] text-muted-foreground tabular-nums hidden xl:inline shrink-0">
          · 共 {totalPages} 页
        </span>
        <div data-testid="book-save-status" className="shrink-0">
          {renderSaveStatus()}
        </div>
      </div>

      {/* 顶部正中：常驻「选择封面 | 编辑内容 | 设置版式」Segmented 切换条 */}
      <BookModeSegmentedBar
        options={BOOK_WORKSPACE_MODE_OPTIONS}
        activeId={activePanel}
        onChange={onPanelChange}
        navAriaLabel="谱书工作台模式"
        tablistAriaLabel="谱书编辑模式"
        testId="book-workspace-mode-switcher"
        itemTestIdPrefix="book-workspace-panel-"
      />

      {/* 右侧：线上状态徽标（若有）+ 制作谱书 */}
      <div className="flex items-center justify-end gap-2 shrink-0">
        {publishedEditionSeq != null && (
          <button
            type="button"
            data-testid="book-published-status-pill"
            onClick={onOpenBuildModal}
            className="yp-touch-target hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[12px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer tabular-nums whitespace-nowrap"
          >
            <CheckCircle2 size={12} aria-hidden />
            <span>已发布 #{publishedEditionSeq}</span>
          </button>
        )}

        <Button
          type="button"
          size="sm"
          data-testid="book-publish-open-btn"
          onClick={onOpenBuildModal}
          className="yp-touch-target h-8 px-3 gap-1.5 text-[12px] whitespace-nowrap"
        >
          <BookCheck size={14} aria-hidden />
          <span>制作谱书</span>
        </Button>
      </div>
    </header>
  );
};

export interface BookWorkspaceMobileBarProps {
  activePanel: BookWorkspacePanel;
  mobilePane: 'checklist' | 'preview';
  totalPages: number;
  onSelectPanel: (panel: BookWorkspacePanel) => void;
  onSelectPreview: () => void;
}

export const BookWorkspaceMobileBar: React.FC<BookWorkspaceMobileBarProps> = ({
  activePanel,
  mobilePane,
  totalPages,
  onSelectPanel,
  onSelectPreview,
}) => (
  <BookModeMobileBar
    options={BOOK_WORKSPACE_MODE_OPTIONS}
    activeId={activePanel}
    isPreviewActive={mobilePane === 'preview'}
    previewCountLabel={String(totalPages)}
    onSelectMode={onSelectPanel}
    onSelectPreview={onSelectPreview}
  />
);
