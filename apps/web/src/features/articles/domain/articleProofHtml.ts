import type { JSONContent } from '@tiptap/core';
import { formatBanxinPageNumber } from '../../books/bookFormat';
import { contentJsonToHtml } from './articleContentCodec';
import {
  ARTICLE_PAGE_SPEC,
  computeArticlePages,
  type MeasuredPagePlan,
} from './articlePagination';

export type ProofTextOrientation = 'horizontal' | 'vertical';

export interface ArticleProofOptions {
  bookName: string;
  volumeNo?: string;
  articleTitle: string;
  hallName?: string;
  contentJson?: JSONContent;
  /** Exact DOM-measured page slices from BlockPagination for 1:1 WYSIWYG parity */
  pageSlices?: MeasuredPagePlan['slices'];
  orientation?: ProofTextOrientation;
  mode?: 'proof' | 'print';
}

function escapeHtml(raw: string): string {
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
 * Inner content pane matches ARTICLE_PAGE_SPEC (560x860px + 32px/34px padding)
 * pixel-for-pixel with WordArticleEditor Edit mode.
 */
export function getTraditionalBanxinCss(): string {
  const outerW =
    52 + ARTICLE_PAGE_SPEC.innerWidthPx + ARTICLE_PAGE_SPEC.padXPx * 2 + 38;
  const outerH =
    ARTICLE_PAGE_SPEC.innerHeightPx + ARTICLE_PAGE_SPEC.padYPx * 2 + 56;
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
      font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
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
      font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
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
      padding: ${ARTICLE_PAGE_SPEC.padYPx}px ${ARTICLE_PAGE_SPEC.padXPx}px;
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
      font-size: 16px;
      line-height: 1.9;
      color: #1f2937;
    }
    .article-proof-body p {
      margin: 0 0 0.75em;
      text-indent: 2em;
    }
    .article-proof-body h1,
    .article-proof-body h2,
    .article-proof-body h3 {
      font-weight: 700;
      margin: 0.9em 0 0.5em;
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
  pageNumberStyle?: 'chinese' | 'arabic';
}): string {
  const pageCode =
    params.pageNumberStyle === 'arabic'
      ? String(Math.max(1, Math.floor(params.pageNo || 1))).padStart(3, '0')
      : formatBanxinPageNumber(params.pageNo);
  const safeBook = escapeHtml(params.bookName || '家族族谱');
  const safeVol = escapeHtml(params.volumeNo || '卷一');
  const safeArticle = escapeHtml(params.articleLabel || '');
  const safeHall = escapeHtml(params.hallName || '宗祠堂号');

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

/**
 * Slices a TipTap JSON document into discrete per-page JSONContent slices.
 * Prefers exact DOM-measured `pageSlices` from `BlockPagination` for 1:1
 * Edit === Preview parity; falls back to `computeArticlePages` when headless.
 */
export function sliceArticleDocIntoPages(
  doc: JSONContent | undefined,
  measuredSlices?: MeasuredPagePlan['slices'],
): Array<{ pageNumber: number; doc: JSONContent }> {
  const blocks = Array.isArray(doc?.content) ? doc.content : [];
  if (blocks.length === 0) {
    return [{ pageNumber: 1, doc: { type: 'doc', content: [] } }];
  }

  const slices =
    measuredSlices && measuredSlices.length > 0
      ? measuredSlices
      : computeArticlePages(doc);

  return slices.map((slice) => {
    const pageBlocks = blocks
      .slice(slice.startBlockIndex, slice.endBlockIndex)
      .filter((b) => b.type !== 'pageBreak');
    return {
      pageNumber: slice.pageNumber,
      doc: { type: 'doc', content: pageBlocks },
    };
  });
}

/**
 * Generates the single-source-of-truth print/PDF HTML document for an article,
 * used identically in both the Preview iframe and browser Print/Save-as-PDF.
 */
export function generateArticleProofHtml(options: ArticleProofOptions): string {
  const docWritingMode =
    options.contentJson?.attrs?.writingMode === 'vertical'
      ? 'vertical'
      : 'horizontal';
  const orientation = options.orientation ?? docWritingMode;
  const mode = options.mode ?? 'proof';
  const bookName = options.bookName.trim() || '家族族谱';
  const volumeNo = options.volumeNo?.trim() || '卷一';
  const articleTitle = options.articleTitle.trim() || '未命名谱文';
  const hallName = options.hallName?.trim() || '家族堂号';

  const pageSlices = sliceArticleDocIntoPages(
    options.contentJson,
    options.pageSlices,
  );

  const pagesHtml = pageSlices
    .map((slice) => {
      const bodyHtml = contentJsonToHtml(slice.doc);
      const railHtml = renderTraditionalBanxinRailHtml({
        bookName,
        volumeNo,
        articleLabel: articleTitle,
        pageNo: slice.pageNumber,
        hallName,
      });

      const titleBlock =
        slice.pageNumber === 1
          ? `<h1 class="article-proof-title">${escapeHtml(articleTitle)}</h1>`
          : '';

      return `<section class="banxin-page-shell" data-page="${slice.pageNumber}">
        <div class="banxin-outer-frame">
          ${railHtml}
          <div class="banxin-content-pane ${orientation === 'vertical' ? 'is-vertical' : 'is-horizontal'}">
            ${titleBlock}
            <div class="article-proof-body">${bodyHtml}</div>
          </div>
        </div>
      </section>`;
    })
    .join('\n');

  const printCss =
    mode === 'print'
      ? `
    @page {
      size: A4 portrait;
      margin: 10mm;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .banxin-page-shell { margin: 0 auto; box-shadow: none; width: 100%; height: 277mm; }
    }`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(bookName)} · ${escapeHtml(articleTitle)}</title>
  <style>
    body {
      margin: 0;
      padding: 28px 16px;
      background: #e9e6df;
      font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
      color: #111827;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    ${getTraditionalBanxinCss()}
    ${printCss}
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}
