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

function findHeadingElement(
  editor: Editor,
  item: ArticleOutlineItem,
): HTMLElement | null {
  try {
    const domAtPos = editor.view.domAtPos(Math.min(item.pos + 1, editor.state.doc.content.size));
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

  // Keep active heading synced as the user scrolls the article canvas
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !editor || editor.isDestroyed || items.length === 0) {
      return;
    }

    const updateActive = () => {
      if (!editor || editor.isDestroyed) return;
      const containerTop = container.getBoundingClientRect().top + 56;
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
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      aria-label="文档大纲"
      className="flex h-full w-[220px] shrink-0 flex-col border-r border-border bg-card min-h-0 select-none"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border/60 px-3">
        <span className="text-[12.5px] font-semibold text-foreground">大纲</span>
        <button
          type="button"
          aria-label="关闭大纲"
          title="关闭大纲"
          data-testid="article-outline-close-btn"
          onClick={onClose}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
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
                      ? 'bg-[var(--surface-active)] text-primary font-semibold'
                      : 'hover:bg-[var(--surface-hover)] hover:text-foreground'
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
