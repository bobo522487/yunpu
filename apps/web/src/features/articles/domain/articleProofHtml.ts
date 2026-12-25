import {
  extractArticleWritingModeOverride,
  resolveArticleWritingDirection,
  type BookLayoutConfigInput,
} from '@yunpu/shared';
import type { JSONContent } from '@tiptap/core';
import {
  BANXIN_SERIF_FONT_STACK,
  escapeProofHtml,
  getTraditionalBanxinCss,
  renderTraditionalBanxinRailHtml,
} from '@/lib/banxinTypography';
import { contentJsonToHtml } from './articleContentCodec';
import {
  ARTICLE_PAGE_SPEC,
  computeArticlePages,
  type MeasuredPagePlan,
} from './articlePagination';

export { getTraditionalBanxinCss, renderTraditionalBanxinRailHtml };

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
  layout?: Pick<
    BookLayoutConfigInput,
    'articleDirection' | 'bindingStyle' | 'headerStyle'
  > | null;
  mode?: 'proof' | 'print';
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
  const docWritingMode = resolveArticleWritingDirection(
    options.layout,
    extractArticleWritingModeOverride(options.contentJson),
  );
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
          ? `<h1 class="article-proof-title">${escapeProofHtml(articleTitle)}</h1>`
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
  <title>${escapeProofHtml(bookName)} · ${escapeProofHtml(articleTitle)}</title>
  <style>
    body {
      margin: 0;
      padding: 28px 16px;
      background: #e9e6df;
      font-family: ${BANXIN_SERIF_FONT_STACK};
      color: #111827;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    ${getTraditionalBanxinCss(ARTICLE_PAGE_SPEC)}
    ${printCss}
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}
