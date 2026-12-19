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
 * matching Banxin (版心) overlay frames (ADR-0063; superseded at runtime by
 * resolveArticleSheetSpec when a book layout is provided per ADR-0128).
 */
export const PAGINATED_SHEET_SPEC: PaginatedSheetDimensions = {
  pageWidth: 720,
  pageHeight: 1020,
  pageGap: 28,
  /** 52px left Banxin rail + 44px inner prose margin */
  marginLeft: 96,
  marginRight: 42,
  marginTop: 28,
  marginBottom: 28,
  contentMarginTop: 12,
  contentMarginBottom: 12,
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
        pageBreakBackground: 'var(--surface-subtle)',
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