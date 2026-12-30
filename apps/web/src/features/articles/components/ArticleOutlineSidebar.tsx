import React, { useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { X } from 'lucide-react';
import {
  extractEditorOutline,
  type ArticleOutlineItem,
} from '../domain/articleOutline';

export interface ArticleOutlineSidebarProps {
  editor: Editor | null;
  revisionTick: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
}

const OUTLINE_TOP_PADDING_PX = 16;

function findHeadingElement(
  editor: Editor,
  item: ArticleOutlineItem,
): HTMLElement | null {
  try {
    const domAtPos = editor.view.domAtPos(
      Math.min(item.pos + 1, editor.state.doc.content.size),
    );
    const node = domAtPos.node;
    const el =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as HTMLElement)
        : node.parentElement;
    if (el) {
      const heading = el.closest('h1, h2, h3');
      if (heading instanceof HTMLElement && editor.view.dom.contains(heading)) {
        return heading;
      }
    }
  } catch {
    // Fallback to matching headings by document order
  }
  const headings = editor.view.dom.querySelectorAll('h1, h2, h3');
  const fallback = headings.item(item.index);
  return fallback instanceof HTMLElement ? fallback : null;
}

const INDENT_CLASS: Record<1 | 2 | 3, string> = {
  1: 'pl-3 font-medium text-foreground',
  2: 'pl-6 text-foreground/85',
  3: 'pl-9 text-muted-foreground',
};

/**
 * 右侧浮动抽屉式文档大纲（ADR-0220）：
 * - 覆盖在编辑画布右侧，不挤压中间纸张与正文居中排版；
 * - 点击条目平滑滚动至滚动容器顶部（留 16px 呼吸间距），不误滚外层容器；
 * - 支持按 Esc 或关闭按钮收起。
 */
export const ArticleOutlineSidebar: React.FC<ArticleOutlineSidebarProps> = ({
  editor,
  revisionTick,
  scrollContainerRef,
  onClose,
}) => {
  const [activeId, setActiveId] = useState<string | null>(null);

  const items = useMemo(() => {
    void revisionTick;
    if (!editor || editor.isDestroyed) return [];
    return extractEditorOutline(editor.state.doc);
  }, [editor, revisionTick]);

  // Close drawer on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Keep active heading synced as the user scrolls the article canvas
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !editor || editor.isDestroyed || items.length === 0) {
      return;
    }

    const updateActive = () => {
      if (!editor || editor.isDestroyed) return;
      const containerTop = container.getBoundingClientRect().top + 48;
      let nextActive: string | null = items[0]?.id ?? null;
      for (const item of items) {
        const el = findHeadingElement(editor, item);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= containerTop) {
          nextActive = item.id;
        } else {
          break;
        }
      }
      setActiveId(nextActive);
    };

    updateActive();
    container.addEventListener('scroll', updateActive, { passive: true });
    return () => container.removeEventListener('scroll', updateActive);
  }, [editor, items, scrollContainerRef]);

  const handleJump = (item: ArticleOutlineItem) => {
    if (!editor || editor.isDestroyed) return;
    setActiveId(item.id);
    const el = findHeadingElement(editor, item);
    if (el) {
      const container = scrollContainerRef.current;
      if (container) {
        const containerRect = container.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const nextScrollTop = Math.max(
          0,
          container.scrollTop +
            (elRect.top - containerRect.top) -
            OUTLINE_TOP_PADDING_PX,
        );
        if (typeof container.scrollTo === 'function') {
          container.scrollTo({ top: nextScrollTop, behavior: 'smooth' });
        } else {
          container.scrollTop = nextScrollTop;
        }
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      el.classList.remove('puwen-outline-flash');
      void el.offsetWidth;
      el.classList.add('puwen-outline-flash');
      window.setTimeout(() => {
        el.classList.remove('puwen-outline-flash');
      }, 1200);
    }
    const targetPos = Math.min(item.pos + 1, editor.state.doc.content.size);
    editor.chain().setTextSelection(targetPos).run();
  };

  return (
    <aside
      data-no-print="true"
      data-testid="article-outline-sidebar"
      data-drawer-side="right"
      aria-label="文档大纲"
      className="absolute inset-y-0 right-0 z-30 flex h-full w-[240px] flex-col border-l border-border bg-white dark:bg-card shadow-[var(--shadow-popover)] min-h-0 select-none"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border/60 px-3">
        <span className="text-[12.5px] font-semibold text-foreground">大纲</span>
        <button
          type="button"
          aria-label="关闭大纲"
          title="关闭大纲"
          data-testid="article-outline-close-btn"
          onClick={onClose}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-foreground"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2 px-1.5 min-h-0">
        {items.length === 0 ? (
          <div
            data-testid="article-outline-empty"
            className="px-3 py-6 text-center text-[12px] text-muted-foreground"
          >
            暂无标题
          </div>
        ) : (
          <nav className="space-y-0.5">
            {items.map((item) => {
              const isActive = activeId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`article-outline-item-${item.index}`}
                  data-level={item.level}
                  onClick={() => handleJump(item)}
                  title={item.text}
                  className={`flex w-full cursor-pointer items-center rounded-md pr-2.5 py-1.5 text-left text-[12.5px] leading-snug transition-colors ${
                    INDENT_CLASS[item.level]
                  } ${
                    isActive
                      ? 'bg-black/[0.06] dark:bg-white/10 text-foreground font-semibold'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-foreground'
                  }`}
                >
                  <span className="truncate">{item.text}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </aside>
  );
};
