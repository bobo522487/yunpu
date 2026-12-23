import React, { useEffect, useRef, useState } from 'react';
import { FormSelect } from '@/components/ui/form-select';
import type { Editor } from '@tiptap/react';
import {
  applyBlockStyle,
  type ArticleBlockStyle,
  clearEditorFormatting,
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
  TEXT_COLORS,
} from '../domain/articleFormatting';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  Columns3,
  Download,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Minus,
  MoreHorizontal,
  Palette,
  Quote,
  Redo2,
  RemoveFormatting,
  Rows3,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';

interface WordToolbarProps {
  editor: Editor | null;
  isPreview: boolean;
  defaultLineHeight?: number | string;
  writingMode?: 'horizontal' | 'vertical';
  onChangeWritingMode?: (next: 'horizontal' | 'vertical') => void;
  onConvertScript?: (target: 'traditional' | 'simplified') => void;
  onOpenImageLibrary?: () => void;
  onPreviewTypeset?: () => void;
  onPrint?: () => void;
  pdfExporting?: boolean;
}

interface ToolbarButtonProps {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}

const ToolbarButton: React.FC<ToolbarButtonProps> = ({
  active,
  disabled,
  title,
  onClick,
  children,
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`h-[26px] min-w-[26px] px-1.5 rounded-md flex items-center justify-center gap-1 text-[12px] transition-colors shrink-0 whitespace-nowrap ${
      disabled
        ? 'opacity-40 cursor-not-allowed text-muted-foreground'
        : active
          ? 'bg-[var(--surface-active)] text-accent-foreground font-semibold'
          : 'text-foreground/80 hover:text-foreground hover:bg-[var(--surface-hover)] cursor-pointer'
    }`}
  >
    {children}
  </button>
);

const MiniDivider: React.FC = () => (
  <div className="h-3.5 w-px bg-border/80 mx-0.5 shrink-0" aria-hidden="true" />
);

const ZoneDivider: React.FC = () => (
  <div className="h-11 w-px bg-border/80 shrink-0" aria-hidden="true" />
);

const BLOCK_STYLE_CARDS: ReadonlyArray<{
  value: ArticleBlockStyle;
  label: string;
  sampleClassName: string;
}> = [
  {
    value: 'p',
    label: '正文',
    sampleClassName:
      "font-['SimSun','Songti_SC','STSong','Noto_Serif_SC',serif] text-[13px] font-normal leading-none",
  },
  {
    value: 'h1',
    label: '标题 1',
    sampleClassName:
      "font-['SimHei','Heiti_SC','PingFang_SC','Microsoft_YaHei',sans-serif] text-[15px] font-bold leading-none tracking-tight",
  },
  {
    value: 'h2',
    label: '标题 2',
    sampleClassName:
      "font-['SimHei','Heiti_SC','PingFang_SC','Microsoft_YaHei',sans-serif] text-[13.5px] font-bold leading-none",
  },
  {
    value: 'h3',
    label: '标题 3',
    sampleClassName:
      "font-['SimHei','Heiti_SC','PingFang_SC','Microsoft_YaHei',sans-serif] text-[12.5px] font-semibold leading-none",
  },
];

export const WordToolbar: React.FC<WordToolbarProps> = ({
  editor,
  isPreview,
  defaultLineHeight,
  writingMode = 'horizontal',
  onChangeWritingMode,
  onConvertScript,
  onOpenImageLibrary,
  onPreviewTypeset,
  onPrint,
  pdfExporting = false,
}) => {
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [hoverGrid, setHoverGrid] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });

  const colorMenuRef = useRef<HTMLDivElement>(null);
  const tablePickerRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        colorMenuRef.current &&
        !colorMenuRef.current.contains(e.target as Node)
      ) {
        setShowColorMenu(false);
      }
      if (
        tablePickerRef.current &&
        !tablePickerRef.current.contains(e.target as Node)
      ) {
        setShowTablePicker(false);
      }
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (isPreview) {
    return null;
  }

  const {
    blockStyle: currentHeadingValue,
    defaultFontFamily,
    defaultFontSize,
    fontFamily: currentFontFamily,
    fontSize: currentFontSize,
  } = resolveActiveBlockTypography(editor);
  const currentColor =
    (editor?.getAttributes('textStyle')?.color as string) || '';
  const isInTable = Boolean(editor?.isActive('table'));

  const fontFamilyOptions = FONT_FAMILIES.some(
    (f) => f.value === currentFontFamily,
  )
    ? FONT_FAMILIES.map((f) => ({ value: f.value, label: f.label }))
    : [
        ...FONT_FAMILIES.map((f) => ({ value: f.value, label: f.label })),
        {
          value: currentFontFamily,
          label: getFontFamilyShortLabel(currentFontFamily),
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
  const baseLineHeightOptions = [
    { value: 'default', label: `跟随通用 (${resolvedDefaultLineHeight})` },
    ...LINE_HEIGHT_PRESET_VALUES.map((val) => ({
      value: val,
      label: `行距 ${val}`,
    })),
  ];
  const lineHeightOptions =
    selectionLineHeight.kind === 'explicit' &&
    !LINE_HEIGHT_PRESET_VALUES.includes(
      selectionLineHeight.value as (typeof LINE_HEIGHT_PRESET_VALUES)[number],
    )
      ? [
          ...baseLineHeightOptions,
          {
            value: selectionLineHeight.value,
            label: `行距 ${selectionLineHeight.value}`,
          },
        ]
      : baseLineHeightOptions;

  const handleHeadingChange = (val: ArticleBlockStyle) => {
    if (!editor) return;
    applyBlockStyle(editor, val);
  };

  const handleFontFamilyChange = (val: string) => {
    if (!editor) return;
    if (!val || val === defaultFontFamily) {
      editor.chain().focus().unsetFontFamily().run();
    } else {
      editor.chain().focus().setFontFamily(val).run();
    }
  };

  const handleFontSizeChange = (val: string) => {
    if (!editor) return;
    if (!val || val === defaultFontSize) {
      editor.chain().focus().unsetFontSize().run();
    } else {
      editor.chain().focus().setFontSize(val).run();
    }
  };

  return (
    <div
      data-no-print="true"
      data-testid="word-editor-toolbar"
      className="border-b border-border bg-[var(--article-chrome-bg)] shrink-0 z-20 select-none"
    >
      {/* Main 4-Zone Hybrid Ribbon: Centered Editing Cluster (Left 2-Row | Center 1-Tall-Row Styles | Right 2-Row) + Far-Right Preview/PDF */}
      <div className="px-3 py-1.5 flex items-center gap-2.5 overflow-x-auto no-scrollbar">
        <div
          data-testid="word-toolbar-center-cluster"
          className="mx-auto flex items-center gap-2.5 shrink-0"
        >
        {/* Zone 1 (Left, 2 stacked rows): Font Family + Size / Character Formatting */}
        <div className="flex flex-col gap-1 shrink-0">
          <div className="flex items-center gap-1">
            <FormSelect
              aria-label="字体"
              title="字体"
              size="xs"
              value={currentFontFamily}
              onValueChange={handleFontFamilyChange}
              className="w-[126px] h-[26px] bg-background font-medium"
              options={fontFamilyOptions}
            />
            <FormSelect
              aria-label="字号"
              title="字号"
              size="xs"
              value={currentFontSize}
              onValueChange={handleFontSizeChange}
              className="w-[104px] h-[26px] bg-background font-medium tabular-nums"
              options={fontSizeOptions}
            />
          </div>

          <div className="flex items-center gap-0.5">
            <ToolbarButton
              title="加粗 (Ctrl+B)"
              active={editor?.isActive('bold')}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <Bold size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="斜体 (Ctrl+I)"
              active={editor?.isActive('italic')}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <Italic size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="下划线 (Ctrl+U)"
              active={editor?.isActive('underline')}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <Underline size={13.5} />
            </ToolbarButton>
            {/* Text Color Picker */}
            <div ref={colorMenuRef} className="relative">
              <ToolbarButton
                title="文字颜色"
                active={showColorMenu || Boolean(currentColor)}
                onClick={() => setShowColorMenu((v) => !v)}
              >
                <Palette size={13.5} />
                <span
                  className="w-2.5 h-2.5 rounded-xs border border-border shrink-0"
                  style={{
                    backgroundColor: currentColor || 'currentColor',
                  }}
                />
              </ToolbarButton>

              {showColorMenu && (
                <div className="absolute top-8 left-0 z-50 w-44 rounded-lg border border-border bg-popover p-2 shadow-[var(--shadow-popover)]">
                  <div className="text-[12px] font-medium text-muted-foreground px-1 pb-1.5">
                    文字墨色
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TEXT_COLORS.map((c) => {
                      const isSel = currentColor === c.value;
                      return (
                        <button
                          key={c.label}
                          type="button"
                          title={c.label}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            if (!editor) return;
                            if (!c.value) {
                              editor.chain().focus().unsetColor().run();
                            } else {
                              editor.chain().focus().setColor(c.value).run();
                            }
                            setShowColorMenu(false);
                          }}
                          className={`h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                            isSel
                              ? 'border-primary ring-1 ring-primary'
                              : 'border-border hover:border-foreground/40'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-xs border border-black/10"
                            style={{
                              backgroundColor: c.value || 'var(--foreground)',
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <ToolbarButton
              title="清除格式"
              onClick={() => {
                if (editor) clearEditorFormatting(editor);
              }}
            >
              <RemoveFormatting size={13.5} />
            </ToolbarButton>
          </div>
        </div>

        <ZoneDivider />

        {/* Zone 2 (Center, 1 tall row): Tactile Block Style Cards (正文 / 标题 1 / 标题 2 / 标题 3) */}
        <div
          role="radiogroup"
          aria-label="段落样式"
          data-testid="word-style-gallery"
          className="h-[56px] rounded-lg bg-transparent py-1 flex items-stretch gap-1 shrink-0"
        >
          {BLOCK_STYLE_CARDS.map((card) => {
            const isActive = currentHeadingValue === card.value;
            return (
              <button
                key={card.value}
                type="button"
                role="radio"
                aria-checked={isActive}
                aria-label={card.label}
                data-testid={`word-style-card-${card.value}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleHeadingChange(card.value)}
                className={`min-w-[66px] px-2.5 rounded-md border flex items-center justify-center transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-card border-primary text-primary shadow-[var(--shadow-control)] ring-1 ring-primary/15'
                    : 'bg-transparent border-transparent text-foreground/80 hover:bg-[var(--surface-hover)] hover:text-foreground'
                }`}
              >
                <span className={card.sampleClassName}>{card.label}</span>
              </button>
            );
          })}
        </div>

        <ZoneDivider />

        {/* Zone 3 (Right, 2 stacked rows): History/Align/Paragraph + Lists/Insert/Script/WritingMode */}
        <div className="flex flex-col gap-1 shrink-0">
          {/* Row 1: Undo/Redo | Alignment | Indent & Line Height */}
          <div className="flex items-center gap-0.5">
            <ToolbarButton
              title="撤销 (Ctrl+Z)"
              disabled={!editor?.can().undo()}
              onClick={() => editor?.chain().focus().undo().run()}
            >
              <Undo2 size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="重做 (Ctrl+Y)"
              disabled={!editor?.can().redo()}
              onClick={() => editor?.chain().focus().redo().run()}
            >
              <Redo2 size={13.5} />
            </ToolbarButton>

            <MiniDivider />

            <ToolbarButton
              title="左对齐"
              active={editor?.isActive({ textAlign: 'left' })}
              onClick={() => editor?.chain().focus().setTextAlign('left').run()}
            >
              <AlignLeft size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="居中对齐"
              active={editor?.isActive({ textAlign: 'center' })}
              onClick={() => editor?.chain().focus().setTextAlign('center').run()}
            >
              <AlignCenter size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="右对齐"
              active={editor?.isActive({ textAlign: 'right' })}
              onClick={() => editor?.chain().focus().setTextAlign('right').run()}
            >
              <AlignRight size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="两端对齐"
              active={editor?.isActive({ textAlign: 'justify' })}
              onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
            >
              <AlignJustify size={13.5} />
            </ToolbarButton>

            <MiniDivider />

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
              className="w-[84px] h-[26px] bg-background font-medium"
              options={[
                { value: '0', label: '无缩进' },
                { value: '2em', label: '首行 2 字' },
              ]}
            />
            <FormSelect
              aria-label="行距"
              title={
                selectionLineHeight.kind === 'mixed'
                  ? '行距（选区含多种行距，选择任意档位统一刷新）'
                  : '行距'
              }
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
              className="ml-0.5 w-[108px] h-[26px] bg-background font-medium tabular-nums"
              options={lineHeightOptions}
            />
          </div>

          {/* Row 2: Lists/Quote/HR | Image/Table | Script | Writing Mode */}
          <div className="flex items-center gap-0.5">
            <ToolbarButton
              title="无序列表"
              active={editor?.isActive('bulletList')}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List size={13.5} />
            </ToolbarButton>
            <ToolbarButton
              title="有序列表"
              active={editor?.isActive('orderedList')}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered size={13.5} />
            </ToolbarButton>

            <MiniDivider />

            {onOpenImageLibrary && (
              <ToolbarButton
                title="打开谱文图片库（支持分组管理与拖拽上传）"
                onClick={onOpenImageLibrary}
              >
                <ImagePlus size={13.5} />
              </ToolbarButton>
            )}

            {/* Table Grid Picker */}
            <div ref={tablePickerRef} className="relative">
              <ToolbarButton
                title="插入表格"
                active={showTablePicker || isInTable}
                onClick={() => setShowTablePicker((v) => !v)}
              >
                <TableIcon size={13.5} />
              </ToolbarButton>

              {showTablePicker && (
                <div className="absolute top-8 left-0 z-50 rounded-lg border border-border bg-popover p-2.5 shadow-[var(--shadow-popover)] w-44">
                  <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground pb-2">
                    <span>插入表格</span>
                    <span className="tabular-nums text-foreground">
                      {hoverGrid.rows} × {hoverGrid.cols}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {Array.from({ length: 6 }).map((_, rIdx) =>
                      Array.from({ length: 6 }).map((__, cIdx) => {
                        const r = rIdx + 1;
                        const c = cIdx + 1;
                        const active =
                          r <= hoverGrid.rows && c <= hoverGrid.cols;
                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            onMouseEnter={() => setHoverGrid({ rows: r, cols: c })}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              editor
                                ?.chain()
                                .focus()
                                .insertTable({
                                  rows: r,
                                  cols: c,
                                  withHeaderRow: true,
                                })
                                .run();
                              setShowTablePicker(false);
                            }}
                            aria-label={`插入 ${r} 行 ${c} 列表格`}
                            className={`w-5 h-5 rounded-[3px] border transition-colors cursor-pointer ${
                              active
                                ? 'bg-primary/20 border-primary'
                                : 'bg-background border-border hover:border-foreground/40'
                            }`}
                          />
                        );
                      }),
                    )}
                  </div>
                </div>
              )}
            </div>

            <MiniDivider />

            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                title="更多排版与简繁工具"
                aria-label="更多排版工具"
                aria-expanded={showMoreMenu}
                data-testid="word-toolbar-more-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowMoreMenu((v) => !v)}
                className={`h-[26px] px-2 rounded-md flex items-center gap-1 text-[12px] transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                  showMoreMenu || writingMode === 'vertical'
                    ? 'bg-[var(--surface-active)] text-accent-foreground font-semibold'
                    : 'text-foreground/80 hover:text-foreground hover:bg-[var(--surface-hover)]'
                }`}
              >
                <MoreHorizontal size={13.5} />
                <span>{writingMode === 'vertical' ? '更多 · 竖排' : '更多'}</span>
              </button>

              {showMoreMenu && (
                <div
                  data-testid="word-toolbar-more-menu"
                  className="absolute top-8 right-0 z-50 w-56 rounded-lg border border-border bg-popover p-2 shadow-[var(--shadow-popover)] space-y-2"
                >
                  <div className="space-y-1">
                    <div className="px-1.5 text-[12px] font-medium text-muted-foreground">
                      段落与装饰
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <ToolbarButton
                        title="删除线"
                        active={editor?.isActive('strike')}
                        onClick={() => {
                          editor?.chain().focus().toggleStrike().run();
                          setShowMoreMenu(false);
                        }}
                      >
                        <Strikethrough size={13} />
                        <span>删除线</span>
                      </ToolbarButton>
                      <ToolbarButton
                        title="引用块"
                        active={editor?.isActive('blockquote')}
                        onClick={() => {
                          editor?.chain().focus().toggleBlockquote().run();
                          setShowMoreMenu(false);
                        }}
                      >
                        <Quote size={13} />
                        <span>引用</span>
                      </ToolbarButton>
                      <ToolbarButton
                        title="插入分割线"
                        onClick={() => {
                          editor?.chain().focus().setHorizontalRule().run();
                          setShowMoreMenu(false);
                        }}
                      >
                        <Minus size={13} />
                        <span>分割线</span>
                      </ToolbarButton>
                    </div>
                  </div>

                  {onConvertScript && (
                    <div className="space-y-1 border-t border-border/70 pt-2">
                      <div className="px-1.5 text-[12px] font-medium text-muted-foreground">
                        繁简转换（有选区转选区，否则转全文）
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <ToolbarButton
                          title="转为繁体中文（有选区转选区，否则转全文）"
                          onClick={() => {
                            onConvertScript('traditional');
                            setShowMoreMenu(false);
                          }}
                        >
                          <span className="font-semibold">转为繁体</span>
                        </ToolbarButton>
                        <ToolbarButton
                          title="转为简体中文（有选区转选区，否则转全文）"
                          onClick={() => {
                            onConvertScript('simplified');
                            setShowMoreMenu(false);
                          }}
                        >
                          <span className="font-semibold">转为简体</span>
                        </ToolbarButton>
                      </div>
                    </div>
                  )}

                  {onChangeWritingMode && (
                    <div className="space-y-1 border-t border-border/70 pt-2">
                      <div className="px-1.5 text-[12px] font-medium text-muted-foreground">
                        排版方向（同步至 PDF 预览）
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <ToolbarButton
                          title="横排编辑（同步至 PDF 预览）"
                          active={writingMode === 'horizontal'}
                          onClick={() => {
                            onChangeWritingMode('horizontal');
                            setShowMoreMenu(false);
                          }}
                        >
                          <span>现代横排</span>
                        </ToolbarButton>
                        <ToolbarButton
                          title="古籍竖排编辑（同步至 PDF 预览）"
                          active={writingMode === 'vertical'}
                          onClick={() => {
                            onChangeWritingMode('vertical');
                            setShowMoreMenu(false);
                          }}
                        >
                          <span>古籍竖排</span>
                        </ToolbarButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        </div>

        {/* Zone 4 (Far Right): Preview & PDF */}
        {(onPreviewTypeset || onPrint) && (
          <div className="pl-2.5 border-l border-border/80 flex items-center gap-2 shrink-0">
            {onPreviewTypeset && (
              <button
                type="button"
                title="套用谱书版式在线预览"
                aria-label="预览"
                data-testid="article-slice-preview-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onPreviewTypeset}
                className="h-9 px-3 rounded-lg border border-primary/30 bg-[var(--accent)]/60 text-accent-foreground hover:bg-[var(--accent)] text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen size={14} />
                <span>预览</span>
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                title="套用当前谱书版式导出 PDF"
                aria-label="PDF"
                data-testid="article-slice-pdf-btn"
                disabled={pdfExporting}
                onMouseDown={(e) => e.preventDefault()}
                onClick={onPrint}
                className="h-9 px-3.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-[12.5px] font-medium flex items-center gap-1.5 shadow-[var(--shadow-control)] transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                {pdfExporting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                <span>{pdfExporting ? '导出中…' : 'PDF'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Contextual Table Sub-bar (shown only when cursor is inside a table, preserving 2-row ribbon height) */}
      {isInTable && (
        <div
          data-testid="word-table-subbar"
          className="border-t border-border/70 bg-[var(--surface-subtle)]/80 px-3 py-1 flex items-center justify-center gap-1 overflow-x-auto no-scrollbar"
        >
          <span className="text-[12px] font-medium text-muted-foreground mr-1 shrink-0">
            表格操作
          </span>
          <ToolbarButton
            title="下方插入行"
            onClick={() => editor?.chain().focus().addRowAfter().run()}
          >
            <Rows3 size={13} />
            <span>+行</span>
          </ToolbarButton>
          <ToolbarButton
            title="删除当前行"
            onClick={() => editor?.chain().focus().deleteRow().run()}
          >
            <span>-行</span>
          </ToolbarButton>
          <ToolbarButton
            title="复制当前行 (Table Plus)"
            onClick={() => editor?.chain().focus().duplicateRow().run()}
          >
            <span>复制行</span>
          </ToolbarButton>
          <MiniDivider />
          <ToolbarButton
            title="右侧插入列"
            onClick={() => editor?.chain().focus().addColumnAfter().run()}
          >
            <Columns3 size={13} />
            <span>+列</span>
          </ToolbarButton>
          <ToolbarButton
            title="删除当前列"
            onClick={() => editor?.chain().focus().deleteColumn().run()}
          >
            <span>-列</span>
          </ToolbarButton>
          <ToolbarButton
            title="复制当前列 (Table Plus)"
            onClick={() => editor?.chain().focus().duplicateColumn().run()}
          >
            <span>复制列</span>
          </ToolbarButton>
          <MiniDivider />
          <ToolbarButton
            title="删除整个表格"
            onClick={() => editor?.chain().focus().deleteTable().run()}
          >
            <Trash2 size={13} className="text-destructive" />
            <span className="text-destructive">删除表格</span>
          </ToolbarButton>
        </div>
      )}
    </div>
  );
};
