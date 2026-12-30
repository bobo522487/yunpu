import React, { type CSSProperties, type RefObject } from 'react';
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
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  title?: string;
  updatedByName?: string;
  updatedAt?: string;
  isSaving?: boolean;
  readOnly: boolean;
  isPreview: boolean;
  fullWidth: boolean;
  pagelessWidth?: PagelessWidthId;
  pagelessBackground?: PagelessBackgroundId;
  backgroundColor?: string;
  fontPreset: FlowEditorFontPreset;
  contextMenu: ArticleContextMenuState | null;
  onDismissContextMenu: () => void;
  onOpenContextMenu: (position: ArticleContextMenuState) => void;
  onCommitMeta?: (updates: { title?: string }) => void;
}

/**
 * Google Docs 不分页风格谱文写作画布（ADR-0219 / ADR-0220）：
 * - 纯净无分页滚动白纸，输入什么就是什么；画布上方不额外渲染标题、作者或日期
 * - 支持预设或自定义背景色、内容宽度（标准 772px / 宽幅 960px / 全宽）与阅读字体预设
 */
export const FlowArticleStage: React.FC<FlowArticleStageProps> = ({
  editor,
  scrollContainerRef,
  readOnly,
  isPreview,
  fullWidth,
  pagelessWidth,
  pagelessBackground = 'white',
  backgroundColor,
  fontPreset,
  contextMenu,
  onDismissContextMenu,
  onOpenContextMenu,
}) => {
  const resolvedWidth: PagelessWidthId =
    pagelessWidth ?? (fullWidth ? 'full' : 'standard');
  const normalizedBg = backgroundColor?.trim().toUpperCase();
  const isCustomHex =
    Boolean(normalizedBg) &&
    /^#[0-9A-F]{6}$/.test(normalizedBg!) &&
    normalizedBg !== '#FFFFFF' &&
    normalizedBg !== '#FBF8F1' &&
    normalizedBg !== '#F3F5F7';
  const effectivePreset: PagelessBackgroundId = normalizedBg
    ? normalizedBg === '#FBF8F1'
      ? 'rice'
      : normalizedBg === '#F3F5F7'
        ? 'mist'
        : 'white'
    : pagelessBackground;
  const pagelessBgClass = isCustomHex
    ? 'bg-[var(--article-pageless-bg)]'
    : effectivePreset === 'rice'
      ? 'bg-[#fbf8f1] dark:bg-card'
      : effectivePreset === 'mist'
        ? 'bg-[#f3f5f7] dark:bg-card'
        : 'bg-card';
  const stageStyle = isCustomHex
    ? ({ '--article-pageless-bg': normalizedBg } as CSSProperties)
    : undefined;

  return (
    <div
      ref={scrollContainerRef}
      data-testid="article-flow-stage"
      data-pageless-bg={isCustomHex ? 'custom' : effectivePreset}
      data-pageless-custom-bg={isCustomHex ? 'true' : undefined}
      style={stageStyle}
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
