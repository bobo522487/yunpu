import React, { useEffect, useState } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { FileText } from 'lucide-react';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import type { ArticleContextMenuState } from './ArticleContextMenu';
import type { FlowEditorFontPreset } from './ArticleHeaderControls';
import type {
  PagelessBackgroundId,
  PagelessWidthId,
} from '../domain/pagelessPrefs';

export interface FlowArticleStageProps {
  editor: Editor | null;
  title: string;
  updatedByName?: string;
  updatedAt?: string;
  isSaving?: boolean;
  readOnly: boolean;
  isPreview: boolean;
  fullWidth: boolean;
  pagelessWidth?: PagelessWidthId;
  pagelessBackground?: PagelessBackgroundId;
  fontPreset: FlowEditorFontPreset;
  contextMenu: ArticleContextMenuState | null;
  onDismissContextMenu: () => void;
  onOpenContextMenu: (position: ArticleContextMenuState) => void;
  onCommitMeta?: (updates: { title?: string }) => void;
}

/**
 * Google Docs 不分页风格谱文写作画布（ADR-0219）：
 * - 纯净无分页滚动纸面，无分页符/页眉/页脚/版心干扰，宽表格与宽图片顺畅展示
 * - 支持背景色（纯白 / 暖宣 / 护眼灰）、内容宽度（标准 772px / 宽幅 960px / 全宽）与阅读字体预设
 * - 画布顶部内联大标题（实时同步目录树与面包屑）+ 单行更新者元信息
 */
export const FlowArticleStage: React.FC<FlowArticleStageProps> = ({
  editor,
  title,
  updatedByName,
  updatedAt,
  isSaving = false,
  readOnly,
  isPreview,
  fullWidth,
  pagelessWidth,
  pagelessBackground = 'white',
  fontPreset,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
  onCommitMeta,
}) => {
  const [draftTitle, setDraftTitle] = useState(title);

  useEffect(() => {
    setDraftTitle(title);
  }, [title]);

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

  const updaterLabel = updatedByName?.trim() || '家族编委会';
  const resolvedWidth: PagelessWidthId =
    pagelessWidth ?? (fullWidth ? 'full' : 'standard');
  const pagelessBgClass =
    pagelessBackground === 'rice'
      ? 'bg-[#fbf8f1] dark:bg-card'
      : pagelessBackground === 'mist'
        ? 'bg-[#f3f5f7] dark:bg-card'
        : 'bg-card';

  return (
    <div
      data-testid="article-flow-stage"
      data-pageless-bg={pagelessBackground}
      className={`article-flow-stage flex-1 min-h-0 min-w-0 overflow-y-auto ${pagelessBgClass} transition-colors duration-150`}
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
        data-testid="article-flow-container"
        data-full-width={resolvedWidth === 'full' ? 'true' : 'false'}
        data-pageless-width={resolvedWidth}
        className="article-flow-container"
      >
        {/* Inline document title header */}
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

          {/* Single-line updater meta row: 更新者 某某 YYYY-MM-DD HH:mm */}
          <div
            data-testid="article-updater-meta"
            className="mt-2 flex items-center gap-1.5 pl-[34px] text-[14px] leading-5 text-[#6a7184] dark:text-muted-foreground"
          >
            <span>
              更新者 {updaterLabel}
              {updatedAt ? ` ${updatedAt}` : ''}
            </span>
            {isSaving && (
              <>
                <span aria-hidden="true">·</span>
                <span>正在保存…</span>
              </>
            )}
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
