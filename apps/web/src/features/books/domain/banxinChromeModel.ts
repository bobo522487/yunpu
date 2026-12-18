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
 * decisions (ADR-0112 & ADR-0114) behind a single pure interface shared by the
 * React DOM adapter (`CompiledPageRenderer.tsx`) and Canvas PDF adapter
 * (`bookPdfGenerator.ts`).
 */

export type PageChromeVariant =
  | 'modern_banxin'
  | 'classical_banxin'
  | 'borderless_header';

export interface PageChromeSpec {
  variant: PageChromeVariant;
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
  const isModernBook = layout.lineageStyle === 'modern_double';
  const useBanxinHeader =
    resolved.headerStyle === 'style_1' ||
    resolved.headerStyle === 'style_2' ||
    (layout.bindingStyle === 'thread' && resolved.headerStyle !== 'style_3');

  const variant: PageChromeVariant = useBanxinHeader
    ? isModernBook
      ? 'modern_banxin'
      : 'classical_banxin'
    : 'borderless_header';

  const isWhiteFishtail = resolved.headerStyle === 'style_2';
  const effectiveBanxinSide: BanxinSide =
    banxinSide ?? (resolved.openDirection === 'left' ? 'right' : 'left');
  const railOnLeft = effectiveBanxinSide === 'left';

  const showHeaderName = layout.showHeaderName !== false;
  const showHallName = layout.showHallName !== false;
  const rawHeaderName = (page.headerTitle || book.headerName || book.bookName || '').trim();
  const rawHallName = (page.hallName || book.hallName || resolvedHall || '').trim();
  const resolvedVolume = (book.volumeNo ?? '').trim();
  const rightNavTitle = derivePageBanxinNavTitle(page);

  const midParts = formatBanxinMiddleParts({
    railOnLeft: variant === 'classical_banxin' ? true : railOnLeft,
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

  const pageNumberLabel = formatPageNumberLabel(page.pageNo, layout.pageNumberStyle);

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
    middleCombinedText: [midParts.volumeNo, midParts.bodyText].filter(Boolean).join(' · '),
    pageCode,
    pageNumberLabel,
    rightNavTitle,
  };
}
