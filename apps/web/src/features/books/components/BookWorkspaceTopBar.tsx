import React from 'react';
import { BookCheck, CheckCircle2, Eye, ListTree, Pencil, RotateCw, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookWorkspaceViewMode } from '../domain/bookWorkspaceStep';
import type { BookSaveEntry } from '../queries';
import {
  BOOK_WORKSPACE_MODE_OPTIONS,
  BookModeSegmentedBar,
} from './BookModeSegmentedBar';

export interface BookWorkspaceTopBarProps {
  bookName: string;
  volumeNo?: string;
  totalPages: number;
  viewMode: BookWorkspaceViewMode;
  isGlobalSettingsActive: boolean;
  onViewModeChange: (mode: BookWorkspaceViewMode) => void;
  onOpenGlobalSettings: () => void;
  saveState: BookSaveEntry;
  publishedEditionSeq?: number | null;
  onRetrySave: () => void;
  onResetSave: () => void;
  onOpenBuildModal: () => void;
}

/**
 * 一体化谱书工作台顶栏（ADR-0188）：
 * - 左侧：谱书名、卷号、全局「谱书设置」入口、页数与自动保存微状态；
 * - 正中：常驻「编辑 | 预览」Segmented 双态切换（支持 Alt+P）；
 * - 右侧：已发布状态徽标（若有线上版）+「制作谱书」主入口。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  bookName,
  volumeNo,
  totalPages,
  viewMode,
  isGlobalSettingsActive,
  onViewModeChange,
  onOpenGlobalSettings,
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
      {/* 左侧：谱书信息、全局设置按钮与保存状态 */}
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-[14px] font-semibold text-foreground truncate">
          {bookName}
        </h1>
        {volumeNo && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground shrink-0">
            {volumeNo}
          </span>
        )}
        <button
          type="button"
          data-testid="book-global-settings-btn"
          aria-pressed={isGlobalSettingsActive}
          onClick={onOpenGlobalSettings}
          title="谱书设置"
          className={`yp-touch-target inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isGlobalSettingsActive
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border/75 bg-background text-muted-foreground hover:text-foreground hover:border-primary/40'
          }`}
        >
          <Settings size={12} aria-hidden />
          <span className="hidden sm:inline">谱书设置</span>
        </button>
        <span className="text-[12px] text-muted-foreground tabular-nums hidden xl:inline shrink-0">
          · 共 {totalPages} 页
        </span>
        <div data-testid="book-save-status" className="shrink-0">
          {renderSaveStatus()}
        </div>
      </div>

      {/* 顶部正中：常驻「编辑 | 预览」双态 Segmented 切换条（Alt+P） */}
      <BookModeSegmentedBar
        options={BOOK_WORKSPACE_MODE_OPTIONS}
        activeId={viewMode}
        onChange={onViewModeChange}
        navAriaLabel="编辑或预览"
        tablistAriaLabel="谱书视图模式"
        testId="book-workspace-mode-switcher"
        itemTestIdPrefix="book-workspace-mode-"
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
  mobilePane: 'outline' | 'edit' | 'preview';
  totalPages: number;
  onSelectPane: (pane: 'outline' | 'edit' | 'preview') => void;
}

export const BookWorkspaceMobileBar: React.FC<BookWorkspaceMobileBarProps> = ({
  mobilePane,
  totalPages,
  onSelectPane,
}) => (
  <div className="lg:hidden flex items-center gap-1 px-2.5 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
    {(
      [
        { id: 'outline', label: '目录', icon: ListTree },
        { id: 'edit', label: '编辑', icon: Pencil },
        { id: 'preview', label: `预览(${totalPages})`, icon: Eye },
      ] as const
    ).map((tab) => {
      const Icon = tab.icon;
      const active = mobilePane === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectPane(tab.id)}
          className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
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
