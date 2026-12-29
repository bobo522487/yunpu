import React, { useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  ImagePlus,
  Loader2,
  Maximize2,
  Palette,
  MoreVertical,
  PanelTop,
  SlidersHorizontal,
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
import { FormSelect } from '@/components/ui/form-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { ArticleWritingModeOverride } from '@yunpu/shared';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import type { ChineseScriptTarget } from '../domain/chineseScript';
import {
  PAGELESS_BACKGROUND_OPTIONS,
  PAGELESS_WIDTH_OPTIONS,
  type PagelessBackgroundId,
  type PagelessWidthId,
} from '../domain/pagelessPrefs';
import {
  DEFAULT_ARTICLE_LINE_HEIGHT,
  FONT_FAMILIES,
  FONT_SIZES,
  getFontFamilyShortLabel,
  getFontSizeShortLabel,
  LINE_HEIGHT_PRESET_VALUES,
  normalizeLineHeightValue,
  resolveActiveBlockTypography,
  resolveBlockTextIndent,
  resolveSelectionLineHeight,
} from '../domain/articleFormatting';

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
  editor: Editor | null;
  articleId: string;
  wordCount: number;
  updatedAt?: string;
  isSaving?: boolean;
  readOnly: boolean;
  defaultLineHeight?: number | string;
  writingModeOverride: ArticleWritingModeOverride;
  inheritedWritingMode: ArticleWritingMode;
  onChangeWritingModeOverride: (next: ArticleWritingModeOverride) => void;
  onConvertScript: (target: ChineseScriptTarget) => void;
  onOpenImageLibrary: () => void;
  toolbarExpanded: boolean;
  onToggleToolbarExpanded: () => void;
  fontPreset: FlowEditorFontPreset;
  onChangeFontPreset: (preset: FlowEditorFontPreset) => void;
  fullWidth: boolean;
  onToggleFullWidth: () => void;
  pagelessWidth?: PagelessWidthId;
  onChangePagelessWidth?: (next: PagelessWidthId) => void;
  pagelessBackground?: PagelessBackgroundId;
  onChangePagelessBackground?: (next: PagelessBackgroundId) => void;
  activeBookId?: string;
  switchableBooks?: ReadonlyArray<{
    id: string;
    bookName: string;
    paperSizeLabel: string;
  }>;
  onSelectReferenceBook?: (bookId: string) => void;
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
  editor,
  articleId,
  wordCount,
  updatedAt,
  isSaving = false,
  readOnly,
  defaultLineHeight,
  writingModeOverride,
  inheritedWritingMode,
  onChangeWritingModeOverride,
  onConvertScript,
  onOpenImageLibrary,
  toolbarExpanded,
  onToggleToolbarExpanded,
  fontPreset,
  onChangeFontPreset,
  fullWidth,
  onToggleFullWidth,
  pagelessWidth,
  onChangePagelessWidth,
  pagelessBackground = 'white',
  onChangePagelessBackground,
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

  const {
    defaultFontFamily,
    defaultFontSize,
    fontFamily: currentFontFamily,
    fontSize: currentFontSize,
  } = resolveActiveBlockTypography(editor);

  const fontFamilyOptions = FONT_FAMILIES.some(
    (f) => f.value === currentFontFamily,
  )
    ? FONT_FAMILIES.map((f) => ({
        value: f.value,
        label: f.label,
        shortLabel: f.shortLabel,
      }))
    : [
        ...FONT_FAMILIES.map((f) => ({
          value: f.value,
          label: f.label,
          shortLabel: f.shortLabel,
        })),
        {
          value: currentFontFamily,
          label: getFontFamilyShortLabel(currentFontFamily),
          shortLabel: getFontFamilyShortLabel(currentFontFamily),
        },
      ];

  const fontSizeOptions = FONT_SIZES.some((s) => s.value === currentFontSize)
    ? FONT_SIZES
    : [
        ...FONT_SIZES,
        {
          value: currentFontSize,
          label: getFontSizeShortLabel(currentFontSize),
          shortLabel: getFontSizeShortLabel(currentFontSize),
        },
      ];

  const resolvedDefaultLineHeight =
    normalizeLineHeightValue(defaultLineHeight) ?? DEFAULT_ARTICLE_LINE_HEIGHT;
  const selectionLineHeight = resolveSelectionLineHeight(editor);
  const currentLineHeightValue =
    selectionLineHeight.kind === 'mixed'
      ? ''
      : selectionLineHeight.kind === 'default'
        ? 'default'
        : selectionLineHeight.value;
  const lineHeightOptions = [
    { value: 'default', label: `跟随通用 (${resolvedDefaultLineHeight})` },
    ...LINE_HEIGHT_PRESET_VALUES.map((val) => ({
      value: val,
      label: `行距 ${val}`,
    })),
  ];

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

      {/* Google Docs 风格「页面设置」（谱文编辑器固定不分页模式，ADR-0219） */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="页面设置（不分页模式）"
            aria-label="页面设置"
            data-testid="article-page-setup-btn"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
          >
            <Palette size={13.5} />
            <span className="hidden sm:inline">页面设置</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={6}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="w-72 rounded-lg border-border p-3 shadow-[var(--shadow-popover)] space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-foreground">
              不分页模式
            </span>
            <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              写作视图
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-muted-foreground">
              背景色
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {PAGELESS_BACKGROUND_OPTIONS.map((opt) => {
                const active = pagelessBackground === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`pageless-bg-${opt.id}`}
                    onClick={() => onChangePagelessBackground?.(opt.id)}
                    className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'border-primary bg-[var(--surface-active)] text-primary'
                        : 'border-border/70 bg-background text-foreground/80 hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-border/80 shrink-0"
                      style={{ backgroundColor: opt.swatchColor }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-border/70 pt-2.5">
            <div className="text-[11px] font-semibold text-muted-foreground">
              内容宽度
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-[var(--surface-subtle)] p-0.5">
              {PAGELESS_WIDTH_OPTIONS.map((opt) => {
                const currentWidth: PagelessWidthId =
                  pagelessWidth ?? (fullWidth ? 'full' : 'standard');
                const active = currentWidth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`pageless-width-${opt.id}`}
                    onClick={() => {
                      if (onChangePagelessWidth) {
                        onChangePagelessWidth(opt.id);
                      } else if ((opt.id === 'full') !== fullWidth) {
                        onToggleFullWidth();
                      }
                    }}
                    className={`h-7 cursor-pointer rounded px-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-card text-primary shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-border/70 pt-2.5">
            <div className="text-[11px] font-semibold text-muted-foreground">
              阅读字体
            </div>
            <div className="grid grid-cols-3 gap-1.5">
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
                    <span className={`text-[14px] font-semibold leading-tight ${card.sampleClass}`}>
                      文
                    </span>
                    <span className="mt-0.5 text-[11px]">{card.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      {/* 排版浮层：收口精细字体/字号/行距/缩进/横竖排/繁简/图片库 */}
      {!readOnly && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="排版与繁简设置"
              aria-label="排版设置"
              data-testid="article-typography-popover-btn"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
            >
              <SlidersHorizontal size={13.5} />
              <span className="hidden sm:inline">排版</span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={6}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="w-72 rounded-lg border-border p-3 shadow-[var(--shadow-popover)] space-y-3"
          >
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-muted-foreground">
                段落字形与行距
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <FormSelect
                  aria-label="字体"
                  title="字体"
                  size="xs"
                  value={currentFontFamily}
                  onValueChange={(val) => {
                    if (!editor) return;
                    if (!val || val === defaultFontFamily) {
                      editor.chain().focus().unsetFontFamily().run();
                    } else {
                      editor.chain().focus().setFontFamily(val).run();
                    }
                  }}
                  className="h-7 bg-background text-[12px]"
                  options={fontFamilyOptions}
                />
                <FormSelect
                  aria-label="字号"
                  title="字号"
                  size="xs"
                  value={currentFontSize}
                  onValueChange={(val) => {
                    if (!editor) return;
                    if (!val || val === defaultFontSize) {
                      editor.chain().focus().unsetFontSize().run();
                    } else {
                      editor.chain().focus().setFontSize(val).run();
                    }
                  }}
                  className="h-7 bg-background text-[12px] tabular-nums"
                  options={fontSizeOptions}
                />
                <FormSelect
                  aria-label="首行缩进"
                  title="首行缩进"
                  size="xs"
                  value={resolveBlockTextIndent(editor)}
                  onValueChange={(val) => {
                    if (!editor) return;
                    editor
                      .chain()
                      .focus()
                      .setTextIndent((val || '0') as '0' | '2em')
                      .run();
                  }}
                  className="h-7 bg-background text-[12px]"
                  options={[
                    { value: '0', label: '无缩进' },
                    { value: '2em', label: '首行 2 字' },
                  ]}
                />
                <FormSelect
                  aria-label="行距"
                  title="行距"
                  size="xs"
                  value={currentLineHeightValue}
                  placeholder="多行距"
                  onValueChange={(val) => {
                    if (!editor) return;
                    editor
                      .chain()
                      .focus()
                      .setLineHeight(val === 'default' ? null : val)
                      .run();
                  }}
                  className="h-7 bg-background text-[12px] tabular-nums"
                  options={lineHeightOptions}
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/70 pt-2.5">
              <div className="text-[11px] font-semibold text-muted-foreground">
                谱书排文方向
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-md bg-[var(--surface-subtle)] p-0.5">
                {(
                  [
                    {
                      value: null,
                      label: `随版式(${inheritedWritingMode === 'vertical' ? '竖' : '横'})`,
                    },
                    { value: 'horizontal', label: '横排' },
                    { value: 'vertical', label: '竖排' },
                  ] as const
                ).map((opt) => {
                  const active = writingModeOverride === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => onChangeWritingModeOverride(opt.value)}
                      className={`h-7 cursor-pointer rounded text-[12px] font-medium transition-colors ${
                        active
                          ? 'bg-card text-primary shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-border/70 pt-2.5">
              <div className="text-[11px] font-semibold text-muted-foreground">
                常用谱文工具
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onConvertScript('traditional')}
                  className="flex h-7 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)]"
                >
                  转繁体
                </button>
                <button
                  type="button"
                  onClick={() => onConvertScript('simplified')}
                  className="flex h-7 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)]"
                >
                  转简体
                </button>
                <button
                  type="button"
                  onClick={onOpenImageLibrary}
                  className="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border bg-background text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <ImagePlus size={13} />
                  <span>图片库</span>
                </button>
              </div>
            </div>


          </PopoverContent>
        </Popover>
      )}

      {/* 可选展开传统格式栏按钮（默认收起） */}
      {!readOnly && (
        <button
          type="button"
          title={toolbarExpanded ? '收起格式栏' : '展开格式栏'}
          aria-label={toolbarExpanded ? '收起格式栏' : '展开格式栏'}
          aria-pressed={toolbarExpanded}
          data-testid={
            toolbarExpanded
              ? 'article-toolbar-toggle-btn'
              : 'word-toolbar-expand-btn'
          }
          onClick={onToggleToolbarExpanded}
          className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors ${
            toolbarExpanded
              ? 'bg-[var(--surface-active)] text-primary'
              : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
          }`}
        >
          <PanelTop size={14.5} />
        </button>
      )}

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

      {/* NocoDB 风格右上角 ⋮ 更多菜单 */}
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
          {/* 3-card typography preset switcher (mirrors NocoDB Default / Serif / Mono) */}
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

          {/* Bottom document info & one-click ID copy (NocoDB style) */}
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
