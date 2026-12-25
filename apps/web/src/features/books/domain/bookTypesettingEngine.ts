import { computePageContentBox } from './banxinChromeModel';
import type { BookLayoutConfig, CompiledPage } from '../types';
import { articleBlocksToHtml, htmlToArticleBlocks } from './bookArticleBlocks';
import { type ImageAspectRatioMap, splitArticleBlocksToFit } from './bookArticleSplitter';
import { resolvePageBanxinSide } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import {
  isUnnumberedBookPage,
  isUnnumberedFrontBackPage,
  paginateLineageTableEntries,
  remapBookCrossReferences,
} from './bookPageNumbering';
import type { TextMeasurer } from './bookTextMeasurer';
import {
  shouldSuppressArticlePageTitle,
} from './bookTypesettingSpec';

/**
 * 谱书排版引擎门面协调器（P3-2A，无环 DAG 组装层）：
 * 向下整合 `bookTypesettingSpec`（规格与去重）、`bookArticleBlocks`（块级 HTML 编解码）、
 * `bookTextMeasurer`（字体与测量）、`bookArticleSplitter`（图文切割）及 `bookPageNumbering`（编号重映射）；
 * 对外保留原有全部导出契约，确保编译端与 PDF 端零破坏兼容。
 */

export * from './bookArticleBlocks';
export * from './bookArticleSplitter';
export * from './bookPageNumbering';
export * from './bookTextMeasurer';
export * from './bookTypesettingSpec';
export { computePageContentBox } from './banxinChromeModel';

export function paginateArticlePages(
  measurer: TextMeasurer,
  pages: CompiledPage[],
  layout: BookLayoutConfig,
  w: number,
  h: number,
  pxPerMm: number,
  imageAspectRatios?: ImageAspectRatioMap,
): CompiledPage[] {
  if (pages.length === 0) return pages;
  const resolvedOpts = resolveBookLayoutOptions(layout);
  const openDirection = resolvedOpts.openDirection;
  const startPageNo = resolvedOpts.startPageNo;
  const expanded: CompiledPage[] = [];
  const oldToNewFirstPageNo = new Map<number, number>();
  let nextInteriorPageNo = startPageNo;
  let anyExpanded = false;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (isUnnumberedFrontBackPage(page.type) || page.type === 'toc') {
      expanded.push(page);
      continue;
    }

    const isUnnumbered = isUnnumberedBookPage(page);
    const newStartPageNo = isUnnumbered ? expanded.length + 1 : nextInteriorPageNo;
    if (!isUnnumbered) {
      oldToNewFirstPageNo.set(page.pageNo, newStartPageNo);
    }

    if (page.type === 'lineage_table' && page.eulerGridPage) {
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    if (
      page.type === 'lineage_table' &&
      page.lineageEntries &&
      page.lineageEntries.length > 1
    ) {
      const chunks = paginateLineageTableEntries(
        page.lineageEntries,
        layout,
        resolvedOpts.showBiography,
        resolvedOpts.headerStyle === 'none',
      );
      if (chunks.length > 1) {
        anyExpanded = true;
        chunks.forEach((chunkEntries, idx) => {
          expanded.push({
            ...page,
            pageNo: newStartPageNo + idx,
            lineageEntries: chunkEntries,
          });
        });
        nextInteriorPageNo += chunks.length;
        continue;
      }
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    if (page.type !== 'article' || !page.contentHtml) {
      expanded.push(page);
      if (!isUnnumbered) nextInteriorPageNo += 1;
      continue;
    }

    const blocks = htmlToArticleBlocks(page.contentHtml);
    if (blocks.length === 0) {
      expanded.push(page);
      if (!isUnnumbered) nextInteriorPageNo += 1;
      continue;
    }

    const box = computePageContentBox(
      w,
      h,
      layout,
      pxPerMm,
      resolvePageBanxinSide(
        expanded.length,
        Math.max(pages.length, expanded.length + 1),
        openDirection,
      ),
    );
    const pageTitle = (page.title || '').trim();
    const pageAuthor = (page.author || '').trim();
    const suppressTitle = shouldSuppressArticlePageTitle(
      pageTitle,
      page.contentHtml,
    );

    const chunks = splitArticleBlocksToFit(
      measurer,
      box,
      pageTitle,
      pageAuthor,
      blocks,
      suppressTitle,
      layout,
      pxPerMm,
      imageAspectRatios,
      page.writingDirection,
    );

    if (chunks.length <= 1) {
      expanded.push(page);
      if (!isUnnumbered) nextInteriorPageNo += 1;
      continue;
    }

    anyExpanded = true;
    chunks.forEach((chunkBlocks, idx) => {
      expanded.push({
        ...page,
        pageNo: newStartPageNo + idx,
        title: idx === 0 ? page.title : '',
        author: idx === 0 ? page.author : undefined,
        contentHtml: articleBlocksToHtml(chunkBlocks),
        ...(page.writingDirection
          ? { writingDirection: page.writingDirection }
          : {}),
      });
    });
    if (!isUnnumbered) nextInteriorPageNo += chunks.length;
  }

  if (!anyExpanded) return pages;
  return remapBookCrossReferences(expanded, oldToNewFirstPageNo, startPageNo);
}
