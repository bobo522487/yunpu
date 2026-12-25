import { toChineseNumeral } from '@yunpu/genealogy-core';

/**
 * Shared traditional Chinese genealogy Banxin (版心) typography, numeral
 * formatting, publication font stacks, and fishtail rail HTML/CSS rendering.
 *
 * Lives below both `features/books` and `features/articles` so neither domain
 * imports from the other.
 */

export type PublicationFontFamily =
  | 'song'
  | 'hei'
  | 'zhaohua'
  | 'kinghwa'
  | 'kai'
  | 'fangsong';
export type BanxinPageNumberStyle = 'chinese' | 'arabic';
export type BanxinSide = 'left' | 'right';

export const BANXIN_SERIF_FONT_STACK =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", serif';

export function getPublicationFontStack(font: PublicationFontFamily): string {
  switch (font) {
    case 'zhaohua':
      return '"ZhaohuaMinA Bold", "ZhaohuaMinA", "Noto Serif SC", "Songti SC", serif';
    case 'kinghwa':
      return '"KingHwa_OldSong", "Noto Serif SC", "Songti SC", serif';
    case 'kai':
      return '"LXGW WenKai GB", "Kaiti SC", "STKaiti", "KaiTi", serif';
    case 'hei':
      return '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    case 'fangsong':
    case 'song':
    default:
      return BANXIN_SERIF_FONT_STACK;
  }
}

export interface BanxinPageGeometry {
  innerWidthPx: number;
  innerHeightPx: number;
  padXPx: number;
  padYPx: number;
}

/**
 * Default Banxin content pane geometry shared by Article PDF Proof and Book
 * thread-binding Proof (matches ARTICLE_PAGE_SPEC pixel-for-pixel).
 */
export const DEFAULT_BANXIN_PAGE_GEOMETRY: Readonly<BanxinPageGeometry> = {
  innerWidthPx: 560,
  innerHeightPx: 860,
  padXPx: 34,
  padYPx: 32,
};

const BANXIN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export { toChineseNumeral };

/**
 * Formats page numbers in traditional Chinese genealogy Banxin style:
 * 1 -> "〇〇一", 12 -> "〇一二", 105 -> "一〇五".
 */
export function formatBanxinPageNumber(pageNo: number): string {
  const safe = Number.isFinite(pageNo) && pageNo > 0 ? Math.floor(pageNo) : 1;
  const padded = String(safe).padStart(3, '0');
  return Array.from(padded)
    .map((ch) => BANXIN_DIGITS[Number(ch)] ?? ch)
    .join('');
}

/**
 * Builds the canonical traditional genealogy Banxin (版心) running string,
 * e.g. "张氏族谱卷一〇〇一百忍堂".
 */
export function formatBanxinText(options: {
  bookName?: string;
  volumeNo?: string;
  pageNo: number;
  hallName?: string;
  showHeaderName?: boolean;
  showHallName?: boolean;
  pageNumberStyle?: BanxinPageNumberStyle;
  omitPageNo?: boolean;
}): string {
  const bookPart =
    options.showHeaderName === false ? '' : (options.bookName ?? '').trim();
  const volPart =
    options.showHeaderName === false ? '' : (options.volumeNo ?? '').trim();
  const pagePart = options.omitPageNo
    ? ''
    : options.pageNumberStyle === 'arabic'
      ? String(Math.max(1, Math.floor(options.pageNo || 1))).padStart(3, '0')
      : formatBanxinPageNumber(options.pageNo);
  const hallPart =
    options.showHallName === false ? '' : (options.hallName ?? '').trim();
  return `${bookPart}${volPart}${pagePart}${hallPart}`;
}

export function formatPageNumberLabel(
  pageNo: number,
  style: BanxinPageNumberStyle,
): string {
  const safeNo = Number.isFinite(pageNo) && pageNo > 0 ? Math.trunc(pageNo) : 1;
  if (style === 'arabic') return String(safeNo);
  return toChineseNumeral(safeNo);
}

export function escapeProofHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Shared CSS for the authentic left-side double-black-frame fishtail Banxin
 * (版心) + double outer border frame used across both Article PDF Preview and
 * Book PDF Proof (ADR-0059 & ADR-0060).
 */
export function getTraditionalBanxinCss(
  geometry: BanxinPageGeometry = DEFAULT_BANXIN_PAGE_GEOMETRY,
): string {
  const outerW = 52 + geometry.innerWidthPx + geometry.padXPx * 2 + 38;
  const outerH = geometry.innerHeightPx + geometry.padYPx * 2 + 56;
  return `
    .banxin-page-shell {
      width: ${outerW}px;
      height: ${outerH}px;
      margin: 0 auto 24px;
      background: #ffffff;
      padding: 24px 28px 24px 0;
      box-sizing: border-box;
      display: flex;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.1);
      page-break-after: always;
      break-after: page;
    }
    .banxin-outer-frame {
      flex: 1;
      display: flex;
      flex-direction: row;
      border-top: 4px double #111827;
      border-right: 4px double #111827;
      border-bottom: 4px double #111827;
      border-left: 1.5px solid #111827;
      box-sizing: border-box;
      min-width: 0;
      min-height: 0;
    }
    .banxin-rail {
      width: 52px;
      flex-shrink: 0;
      border-right: 1.5px solid #111827;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      justify-content: space-between;
      box-sizing: border-box;
      background: #ffffff;
      font-family: ${BANXIN_SERIF_FONT_STACK};
    }
    .banxin-black-box {
      position: relative;
      background: #111827;
      padding: 14px 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
    }
    .banxin-black-box-top {
      min-height: 190px;
      border-bottom: 1px solid #111827;
    }
    .banxin-black-box-bottom {
      min-height: 155px;
      border-top: 1px solid #111827;
    }
    .banxin-white-plaque {
      width: 100%;
      height: 100%;
      min-height: 120px;
      background: #ffffff;
      clip-path: polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px 2px;
      box-sizing: border-box;
    }
    .banxin-plaque-text {
      writing-mode: vertical-rl;
      text-orientation: upright;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 4px;
      color: #111827;
      line-height: 1;
    }
    .banxin-mid {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 16px 4px 14px;
      box-sizing: border-box;
      min-height: 0;
    }
    .banxin-mid-upper {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .banxin-volume {
      writing-mode: vertical-rl;
      text-orientation: upright;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 3px;
      color: #111827;
      line-height: 1;
    }
    .banxin-article-label {
      writing-mode: vertical-rl;
      text-orientation: upright;
      font-family: ${BANXIN_SERIF_FONT_STACK};
      font-size: 14px;
      font-weight: 500;
      line-height: 1.25;
      letter-spacing: 3px;
      color: #111827;
      max-height: 220px;
      overflow: hidden;
    }
    .banxin-page-code {
      writing-mode: vertical-rl;
      text-orientation: upright;
      font-size: 12px;
      letter-spacing: 2px;
      color: #111827;
      padding-bottom: 4px;
    }
    .banxin-content-pane {
      flex: 1;
      min-width: 0;
      min-height: 0;
      padding: ${geometry.padYPx}px ${geometry.padXPx}px;
      box-sizing: border-box;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .banxin-content-pane.is-vertical {
      writing-mode: vertical-rl;
      text-orientation: upright;
    }
    .banxin-content-pane.is-vertical .article-proof-title {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 6px;
      margin: 0 0 0 24px;
      text-align: center;
    }
    .banxin-content-pane.is-horizontal .article-proof-title {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 4px;
      margin: 0 0 20px 0;
      padding-bottom: 14px;
      border-bottom: 1px solid #e5e7eb;
      text-align: center;
    }
    .article-proof-body {
      font-family: 'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif;
      font-size: 19px;
      line-height: 1.85;
      color: #1f2937;
    }
    .article-proof-body p {
      margin: 0 0 0.75em;
      text-indent: 2em;
    }
    .article-proof-body h1,
    .article-proof-body h2,
    .article-proof-body h3 {
      font-family: 'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
      font-weight: 700;
      text-indent: 0;
      margin: 0.85em 0 0.45em;
    }
    .article-proof-body h1 {
      font-size: 29px;
      line-height: 1.35;
    }
    .article-proof-body h2 {
      font-size: 21px;
      line-height: 1.4;
    }
    .article-proof-body h3 {
      font-size: 20px;
      line-height: 1.45;
    }
    .article-proof-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.8em 0;
      font-size: 13px;
    }
    .article-proof-body th,
    .article-proof-body td {
      border: 1px solid #374151;
      padding: 5px 8px;
    }
    .article-proof-body figure {
      margin: 12px auto;
      text-align: center;
    }
    .article-proof-body img {
      max-width: 100%;
      height: auto;
    }
  `;
}

/**
 * Renders the left-side vertical Banxin rail HTML matching the traditional
 * double-black-frame fishtail layout (e.g. 张氏族谱 / 卷一 / 谱文01 / 〇〇一 / 百忍堂).
 */
export function renderTraditionalBanxinRailHtml(params: {
  bookName: string;
  volumeNo: string;
  articleLabel: string;
  pageNo: number;
  hallName: string;
  pageNumberStyle?: BanxinPageNumberStyle;
}): string {
  const pageCode =
    params.pageNumberStyle === 'arabic'
      ? String(Math.max(1, Math.floor(params.pageNo || 1))).padStart(3, '0')
      : formatBanxinPageNumber(params.pageNo);
  const safeBook = escapeProofHtml(params.bookName || '家族族谱');
  const safeVol = escapeProofHtml(params.volumeNo || '卷一');
  const safeArticle = escapeProofHtml(params.articleLabel || '');
  const safeHall = escapeProofHtml(params.hallName || '宗祠堂号');

  return `<aside class="banxin-rail" aria-label="古籍版心">
    <div class="banxin-black-box banxin-black-box-top">
      <div class="banxin-white-plaque">
        <span class="banxin-plaque-text">${safeBook}</span>
      </div>
    </div>
    <div class="banxin-mid">
      <div class="banxin-mid-upper">
        <span class="banxin-volume">${safeVol}</span>
        ${safeArticle ? `<span class="banxin-article-label">${safeArticle}</span>` : ''}
      </div>
      <span class="banxin-page-code">${pageCode}</span>
    </div>
    <div class="banxin-black-box banxin-black-box-bottom">
      <div class="banxin-white-plaque">
        <span class="banxin-plaque-text">${safeHall}</span>
      </div>
    </div>
  </aside>`;
}
