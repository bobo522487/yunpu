import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import { Color } from '@tiptap/extension-color';
import Placeholder from '@tiptap/extension-placeholder';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { AnyExtension } from '@tiptap/core';
import type { ComponentType } from 'react';
import { DEFAULT_ARTICLE_SHEET_SPEC } from '../domain/articleBookLayout';
import { StablePaginationPlus } from './StablePaginationPlus';
import {
  TableCellPlus,
  TableHeaderPlus,
  TablePlus,
  TableRowPlus,
} from 'tiptap-table-plus';
import { ArticleDocument } from './ArticleDocument';
import { ArticleImagePlus } from './ArticleImagePlus';
import { FontSize } from './FontSize';
import { TextIndent } from './TextIndent';
import { LineHeight } from './LineHeight';
import { FigureImage } from './FigureImage';
import { PageBreak } from './PageBreak';
import { FigureImageView } from '../components/FigureImageView';
import { PersonMention } from './PersonMention';
import { InlineAnnotation } from './InlineAnnotation';
import { SlashCommand, PersonMentionSuggestion } from './SlashCommand';
import { PersonMentionLiveRefresh } from './PersonMentionLiveRefresh';
import type { MentionCandidate } from '../domain/personMention';

export interface PaginatedSheetDimensions {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  contentMarginTop: number;
  contentMarginBottom: number;
}

/**
 * Default fallback physical dimensions for tiptap-pagination-plus and the
 * matching Banxin (版心) overlay frames, derived from the canonical 96dpi
 * `DEFAULT_ARTICLE_SHEET_SPEC` (ADR-0128 / ADR-0134 Rev 2).
 */
export const PAGINATED_SHEET_SPEC: PaginatedSheetDimensions = {
  pageWidth: DEFAULT_ARTICLE_SHEET_SPEC.pageWidth,
  pageHeight: DEFAULT_ARTICLE_SHEET_SPEC.pageHeight,
  pageGap: DEFAULT_ARTICLE_SHEET_SPEC.pageGap,
  marginLeft: DEFAULT_ARTICLE_SHEET_SPEC.marginLeft,
  marginRight: DEFAULT_ARTICLE_SHEET_SPEC.marginRight,
  marginTop: DEFAULT_ARTICLE_SHEET_SPEC.marginTop,
  marginBottom: DEFAULT_ARTICLE_SHEET_SPEC.marginBottom,
  contentMarginTop: DEFAULT_ARTICLE_SHEET_SPEC.contentMarginTop,
  contentMarginBottom: DEFAULT_ARTICLE_SHEET_SPEC.contentMarginBottom,
};

export function createArticleExtensions(options?: {
  mentionView?: ComponentType<ReactNodeViewProps>;
  getPeople?: () => MentionCandidate[];
  getProjectId?: () => string;
  withFigureView?: boolean;
  withPagination?: boolean;
  sheetSpec?: PaginatedSheetDimensions;
}): AnyExtension[] {
  const personMention = options?.mentionView
    ? PersonMention.extend({
        addNodeView() {
          return ReactNodeViewRenderer(options.mentionView!);
        },
      })
    : PersonMention;

  const figureImage = options?.withFigureView
    ? FigureImage.extend({
        addNodeView() {
          return ReactNodeViewRenderer(FigureImageView);
        },
      })
    : FigureImage;

  const getPeople = options?.getPeople ?? (() => [] as MentionCandidate[]);
  const getProjectId = options?.getProjectId ?? (() => '');
  const spec = options?.sheetSpec ?? PAGINATED_SHEET_SPEC;

  const extensions: AnyExtension[] = [
    ArticleDocument,
    StarterKit.configure({
      document: false,
      heading: { levels: [1, 2, 3] },
    }),
    Underline,
    TextStyle,
    FontFamily,
    FontSize,
    Color,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TextIndent,
    LineHeight,
    ArticleImagePlus.configure({
      getProjectId,
      allowBase64: false,
    }),
    // Kept registered for backward compatibility with legacy saved articles
    figureImage,
    PageBreak,
    personMention,
    InlineAnnotation,
    TablePlus.configure({
      resizable: true,
    }),
    TableRowPlus,
    TableHeaderPlus,
    TableCellPlus,
    Placeholder.configure({
      placeholder: '在此撰写谱文正文，支持标题、列表、引用与表格排版……',
    }),
    SlashCommand,
    PersonMentionSuggestion.configure({ getPeople }),
  ];

  if (options?.withPagination) {
    extensions.push(
      StablePaginationPlus.configure({
        enabled: true,
        pageWidth: spec.pageWidth,
        pageHeight: spec.pageHeight,
        pageGap: spec.pageGap,
        pageGapBorderSize: 1,
        pageGapBorderColor: 'var(--border)',
        pageBreakBackground: 'var(--lineage-canvas-bg)',
        marginLeft: spec.marginLeft,
        marginRight: spec.marginRight,
        marginTop: spec.marginTop,
        marginBottom: spec.marginBottom,
        contentMarginTop: spec.contentMarginTop,
        contentMarginBottom: spec.contentMarginBottom,
        headerLeft: '',
        headerRight: '',
        footerLeft: '',
        footerRight: '',
      }),
    );
  }

  if (options?.mentionView) {
    extensions.push(PersonMentionLiveRefresh);
  }

  return extensions;
}