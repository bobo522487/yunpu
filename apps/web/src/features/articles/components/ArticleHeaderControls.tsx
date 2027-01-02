import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  History,
  Loader2,
  Maximize2,
  MoreVertical,
  Printer,
  Settings2,
  SquarePen,
  Trash2,
} from 'lucide-react';
import type { ArticleSaveStatus } from '@/store/useArticleStore';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type FlowEditorFontPreset = 'default' | 'serif' | 'kai';

const FONT_PRESET_CARDS: ReadonlyArray<{
  value: FlowEditorFontPreset;
  label: string;
  sampleClass: string;
}> = [
  {
    value: 'default',
    label: '默认',
    sampleClass: 'font-sans',
  },
  {
    value: 'serif',
    label: '宋体',
    sampleClass: "font-['Noto_Serif_SC','Songti_SC',serif]",
  },
  {
    value: 'kai',
    label: '楷体',
    sampleClass: "font-['LXGW_WenKai_GB','Kaiti_SC','KaiTi',serif]",
  },
];

function formatCompactId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

export interface ArticleHeaderControlsProps {
  articleId: string;
  wordCount: number;
  updatedAt?: string;
  isSaving?: boolean;
  saveStatus?: ArticleSaveStatus;
  onRetrySave?: () => void;
  onOpenRevisions?: () => void;
  readOnly: boolean;
  isPreview?: boolean;
  fontPreset: FlowEditorFontPreset;
  onChangeFontPreset: (preset: FlowEditorFontPreset) => void;
  fullWidth: boolean;
  onToggleFullWidth: () => void;
  onOpenPageSetup: () => void;
  onPreview: () => void;
  onExitPreview?: () => void;
  onPrint: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onEditMeta?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  trailingSlot?: React.ReactNode;
}

export const ArticleHeaderControls: React.FC<ArticleHeaderControlsProps> = ({
  articleId,
  wordCount,
  updatedAt,
  isSaving = false,
  saveStatus = 'idle',
  onRetrySave,
  onOpenRevisions,
  readOnly,
  isPreview = false,
  fontPreset,
  onChangeFontPreset,
  fullWidth,
  onToggleFullWidth,
  onOpenPageSetup,
  onPreview,
  onExitPreview,
  onPrint,
  onExportMarkdown,
  onExportHtml,
  onEditMeta,
  onDuplicate,
  onDelete,
  trailingSlot,
}) => {
  const [copiedId, setCopiedId] = useState(false);

  const handleCopyId = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void navigator.clipboard?.writeText(articleId).then(
      () => {
        setCopiedId(true);
        toast.success('已复制谱文 ID');
        window.setTimeout(() => setCopiedId(false), 1600);
      },
      () => {
        toast.error('复制失败，请手动复制');
      },
    );
  };

  if (isPreview) {
    return (
      <div
        data-no-print="true"
        data-testid="article-header-controls"
        data-preview-mode="true"
        className="flex shrink-0 items-center gap-1.5 select-none"
      >
        {!readOnly && onExitPreview && (
          <button
            type="button"
            title="返回编辑"
            aria-label="返回编辑"
            data-testid="article-exit-preview-btn"
            onClick={onExitPreview}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)] whitespace-nowrap"
          >
            <ArrowLeft size={13.5} />
            <span>返回编辑</span>
          </button>
        )}

        <button
          type="button"
          title="打印或另存为 PDF"
          aria-label="打印"
          data-testid="article-print-btn"
          onClick={onPrint}
          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-foreground shadow-[var(--shadow-control)] transition-opacity hover:opacity-90 whitespace-nowrap"
        >
          <Printer size={13.5} />
          <span>打印</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-no-print="true"
      data-testid="article-header-controls"
      className="flex shrink-0 items-center gap-1 select-none"
    >
      {trailingSlot}

      {!readOnly && (() => {
        const effectiveStatus: ArticleSaveStatus = isSaving
          ? 'saving'
          : saveStatus;
        if (effectiveStatus === 'saving') {
          return (
            <span
              data-testid="article-header-saving-status"
              data-save-status="saving"
              className="inline-flex h-7 items-center gap-1 px-1.5 text-[11.5px] text-muted-foreground whitespace-nowrap"
            >
              <Loader2 size={12} className="animate-spin text-primary" />
              <span className="hidden sm:inline">保存中…</span>
            </span>
          );
        }
        if (effectiveStatus === 'offline-local') {
          return (
            <button
              type="button"
              data-testid="article-header-saving-status"
              data-save-status="offline-local"
              title="当前处于离线状态，更改已暂存此设备；恢复网络后将自动同步"
              onClick={onRetrySave}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11.5px] text-amber-600 dark:text-amber-400 transition-colors hover:bg-amber-500/10 whitespace-nowrap"
            >
              <CloudOff size={13} />
              <span className="hidden sm:inline">已暂存本地</span>
            </button>
          );
        }
        if (effectiveStatus === 'error') {
          return (
            <button
              type="button"
              data-testid="article-header-saving-status"
              data-save-status="error"
              title="云端保存失败，点击立即重试（本地草稿已保留）"
              onClick={onRetrySave}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11.5px] text-destructive transition-colors hover:bg-destructive/10 whitespace-nowrap"
            >
              <AlertCircle size={13} />
              <span className="hidden sm:inline">保存失败 · 重试</span>
            </button>
          );
        }
        if (effectiveStatus === 'conflict') {
          return (
            <span
              data-testid="article-header-saving-status"
              data-save-status="conflict"
              title="检测到云端版本冲突，请在弹窗中处理"
              className="inline-flex h-7 items-center gap-1 px-1.5 text-[11.5px] text-amber-600 dark:text-amber-400 whitespace-nowrap"
            >
              <AlertCircle size={13} />
              <span className="hidden sm:inline">存在冲突</span>
            </span>
          );
        }
        const savedTitle = updatedAt
          ? `已保存到云端（${updatedAt}）${onOpenRevisions ? ' · 点击查看修订历史' : ''}`
          : `已保存到云端${onOpenRevisions ? ' · 点击查看修订历史' : ''}`;
        return (
          <button
            type="button"
            data-testid="article-header-saving-status"
            data-save-status="saved"
            title={savedTitle}
            onClick={onOpenRevisions}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground whitespace-nowrap"
          >
            <Cloud size={13} className="text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">已保存</span>
          </button>
        );
      })()}

      {/* 页面设置（打开双页签模态框：页面 / 不分页，ADR-0220） */}
      <button
        type="button"
        title="页面设置"
        aria-label="页面设置"
        data-testid="article-page-setup-btn"
        onClick={onOpenPageSetup}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground whitespace-nowrap"
      >
        <Settings2 size={13.5} />
        <span className="hidden sm:inline">页面设置</span>
      </button>

      {/* 原地只读预览（ADR-0223） */}
      <button
        type="button"
        title="原地只读预览"
        aria-label="预览"
        data-testid="article-preview-btn"
        onClick={onPreview}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-primary/25 bg-[var(--accent)]/60 px-2 text-[12px] font-medium text-accent-foreground transition-colors hover:bg-[var(--accent)] whitespace-nowrap"
      >
        <Eye size={13.5} />
        <span>预览</span>
      </button>

      {/* 浏览器原生打印 / 另存 PDF（ADR-0223） */}
      <button
        type="button"
        title="打印或另存为 PDF"
        aria-label="打印"
        data-testid="article-print-btn"
        onClick={onPrint}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-foreground shadow-[var(--shadow-control)] transition-opacity hover:opacity-90 whitespace-nowrap"
      >
        <Printer size={13.5} />
        <span>打印</span>
      </button>

      {/* 右上角 ⋮ 更多菜单 */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title="更多操作"
            aria-label="更多操作"
            data-testid="article-header-more-btn"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
          >
            <MoreVertical size={15} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="w-60 rounded-lg p-1.5"
        >
          {/* 3-card reading font preset switcher */}
          <div className="grid grid-cols-3 gap-1.5 px-1 py-1">
            {FONT_PRESET_CARDS.map((card) => {
              const active = fontPreset === card.value;
              return (
                <button
                  key={card.value}
                  type="button"
                  onClick={() => onChangeFontPreset(card.value)}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-md border py-1.5 transition-colors ${
                    active
                      ? 'border-primary bg-[var(--surface-active)] text-primary'
                      : 'border-border/70 bg-background text-foreground/80 hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className={`text-[15px] font-semibold leading-tight ${card.sampleClass}`}>
                    文
                  </span>
                  <span className="mt-0.5 text-[11px]">{card.label}</span>
                </button>
              );
            })}
          </div>

          <DropdownMenuSeparator />

          {onOpenRevisions && (
            <DropdownMenuItem
              onClick={onOpenRevisions}
              className="cursor-pointer gap-2 text-[13px]"
            >
              <History size={14} className="text-muted-foreground" />
              <span>修订历史</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuItem
            onClick={onOpenPageSetup}
            className="cursor-pointer gap-2 text-[13px]"
          >
            <Settings2 size={14} className="text-muted-foreground" />
            <span>页面设置</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              onToggleFullWidth();
            }}
            className="cursor-pointer justify-between gap-2 text-[13px]"
          >
            <span className="flex items-center gap-2">
              <Maximize2 size={14} className="text-muted-foreground" />
              <span>全宽模式</span>
            </span>
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                fullWidth ? 'bg-primary' : 'bg-border'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  fullWidth ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
          </DropdownMenuItem>

          {!readOnly && onEditMeta && (
            <DropdownMenuItem
              onClick={onEditMeta}
              className="cursor-pointer gap-2 text-[13px]"
            >
              <SquarePen size={14} className="text-muted-foreground" />
              <span>编辑属性</span>
            </DropdownMenuItem>
          )}

          {!readOnly && onDuplicate && (
            <DropdownMenuItem
              onClick={onDuplicate}
              className="cursor-pointer gap-2 text-[13px]"
            >
              <Copy size={14} className="text-muted-foreground" />
              <span>复制谱文</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="cursor-pointer gap-2 text-[13px]">
              <Download size={14} className="text-muted-foreground" />
              <span>导出为</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="min-w-40">
              <DropdownMenuItem
                onClick={onExportMarkdown}
                className="cursor-pointer gap-2 text-[13px]"
              >
                <FileText size={14} className="text-muted-foreground" />
                <span>Markdown (.md)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={onExportHtml}
                className="cursor-pointer gap-2 text-[13px]"
              >
                <FileCode2 size={14} className="text-muted-foreground" />
                <span>HTML (.html)</span>
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {!readOnly && onDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={onDelete}
                className="cursor-pointer gap-2 text-[13px]"
              >
                <Trash2 size={14} />
                <span>删除谱文</span>
              </DropdownMenuItem>
            </>
          )}

          <DropdownMenuSeparator />

          <div className="space-y-1 px-2 py-1 text-[11.5px] text-muted-foreground">
            <div className="flex items-center justify-between tabular-nums">
              <span>字数统计</span>
              <span className="font-medium text-foreground">{wordCount} 字</span>
            </div>
            {updatedAt && (
              <div className="flex items-center justify-between">
                <span>最后更新</span>
                <span className="truncate max-w-[130px]">{updatedAt}</span>
              </div>
            )}
            <div
              role="button"
              tabIndex={0}
              onClick={handleCopyId}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handleCopyId(e as unknown as React.MouseEvent);
                }
              }}
              title={`点击复制完整谱文 ID：${articleId}`}
              className="mt-1 flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border/60 bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
            >
              <span className="truncate font-mono tabular-nums">
                谱文 ID：{formatCompactId(articleId)}
              </span>
              {copiedId ? (
                <Check size={12} className="shrink-0 text-primary" />
              ) : (
                <Copy size={12} className="shrink-0 opacity-80" />
              )}
            </div>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
