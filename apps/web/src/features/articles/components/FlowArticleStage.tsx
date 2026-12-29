import React from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import type { ArticleContextMenuState } from './ArticleContextMenu';
import type { FlowEditorFontPreset } from './ArticleHeaderControls';
import type {
  PagelessBackgroundId,
  PagelessWidthId,
} from '../domain/pagelessPrefs';

export interface FlowArticleStageProps {
  editor: Editor | null;
  title?: string;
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
 * - 纯净无分页滚动白纸，输入什么就是什么；画布上方不额外渲染标题、作者或日期
 * - 支持背景色（纯白 / 暖宣 / 护眼灰）、内容宽度（标准 772px / 宽幅 960px / 全宽）与阅读字体预设
 */
export const FlowArticleStage: React.FC<FlowArticleStageProps> = ({
  editor,
  readOnly,
  isPreview,
  fullWidth,
  pagelessWidth,
  pagelessBackground = 'white',
  fontPreset,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
}) => {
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
        {/* Pure Blank-Paper Flow Prose Canvas */}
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
