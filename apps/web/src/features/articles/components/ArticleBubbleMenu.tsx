import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BubbleMenu, type Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Clipboard,
  Copy,
  Italic,
  RemoveFormatting,
  Scissors,
  Underline,
} from 'lucide-react';
import {
  copySelectionFromEditor,
  cutSelectionFromEditor,
  pasteIntoEditor,
} from '../domain/articleClipboard';
import {
  clearEditorFormatting,
  FONT_FAMILIES,
  FONT_SIZES,
  getFontFamilyShortLabel,
  getFontSizeShortLabel,
  DEFAULT_ARTICLE_LINE_HEIGHT,
  LINE_HEIGHT_OPTIONS,
  normalizeLineHeightValue,
  resolveActiveBlockTypography,
  resolveSelectionLineHeight,
  shouldShowSelectionBubbleMenu,
  stepFontSize,
  TEXT_COLORS,
} from '../domain/articleFormatting';

export interface ArticleBubbleMenuProps {
  editor: Editor | null;
  isPreview: boolean;
  defaultLineHeight?: number | string;
}

type BubbleMenuDropdown =
  | 'paste'
  | 'font'
  | 'size'
  | 'color'
  | 'lineHeight'
  | 'align'
  | null;

const ALIGN_OPTIONS = [
  { value: 'left', label: '左对齐', Icon: AlignLeft },
  { value: 'center', label: '居中对齐', Icon: AlignCenter },
  { value: 'right', label: '右对齐', Icon: AlignRight },
  { value: 'justify', label: '两端对齐', Icon: AlignJustify },
] as const;

const LineHeightIcon: React.FC = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.5 3v10" />
    <path d="M2 4.5 3.5 3 5 4.5" />
    <path d="M2 11.5 3.5 13 5 11.5" />
    <path d="M7.5 4h6.5" />
    <path d="M7.5 8h6.5" />
    <path d="M7.5 12h6.5" />
  </svg>
);

const MiniBtn: React.FC<{
  active?: boolean;
  title: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ active, title, onClick, className = '', children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`h-7 min-w-7 px-1.5 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
      active
        ? 'bg-primary/12 text-primary'
        : 'text-foreground/80 hover:bg-muted hover:text-foreground'
    } ${className}`}
  >
    {children}
  </button>
);

export const ArticleBubbleMenu: React.FC<ArticleBubbleMenuProps> = ({
  editor,
  isPreview,
  defaultLineHeight,
}) => {
  const [openMenu, setOpenMenu] = useState<BubbleMenuDropdown>(null);
  // Tippy moves BubbleMenu's wrapper element directly under document.body (outside React's root container),
  // so render menu content via createPortal into an inner host to keep React 19 event delegation intact.
  const [portalHost, setPortalHost] = useState<HTMLDivElement | null>(null);
  const isPreviewRef = useRef(isPreview);
  useEffect(() => {
    isPreviewRef.current = isPreview;
  }, [isPreview]);

  if (!editor) return null;

  const {
    defaultFontFamily,
    defaultFontSize,
    fontFamily: currentFontFamily,
    fontSize: currentFontSize,
  } = resolveActiveBlockTypography(editor);
  const currentColor =
    (editor.getAttributes('textStyle')?.color as string) || '';
  const resolvedDefaultLineHeight =
    normalizeLineHeightValue(defaultLineHeight) ?? DEFAULT_ARTICLE_LINE_HEIGHT;
  const selectionLineHeight = resolveSelectionLineHeight(editor);
  const currentLineHeight =
    selectionLineHeight.kind === 'mixed'
      ? null
      : selectionLineHeight.kind === 'default'
        ? 'default'
        : selectionLineHeight.value;
  const bubbleLineHeightOptions = [
    ...LINE_HEIGHT_OPTIONS.map((opt) =>
      opt.value === 'default'
        ? { value: opt.value, label: `跟随通用 (${resolvedDefaultLineHeight})` }
        : opt,
    ),
    ...(selectionLineHeight.kind === 'explicit' &&
    !LINE_HEIGHT_OPTIONS.some((opt) => opt.value === selectionLineHeight.value)
      ? [
          {
            value: selectionLineHeight.value,
            label: `${selectionLineHeight.value} 倍`,
          },
        ]
      : []),
  ];
  const currentAlign =
    ALIGN_OPTIONS.find((opt) => editor.isActive({ textAlign: opt.value })) ??
    ALIGN_OPTIONS[0];
  const CurrentAlignIcon = currentAlign.Icon;

  const toggleMenu = (menu: Exclude<BubbleMenuDropdown, null>) => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
  };

  const handleCopy = async () => {
    await copySelectionFromEditor(editor);
    setOpenMenu(null);
  };

  const handleCut = async () => {
    await cutSelectionFromEditor(editor);
    setOpenMenu(null);
  };

  const handlePaste = async (plainOnly: boolean) => {
    setOpenMenu(null);
    await pasteIntoEditor(editor, plainOnly);
  };

  const applyFontSize = (size: string) => {
    if (size === defaultFontSize) {
      editor.chain().focus().unsetFontSize().run();
    } else {
      editor.chain().focus().setFontSize(size).run();
    }
  };

  const menuContent = (
    <div
      data-no-print="true"
      onMouseDown={(e) => e.preventDefault()}
      className="rounded-xl border border-border bg-card text-foreground shadow-xl px-2 py-1.5 space-y-1 select-none"
    >
        {/* Row 1: Copy | Paste▾ | [Font▾ | Size▾] | A+ | A- */}
        <div className="flex items-center gap-1">
          <MiniBtn title="复制 (Ctrl+C)" onClick={() => void handleCopy()}>
            <Copy size={14} />
          </MiniBtn>

          {/* Paste dropdown */}
          <div className="relative">
            <button
              type="button"
              title="粘贴"
              aria-label="粘贴"
              aria-expanded={openMenu === 'paste'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleMenu('paste')}
              className={`h-7 px-1.5 rounded flex items-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'paste'
                  ? 'bg-muted text-foreground'
                  : 'text-foreground/80 hover:bg-muted hover:text-foreground'
              }`}
            >
              <Clipboard size={14} />
              <ChevronDown size={11} className="opacity-70" />
            </button>
            {openMenu === 'paste' && (
              <div className="absolute top-full left-0 mt-1 w-32 rounded-lg border border-border bg-card shadow-lg py-1 z-50">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handlePaste(false)}
                  className="w-full px-3 py-1.5 text-left text-[12px] text-foreground hover:bg-muted cursor-pointer"
                >
                  粘贴
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handlePaste(true)}
                  className="w-full px-3 py-1.5 text-left text-[12px] text-foreground hover:bg-muted cursor-pointer"
                >
                  粘贴为纯文本
                </button>
              </div>
            )}
          </div>

          {/* Joined Font Family + Font Size Segmented Pill */}
          <div className="flex items-center h-7 rounded-md border border-border bg-background">
            {/* Font Family custom dropdown */}
            <div className="relative h-full">
              <button
                type="button"
                title="字体"
                aria-label="字体"
                aria-expanded={openMenu === 'font'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleMenu('font')}
                className="h-full w-[94px] px-2 flex items-center justify-between gap-1 text-[12px] text-foreground hover:bg-muted/70 rounded-l-md transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {getFontFamilyShortLabel(currentFontFamily)}
                </span>
                <ChevronDown size={11} className="opacity-65 shrink-0" />
              </button>
              {openMenu === 'font' && (
                <div className="absolute top-full left-0 mt-1 w-44 max-h-64 overflow-y-auto rounded-lg border border-border bg-card shadow-lg py-1 z-50">
                  {FONT_FAMILIES.map((f) => {
                    const active = currentFontFamily === f.value;
                    return (
                      <button
                        key={f.shortLabel}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (f.value === defaultFontFamily) {
                            editor.chain().focus().unsetFontFamily().run();
                          } else {
                            editor.chain().focus().setFontFamily(f.value).run();
                          }
                          setOpenMenu(null);
                        }}
                        style={{ fontFamily: f.value }}
                        className={`w-full px-2.5 py-1.5 text-left text-[12.5px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'text-foreground hover:bg-muted'
                        }`}
                      >
                        <span className="truncate">{f.label}</span>
                        {active && <Check size={12} className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span className="w-px h-4 bg-border shrink-0" aria-hidden="true" />

            {/* Font Size custom dropdown */}
            <div className="relative h-full">
              <button
                type="button"
                title="字号"
                aria-label="字号"
                aria-expanded={openMenu === 'size'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggleMenu('size')}
                className="h-full w-[66px] px-2 flex items-center justify-between gap-1 text-[12px] text-foreground hover:bg-muted/70 rounded-r-md transition-colors cursor-pointer"
              >
                <span className="truncate">
                  {getFontSizeShortLabel(currentFontSize)}
                </span>
                <ChevronDown size={11} className="opacity-65 shrink-0" />
              </button>
              {openMenu === 'size' && (
                <div className="absolute top-full right-0 mt-1 w-32 max-h-56 overflow-y-auto rounded-lg border border-border bg-card shadow-lg py-1 z-50">
                  {FONT_SIZES.map((s) => {
                    const active = currentFontSize === s.value;
                    return (
                      <button
                        key={s.value}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          applyFontSize(s.value);
                          setOpenMenu(null);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'text-foreground hover:bg-muted'
                        }`}
                      >
                        <span>{s.shortLabel}</span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {s.value}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* A+ / A- Font Size Steppers */}
          <MiniBtn
            title="增大字号"
            onClick={() => applyFontSize(stepFontSize(currentFontSize, 1))}
          >
            <span className="text-[13px] font-semibold leading-none tracking-tight">
              A<sup className="text-[9px] text-primary ml-0.5">+</sup>
            </span>
          </MiniBtn>
          <MiniBtn
            title="减小字号"
            onClick={() => applyFontSize(stepFontSize(currentFontSize, -1))}
          >
            <span className="text-[13px] font-semibold leading-none tracking-tight">
              A<sup className="text-[9px] text-primary ml-0.5">−</sup>
            </span>
          </MiniBtn>
        </div>

        {/* Row 2: Cut | Clear Format | Divider | B | I | U | Color▾ | LineHeight▾ | Align▾ */}
        <div className="flex items-center gap-1 pt-0.5">
          <MiniBtn title="剪切 (Ctrl+X)" onClick={() => void handleCut()}>
            <Scissors size={14} />
          </MiniBtn>
          <MiniBtn
            title="清除格式"
            onClick={() => {
              clearEditorFormatting(editor);
              setOpenMenu(null);
            }}
          >
            <RemoveFormatting size={14} />
          </MiniBtn>

          <span className="h-4 w-px bg-border mx-0.5" aria-hidden="true" />

          <MiniBtn
            title="粗体 (Ctrl+B)"
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={14} />
          </MiniBtn>
          <MiniBtn
            title="斜体 (Ctrl+I)"
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={14} />
          </MiniBtn>
          <MiniBtn
            title="下划线 (Ctrl+U)"
            active={editor.isActive('underline')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={14} />
          </MiniBtn>

          {/* Text Color custom dropdown */}
          <div className="relative">
            <button
              type="button"
              title="文字颜色"
              aria-label="文字颜色"
              aria-expanded={openMenu === 'color'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleMenu('color')}
              className={`h-7 px-1.5 rounded flex items-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'color'
                  ? 'bg-muted text-foreground'
                  : 'text-foreground/80 hover:bg-muted hover:text-foreground'
              }`}
            >
              <span className="flex flex-col items-center leading-none">
                <span className="text-[13px] font-semibold leading-none">A</span>
                <span
                  className="w-3.5 h-[2.5px] rounded-full mt-0.5"
                  style={{ backgroundColor: currentColor || 'var(--primary)' }}
                />
              </span>
              <ChevronDown size={11} className="opacity-70" />
            </button>
            {openMenu === 'color' && (
              <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 p-2 rounded-lg border border-border bg-card shadow-lg grid grid-cols-4 gap-1.5 z-50 w-[116px]">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    title={c.label}
                    aria-label={c.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!c.value) {
                        editor.chain().focus().unsetColor().run();
                      } else {
                        editor.chain().focus().setColor(c.value).run();
                      }
                      setOpenMenu(null);
                    }}
                    className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                      currentColor === c.value
                        ? 'ring-2 ring-primary ring-offset-1 ring-offset-card border-primary'
                        : 'border-border'
                    }`}
                    style={{ backgroundColor: c.value || '#111827' }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Line Height custom dropdown */}
          <div className="relative">
            <button
              type="button"
              title="行距"
              aria-label="行距"
              aria-expanded={openMenu === 'lineHeight'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleMenu('lineHeight')}
              className={`h-7 px-1.5 rounded flex items-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'lineHeight'
                  ? 'bg-muted text-foreground'
                  : 'text-foreground/80 hover:bg-muted hover:text-foreground'
              }`}
            >
              <LineHeightIcon />
              <ChevronDown size={11} className="opacity-70" />
            </button>
            {openMenu === 'lineHeight' && (
              <div className="absolute top-full right-0 mt-1 w-36 rounded-lg border border-border bg-card shadow-lg py-1 z-50">
                {bubbleLineHeightOptions.map((opt) => {
                  const active = currentLineHeight === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        editor
                          .chain()
                          .focus()
                          .setLineHeight(opt.value === 'default' ? null : opt.value)
                          .run();
                        setOpenMenu(null);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'text-foreground hover:bg-muted'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check size={12} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Alignment custom dropdown */}
          <div className="relative">
            <button
              type="button"
              title={`对齐方式（${currentAlign.label}）`}
              aria-label="对齐方式"
              aria-expanded={openMenu === 'align'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleMenu('align')}
              className={`h-7 px-1.5 rounded flex items-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'align'
                  ? 'bg-muted text-foreground'
                  : 'text-foreground/80 hover:bg-muted hover:text-foreground'
              }`}
            >
              <CurrentAlignIcon size={14} />
              <ChevronDown size={11} className="opacity-70" />
            </button>
            {openMenu === 'align' && (
              <div className="absolute top-full right-0 mt-1 w-28 rounded-lg border border-border bg-card shadow-lg py-1 z-50">
                {ALIGN_OPTIONS.map(({ value, label, Icon }) => {
                  const active = currentAlign.value === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        editor.chain().focus().setTextAlign(value).run();
                        setOpenMenu(null);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left text-[12px] flex items-center gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'text-foreground hover:bg-muted'
                      }`}
                    >
                      <Icon size={13} className="shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
  );

  return (
    <BubbleMenu
      editor={editor}
      tippyOptions={{
        duration: 120,
        placement: 'top',
        maxWidth: 'none',
        interactive: true,
        appendTo: () => document.body,
        zIndex: 60,
        onHide: () => setOpenMenu(null),
      }}
      shouldShow={({ editor: ed, state }) => {
        const { from, to, empty } = state.selection;
        const selectedText = empty ? '' : state.doc.textBetween(from, to, ' ');
        return shouldShowSelectionBubbleMenu({
          isPreview: isPreviewRef.current || !ed.isEditable,
          isComposing: Boolean(ed.view?.composing),
          selectionEmpty: empty,
          isImageSelected:
            ed.isActive('imagePlus') || ed.isActive('figureImage'),
          selectedText,
        });
      }}
    >
      <div ref={setPortalHost} />
      {portalHost ? createPortal(menuContent, portalHost) : null}
    </BubbleMenu>
  );
};
