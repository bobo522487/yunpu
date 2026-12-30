import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import { Color } from '@tiptap/extension-color';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { AnyExtension } from '@tiptap/core';
import type { ComponentType } from 'react';
import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  type PaginatedSheetDimensions,
} from '../domain/articleBookLayout';
import { StablePaginationPlus } from './StablePaginationPlus';
import {
  TableCellPlus,
  TableHeaderPlus,
  TablePlus,
  TableRowPlus,
} from 'tiptap-table-plus';
import { ArticleDocument } from './ArticleDocument';
import { ArticleLink } from './ArticleLink';
import { ArticleTaskItem, ArticleTaskList } from './ArticleTaskList';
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
import {
  ArticleInjectedHeader,
  type ArticleInjectedHeaderState,
} from './ArticleInjectedHeader';
import type { MentionCandidate } from '../domain/personMention';

export function createArticleExtensions(options?: {
  mentionView?: ComponentType<ReactNodeViewProps>;
  getPeople?: () => MentionCandidate[];
  getProjectId?: () => string;
  getInjectedHeader?: () => ArticleInjectedHeaderState | null;
  onOpenImageLibrary?: () => void;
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
  const spec = options?.sheetSpec ?? DEFAULT_ARTICLE_SHEET_SPEC;

  const extensions: AnyExtension[] = [
    ArticleDocument,
    StarterKit.configure({
      document: false,
      heading: { levels: [1, 2, 3] },
    }),
    Underline,
    ArticleLink,
    ArticleTaskList,
    ArticleTaskItem,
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
      borderColor: 'var(--article-table-border, #000000)',
      resizeHandleStyle: {
        background: 'transparent',
        width: '9px',
        height: '100%',
        borderRadius: '0px',
        zIndex: '5',
      },
    }),
    TableRowPlus,
    TableHeaderPlus,
    TableCellPlus,
    SlashCommand.configure({
      onOpenImageLibrary: options?.onOpenImageLibrary,
    }),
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
        pageBreakBackground: 'var(--article-stage-bg)',
        marginLeft: spec.marginLeft,
        marginRight: spec.marginRight,
        marginTop: spec.marginTop,
        marginBottom: spec.marginBottom,
        contentMarginTop: spec.contentMarginTop,
        contentMarginBottom: spec.contentMarginBottom,
        oddExtraMarginLeft: spec.oddExtraMarginLeft ?? 0,
        oddExtraMarginRight: spec.oddExtraMarginRight ?? 0,
        evenExtraMarginLeft: spec.evenExtraMarginLeft ?? 0,
        evenExtraMarginRight: spec.evenExtraMarginRight ?? 0,
        headerLeft: '',
        headerRight: '',
        footerLeft: '',
        footerRight: '',
      } as Record<string, unknown>),
    );
  }

  if (options?.mentionView) {
    extensions.push(PersonMentionLiveRefresh);
  }

  if (options?.getInjectedHeader) {
    extensions.push(
      ArticleInjectedHeader.configure({
        getHeaderState: options.getInjectedHeader,
      }),
    );
  }

  return extensions;
}