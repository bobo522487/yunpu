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
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Palette,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Sparkles,
  Strikethrough,
  Underline,
} from 'lucide-react';
import {
  applyBlockStyle,
  clearEditorFormatting,
  resolveActiveBlockTypography,
  shouldShowSelectionBubbleMenu,
  TEXT_COLORS,
} from '../domain/articleFormatting';

export interface ArticleBubbleMenuProps {
  editor: Editor | null;
  isPreview: boolean;
  defaultLineHeight?: number | string;
}

type BubbleMenuDropdown = 'color' | 'align' | null;

const ALIGN_OPTIONS = [
  { value: 'left', label: '左对齐', Icon: AlignLeft },
  { value: 'center', label: '居中对齐', Icon: AlignCenter },
  { value: 'right', label: '右对齐', Icon: AlignRight },
  { value: 'justify', label: '两端对齐', Icon: AlignJustify },
] as const;

const BubbleDivider: React.FC = () => (
  <div className="mx-0.5 h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
);

const MiniBtn: React.FC<{
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick?: () => void;
  className?: string;
  'data-testid'?: string;
  children: React.ReactNode;
}> = ({
  active,
  disabled,
  title,
  onClick,
  className = '',
  'data-testid': testId,
  children,
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={disabled ? undefined : active}
    disabled={disabled}
    data-testid={testId}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`h-7 min-w-7 px-1.5 rounded-md flex items-center justify-center gap-1 transition-colors shrink-0 ${
      disabled
        ? 'opacity-45 cursor-not-allowed text-muted-foreground'
        : active
          ? 'bg-[var(--surface-active)] text-primary font-semibold cursor-pointer'
          : 'text-foreground/80 hover:bg-[var(--surface-hover)] hover:text-foreground cursor-pointer'
    } ${className}`}
  >
    {children}
  </button>
);

/**
 * NocoDB 风格单行紧凑悬浮格式栏：
 * 行内样式（加粗/斜体/下划线/删除线/墨色/清除）｜块级转换（正文/H1–H3/引用/列表）｜对齐｜AI 写作预留（无评论入口）
 */
export const ArticleBubbleMenu: React.FC<ArticleBubbleMenuProps> = ({
  editor,
  isPreview,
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

  const { blockStyle: activeBlockStyle } = resolveActiveBlockTypography(editor);
  const currentColor =
    (editor.getAttributes('textStyle')?.color as string) || '';
  const currentAlign =
    ALIGN_OPTIONS.find((opt) => editor.isActive({ textAlign: opt.value })) ??
    ALIGN_OPTIONS[0];
  const CurrentAlignIcon = currentAlign.Icon;

  const toggleMenu = (menu: Exclude<BubbleMenuDropdown, null>) => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
  };

  const isPlainParagraph =
    activeBlockStyle === 'p' &&
    !editor.isActive('blockquote') &&
    !editor.isActive('bulletList') &&
    !editor.isActive('orderedList');

  const menuContent = (
    <div
      data-no-print="true"
      data-testid="article-bubble-menu"
      onMouseDown={(e) => e.preventDefault()}
      className="flex items-center gap-0.5 rounded-lg border border-border bg-card/95 px-1.5 py-1 text-foreground shadow-[var(--shadow-popover)] backdrop-blur-xs select-none"
    >
      {/* Inline Marks */}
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
      <MiniBtn
        title="删除线"
        active={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough size={14} />
      </MiniBtn>

      {/* Text Color */}
      <div className="relative">
        <button
          type="button"
          title="文字颜色"
          aria-label="文字颜色"
          aria-expanded={openMenu === 'color'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleMenu('color')}
          className={`h-7 px-1.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${
            openMenu === 'color' || Boolean(currentColor)
              ? 'bg-[var(--surface-active)] text-primary'
              : 'text-foreground/80 hover:bg-[var(--surface-hover)] hover:text-foreground'
          }`}
        >
          <Palette size={14} />
          <span
            className="h-2.5 w-2.5 rounded-xs border border-border"
            style={{ backgroundColor: currentColor || 'currentColor' }}
          />
        </button>
        {openMenu === 'color' && (
          <div className="absolute left-0 top-full mt-1.5 z-50 w-44 rounded-lg border border-border bg-popover p-2 shadow-[var(--shadow-popover)]">
            <div className="px-0.5 pb-1.5 text-[11px] font-medium text-muted-foreground">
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
                    className={`flex h-7 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                      isSel
                        ? 'border-primary ring-1 ring-primary'
                        : 'border-border hover:border-foreground/40'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-xs border border-black/10"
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

      <BubbleDivider />

      {/* Block Types: 正文 / H1 / H2 / H3 / 引用 / 列表 */}
      <MiniBtn
        title="正文"
        active={isPlainParagraph}
        onClick={() => applyBlockStyle(editor, 'p')}
      >
        <Pilcrow size={14} />
      </MiniBtn>
      <MiniBtn
        title="标题 1"
        active={activeBlockStyle === 'h1'}
        onClick={() => applyBlockStyle(editor, 'h1')}
      >
        <Heading1 size={14} />
      </MiniBtn>
      <MiniBtn
        title="标题 2"
        active={activeBlockStyle === 'h2'}
        onClick={() => applyBlockStyle(editor, 'h2')}
      >
        <Heading2 size={14} />
      </MiniBtn>
      <MiniBtn
        title="标题 3"
        active={activeBlockStyle === 'h3'}
        onClick={() => applyBlockStyle(editor, 'h3')}
      >
        <Heading3 size={14} />
      </MiniBtn>
      <MiniBtn
        title="引用块"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote size={14} />
      </MiniBtn>
      <MiniBtn
        title="无序列表"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={14} />
      </MiniBtn>
      <MiniBtn
        title="有序列表"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={14} />
      </MiniBtn>

      <BubbleDivider />

      {/* Alignment dropdown */}
      <div className="relative">
        <button
          type="button"
          title="对齐方式"
          aria-label="对齐方式"
          aria-expanded={openMenu === 'align'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleMenu('align')}
          className={`h-7 px-1.5 rounded-md flex items-center gap-0.5 transition-colors cursor-pointer ${
            openMenu === 'align'
              ? 'bg-[var(--surface-active)] text-primary'
              : 'text-foreground/80 hover:bg-[var(--surface-hover)] hover:text-foreground'
          }`}
        >
          <CurrentAlignIcon size={14} />
          <ChevronDown size={11} className="text-muted-foreground" />
        </button>
        {openMenu === 'align' && (
          <div className="absolute right-0 top-full mt-1.5 z-50 w-32 rounded-lg border border-border bg-popover p-1 shadow-[var(--shadow-popover)]">
            {ALIGN_OPTIONS.map(({ value, label, Icon }) => {
              const isSel = currentAlign.value === value;
              return (
                <button
                  key={value}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editor.chain().focus().setTextAlign(value).run();
                    setOpenMenu(null);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[12px] transition-colors ${
                    isSel
                      ? 'bg-[var(--surface-active)] font-medium text-primary'
                      : 'text-foreground hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Icon size={13} />
                    <span>{label}</span>
                  </span>
                  {isSel && <Check size={12} />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <MiniBtn
        title="清除格式"
        onClick={() => {
          clearEditorFormatting(editor);
          setOpenMenu(null);
        }}
      >
        <RemoveFormatting size={14} />
      </MiniBtn>

      <BubbleDivider />

      {/* Reserved AI Writing Slot (no comment button per design spec) */}
      <MiniBtn
        title="AI 写作（即将上线）"
        disabled
        data-testid="bubble-ai-writing-btn"
        className="px-2 text-[12px] font-medium"
      >
        <Sparkles size={13} className="text-primary/70" />
        <span>AI 写作</span>
      </MiniBtn>
    </div>
  );

  return (
    <>
      <BubbleMenu
        editor={editor}
        updateDelay={60}
        shouldShow={({ editor: ed, state }) => {
          const { from, to, empty } = state.selection;
          const selectedText = empty
            ? ''
            : state.doc.textBetween(from, to, ' ').trim();
          return shouldShowSelectionBubbleMenu({
            isPreview: isPreviewRef.current,
            isComposing: ed.view.composing,
            selectionEmpty: empty,
            isImageSelected:
              ed.isActive('imagePlus') || ed.isActive('figureImage'),
            selectedText,
          });
        }}
        tippyOptions={{
          duration: 120,
          placement: 'top',
          maxWidth: 640,
          zIndex: 60,
          interactive: true,
          onHide: () => setOpenMenu(null),
        }}
      >
        <div ref={setPortalHost} />
      </BubbleMenu>
      {portalHost ? createPortal(menuContent, portalHost) : null}
    </>
  );
};
