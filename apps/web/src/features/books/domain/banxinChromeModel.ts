import type { BookHeaderStyle } from '@yunpu/shared';
import {
  derivePageBanxinNavTitle,
  formatBanxinMiddleParts,
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
} from '../bookFormat';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import type { BanxinSide } from './bookFlipReaderModel';
import { isUnnumberedBookPage } from './bookPageNumbering';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import {
  ptToPx,
  resolveClassicInnerInsetPx,
  resolveNoneBorderPadPx,
  resolvePageEdgeMarginsMm,
  type ContentBox,
  type PageEdgeMarginsMm,
} from './bookTypesettingSpec';

/**
 * Deep module resolving all Banxin (版心) and borderless header/footer chrome
 * semantics and physical box geometry (ADR-0112, ADR-0114, ADR-0122, ADR-0126,
 * ADR-0128, ADR-0131, ADR-0132, ADR-0134) behind a single pure interface shared
 * by:
 * - React DOM book preview (`CompiledPageRenderer.tsx` via `PageChromeFrame.tsx`)
 * - React DOM Puwen editor overlay (`BanxinPageOverlay.tsx` via `PageChromeFrame.tsx`)
 * - Canvas PDF export (`pdfChromeRenderer.ts`)
 * - Sheet & pagination geometry (`articleBookLayout.ts`, `bookArticleSplitter.ts`)
 */

export type PageChromeVariant =
  | 'modern_banxin'
  | 'classical_banxin'
  | 'borderless_header'
  | 'none';

export type BanxinLayoutKind =
  | 'standard'
  | 'double_black_fishtail'
  | 'classical_3'
  | 'tongzi_outer'
  | 'tongzi_center';

export interface PageChromeSpec {
  variant: PageChromeVariant;
  headerStyle: BookHeaderStyle;
  banxinLayout: BanxinLayoutKind;
  isSplitTongzi: boolean;
  isModernBook: boolean;
  isWhiteFishtail: boolean;
  effectiveBanxinSide: BanxinSide;
  railOnLeft: boolean;
  borderStyle: BookLayoutConfig['borderStyle'];
  banxinText: string;
  headerNameText: string;
  hallNameText: string;
  showHeaderName: boolean;
  showHallName: boolean;
  middleVolumeNo: string;
  middleBodyText: string;
  middleCombinedText: string;
  pageCode: string;
  pageNumberLabel: string;
  rightNavTitle: string;
}

export interface PageChromeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageChromeStyle3Geometry {
  frameInsetPx: number;
  headerFontPx: number;
  metaFontPx: number;
  leftX: number;
  rightX: number;
  topY: number;
  botY: number;
  ruleY: number;
  footerRuleY: number;
  headerStripPx: number;
  footerStripPx: number;
}

export interface PageChromeGeometry {
  variant: PageChromeVariant;
  headerStyle: BookHeaderStyle;
  banxinLayout: BanxinLayoutKind;
  isSplitTongzi: boolean;
  outerSide: BanxinSide;
  effectiveBanxinSide: BanxinSide;
  railOnLeft: boolean;
  edgeMarginsMm: PageEdgeMarginsMm;
  marginLeftPx: number;
  marginRightPx: number;
  marginTopPx: number;
  marginBottomPx: number;
  frameRect: PageChromeRect;
  innerInsetPx: number;
  innerRect: PageChromeRect;
  railWidthPx: number;
  railRect: PageChromeRect | null;
  contentPadPx: number;
  noneBorderPadPx: number;
  style3: PageChromeStyle3Geometry | null;
  contentBox: ContentBox;
}

export interface ResolveCompiledPageChromeOptions {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  banxinSide?: BanxinSide;
  /** Set false in single-column article editor so tongzi_center stays pinned. */
  mirrorCenterTongzi?: boolean;
}

export interface ResolveArticlePageChromeOptions {
  pageNo: number;
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  layout: BookLayoutConfig;
  banxinSide?: BanxinSide;
  /** Defaults to false for article editor so pages never jitter left/right. */
  mirrorCenterTongzi?: boolean;
}

export type ResolvePageChromeOptions =
  | ResolveCompiledPageChromeOptions
  | ResolveArticlePageChromeOptions;

function resolveHeaderKind(
  layout: BookLayoutConfig,
  banxinSide?: BanxinSide,
  mirrorCenterTongzi = true,
): {
  headerStyle: BookHeaderStyle;
  isModernBook: boolean;
  variant: PageChromeVariant;
  banxinLayout: BanxinLayoutKind;
  isSplitTongzi: boolean;
  isWhiteFishtail: boolean;
  outerSide: BanxinSide;
  effectiveBanxinSide: BanxinSide;
  railOnLeft: boolean;
} {
  const resolved = resolveBookLayoutOptions(layout);
  const headerStyle: BookHeaderStyle = resolved.headerStyle;
  const isModernBook = layout.lineageStyle === 'modern_double';
  const useBanxinHeader =
    headerStyle === 'style_1' ||
    headerStyle === 'style_2' ||
    headerStyle === 'classical_3' ||
    headerStyle === 'tongzi' ||
    headerStyle === 'tongzi_center' ||
    (layout.bindingStyle === 'thread' &&
      headerStyle !== 'style_3' &&
      headerStyle !== 'none');

  const variant: PageChromeVariant =
    headerStyle === 'none'
      ? 'none'
      : useBanxinHeader
        ? isModernBook
          ? 'modern_banxin'
          : 'classical_banxin'
        : 'borderless_header';

  const banxinLayout: BanxinLayoutKind =
    headerStyle === 'style_2'
      ? 'double_black_fishtail'
      : headerStyle === 'classical_3'
        ? 'classical_3'
        : headerStyle === 'tongzi'
          ? 'tongzi_outer'
          : headerStyle === 'tongzi_center'
            ? 'tongzi_center'
            : 'standard';

  const isSplitTongzi =
    banxinLayout === 'tongzi_outer' || banxinLayout === 'tongzi_center';

  // 古典二 / 筒子页 / 筒子页-居中 / 古典三统一使用实心黑栏或黑鱼尾（ADR-0126 / ADR-0132）
  const isWhiteFishtail =
    banxinLayout === 'standard' && layout.fishtailStyle === 'white';

  const outerSide: BanxinSide =
    banxinSide ?? (resolved.openDirection === 'left' ? 'right' : 'left');
  // 筒子页-居中将半版心置于内侧书脊边，双页摊开时在中缝拼合为完整黑鱼尾版心
  const effectiveBanxinSide: BanxinSide =
    mirrorCenterTongzi && banxinLayout === 'tongzi_center'
      ? outerSide === 'left'
        ? 'right'
        : 'left'
      : outerSide;
  const railOnLeft = effectiveBanxinSide === 'left';

  return {
    headerStyle,
    isModernBook,
    variant,
    banxinLayout,
    isSplitTongzi,
    isWhiteFishtail,
    outerSide,
    effectiveBanxinSide,
    railOnLeft,
  };
}

/**
 * Computes a fitted vertical-rl font size so a single upright column never
 * wraps or overflows `maxSpanPx` (shared across preview & article editor).
 */
export function calcVerticalFontSize(
  text: string,
  basePx: number,
  maxPx: number,
  maxSpanPx: number,
  minPx = 8,
): number {
  const len = Array.from(text.trim()).length;
  if (len <= 0) return basePx;
  const fitted = Math.floor(maxSpanPx / (len * 1.18));
  return Math.max(minPx, Math.min(maxPx, Math.min(basePx, fitted)));
}

/**
 * Resolves all Banxin / header / borderless chrome text & style flags for either
 * a compiled book page (`page` + `book`) or lightweight Puwen editor metadata.
 */
export function resolvePageChromeSpec(
  options: ResolvePageChromeOptions,
): PageChromeSpec {
  const { layout, banxinSide } = options;
  const isCompiled = 'page' in options;
  const mirrorCenterTongzi =
    options.mirrorCenterTongzi ?? (isCompiled ? true : false);
  const kind = resolveHeaderKind(layout, banxinSide, mirrorCenterTongzi);

  const showHeaderName = layout.showHeaderName !== false;
  const showHallName = layout.showHallName !== false;

  if (!isCompiled) {
    const rawHeaderName = options.bookName.trim();
    const rawHallName = options.hallName.trim();
    const resolvedVolume = options.volumeNo.trim();
    const articleTitle = options.articleTitle.trim();
    const pageNo = Math.max(1, options.pageNo);
    const pageCode =
      layout.pageNumberStyle === 'arabic'
        ? String(pageNo)
        : formatBanxinPageNumber(pageNo);
    const pageNumberLabel = formatPageNumberLabel(
      pageNo,
      layout.pageNumberStyle,
    );
    const banxinText = formatBanxinText({
      bookName: rawHeaderName,
      volumeNo: resolvedVolume,
      pageNo,
      hallName: rawHallName,
      showHeaderName,
      showHallName,
      pageNumberStyle: layout.pageNumberStyle,
    });

    return {
      variant: kind.variant,
      headerStyle: kind.headerStyle,
      banxinLayout: kind.banxinLayout,
      isSplitTongzi: kind.isSplitTongzi,
      isModernBook: kind.isModernBook,
      isWhiteFishtail: kind.isWhiteFishtail,
      effectiveBanxinSide: kind.effectiveBanxinSide,
      railOnLeft: kind.railOnLeft,
      borderStyle: layout.borderStyle,
      banxinText,
      headerNameText: showHeaderName ? rawHeaderName : '',
      hallNameText: showHallName ? rawHallName : '',
      showHeaderName,
      showHallName,
      middleVolumeNo: resolvedVolume,
      middleBodyText: articleTitle,
      middleCombinedText: [resolvedVolume, articleTitle]
        .filter(Boolean)
        .join('·'),
      pageCode,
      pageNumberLabel,
      rightNavTitle: articleTitle,
    };
  }

  const { page, book, resolvedHall } = options;
  const rawHeaderName = (
    page.headerTitle ||
    book.headerName ||
    book.bookName ||
    ''
  ).trim();
  const rawHallName = (
    page.hallName ||
    book.hallName ||
    resolvedHall ||
    ''
  ).trim();
  const resolvedVolume = (book.volumeNo ?? '').trim();
  const rightNavTitle = derivePageBanxinNavTitle(page);
  const alwaysShowDetail =
    page.type === 'lineage_table' ||
    page.type === 'lineage_tree' ||
    page.type === 'lineage_index';

  const isEulerRegisterWithWindowTitle =
    page.type === 'lineage_table' &&
    Boolean(page.eulerGridPage?.windowRangeTitle);
  const isTocPage = page.type === 'toc';
  const midParts = formatBanxinMiddleParts({
    railOnLeft:
      kind.variant === 'classical_banxin' ? true : kind.outerSide === 'left',
    mode: kind.variant === 'classical_banxin' ? 'single' : 'spread',
    volumeNo: resolvedVolume,
    chapterTitle:
      isEulerRegisterWithWindowTitle || isTocPage
        ? ''
        : page.eyebrowTitle || page.chapterTitle,
    articleTitle: isTocPage ? '' : page.banxinTitle || page.title,
    rightNavTitle,
    alwaysShowDetail,
  });

  const omitPageNo = isUnnumberedBookPage(page);
  const pageCode = omitPageNo
    ? ''
    : layout.pageNumberStyle === 'arabic'
      ? kind.isModernBook
        ? String(page.pageNo)
        : String(page.pageNo).padStart(3, '0')
      : formatBanxinPageNumber(page.pageNo);

  const pageNumberLabel = omitPageNo
    ? ''
    : formatPageNumberLabel(page.pageNo, layout.pageNumberStyle);

  const banxinText = formatBanxinText({
    bookName: rawHeaderName,
    volumeNo: resolvedVolume,
    pageNo: page.pageNo,
    hallName: rawHallName,
    showHeaderName,
    showHallName,
    pageNumberStyle: layout.pageNumberStyle,
    omitPageNo,
  });

  return {
    variant: kind.variant,
    headerStyle: kind.headerStyle,
    banxinLayout: kind.banxinLayout,
    isSplitTongzi: kind.isSplitTongzi,
    isModernBook: kind.isModernBook,
    isWhiteFishtail: kind.isWhiteFishtail,
    effectiveBanxinSide: kind.effectiveBanxinSide,
    railOnLeft: kind.railOnLeft,
    borderStyle: layout.borderStyle,
    banxinText,
    headerNameText: showHeaderName ? rawHeaderName : '',
    hallNameText: showHallName ? rawHallName : '',
    showHeaderName,
    showHallName,
    middleVolumeNo: midParts.volumeNo,
    middleBodyText: midParts.bodyText,
    middleCombinedText: [midParts.volumeNo, midParts.bodyText]
      .filter(Boolean)
      .join('·'),
    pageCode,
    pageNumberLabel,
    rightNavTitle,
  };
}

/**
 * Single source of truth for outer frame, inner inset, banxin rail, modern
 * single-line header/footer strips, and usable prose content box in pixels at
 * `pxPerMm` (96dpi for editor/DOM, render DPI for Canvas PDF).
 */
export function resolvePageChromeGeometry(options: {
  layout: BookLayoutConfig;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  banxinSide?: BanxinSide;
  /** Set false in single-column article editor so tongzi_center stays pinned. */
  mirrorCenterTongzi?: boolean;
}): PageChromeGeometry {
  const {
    layout,
    widthPx,
    heightPx,
    pxPerMm,
    banxinSide,
    mirrorCenterTongzi = true,
  } = options;
  const kind = resolveHeaderKind(layout, banxinSide, mirrorCenterTongzi);
  const edgeMarginsMm = resolvePageEdgeMarginsMm(layout, banxinSide);
  const marginLeftPx = Math.round(edgeMarginsMm.leftMm * pxPerMm);
  const marginRightPx = Math.round(edgeMarginsMm.rightMm * pxPerMm);
  const marginTopPx = Math.round(edgeMarginsMm.topMm * pxPerMm);
  const marginBottomPx = Math.round(edgeMarginsMm.bottomMm * pxPerMm);

  const frameRect: PageChromeRect = {
    x: marginLeftPx,
    y: marginTopPx,
    w: Math.max(40, widthPx - marginLeftPx - marginRightPx),
    h: Math.max(40, heightPx - marginTopPx - marginBottomPx),
  };

  if (kind.headerStyle === 'none') {
    const noneBorderPadPx =
      layout.borderStyle !== 'none' ? resolveNoneBorderPadPx(pxPerMm) : 0;
    const contentBox: ContentBox = {
      x: frameRect.x + noneBorderPadPx,
      y: frameRect.y + noneBorderPadPx,
      w: Math.max(40, frameRect.w - noneBorderPadPx * 2),
      h: Math.max(40, frameRect.h - noneBorderPadPx * 2),
    };
    return {
      variant: kind.variant,
      headerStyle: kind.headerStyle,
      banxinLayout: kind.banxinLayout,
      isSplitTongzi: false,
      outerSide: kind.outerSide,
      effectiveBanxinSide: kind.effectiveBanxinSide,
      railOnLeft: kind.railOnLeft,
      edgeMarginsMm,
      marginLeftPx,
      marginRightPx,
      marginTopPx,
      marginBottomPx,
      frameRect,
      innerInsetPx: 0,
      innerRect: frameRect,
      railWidthPx: 0,
      railRect: null,
      contentPadPx: 0,
      noneBorderPadPx,
      style3: null,
      contentBox,
    };
  }

  if (kind.headerStyle === 'style_3') {
    const frameInsetPx =
      layout.borderStyle !== 'none' ? Math.round(pxPerMm * 4.5) : 0;
    const headerFontPx = ptToPx(9.5, pxPerMm);
    const metaFontPx = ptToPx(8.8, pxPerMm);
    const leftX = marginLeftPx + frameInsetPx;
    const rightX = widthPx - marginRightPx - frameInsetPx;
    const topY = marginTopPx + frameInsetPx + Math.round(headerFontPx * 0.85);
    const botY =
      heightPx - marginBottomPx - frameInsetPx - Math.round(metaFontPx * 0.2);
    const ruleY = topY + Math.round(headerFontPx * 0.65);
    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    const contentTop = ruleY + Math.round(pxPerMm * 4.5);
    const contentBottom = footerRuleY - Math.round(pxPerMm * 3.5);
    const contentBox: ContentBox = {
      x: leftX,
      y: contentTop,
      w: Math.max(40, rightX - leftX),
      h: Math.max(40, contentBottom - contentTop),
    };
    const style3: PageChromeStyle3Geometry = {
      frameInsetPx,
      headerFontPx,
      metaFontPx,
      leftX,
      rightX,
      topY,
      botY,
      ruleY,
      footerRuleY,
      headerStripPx: Math.max(0, contentTop - marginTopPx),
      footerStripPx: Math.max(0, heightPx - marginBottomPx - contentBottom),
    };
    return {
      variant: kind.variant,
      headerStyle: kind.headerStyle,
      banxinLayout: kind.banxinLayout,
      isSplitTongzi: false,
      outerSide: kind.outerSide,
      effectiveBanxinSide: kind.effectiveBanxinSide,
      railOnLeft: kind.railOnLeft,
      edgeMarginsMm,
      marginLeftPx,
      marginRightPx,
      marginTopPx,
      marginBottomPx,
      frameRect,
      innerInsetPx: frameInsetPx,
      innerRect: {
        x: leftX,
        y: marginTopPx + frameInsetPx,
        w: Math.max(40, rightX - leftX),
        h: Math.max(40, frameRect.h - frameInsetPx * 2),
      },
      railWidthPx: 0,
      railRect: null,
      contentPadPx: 0,
      noneBorderPadPx: 0,
      style3,
      contentBox,
    };
  }

  const innerInsetPx = resolveClassicInnerInsetPx(pxPerMm);
  const innerRect: PageChromeRect = {
    x: frameRect.x + innerInsetPx,
    y: frameRect.y + innerInsetPx,
    w: Math.max(20, frameRect.w - innerInsetPx * 2),
    h: Math.max(20, frameRect.h - innerInsetPx * 2),
  };
  const railWidthPx = kind.isSplitTongzi
    ? Math.round(widthPx * 0.044)
    : Math.round(widthPx * 0.064);
  const railX = kind.railOnLeft
    ? innerRect.x
    : innerRect.x + innerRect.w - railWidthPx;
  const railRect: PageChromeRect = {
    x: railX,
    y: innerRect.y,
    w: railWidthPx,
    h: innerRect.h,
  };
  const contentPadPx = Math.round(widthPx * 0.022);
  const contentX = kind.railOnLeft
    ? railX + railWidthPx + contentPadPx
    : innerRect.x + contentPadPx;
  const contentW = Math.max(20, innerRect.w - railWidthPx - contentPadPx * 2);
  const contentBox: ContentBox = {
    x: contentX,
    y: innerRect.y + contentPadPx,
    w: contentW,
    h: Math.max(20, innerRect.h - contentPadPx * 2),
  };

  return {
    variant: kind.variant,
    headerStyle: kind.headerStyle,
    banxinLayout: kind.banxinLayout,
    isSplitTongzi: kind.isSplitTongzi,
    outerSide: kind.outerSide,
    effectiveBanxinSide: kind.effectiveBanxinSide,
    railOnLeft: kind.railOnLeft,
    edgeMarginsMm,
    marginLeftPx,
    marginRightPx,
    marginTopPx,
    marginBottomPx,
    frameRect,
    innerInsetPx,
    innerRect,
    railWidthPx,
    railRect,
    contentPadPx,
    noneBorderPadPx: 0,
    style3: null,
    contentBox,
  };
}

/**
 * Convenience alias returning the usable prose/lineage content box from
 * `resolvePageChromeGeometry`.
 */
export function computePageContentBox(
  w: number,
  h: number,
  layout: BookLayoutConfig,
  pxPerMm: number,
  banxinSide?: BanxinSide,
): ContentBox {
  return resolvePageChromeGeometry({
    layout,
    widthPx: w,
    heightPx: h,
    pxPerMm,
    banxinSide,
  }).contentBox;
}
