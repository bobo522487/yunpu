import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  History,
  ListTree,
  Play,
  Redo2,
  RotateCw,
  Settings,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import { useEmbeddedSidebarToggle } from '@/components/layout/project-shell-context';
import type { BookSaveEntry } from '../queries';
import type { BookRecord } from '../types';

export interface BookWorkspaceTopBarProps {
  book: BookRecord;
  onBackToOverview?: () => void;
  saveState?: BookSaveEntry;
  onRetrySave?: () => void;
  onResetSave?: () => void;
  publishedEditionSeq?: number | null;
  hasUnpublishedChanges?: boolean;
  isGlobalSettingsActive: boolean;
  onOpenGlobalSettings: () => void;
  onOpenBuildModal: () => void;
  onOpenLaunchPreview: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  shareSlot?: React.ReactNode;
  publishSlot?: React.ReactNode;
}

/**
 * NocoDB 风格谱书工作台极简单行 48px 顶栏（ADR-0200）：
 * - 左：侧栏展开按钮 + 当前谱书标题 + 静默发布状态（草稿 / 已发 #N · 小程序可见 / 有未发布更改）+ 自动保存状态；
 * - 右：全书设置 + 历史版本与 PDF 导出（时钟图标）+ 「预览」（Launch）+ 「分享」（Share）+ 「发布」（Publish）。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  book,
  onBackToOverview,
  saveState,
  onRetrySave,
  onResetSave,
  publishedEditionSeq = null,
  hasUnpublishedChanges = false,
  isGlobalSettingsActive,
  onOpenGlobalSettings,
  onOpenBuildModal,
  onOpenLaunchPreview,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  shareSlot,
  publishSlot,
}) => {
  const sidebarToggle = useEmbeddedSidebarToggle();
  const displayTitle = book.volumeNo
    ? `${book.bookName} · ${book.volumeNo}`
    : book.bookName;

  return (
    <header
      data-testid="book-workspace-topbar"
      className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 lg:px-4"
    >
      {/* Left: Book identity, quiet publish status & auto-save state */}
      <div className="flex min-w-0 items-center gap-2">
        {sidebarToggle}
        {onBackToOverview && (
          <button
            type="button"
            data-testid="book-back-to-overview-btn"
            onClick={onBackToOverview}
            title="返回谱书总览"
            className="yp-touch-target inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span className="hidden sm:inline">总览</span>
          </button>
        )}
        <h1
          className="max-w-[240px] truncate text-[14px] font-semibold text-foreground"
          title={displayTitle}
        >
          {displayTitle}
        </h1>

        {onUndo && onRedo && (
          <div className="hidden sm:inline-flex items-center gap-0.5 border-l border-border/70 pl-1.5">
            <button
              type="button"
              data-testid="book-undo-btn"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label="撤销"
              title="撤销 (⌘Z)"
              className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-[background-color,color,opacity] duration-150 hover:bg-accent hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Undo2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="book-redo-btn"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label="重做"
              title="重做 (⌘⇧Z)"
              className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-[background-color,color,opacity] duration-150 hover:bg-accent hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Redo2 size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {publishedEditionSeq != null ? (
          <button
            type="button"
            data-testid="book-published-status-pill"
            onClick={onOpenBuildModal}
            className="yp-touch-target hidden sm:inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400 transition-colors hover:bg-emerald-500/15 tabular-nums whitespace-nowrap"
          >
            <CheckCircle2 size={12} aria-hidden="true" />
            <span>已发 #{publishedEditionSeq} · 小程序可见</span>
            {hasUnpublishedChanges && (
              <span
                title="有未发布更改"
                className="h-1.5 w-1.5 rounded-full bg-primary"
              />
            )}
          </button>
        ) : (
          <span
            data-testid="book-draft-status-pill"
            className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground whitespace-nowrap"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            <span>草稿</span>
          </span>
        )}

        {saveState?.status === 'saving' && (
          <span
            data-testid="book-save-status"
            role="status"
            aria-live="polite"
            className="shrink-0 text-[12px] text-muted-foreground"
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
            className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-destructive"
          >
            <span>保存失败</span>
            {onRetrySave && (
              <button
                type="button"
                onClick={onRetrySave}
                className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-0.5 rounded border border-destructive/40 px-1.5 hover:bg-destructive/10"
              >
                <RotateCw size={11} aria-hidden="true" />
                <span>重试</span>
              </button>
            )}
            {onResetSave && (
              <button
                type="button"
                onClick={onResetSave}
                className="yp-touch-target inline-flex h-6 cursor-pointer items-center rounded border border-border px-1.5 text-foreground hover:bg-muted"
              >
                刷新
              </button>
            )}
          </span>
        )}
      </div>

      {/* Right: Global settings, Versions/PDF, Launch (预览), Share (分享), Publish (发布) */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          data-testid="book-global-settings-btn"
          aria-pressed={isGlobalSettingsActive}
          onClick={onOpenGlobalSettings}
          title="全书设置"
          className={`yp-touch-target inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors ${
            isGlobalSettingsActive
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          }`}
        >
          <Settings size={14} aria-hidden="true" />
          <span className="hidden xl:inline">全书设置</span>
        </button>

        <button
          type="button"
          data-testid="book-publish-open-btn"
          onClick={onOpenBuildModal}
          title="制作与导出"
          aria-label="制作与导出"
          className="yp-touch-target inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <History size={15} aria-hidden="true" />
        </button>

        <span className="mx-0.5 hidden sm:block h-4 w-px bg-border/80" aria-hidden="true" />

        <button
          type="button"
          data-testid="book-launch-preview-btn"
          onClick={onOpenLaunchPreview}
          title="全屏预览谱书"
          className="yp-touch-target inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Play size={12} aria-hidden="true" />
          <span>预览</span>
        </button>

        {shareSlot}
        {publishSlot}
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
          <Icon size={13} aria-hidden="true" />
          <span>{tab.label}</span>
        </button>
      );
    })}
  </div>
);
