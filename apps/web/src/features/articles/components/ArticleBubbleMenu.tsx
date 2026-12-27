import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BubbleMenu, type Editor } from '@tiptap/react';
import { Check, ExternalLink, Unlink } from 'lucide-react';
import {
  applyBlockStyle,
  resolveActiveBlockTypography,
  shouldShowSelectionBubbleMenu,
  TEXT_COLORS,
} from '../domain/articleFormatting';
import { normalizeLinkHref } from '../extensions/ArticleLink';

export interface ArticleBubbleMenuProps {
  editor: Editor | null;
  isPreview: boolean;
  defaultLineHeight?: number | string;
}

/* ── NocoDB 实机采集 16×16 线框/填充图标集（stroke-width: 1.33333） ── */

const NocoBoldIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M4.5 3.25H8.5C9.74264 3.25 10.75 4.25736 10.75 5.5C10.75 6.74264 9.74264 7.75 8.5 7.75H4.5V3.25Z"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.5 7.75H9.25C10.6307 7.75 11.75 8.86929 11.75 10.25C11.75 11.6307 10.6307 12.75 9.25 12.75H4.5V7.75Z"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoItalicIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M6.75 3.25H11.25M4.75 12.75H9.25M9.5 3.25L6.5 12.75"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoUnderlineIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M4.5 3.25V7.5C4.5 9.433 6.067 11 8 11C9.933 11 11.5 9.433 11.5 7.5V3.25M3.5 13.25H12.5"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoStrikeIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M2.75 8H13.25M10.75 5.25C10.5 4.05 9.4 3.25 8 3.25C6.45 3.25 5.35 4.1 5.35 5.35C5.35 6.3 5.95 6.95 7.25 7.35M5.25 10.75C5.5 11.95 6.6 12.75 8.15 12.75C9.7 12.75 10.8 11.9 10.8 10.55C10.8 9.85 10.45 9.3 9.75 8.9"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoCodeBlockIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M12.5 8.5V12.25C12.5 12.9404 11.9404 13.5 11.25 13.5H4.25C3.55964 13.5 3 12.9404 3 12.25V3.75C3 3.05964 3.55964 2.5 4.25 2.5H7.25"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M9.5 3.75L7.75 5.5L9.5 7.25M12.25 3.75L14 5.5L12.25 7.25"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoHeadingIcon: React.FC<{ level: 1 | 2 | 3 }> = ({ level }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M2.5 3.75V12.25M7.75 3.75V12.25M2.5 8H7.75"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {level === 1 && (
      <path
        d="M10.75 7.25L12.25 6V12.25"
        stroke="currentColor"
        strokeWidth="1.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
    {level === 2 && (
      <path
        d="M10.25 7.35C10.25 6.55 10.9 6 11.75 6C12.6 6 13.25 6.55 13.25 7.35C13.25 8.4 11.25 9.8 10.25 12.25H13.35"
        stroke="currentColor"
        strokeWidth="1.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
    {level === 3 && (
      <path
        d="M10.35 6.25H13.15L11.55 8.65C12.55 8.65 13.3 9.35 13.3 10.4C13.3 11.45 12.5 12.25 11.45 12.25C10.75 12.25 10.25 11.9 10 11.45"
        stroke="currentColor"
        strokeWidth="1.33333"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

const NocoQuoteIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M6.75 5.25H3.75C3.33579 5.25 3 5.58579 3 6V8.5C3 8.91421 3.33579 9.25 3.75 9.25H5.75C5.75 10.45 5.05 11.2 3.75 11.65M12.75 5.25H9.75C9.33579 5.25 9 5.58579 9 6V8.5C9 8.91421 9.33579 9.25 9.75 9.25H11.75C11.75 10.45 11.05 11.2 9.75 11.65"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoBulletListIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="3.25" cy="4.25" r="0.9" fill="currentColor" />
    <circle cx="3.25" cy="8" r="0.9" fill="currentColor" />
    <circle cx="3.25" cy="11.75" r="0.9" fill="currentColor" />
    <path
      d="M6 4.25H13.25M6 8H13.25M6 11.75H13.25"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
    />
  </svg>
);

const NocoOrderedListIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M6.5 4.25H13.25M6.5 8H13.25M6.5 11.75H13.25"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
    />
    <path
      d="M2.75 3.65L3.6 3V5.5M2.6 7.35C2.6 6.95 2.95 6.75 3.35 6.75C3.75 6.75 4.05 7 4.05 7.35C4.05 7.8 3.25 8.3 2.6 9H4.1M2.65 10.75H4L3.25 11.65C3.75 11.65 4.1 11.95 4.1 12.4C4.1 12.85 3.75 13.15 3.25 13.15C2.9 13.15 2.65 13 2.55 12.8"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoTaskListIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2.25" y="2.75" width="3" height="3" rx="0.75" fill="currentColor" />
    <rect x="2.25" y="6.5" width="3" height="3" rx="0.75" fill="currentColor" />
    <rect
      x="2.55"
      y="10.55"
      width="2.4"
      height="2.4"
      rx="0.6"
      stroke="currentColor"
      strokeWidth="1.2"
    />
    <path
      d="M7.25 4.25H13.5M7.25 8H13.5M7.25 11.75H13.5"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
    />
  </svg>
);

const NocoLinkIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M6.75 9.25L9.25 6.75M7.65 5.15L8.7 4.1C9.65 3.15 11.2 3.15 12.15 4.1C13.1 5.05 13.1 6.6 12.15 7.55L11.1 8.6M8.35 10.85L7.3 11.9C6.35 12.85 4.8 12.85 3.85 11.9C2.9 10.95 2.9 9.4 3.85 8.45L4.9 7.4"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const NocoCommentIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3 4.25C3 3.55964 3.55964 3 4.25 3H11.75C12.4404 3 13 3.55964 13 4.25V9.75C13 10.4404 12.4404 11 11.75 11H6.25L3 13.25V4.25Z"
      stroke="currentColor"
      strokeWidth="1.33333"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M5.5 6H10.5M5.5 8.25H8.75"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
  </svg>
);

const NocoAiSparklesIcon: React.FC = () => (
  <svg width="17" height="16" viewBox="0 0 17 16" fill="currentColor" aria-hidden="true">
    <path d="M6.8 2.1C7 1.55 7.75 1.55 7.95 2.1L8.95 4.85C9.1 5.25 9.4 5.55 9.8 5.7L12.55 6.7C13.1 6.9 13.1 7.65 12.55 7.85L9.8 8.85C9.4 9 9.1 9.3 8.95 9.7L7.95 12.45C7.75 13 7 13 6.8 12.45L5.8 9.7C5.65 9.3 5.35 9 4.95 8.85L2.2 7.85C1.65 7.65 1.65 6.9 2.2 6.7L4.95 5.7C5.35 5.55 5.65 5.25 5.8 4.85L6.8 2.1Z" />
    <path d="M12.95 1.75C13.05 1.48 13.45 1.48 13.55 1.75L13.95 2.85C14 3.02 14.13 3.15 14.3 3.2L15.4 3.6C15.67 3.7 15.67 4.1 15.4 4.2L14.3 4.6C14.13 4.65 14 4.78 13.95 4.95L13.55 6.05C13.45 6.32 13.05 6.32 12.95 6.05L12.55 4.95C12.5 4.78 12.37 4.65 12.2 4.6L11.1 4.2C10.83 4.1 10.83 3.7 11.1 3.6L12.2 3.2C12.37 3.15 12.5 3.02 12.55 2.85L12.95 1.75Z" />
    <path d="M12.6 10.2C12.68 9.98 13.02 9.98 13.1 10.2L13.4 11.02C13.44 11.15 13.54 11.25 13.67 11.29L14.5 11.6C14.72 11.68 14.72 12.02 14.5 12.1L13.67 12.4C13.54 12.44 13.44 12.54 13.4 12.67L13.1 13.5C13.02 13.72 12.68 13.72 12.6 13.5L12.3 12.67C12.26 12.54 12.16 12.44 12.03 12.4L11.2 12.1C10.98 12.02 10.98 11.68 11.2 11.6L12.03 11.29C12.16 11.25 12.26 11.15 12.3 11.02L12.6 10.2Z" />
  </svg>
);

const BubbleDivider: React.FC = () => (
  <div
    className="mx-0.5 h-7 w-px shrink-0 bg-[#f4f4f5] dark:bg-border/60"
    aria-hidden="true"
  />
);

const BubbleAiDivider: React.FC = () => (
  <div
    className="mx-0.5 h-4 w-px shrink-0 bg-[#e7e7e9] dark:bg-border"
    aria-hidden="true"
  />
);

const NocoBubbleBtn: React.FC<{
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
    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors ${
      disabled
        ? 'cursor-not-allowed opacity-35 text-[#374151] dark:text-muted-foreground'
        : active
          ? 'cursor-pointer bg-[#f4f4f5] text-primary dark:bg-[var(--surface-active)]'
          : 'cursor-pointer text-[#374151] hover:bg-[#f4f4f5] hover:text-[#101015] dark:text-foreground/80 dark:hover:bg-[var(--surface-hover)] dark:hover:text-foreground'
    } ${className}`}
  >
    {children}
  </button>
);

/**
 * 1:1 复刻 NocoDB `.nc-doc-bubble-toolbar` 选中悬浮快捷工具栏：
 * Bold / Italic / Underline / Strike / Colour(A) / Code Block |
 * H1 / H2 / H3 |
 * Block Quote / Bullet List / Numbered List / Task List(预留) |
 * Link(预留) / Comment(预留) | AI(预留)
 */
export const ArticleBubbleMenu: React.FC<ArticleBubbleMenuProps> = ({
  editor,
  isPreview,
}) => {
  const [openMenu, setOpenMenu] = useState<'color' | 'link' | null>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkError, setLinkError] = useState('');
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  // Tippy moves BubbleMenu's wrapper element directly under document.body (outside React's root container),
  // so render menu content via createPortal into an inner host to keep React 19 event delegation intact.
  const [portalHost, setPortalHost] = useState<HTMLDivElement | null>(null);
  const isPreviewRef = useRef(isPreview);
  useEffect(() => {
    isPreviewRef.current = isPreview;
  }, [isPreview]);

  useEffect(() => {
    if (openMenu === 'link') {
      requestAnimationFrame(() => {
        linkInputRef.current?.focus();
        linkInputRef.current?.select();
      });
    }
  }, [openMenu]);

  if (!editor) return null;

  const { blockStyle: activeBlockStyle } = resolveActiveBlockTypography(editor);
  const currentColor =
    (editor.getAttributes('textStyle')?.color as string) || '';
  const currentLinkHref =
    (editor.getAttributes('link')?.href as string) || '';

  const handleOpenLinkPopover = () => {
    if (openMenu === 'link') {
      setOpenMenu(null);
      return;
    }
    setLinkDraft(currentLinkHref);
    setLinkError('');
    setOpenMenu('link');
  };

  const handleApplyLink = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = linkDraft.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      setOpenMenu(null);
      return;
    }
    const safeHref = normalizeLinkHref(trimmed);
    if (!safeHref) {
      setLinkError('请输入有效的 http(s) 链接');
      return;
    }
    editor.chain().focus().setLink({ href: safeHref }).run();
    setLinkError('');
    setOpenMenu(null);
  };

  const toggleHeadingLevel = (level: 1 | 2 | 3) => {
    const key = `h${level}` as const;
    if (activeBlockStyle === key) {
      applyBlockStyle(editor, 'p');
    } else {
      applyBlockStyle(editor, key);
    }
  };

  const menuContent = (
    <div
      data-no-print="true"
      data-testid="article-bubble-menu"
      onMouseDown={(e) => e.preventDefault()}
      className="flex h-[34px] items-center rounded-[8px] border border-[#e7e7e9] bg-white p-[2px] text-[#374151] shadow-[0_4px_12px_rgba(0,0,0,0.1)] select-none dark:border-border dark:bg-card dark:text-foreground"
    >
      {/* Group 1: Bold / Italic / Underline / Strike / Colour(A) / Code Block */}
      <NocoBubbleBtn
        title="粗体 (Ctrl+B)"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <NocoBoldIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="斜体 (Ctrl+I)"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <NocoItalicIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="下划线 (Ctrl+U)"
        active={editor.isActive('underline')}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <NocoUnderlineIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="删除线"
        active={editor.isActive('strike')}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <NocoStrikeIcon />
      </NocoBubbleBtn>

      {/* NocoDB boxed "A" Colour trigger */}
      <div className="relative">
        <button
          type="button"
          title="文字颜色"
          aria-label="文字颜色"
          aria-expanded={openMenu === 'color'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpenMenu((prev) => (prev === 'color' ? null : 'color'))}
          className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] transition-colors ${
            openMenu === 'color' || Boolean(currentColor)
              ? 'bg-[#f4f4f5] dark:bg-[var(--surface-active)]'
              : 'hover:bg-[#f4f4f5] dark:hover:bg-[var(--surface-hover)]'
          }`}
        >
          <span
            className="flex h-5 w-5 items-center justify-center rounded-[4px] border border-[#e7e7e9] text-[13px] font-bold leading-none dark:border-border"
            style={{ color: currentColor || 'currentColor' }}
          >
            A
          </span>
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

      <NocoBubbleBtn
        title="代码块"
        active={editor.isActive('codeBlock')}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <NocoCodeBlockIcon />
      </NocoBubbleBtn>

      <BubbleDivider />

      {/* Group 2: H1 / H2 / H3 */}
      <NocoBubbleBtn
        title="标题 1"
        active={activeBlockStyle === 'h1'}
        onClick={() => toggleHeadingLevel(1)}
      >
        <NocoHeadingIcon level={1} />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="标题 2"
        active={activeBlockStyle === 'h2'}
        onClick={() => toggleHeadingLevel(2)}
      >
        <NocoHeadingIcon level={2} />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="标题 3"
        active={activeBlockStyle === 'h3'}
        onClick={() => toggleHeadingLevel(3)}
      >
        <NocoHeadingIcon level={3} />
      </NocoBubbleBtn>

      <BubbleDivider />

      {/* Group 3: Block Quote / Bullet List / Numbered List / Task List (reserved) */}
      <NocoBubbleBtn
        title="引用块"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <NocoQuoteIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="无序列表"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <NocoBulletListIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="有序列表"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <NocoOrderedListIcon />
      </NocoBubbleBtn>
      <NocoBubbleBtn
        title="任务列表"
        active={editor.isActive('taskList')}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
        data-testid="bubble-task-list-btn"
      >
        <NocoTaskListIcon />
      </NocoBubbleBtn>

      <BubbleDivider />

      {/* Group 4: Link / Comment (reserved) */}
      <div className="relative">
        <NocoBubbleBtn
          title="插入链接"
          active={openMenu === 'link' || editor.isActive('link')}
          onClick={handleOpenLinkPopover}
          data-testid="bubble-link-btn"
        >
          <NocoLinkIcon />
        </NocoBubbleBtn>
        {openMenu === 'link' && (
          <form
            data-testid="bubble-link-popover"
            onSubmit={handleApplyLink}
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-lg border border-border bg-popover p-2 shadow-[var(--shadow-popover)]"
          >
            <div className="flex items-center gap-1.5">
              <input
                ref={linkInputRef}
                type="text"
                aria-label="链接地址"
                placeholder="输入或粘贴链接（https://...）"
                value={linkDraft}
                onChange={(e) => {
                  setLinkDraft(e.target.value);
                  if (linkError) setLinkError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpenMenu(null);
                    editor.commands.focus();
                  }
                }}
                className="h-7 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-[12px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                title="应用链接"
                aria-label="应用链接"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md bg-primary text-primary-foreground hover:opacity-90"
              >
                <Check size={14} />
              </button>
              {currentLinkHref && (
                <>
                  <a
                    href={currentLinkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="在新标签页打开"
                    aria-label="在新标签页打开"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
                  >
                    <ExternalLink size={13} />
                  </a>
                  <button
                    type="button"
                    title="移除链接"
                    aria-label="移除链接"
                    onClick={() => {
                      editor.chain().focus().unsetLink().run();
                      setOpenMenu(null);
                    }}
                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Unlink size={13} />
                  </button>
                </>
              )}
            </div>
            {linkError && (
              <div className="mt-1 text-[11px] text-destructive">
                {linkError}
              </div>
            )}
          </form>
        )}
      </div>
      <NocoBubbleBtn
        title="评论（即将上线）"
        disabled
        data-testid="bubble-comment-btn"
      >
        <NocoCommentIcon />
      </NocoBubbleBtn>

      <BubbleAiDivider />

      {/* Group 5: AI Writing (reserved) */}
      <NocoBubbleBtn
        title="AI 写作（即将上线）"
        disabled
        data-testid="bubble-ai-writing-btn"
      >
        <NocoAiSparklesIcon />
      </NocoBubbleBtn>
    </div>
  );

  return (
    <>
      <BubbleMenu
        editor={editor}
        updateDelay={100}
        shouldShow={({ editor: ed, state }) => {
          const { from, to, empty } = state.selection;
          const selectedText = empty
            ? ''
            : state.doc.textBetween(from, to, ' ');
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
          maxWidth: 'none',
          offset: [0, 8],
          onHidden: () => setOpenMenu(null),
        }}
      >
        <div ref={setPortalHost} />
      </BubbleMenu>
      {portalHost ? createPortal(menuContent, portalHost) : null}
    </>
  );
};
