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
import { resolveBookLayoutOptions } from './bookLayoutPresets';

/**
 * Deep module resolving all Banxin (版心) and borderless header/footer chrome
 * decisions (ADR-0112, ADR-0114 & ADR-0126) behind a single pure interface
 * shared by the React DOM adapter (`CompiledPageRenderer.tsx`) and Canvas PDF
 * adapter (`pdfChromeRenderer.ts`).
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

export function resolvePageChromeSpec(options: {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  banxinSide?: BanxinSide;
}): PageChromeSpec {
  const { page, book, layout, resolvedHall, banxinSide } = options;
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

  // 古典二 / 筒子页 / 筒子页-居中 统一使用实心黑鱼尾（ADR-0126）
  const isWhiteFishtail =
    banxinLayout === 'standard' && layout.fishtailStyle === 'white';

  const outerSide: BanxinSide =
    banxinSide ?? (resolved.openDirection === 'left' ? 'right' : 'left');
  // 筒子页-居中将半版心置于内侧书脊边，双页摊开时在中缝拼合为完整黑鱼尾版心
  const effectiveBanxinSide: BanxinSide =
    banxinLayout === 'tongzi_center'
      ? outerSide === 'left'
        ? 'right'
        : 'left'
      : outerSide;
  const railOnLeft = effectiveBanxinSide === 'left';

  const showHeaderName = layout.showHeaderName !== false;
  const showHallName = layout.showHallName !== false;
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

  const midParts = formatBanxinMiddleParts({
    railOnLeft: variant === 'classical_banxin' ? true : outerSide === 'left',
    mode: variant === 'classical_banxin' ? 'single' : 'spread',
    volumeNo: resolvedVolume,
    chapterTitle: page.eyebrowTitle || page.chapterTitle,
    articleTitle: page.banxinTitle || page.title,
    rightNavTitle,
  });

  const pageCode =
    layout.pageNumberStyle === 'arabic'
      ? isModernBook
        ? String(page.pageNo)
        : String(page.pageNo).padStart(3, '0')
      : formatBanxinPageNumber(page.pageNo);

  const pageNumberLabel = formatPageNumberLabel(
    page.pageNo,
    layout.pageNumberStyle,
  );

  const banxinText = formatBanxinText({
    bookName: rawHeaderName,
    volumeNo: resolvedVolume,
    pageNo: page.pageNo,
    hallName: rawHallName,
    showHeaderName,
    showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  return {
    variant,
    headerStyle,
    banxinLayout,
    isSplitTongzi,
    isModernBook,
    isWhiteFishtail,
    effectiveBanxinSide,
    railOnLeft,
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
      .join(' · '),
    pageCode,
    pageNumberLabel,
    rightNavTitle,
  };
}
