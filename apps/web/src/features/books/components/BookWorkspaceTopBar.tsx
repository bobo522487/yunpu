import React, { useEffect, useRef, useState } from 'react';
import {
  BookImage,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  ListChecks,
  Loader2,
  Printer,
  RotateCw,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookWorkspacePanel } from '../domain/bookWorkspaceStep';
import type { BookSaveEntry } from '../queries';

export interface BookWorkspaceTopBarProps {
  bookName: string;
  volumeNo?: string;
  totalPages: number;
  activePanel: BookWorkspacePanel;
  onPanelChange: (panel: BookWorkspacePanel) => void;
  saveState: BookSaveEntry;
  hasPublishedEdition: boolean;
  downloadingPdf: boolean;
  downloadProgressText: string;
  onRetrySave: () => void;
  onResetSave: () => void;
  onQuickDownloadDigitalPdf: () => void;
  onOpenPublishModal: (advanced?: boolean) => void;
}

const WORKSPACE_PANEL_OPTIONS: ReadonlyArray<{
  id: BookWorkspacePanel;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>;
}> = [
  { id: 'cover', label: '选择封面', icon: BookImage },
  { id: 'content', label: '编辑内容', icon: ListChecks },
  { id: 'layout', label: '设置版式', icon: SlidersHorizontal },
];

/**
 * 一体化谱书工作台顶栏：
 * - 左侧：谱书名、卷号、页数与自动保存微状态；
 * - 正中：常驻「选择封面 | 编辑内容 | 设置版式」三段 Segmented 切换条，原地切换左栏且共享右侧实时预览；
 * - 右侧：下载 PDF / 发布给族人。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  bookName,
  volumeNo,
  totalPages,
  activePanel,
  onPanelChange,
  saveState,
  hasPublishedEdition,
  downloadingPdf,
  downloadProgressText,
  onRetrySave,
  onResetSave,
  onQuickDownloadDigitalPdf,
  onOpenPublishModal,
}) => {
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(e.target as Node)
      ) {
        setDownloadMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownloadMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [downloadMenuOpen]);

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
      <nav
        aria-label="谱书工作台模式"
        className="hidden lg:flex items-center justify-center"
      >
        <div
          role="tablist"
          aria-label="谱书编辑模式"
          data-testid="book-workspace-mode-switcher"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-border/70"
        >
          {WORKSPACE_PANEL_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = activePanel === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`book-workspace-panel-${option.id}`}
                onClick={() => onPanelChange(option.id)}
                className={`yp-touch-target h-7 px-3 rounded-md text-[12px] font-medium transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'bg-card text-primary shadow-2xs border border-primary/25 font-semibold'
                    : 'text-muted-foreground hover:text-foreground border border-transparent'
                }`}
              >
                <Icon size={13} aria-hidden />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 右侧：下载 PDF / 发布给族人 */}
      <div className="flex items-center justify-end gap-2 shrink-0">
        {/* 下载 PDF 组合按钮 */}
        <div ref={downloadMenuRef} className="relative inline-flex items-center">
          <button
            type="button"
            data-testid="book-quick-download-pdf-btn"
            disabled={downloadingPdf || totalPages === 0}
            onClick={() => {
              setDownloadMenuOpen(false);
              onQuickDownloadDigitalPdf();
            }}
            className="yp-touch-target h-8 pl-2.5 pr-2 rounded-l-md border border-border/80 bg-background hover:bg-accent text-[12px] font-medium text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {downloadingPdf ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Download size={13} className="text-muted-foreground" />
            )}
            <span>
              {downloadingPdf
                ? downloadProgressText || '导出中…'
                : '下载 PDF'}
            </span>
          </button>
          <button
            type="button"
            aria-label="更多 PDF 导出选项"
            aria-expanded={downloadMenuOpen}
            data-testid="book-download-menu-trigger"
            disabled={downloadingPdf}
            onClick={() => setDownloadMenuOpen((v) => !v)}
            className="yp-touch-target h-8 px-1.5 rounded-r-md border border-l-0 border-border/80 bg-background hover:bg-accent text-muted-foreground hover:text-foreground inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <ChevronDown size={13} />
          </button>

          {downloadMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-border bg-popover p-1 shadow-lg z-50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onQuickDownloadDigitalPdf();
                }}
                className="w-full rounded-md px-2.5 py-2 text-left hover:bg-accent transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
                  <Download size={13} className="text-primary shrink-0" />
                  <span>下载电子版 PDF</span>
                </div>
                <p className="mt-0.5 pl-5 text-[12px] text-muted-foreground">
                  适合发微信群、手机或电脑日常翻阅
                </p>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onOpenPublishModal(true);
                }}
                className="w-full rounded-md px-2.5 py-2 text-left hover:bg-accent transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
                  <Printer size={13} className="text-muted-foreground shrink-0" />
                  <span>下载印刷级 PDF（送印刷厂）</span>
                </div>
                <p className="mt-0.5 pl-5 text-[12px] text-muted-foreground">
                  CMYK 300 DPI、出血与裁切线等专业印前选项
                </p>
              </button>
            </div>
          )}
        </div>

        {/* 主动作：发布给族人 */}
        <Button
          type="button"
          size="sm"
          data-testid="book-publish-open-btn"
          onClick={() => {
            setDownloadMenuOpen(false);
            onOpenPublishModal(false);
          }}
          className="yp-touch-target h-8 px-3 gap-1.5 text-[12px] whitespace-nowrap"
        >
          {hasPublishedEdition ? (
            <CheckCircle2 size={14} className="text-emerald-200" />
          ) : (
            <Share2 size={14} />
          )}
          <span>{hasPublishedEdition ? '已发布 · 分享' : '发布给族人'}</span>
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
  <div className="lg:hidden flex items-center gap-1 px-2.5 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
    {WORKSPACE_PANEL_OPTIONS.map((tab) => {
      const Icon = tab.icon;
      const active = mobilePane === 'checklist' && activePanel === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectPanel(tab.id)}
          className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground'
          }`}
        >
          <Icon size={13} aria-hidden />
          <span>{tab.label.slice(-2)}</span>
        </button>
      );
    })}
    <button
      type="button"
      onClick={onSelectPreview}
      className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
        mobilePane === 'preview'
          ? 'bg-card text-primary shadow-2xs border border-primary/25'
          : 'text-muted-foreground'
      }`}
    >
      <Eye size={13} aria-hidden />
      <span>预览({totalPages})</span>
    </button>
  </div>
);
