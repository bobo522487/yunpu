import React, { useEffect, useRef, useState } from 'react';
import { FormSelect } from '@/components/ui/form-select';
import type { Editor } from '@tiptap/react';
import {
  applyBlockStyle,
  type ArticleBlockStyle,
  clearEditorFormatting,
  FONT_FAMILIES,
  FONT_SIZES,
  getFontFamilyShortLabel,
  getFontSizeShortLabel,
  resolveActiveBlockTypography,
  resolveBlockTextIndent,
  TEXT_COLORS,
} from '../domain/articleFormatting';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Columns3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Palette,
  BookOpen,
  Download,
  Loader2,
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
    className={`h-7 min-w-7 px-1.5 rounded-md flex items-center justify-center gap-1 text-[12px] transition-colors shrink-0 whitespace-nowrap ${
      disabled
        ? 'opacity-40 cursor-not-allowed text-muted-foreground'
        : active
          ? 'bg-primary/12 text-primary font-semibold'
          : 'text-foreground/80 hover:text-foreground hover:bg-muted cursor-pointer'
    }`}
  >
    {children}
  </button>
);

const Divider: React.FC = () => (
  <div className="h-4 w-px bg-border mx-1 shrink-0" aria-hidden="true" />
);

export const WordToolbar: React.FC<WordToolbarProps> = ({
  editor,
  isPreview,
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
  const [hoverGrid, setHoverGrid] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });

  const colorMenuRef = useRef<HTMLDivElement>(null);
  const tablePickerRef = useRef<HTMLDivElement>(null);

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

  const handleHeadingChange = (val: string) => {
    if (!editor) return;
    if (val === 'p' || val === 'h1' || val === 'h2' || val === 'h3') {
      applyBlockStyle(editor, val as ArticleBlockStyle);
    }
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
      className="border-b border-border bg-background px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap shrink-0 z-20"
    >
      <div className="flex items-center gap-0.5 flex-wrap">
        {/* Undo / Redo */}
        <ToolbarButton
          title="撤销 (Ctrl+Z)"
          disabled={!editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="重做 (Ctrl+Y)"
          disabled={!editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 size={14} />
        </ToolbarButton>

        <Divider />

        {/* Block Style (Paragraph / Headings) */}
        <FormSelect
          aria-label="段落样式"
          title="段落样式"
          size="xs"
          value={currentHeadingValue}
          onValueChange={handleHeadingChange}
          className="w-[82px] bg-background font-medium"
          options={[
            { value: 'p', label: '正文' },
            { value: 'h1', label: '标题 1' },
            { value: 'h2', label: '标题 2' },
            { value: 'h3', label: '标题 3' },
          ]}
        />

        {/* Font Family */}
        <FormSelect
          aria-label="字体"
          title="字体"
          size="xs"
          value={currentFontFamily}
          onValueChange={handleFontFamilyChange}
          className="ml-1 w-[134px] bg-background font-medium"
          options={fontFamilyOptions}
        />

        {/* Font Size */}
        <FormSelect
          aria-label="字号"
          title="字号"
          size="xs"
          value={currentFontSize}
          onValueChange={handleFontSizeChange}
          className="ml-1 w-[108px] bg-background font-medium tabular-nums"
          options={fontSizeOptions}
        />

        <Divider />

        {/* Character Formatting */}
        <ToolbarButton
          title="加粗 (Ctrl+B)"
          active={editor?.isActive('bold')}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="斜体 (Ctrl+I)"
          active={editor?.isActive('italic')}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="下划线 (Ctrl+U)"
          active={editor?.isActive('underline')}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <Underline size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="删除线"
          active={editor?.isActive('strike')}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={14} />
        </ToolbarButton>

        {/* Text Color Picker */}
        <div ref={colorMenuRef} className="relative">
          <ToolbarButton
            title="文字颜色"
            active={showColorMenu || Boolean(currentColor)}
            onClick={() => setShowColorMenu((v) => !v)}
          >
            <Palette size={14} />
            <span
              className="w-2.5 h-2.5 rounded-xs border border-border shrink-0"
              style={{
                backgroundColor: currentColor || 'currentColor',
              }}
            />
          </ToolbarButton>

          {showColorMenu && (
            <div className="absolute top-9 left-0 z-50 w-44 rounded-lg border border-border bg-popover p-2 shadow-[var(--shadow-popover)]">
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
          <RemoveFormatting size={14} />
        </ToolbarButton>

        <Divider />

        {/* First-line indent */}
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
          className="ml-1 w-[88px] bg-background font-medium"
          options={[
            { value: '0', label: '无缩进' },
            { value: '2em', label: '首行 2 字' },
          ]}
        />

        {/* Line height */}
        <FormSelect
          aria-label="行距"
          title="行距"
          size="xs"
          defaultValue="1.8"
          onValueChange={(val) => {
            if (!editor) return;
            editor
              .chain()
              .focus()
              .setLineHeight(val as '1.5' | '1.8' | '2.0')
              .run();
          }}
          className="ml-1 w-[84px] bg-background font-medium tabular-nums"
          options={[
            { value: '1.5', label: '行距 1.5' },
            { value: '1.8', label: '行距 1.8' },
            { value: '2.0', label: '行距 2.0' },
          ]}
        />

        <Divider />

        {/* Alignment */}
        <ToolbarButton
          title="左对齐"
          active={editor?.isActive({ textAlign: 'left' })}
          onClick={() => editor?.chain().focus().setTextAlign('left').run()}
        >
          <AlignLeft size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="居中对齐"
          active={editor?.isActive({ textAlign: 'center' })}
          onClick={() => editor?.chain().focus().setTextAlign('center').run()}
        >
          <AlignCenter size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="右对齐"
          active={editor?.isActive({ textAlign: 'right' })}
          onClick={() => editor?.chain().focus().setTextAlign('right').run()}
        >
          <AlignRight size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="两端对齐"
          active={editor?.isActive({ textAlign: 'justify' })}
          onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
        >
          <AlignJustify size={14} />
        </ToolbarButton>

        <Divider />

        {/* Lists & Block Elements */}
        <ToolbarButton
          title="无序列表"
          active={editor?.isActive('bulletList')}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="有序列表"
          active={editor?.isActive('orderedList')}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="引用块"
          active={editor?.isActive('blockquote')}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="插入分割线"
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
        >
          <Minus size={14} />
        </ToolbarButton>

        {onConvertScript && (
          <>
            <Divider />
            <ToolbarButton
              title="转为繁体中文（有选区转选区，否则转全文）"
              onClick={() => onConvertScript('traditional')}
            >
              <span className="text-[12px] font-semibold px-0.5">繁</span>
            </ToolbarButton>
            <ToolbarButton
              title="转为简体中文（有选区转选区，否则转全文）"
              onClick={() => onConvertScript('simplified')}
            >
              <span className="text-[12px] font-semibold px-0.5">简</span>
            </ToolbarButton>
          </>
        )}

        {onChangeWritingMode && (
          <>
            <Divider />
            <ToolbarButton
              title="横排编辑（同步至 PDF 预览）"
              active={writingMode === 'horizontal'}
              onClick={() => onChangeWritingMode('horizontal')}
            >
              <span className="text-[12px] font-medium px-0.5">横排</span>
            </ToolbarButton>
            <ToolbarButton
              title="古籍竖排编辑（同步至 PDF 预览）"
              active={writingMode === 'vertical'}
              onClick={() => onChangeWritingMode('vertical')}
            >
              <span className="text-[12px] font-medium px-0.5">竖排</span>
            </ToolbarButton>
          </>
        )}

        {onOpenImageLibrary && (
          <ToolbarButton
            title="打开谱文图片库（支持分组管理与拖拽上传）"
            onClick={onOpenImageLibrary}
          >
            <ImagePlus size={14} />
          </ToolbarButton>
        )}

        {/* Table Grid Picker */}
        <div ref={tablePickerRef} className="relative">
          <ToolbarButton
            title="插入表格"
            active={showTablePicker || isInTable}
            onClick={() => setShowTablePicker((v) => !v)}
          >
            <TableIcon size={14} />
          </ToolbarButton>

          {showTablePicker && (
            <div className="absolute top-9 left-0 z-50 rounded-lg border border-border bg-popover p-2.5 shadow-[var(--shadow-popover)] w-44">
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
                    const active = r <= hoverGrid.rows && c <= hoverGrid.cols;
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
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Contextual Table Row/Col Controls when inside a table */}
        {isInTable && (
          <>
            <Divider />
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
            <ToolbarButton
              title="删除整个表格"
              onClick={() => editor?.chain().focus().deleteTable().run()}
            >
              <Trash2 size={13} className="text-destructive" />
            </ToolbarButton>
          </>
        )}

        {(onPreviewTypeset || onPrint) && (
          <>
            <div className="flex-1" />
            <div className="flex items-center gap-1.5 shrink-0">
              {onPreviewTypeset && (
                <button
                  type="button"
                  title="套用谱书版式在线预览"
                  aria-label="预览"
                  data-testid="article-slice-preview-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onPreviewTypeset}
                  className="h-7 px-2.5 rounded-md border border-border bg-background text-foreground hover:bg-muted text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookOpen size={13} />
                  <span>预览</span>
                </button>
              )}
              {onPrint && (
                <button
                  type="button"
                  title="套用当前谱书版式导出 PDF"
                  aria-label="下载 PDF"
                  data-testid="article-slice-pdf-btn"
                  disabled={pdfExporting}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onPrint}
                  className="h-7 px-2.5 rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 text-[12px] font-medium flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  {pdfExporting ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  <span>{pdfExporting ? '导出中…' : '下载 PDF'}</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

    </div>
  );
};
