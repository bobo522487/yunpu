import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FormSelect } from '@/components/ui/form-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
  stepFontSize,
  TEXT_COLORS,
} from '../domain/articleFormatting';
import {
  applyTextFormat,
  captureTextFormat,
  type CapturedTextFormat,
} from '../domain/formatPainter';
import { normalizeLinkHref } from '../extensions/ArticleLink';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronUp,
  Code2,
  Columns3,
  ExternalLink,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  MoreHorizontal,
  PaintRoller,
  Palette,
  PanelRight,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Rows3,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Unlink,
} from 'lucide-react';

interface WordToolbarProps {
  editor: Editor | null;
  isPreview: boolean;
  defaultLineHeight?: number | string;
  writingMode?: 'horizontal' | 'vertical';
  writingModeOverride?: 'horizontal' | 'vertical' | null;
  allowVerticalWritingMode?: boolean;
  onChangeWritingModeOverride?: (next: 'horizontal' | 'vertical' | null) => void;
  onConvertScript?: (target: 'traditional' | 'simplified') => void;
  onOpenImageLibrary?: () => void;
  showOutlineToggle?: boolean;
  outlineOpen?: boolean;
  onToggleOutline?: () => void;
  onCollapseToolbar?: () => void;
  toolbarTrailingSlot?: React.ReactNode;
  onPreviewTypeset?: () => void;
  onPrint?: () => void;
  pdfExporting?: boolean;
}

interface ToolbarButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  title: string;
}

const ToolbarButton = React.forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  ({ active, disabled, title, onClick, className = '', children, ...rest }, ref) => (
    <button
      ref={ref}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`h-7 min-w-7 px-1 rounded-md flex items-center justify-center gap-1 text-[12.5px] transition-colors shrink-0 whitespace-nowrap ${
        disabled
          ? 'opacity-35 cursor-not-allowed text-muted-foreground'
          : active
            ? 'bg-black/[0.06] dark:bg-white/10 text-foreground font-semibold cursor-pointer'
            : 'text-foreground/75 hover:text-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  ),
);
ToolbarButton.displayName = 'ToolbarButton';

const MiniDivider: React.FC = () => (
  <div className="h-4 w-px bg-border/80 mx-1 shrink-0" aria-hidden="true" />
);

type FormatPainterMode = 'off' | 'once' | 'locked';

const BLOCK_STYLE_ITEMS: ReadonlyArray<{
  value: ArticleBlockStyle;
  label: string;
}> = [
  { value: 'p', label: '正文' },
  { value: 'h1', label: '标题 1' },
  { value: 'h2', label: '标题 2' },
  { value: 'h3', label: '标题 3' },
];

export const WordToolbar: React.FC<WordToolbarProps> = ({
  editor,
  isPreview,
  defaultLineHeight,
  writingMode,
  writingModeOverride = null,
  allowVerticalWritingMode = true,
  onChangeWritingModeOverride,
  onConvertScript,
  onOpenImageLibrary,
  showOutlineToggle = false,
  outlineOpen = false,
  onToggleOutline,
  onCollapseToolbar,
  toolbarTrailingSlot,
}) => {
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [hoverGrid, setHoverGrid] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3,
  });

  // Format painter state: single-click one-shot / double-click locked / Esc cancels
  const [painterMode, setPainterMode] = useState<FormatPainterMode>('off');
  const capturedFormatRef = useRef<CapturedTextFormat | null>(null);
  const painterClickTimerRef = useRef<number | null>(null);

  const exitFormatPainter = useCallback(() => {
    setPainterMode('off');
    capturedFormatRef.current = null;
  }, []);

  // Apply format after mouseup inside editor while painter is active.
  // Defer by a macrotask so ProseMirror finishes syncing the native DOM selection
  // into editor.state.selection before applyTextFormat reads it.
  useEffect(() => {
    if (!editor || editor.isDestroyed || painterMode === 'off') return;
    const dom = editor.view.dom;
    dom.classList.add('puwen-format-painter-active');

    let pointerDownInEditor = false;
    let applyTimer: number | null = null;

    const handleMouseDown = () => {
      pointerDownInEditor = true;
    };

    const handleMouseUp = (event: MouseEvent) => {
      const target = event.target;
      const endedInEditor = target instanceof Node && dom.contains(target);
      if (!pointerDownInEditor && !endedInEditor) return;
      pointerDownInEditor = false;

      if (applyTimer !== null) {
        window.clearTimeout(applyTimer);
      }
      applyTimer = window.setTimeout(() => {
        applyTimer = null;
        const fmt = capturedFormatRef.current;
        if (!fmt || !editor || editor.isDestroyed) return;

        // Fallback: if ProseMirror hasn't synced a non-collapsed DOM selection yet,
        // map the DOM range into ProseMirror positions directly.
        if (editor.state.selection.empty) {
          const domSel = window.getSelection();
          if (
            domSel &&
            !domSel.isCollapsed &&
            domSel.anchorNode &&
            domSel.focusNode &&
            dom.contains(domSel.anchorNode) &&
            dom.contains(domSel.focusNode)
          ) {
            try {
              const p1 = editor.view.posAtDOM(domSel.anchorNode, domSel.anchorOffset);
              const p2 = editor.view.posAtDOM(domSel.focusNode, domSel.focusOffset);
              const from = Math.min(p1, p2);
              const to = Math.max(p1, p2);
              if (to > from) {
                editor.commands.setTextSelection({ from, to });
              }
            } catch {
              // Ignore DOM-to-pos mapping errors on transient nodes
            }
          }
        }

        const applied = applyTextFormat(editor, fmt);
        if (applied && painterMode === 'once') {
          exitFormatPainter();
        }
      }, 0);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitFormatPainter();
      }
    };

    dom.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (applyTimer !== null) {
        window.clearTimeout(applyTimer);
      }
      dom.classList.remove('puwen-format-painter-active');
      dom.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [editor, painterMode, exitFormatPainter]);

  useEffect(() => {
    return () => {
      if (painterClickTimerRef.current !== null) {
        window.clearTimeout(painterClickTimerRef.current);
      }
    };
  }, []);

  const openLinkPopover = useCallback(() => {
    if (!editor) return;
    const attrs = editor.getAttributes('link');
    const existingHref = typeof attrs?.href === 'string' ? attrs.href : '';
    const { from, to } = editor.state.selection;
    const selectedText = from < to ? editor.state.doc.textBetween(from, to, ' ') : '';
    setLinkHref(existingHref);
    setLinkText(selectedText);
    setLinkError('');
    setLinkOpen(true);
  }, [editor]);

  // Ctrl/Cmd+K shortcut opens inline Link popover
  useEffect(() => {
    if (!editor || isPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (editor.isFocused || document.activeElement === editor.view.dom) {
          e.preventDefault();
          openLinkPopover();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editor, isPreview, openLinkPopover]);

  if (isPreview) {
    return null;
  }

  const handlePainterClick = () => {
    if (!editor) return;
    if (painterMode !== 'off') {
      exitFormatPainter();
      return;
    }
    const captured = captureTextFormat(editor);
    if (!captured) return;
    capturedFormatRef.current = captured;
    setPainterMode('once');
  };

  const handlePainterDoubleClick = () => {
    if (!editor) return;
    const captured = captureTextFormat(editor);
    if (!captured) return;
    capturedFormatRef.current = captured;
    setPainterMode('locked');
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const safeHref = normalizeLinkHref(linkHref);
    if (!safeHref) {
      setLinkError('请输入有效链接');
      return;
    }
    const trimmedText = linkText.trim();
    const { empty } = editor.state.selection;

    if (empty) {
      const label = trimmedText || safeHref;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: label,
          marks: [{ type: 'link', attrs: { href: safeHref } }],
        })
        .run();
    } else if (trimmedText) {
      const { from, to } = editor.state.selection;
      const currentSelected = editor.state.doc.textBetween(from, to, ' ');
      if (trimmedText !== currentSelected) {
        editor
          .chain()
          .focus()
          .insertContentAt(
            { from, to },
            {
              type: 'text',
              text: trimmedText,
              marks: [{ type: 'link', attrs: { href: safeHref } }],
            },
          )
          .run();
      } else {
        editor.chain().focus().setLink({ href: safeHref }).run();
      }
    } else {
      editor.chain().focus().setLink({ href: safeHref }).run();
    }
    setLinkOpen(false);
    setLinkError('');
  };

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
  const isInLink = Boolean(editor?.isActive('link'));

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

  const handleStepFontSize = (direction: 1 | -1) => {
    if (!editor) return;
    const nextSize = stepFontSize(currentFontSize, direction);
    handleFontSizeChange(nextSize);
  };

  return (
    <div
      data-no-print="true"
      data-testid="word-editor-toolbar"
      className="border-b border-border/80 bg-white dark:bg-card shrink-0 z-20 select-none"
    >
      {/* Single-row minimalist toolbar (Google Docs style, ADR-0220) */}
      <div
        data-testid="word-toolbar-main-row"
        className="flex h-10 items-center justify-center gap-1 px-2"
      >
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-x-auto no-scrollbar">
          <div
            data-testid="word-toolbar-center-cluster"
            className="flex w-max items-center gap-0.5 shrink-0"
          >
            {/* Group 1: Undo / Redo / Format Painter */}
            <ToolbarButton
              title="撤销 (Ctrl+Z)"
              disabled={!editor?.can().undo()}
              onClick={() => editor?.chain().focus().undo().run()}
            >
              <Undo2 size={15} />
            </ToolbarButton>
            <ToolbarButton
              title="重做 (Ctrl+Y)"
              disabled={!editor?.can().redo()}
              onClick={() => editor?.chain().focus().redo().run()}
            >
              <Redo2 size={15} />
            </ToolbarButton>
            <ToolbarButton
              title={
                painterMode === 'locked'
                  ? '格式刷已锁定（Esc 或点击退出）'
                  : painterMode === 'once'
                    ? '格式刷已吸取（拖选文本应用）'
                    : '格式刷（双击锁定）'
              }
              active={painterMode !== 'off'}
              data-testid="word-toolbar-format-painter-btn"
              data-painter-mode={painterMode}
              onClick={handlePainterClick}
              onDoubleClick={handlePainterDoubleClick}
            >
              <PaintRoller size={15} />
            </ToolbarButton>

            <MiniDivider />

            {/* Group 2: Font family + Font size stepper */}
            <FormSelect
              aria-label="字体"
              title="字体"
              size="xs"
              value={currentFontFamily}
              onValueChange={handleFontFamilyChange}
              className="w-[88px] h-7 px-1.5 gap-0.5 bg-background/80 border-transparent hover:border-border font-medium text-[12px]"
              options={fontFamilyOptions}
            />
            <ToolbarButton
              title="缩小字号"
              data-testid="word-toolbar-font-size-dec"
              onClick={() => handleStepFontSize(-1)}
            >
              <Minus size={13.5} />
            </ToolbarButton>
            <FormSelect
              aria-label="字号"
              title="字号"
              size="xs"
              value={currentFontSize}
              onValueChange={handleFontSizeChange}
              className="w-[58px] h-7 px-1.5 gap-0.5 bg-background/80 border-transparent hover:border-border font-medium text-[12px] tabular-nums"
              options={fontSizeOptions}
            />
            <ToolbarButton
              title="增大字号"
              data-testid="word-toolbar-font-size-inc"
              onClick={() => handleStepFontSize(1)}
            >
              <Plus size={13.5} />
            </ToolbarButton>

            <MiniDivider />

            {/* Group 3: Block Style Gallery (¶ / H1 / H2 / H3) */}
            <div
              role="radiogroup"
              aria-label="段落样式"
              data-testid="word-style-gallery"
              className="flex items-center gap-0.5 shrink-0"
            >
              {BLOCK_STYLE_ITEMS.map((item) => {
                const isActive = currentHeadingValue === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    aria-label={item.label}
                    title={item.label}
                    data-testid={`word-style-card-${item.value}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleHeadingChange(item.value)}
                    className={`h-7 min-w-7 px-1.5 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      isActive
                        ? 'bg-black/[0.06] dark:bg-white/10 text-foreground font-semibold'
                        : 'text-foreground/75 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-foreground'
                    }`}
                  >
                    {item.value === 'p' ? (
                      <Pilcrow size={14.5} />
                    ) : (
                      <span className="text-[12.5px] font-semibold tracking-tight leading-none">
                        H<sub className="text-[9.5px] font-semibold">{item.value.slice(1)}</sub>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <MiniDivider />

            {/* Group 4: Inline Emphasis (B / I / S) */}
            <ToolbarButton
              title="加粗 (Ctrl+B)"
              active={editor?.isActive('bold')}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <Bold size={15} />
            </ToolbarButton>
            <ToolbarButton
              title="斜体 (Ctrl+I)"
              active={editor?.isActive('italic')}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <Italic size={15} />
            </ToolbarButton>
            <ToolbarButton
              title="删除线"
              active={editor?.isActive('strike')}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
            >
              <Strikethrough size={15} />
            </ToolbarButton>
            <ToolbarButton
              title="清除格式"
              data-testid="word-toolbar-clear-format-btn"
              onClick={() => {
                if (editor) clearEditorFormatting(editor);
              }}
            >
              <RemoveFormatting size={15} />
            </ToolbarButton>

            <MiniDivider />

            {/* Group 5: Lists (Unordered / Ordered / Task List) */}
            <ToolbarButton
              title="无序列表"
              active={editor?.isActive('bulletList')}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List size={15.5} />
            </ToolbarButton>
            <ToolbarButton
              title="有序列表"
              active={editor?.isActive('orderedList')}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered size={15.5} />
            </ToolbarButton>
            <ToolbarButton
              title="任务清单"
              active={editor?.isActive('taskList')}
              data-testid="word-toolbar-task-list-btn"
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
            >
              <ListTodo size={15.5} />
            </ToolbarButton>

            <MiniDivider />

            {/* Group 6: Quote / Link / Image / More (...) */}
            <ToolbarButton
              title="引用块"
              active={editor?.isActive('blockquote')}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <Quote size={15} />
            </ToolbarButton>
            <ToolbarButton
              title="代码块"
              active={editor?.isActive('codeBlock')}
              data-testid="word-toolbar-code-block-btn"
              onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
            >
              <Code2 size={15} />
            </ToolbarButton>

            {/* Inline Link Popover */}
            <Popover
              open={linkOpen}
              onOpenChange={(next) => {
                if (next) openLinkPopover();
                else setLinkOpen(false);
              }}
            >
              <PopoverTrigger asChild>
                <ToolbarButton
                  title="插入链接 (Ctrl+K)"
                  active={linkOpen || isInLink}
                  data-testid="word-toolbar-link-btn"
                >
                  <Link2 size={15.5} />
                </ToolbarButton>
              </PopoverTrigger>
              <PopoverContent
                align="center"
                sideOffset={6}
                data-testid="word-toolbar-link-popover"
                className="w-72 rounded-lg border-border p-3 shadow-[var(--shadow-popover)]"
              >
                <form onSubmit={handleApplyLink} className="space-y-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="article-link-href"
                      className="block text-[12px] font-medium text-foreground"
                    >
                      链接地址
                    </label>
                    <input
                      id="article-link-href"
                      type="text"
                      value={linkHref}
                      onChange={(e) => {
                        setLinkHref(e.target.value);
                        if (linkError) setLinkError('');
                      }}
                      className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="article-link-text"
                      className="block text-[12px] font-medium text-foreground"
                    >
                      显示文本
                    </label>
                    <input
                      id="article-link-text"
                      type="text"
                      value={linkText}
                      onChange={(e) => setLinkText(e.target.value)}
                      className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                  {linkError && (
                    <div className="text-[11.5px] text-destructive">{linkError}</div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1">
                      {isInLink && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const safe = normalizeLinkHref(linkHref);
                              if (safe) window.open(safe, '_blank', 'noopener,noreferrer');
                            }}
                            title="打开链接"
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
                          >
                            <ExternalLink size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              editor?.chain().focus().unsetLink().run();
                              setLinkOpen(false);
                            }}
                            title="移除链接"
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border text-destructive hover:bg-destructive/10"
                          >
                            <Unlink size={13} />
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="h-7 cursor-pointer rounded-md bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:opacity-90"
                    >
                      应用
                    </button>
                  </div>
                </form>
              </PopoverContent>
            </Popover>

            {onOpenImageLibrary && (
              <ToolbarButton
                title="插入图片"
                data-testid="word-toolbar-image-btn"
                onClick={onOpenImageLibrary}
              >
                <ImageIcon size={15} />
              </ToolbarButton>
            )}

            {/* More (...) Overflow Popover */}
            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <ToolbarButton
                  title="更多格式"
                  active={moreOpen}
                  data-testid="word-toolbar-more-btn"
                >
                  <MoreHorizontal size={16} />
                </ToolbarButton>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={6}
                onOpenAutoFocus={(e) => e.preventDefault()}
                onInteractOutside={(e) => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest?.('[data-slot="select-content"]')) {
                    e.preventDefault();
                  }
                }}
                data-testid="word-toolbar-more-popover"
                className="w-72 rounded-lg border-border p-3 shadow-[var(--shadow-popover)] space-y-3"
              >
                {/* Text marks & cleanup */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    字符与对齐
                  </div>
                  <div className="flex items-center gap-0.5 flex-wrap">
                    <ToolbarButton
                      title="下划线 (Ctrl+U)"
                      active={editor?.isActive('underline')}
                      onClick={() => editor?.chain().focus().toggleUnderline().run()}
                    >
                      <Underline size={14} />
                    </ToolbarButton>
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
                    <ToolbarButton
                      title="插入分割线"
                      onClick={() => {
                        editor?.chain().focus().setHorizontalRule().run();
                        setMoreOpen(false);
                      }}
                    >
                      <Minus size={14} />
                    </ToolbarButton>
                  </div>
                </div>

                {/* Text Color */}
                <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                    <Palette size={12} />
                    <span>文字颜色</span>
                  </div>
                  <div className="grid grid-cols-8 gap-1.5">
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
                            if (!c.value) editor.chain().focus().unsetColor().run();
                            else editor.chain().focus().setColor(c.value).run();
                          }}
                          className={`h-6 rounded border flex items-center justify-center transition-colors cursor-pointer ${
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

                {/* Indent & Line Height */}
                <div className="grid grid-cols-2 gap-1.5 border-t border-border/70 pt-2.5">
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
                    title={
                      selectionLineHeight.kind === 'mixed'
                        ? '行距（选区含多种行距）'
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
                    className="h-7 bg-background text-[12px] tabular-nums"
                    options={lineHeightOptions}
                  />
                </div>

                {/* Insert Table 6x6 Grid */}
                <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <TableIcon size={12} />
                      <span>插入表格</span>
                    </span>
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
                              setMoreOpen(false);
                            }}
                            aria-label={`插入 ${r} 行 ${c} 列表格`}
                            className={`h-5 rounded-[3px] border transition-colors cursor-pointer ${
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

                {/* Writing Mode Override */}
                {onChangeWritingModeOverride && (
                  <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                    <div className="text-[11px] font-semibold text-muted-foreground">
                      谱文排向
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-[var(--surface-subtle)] p-0.5">
                      {(
                        [
                          { value: 'horizontal', label: '横排' },
                          { value: 'vertical', label: '竖排' },
                        ] as const
                      ).map((opt) => {
                        const effectiveMode: 'horizontal' | 'vertical' =
                          allowVerticalWritingMode
                            ? (writingMode ??
                              (writingModeOverride === 'vertical'
                                ? 'vertical'
                                : 'horizontal'))
                            : 'horizontal';
                        const active = effectiveMode === opt.value;
                        const disabled =
                          opt.value === 'vertical' && !allowVerticalWritingMode;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={disabled}
                            data-testid={`article-writing-mode-${opt.value}`}
                            title={
                              disabled
                                ? '仅在页面设置为「分页」时可切换竖排'
                                : undefined
                            }
                            onClick={() => {
                              if (disabled) return;
                              onChangeWritingModeOverride(opt.value);
                            }}
                            className={`h-7 rounded text-[11.5px] font-medium transition-colors ${
                              disabled
                                ? 'cursor-not-allowed text-muted-foreground/45'
                                : active
                                  ? 'cursor-pointer bg-card text-primary shadow-xs'
                                  : 'cursor-pointer text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    {!allowVerticalWritingMode && (
                      <p className="text-[11px] leading-snug text-muted-foreground">
                        仅页面设置为「分页」时支持竖排
                      </p>
                    )}
                  </div>
                )}

                {/* Simplified / Traditional Script Conversion */}
                {onConvertScript && (
                  <div className="flex items-center gap-1.5 border-t border-border/70 pt-2.5">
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
                  </div>
                )}
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {(showOutlineToggle || toolbarTrailingSlot || onCollapseToolbar) && (
          <div className="flex items-center gap-1 pl-1.5 border-l border-border/80 shrink-0">
            {toolbarTrailingSlot}
            {showOutlineToggle && (
              <ToolbarButton
                title={outlineOpen ? '隐藏大纲' : '显示大纲'}
                active={outlineOpen}
                data-testid="word-toolbar-outline-btn"
                onClick={onToggleOutline}
              >
                <PanelRight size={15} />
              </ToolbarButton>
            )}
            {onCollapseToolbar && (
              <ToolbarButton
                title="收起工具栏"
                data-testid="word-toolbar-collapse-btn"
                onClick={onCollapseToolbar}
              >
                <ChevronUp size={15} />
              </ToolbarButton>
            )}
          </div>
        )}
      </div>

      {/* Contextual Table Sub-bar (shown only when cursor is inside a table) */}
      {isInTable && (
        <div
          data-testid="word-table-subbar"
          className="border-t border-border/70 bg-white dark:bg-card px-3 py-1 flex items-center justify-center gap-1 overflow-x-auto no-scrollbar"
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
