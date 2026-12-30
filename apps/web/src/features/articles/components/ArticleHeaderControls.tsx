import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  Loader2,
  Maximize2,
  MoreVertical,
  Settings2,
  SquarePen,
  Trash2,
} from 'lucide-react';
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
  readOnly: boolean;
  fontPreset: FlowEditorFontPreset;
  onChangeFontPreset: (preset: FlowEditorFontPreset) => void;
  fullWidth: boolean;
  onToggleFullWidth: () => void;
  onOpenPageSetup: () => void;
  onPreviewTypeset: () => void;
  onPrintPdf: () => void;
  pdfExporting: boolean;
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
  readOnly,
  fontPreset,
  onChangeFontPreset,
  fullWidth,
  onToggleFullWidth,
  onOpenPageSetup,
  onPreviewTypeset,
  onPrintPdf,
  pdfExporting,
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

  return (
    <div
      data-no-print="true"
      data-testid="article-header-controls"
      className="flex shrink-0 items-center gap-1 select-none"
    >
      {trailingSlot}

      {isSaving && (
        <span
          data-testid="article-header-saving-status"
          className="inline-flex items-center gap-1 px-1.5 text-[11.5px] text-muted-foreground"
        >
          <Loader2 size={12} className="animate-spin text-primary" />
          <span className="hidden sm:inline">保存中…</span>
        </span>
      )}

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

      {/* 谱书版式预览 */}
      <button
        type="button"
        title="套用谱书版式在线预览"
        aria-label="预览"
        data-testid="article-slice-preview-btn"
        onClick={onPreviewTypeset}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-primary/25 bg-[var(--accent)]/60 px-2 text-[12px] font-medium text-accent-foreground transition-colors hover:bg-[var(--accent)] whitespace-nowrap"
      >
        <BookOpen size={13.5} />
        <span>预览</span>
      </button>

      {/* 导出 PDF */}
      <button
        type="button"
        title="套用当前谱书版式导出 PDF"
        aria-label="PDF"
        data-testid="article-slice-pdf-btn"
        disabled={pdfExporting}
        onClick={onPrintPdf}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-medium text-primary-foreground shadow-[var(--shadow-control)] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
      >
        {pdfExporting ? (
          <Loader2 size={13.5} className="animate-spin" />
        ) : (
          <Download size={13.5} />
        )}
        <span>{pdfExporting ? '导出中…' : 'PDF'}</span>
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
              <DropdownMenuItem
                onClick={onPrintPdf}
                className="cursor-pointer gap-2 text-[13px]"
              >
                <Download size={14} className="text-muted-foreground" />
                <span>PDF 排版稿 (.pdf)</span>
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
