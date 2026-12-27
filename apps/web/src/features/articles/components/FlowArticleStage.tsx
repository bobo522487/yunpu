import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { FileText } from 'lucide-react';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import type { ArticleContextMenuState } from './ArticleContextMenu';
import type { FlowEditorFontPreset } from './ArticleHeaderControls';

export interface FlowArticleStageProps {
  editor: Editor | null;
  title: string;
  subtitle?: string;
  author?: string;
  updatedAt?: string;
  isSaving?: boolean;
  readOnly: boolean;
  isPreview: boolean;
  fullWidth: boolean;
  fontPreset: FlowEditorFontPreset;
  contextMenu: ArticleContextMenuState | null;
  onDismissContextMenu: () => void;
  onOpenContextMenu: (position: ArticleContextMenuState) => void;
  onCommitMeta?: (updates: {
    title?: string;
    subtitle?: string;
    author?: string;
  }) => void;
}

/**
 * NocoDB 风格纯白流式谱文写作画布：
 * - 纯白无界滚动纸面，默认 772px 居中（支持全宽切换与 默认/宋体/楷体 三档阅读字体）
 * - 画布顶部内联大标题（实时同步目录树与面包屑）+ 轻量副标题/作者/保存状态行（无装饰封面图）
 */
export const FlowArticleStage: React.FC<FlowArticleStageProps> = ({
  editor,
  title,
  subtitle = '',
  author = '',
  updatedAt,
  isSaving = false,
  readOnly,
  isPreview,
  fullWidth,
  fontPreset,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
  onCommitMeta,
}) => {
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftSubtitle, setDraftSubtitle] = useState(subtitle);
  const [draftAuthor, setDraftAuthor] = useState(author);
  const [editingField, setEditingField] = useState<'subtitle' | 'author' | null>(
    null,
  );
  const metaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftTitle(title);
  }, [title]);

  useEffect(() => {
    setDraftSubtitle(subtitle);
  }, [subtitle]);

  useEffect(() => {
    setDraftAuthor(author);
  }, [author]);

  useEffect(() => {
    if (editingField && metaInputRef.current) {
      metaInputRef.current.focus();
      metaInputRef.current.select();
    }
  }, [editingField]);

  const commitTitle = () => {
    const clean = draftTitle.trim();
    if (!clean) {
      setDraftTitle(title);
      return;
    }
    if (clean !== title) {
      onCommitMeta?.({ title: clean });
    }
  };

  const commitSubtitle = () => {
    const clean = draftSubtitle.trim();
    setEditingField(null);
    if (clean !== subtitle) {
      onCommitMeta?.({ subtitle: clean });
    }
  };

  const commitAuthor = () => {
    const clean = draftAuthor.trim();
    setEditingField(null);
    if (clean !== author) {
      onCommitMeta?.({ author: clean });
    }
  };

  return (
    <div
      data-testid="article-flow-stage"
      className="flex-1 min-h-0 min-w-0 overflow-y-auto bg-card"
      onClick={(e) => {
        if (contextMenu) onDismissContextMenu();
        // Clicking empty whitespace below prose focuses the editor at the end
        if (
          !isPreview &&
          !readOnly &&
          editor &&
          e.target === e.currentTarget
        ) {
          editor.commands.focus('end');
        }
      }}
      onContextMenu={
        readOnly
          ? undefined
          : (e) => {
              e.preventDefault();
              onOpenContextMenu({ x: e.clientX, y: e.clientY });
            }
      }
    >
      <div
        className={`mx-auto w-full transition-[max-width] duration-200 ${
          fullWidth
            ? 'max-w-none px-8 sm:px-14'
            : 'max-w-[772px] px-6 sm:px-10'
        } pt-10 pb-28`}
      >
        {/* NocoDB-style inline document title header (no decorative Add cover) */}
        <header className="mb-7">
          <div className="flex items-start gap-2.5">
            <FileText
              size={24}
              aria-hidden="true"
              className="mt-1.5 shrink-0 text-muted-foreground/55"
            />
            {readOnly ? (
              <h1 className="min-w-0 flex-1 text-[30px] font-bold leading-[1.28] tracking-[-0.02em] text-foreground">
                {title || '未命名谱文'}
              </h1>
            ) : (
              <input
                type="text"
                aria-label="谱文标题"
                data-testid="article-inline-title-input"
                value={draftTitle}
                placeholder="未命名谱文"
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTitle();
                    editor?.commands.focus('start');
                  } else if (e.key === 'Escape') {
                    setDraftTitle(title);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="min-w-0 flex-1 bg-transparent text-[30px] font-bold leading-[1.28] tracking-[-0.02em] text-foreground placeholder:text-muted-foreground/40 focus:outline-none"
              />
            )}
          </div>

          {/* Lightweight single-line meta row: Subtitle · Author · Save status */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-[34px] text-[13px] text-muted-foreground">
            {editingField === 'subtitle' && !readOnly ? (
              <input
                ref={metaInputRef}
                type="text"
                aria-label="副标题"
                value={draftSubtitle}
                placeholder="输入副标题…"
                onChange={(e) => setDraftSubtitle(e.target.value)}
                onBlur={commitSubtitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitSubtitle();
                  } else if (e.key === 'Escape') {
                    setDraftSubtitle(subtitle);
                    setEditingField(null);
                  }
                }}
                className="h-6 min-w-[140px] rounded border border-input bg-background px-1.5 text-[13px] text-foreground focus:border-primary focus:outline-none"
              />
            ) : readOnly ? (
              subtitle ? <span>{subtitle}</span> : null
            ) : (
              <button
                type="button"
                onClick={() => setEditingField('subtitle')}
                className="cursor-pointer rounded px-1 py-0.5 text-left transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
              >
                {subtitle || '添加副标题'}
              </button>
            )}

            <span className="text-border" aria-hidden="true">
              ·
            </span>

            {editingField === 'author' && !readOnly ? (
              <input
                ref={metaInputRef}
                type="text"
                aria-label="作者"
                value={draftAuthor}
                placeholder="输入作者或编委会…"
                onChange={(e) => setDraftAuthor(e.target.value)}
                onBlur={commitAuthor}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitAuthor();
                  } else if (e.key === 'Escape') {
                    setDraftAuthor(author);
                    setEditingField(null);
                  }
                }}
                className="h-6 min-w-[120px] rounded border border-input bg-background px-1.5 text-[13px] text-foreground focus:border-primary focus:outline-none"
              />
            ) : readOnly ? (
              author ? <span>{author}</span> : null
            ) : (
              <button
                type="button"
                onClick={() => setEditingField('author')}
                className="cursor-pointer rounded px-1 py-0.5 text-left transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
              >
                {author || '添加作者'}
              </button>
            )}

            <span className="text-border" aria-hidden="true">
              ·
            </span>

            <span className="text-[12.5px] text-muted-foreground/80">
              {isSaving
                ? '正在保存…'
                : updatedAt
                  ? `已保存 · ${updatedAt}`
                  : '已自动保存'}
            </span>
          </div>
        </header>

        {/* Flow Prose Canvas */}
        <div
          data-article-flow-prose="true"
          data-font-preset={fontPreset}
          className="article-flow-prose"
        >
          <EditorContent editor={editor} />
          <ArticleBubbleMenu editor={editor} isPreview={isPreview} />
        </div>
      </div>
    </div>
  );
};
