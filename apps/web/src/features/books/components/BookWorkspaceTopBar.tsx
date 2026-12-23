import React, { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Loader2,
  Palette,
  Printer,
  RotateCw,
  Share2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookSaveEntry } from '../queries';

export interface BookWorkspaceTopBarProps {
  projectId: string;
  bookId: string;
  bookName: string;
  volumeNo?: string;
  totalPages: number;
  saveState: BookSaveEntry;
  hasPublishedEdition: boolean;
  downloadingPdf: boolean;
  downloadProgressText: string;
  onRetrySave: () => void;
  onResetSave: () => void;
  onQuickDownloadDigitalPdf: () => void;
  onOpenPublishModal: (advanced?: boolean) => void;
}

/**
 * 极简 3 动作谱书顶栏（ADR-0173）：
 * 左侧仅展示谱书名、卷号、页数与自动保存微状态；
 * 右侧收口为 3 个清晰入口：外观与排版 / 下载 PDF / 发布给族人。
 */
export const BookWorkspaceTopBar: React.FC<BookWorkspaceTopBarProps> = ({
  projectId,
  bookId,
  bookName,
  volumeNo,
  totalPages,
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
        <span className="text-[12px] text-muted-foreground hidden sm:inline">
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
          <span className="max-w-[180px] truncate">保存失败</span>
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
        className="text-[12px] text-emerald-700 dark:text-emerald-400 hidden sm:inline"
      >
        已保存 {saveState.savedAt}
      </span>
    );
  };

  return (
    <header
      data-testid="book-workspace-topbar"
      className="h-12 px-3 sm:px-4 border-b border-border/80 bg-card/80 backdrop-blur-xs flex items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <h1 className="text-[14px] font-semibold text-foreground truncate">
          {bookName}
        </h1>
        {volumeNo && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground shrink-0">
            {volumeNo}
          </span>
        )}
        <span className="text-[12px] text-muted-foreground tabular-nums hidden md:inline shrink-0">
          · 共 {totalPages} 页
        </span>
        <div data-testid="book-save-status" className="shrink-0">
          {renderSaveStatus()}
        </div>
      </div>

      {/* 右侧仅 3 个清晰入口：外观与排版 / 下载 PDF / 发布给族人 */}
      <div className="flex items-center gap-2 shrink-0">
        <Link
          to="/projects/$projectId/books/$bookId/settings"
          params={{ projectId, bookId }}
          data-testid="book-settings-shortcut"
          className="yp-touch-target h-8 px-2.5 rounded-md border border-border/80 bg-background hover:bg-accent text-[12px] font-medium text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Palette
            size={14}
            className="text-muted-foreground"
            aria-hidden="true"
          />
          <span className="hidden sm:inline">外观与排版</span>
          <span className="sm:hidden">外观</span>
        </Link>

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
