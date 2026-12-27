import { computePageContentBox } from './banxinChromeModel';
import type { BookLayoutConfig, CompiledPage } from '../types';
import { articleBlocksToHtml, htmlToArticleBlocks } from './bookArticleBlocks';
import { resolveArticleEffectiveLayout } from './bookArticleLayoutOverride';
import { type ImageAspectRatioMap, splitArticleBlocksToFit } from './bookArticleSplitter';
import {
  reconcileSpreadTierPlaques,
  resolvePageBanxinSide,
} from './bookFlipReaderModel';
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

    // Coalesce contiguous pre-split pages of the same article so re-pagination at a
    // different pxPerMm (e.g. 96dpi compile -> 7px/mm print metrics) never isolates a
    // 1-column overflow orphan page ahead of untouched continuation pages (ADR-0185).
    const group: CompiledPage[] = [page];
    if (page.sourceNodeId) {
      while (i + group.length < pages.length) {
        const next = pages[i + group.length];
        if (
          next.type !== 'article' ||
          !next.contentHtml ||
          next.sourceNodeId !== page.sourceNodeId ||
          next.sectionCode !== page.sectionCode ||
          Boolean((next.title || '').trim()) ||
          (next.writingDirection ?? null) !== (page.writingDirection ?? null)
        ) {
          break;
        }
        group.push(next);
      }
      i += group.length - 1;
    }

    const mergedBlocks = [...blocks];
    for (let gIdx = 1; gIdx < group.length; gIdx += 1) {
      const nextBlocks = htmlToArticleBlocks(group[gIdx].contentHtml || '');
      if (nextBlocks.length === 0) continue;
      const prev = mergedBlocks[mergedBlocks.length - 1];
      const firstNext = nextBlocks[0];
      if (
        prev &&
        prev.kind === 'p' &&
        firstNext.kind === 'p' &&
        Boolean(firstNext.noIndent) &&
        !firstNext.listMarker &&
        Boolean(prev.isQuote) === Boolean(firstNext.isQuote) &&
        prev.align === firstNext.align &&
        prev.fontSizePx === firstNext.fontSizePx &&
        prev.fontFamily === firstNext.fontFamily &&
        prev.color === firstNext.color
      ) {
        const mergedText = prev.text + firstNext.text;
        const mergedRuns =
          prev.runs || firstNext.runs
            ? [
                ...(prev.runs ?? (prev.text ? [{ text: prev.text }] : [])),
                ...(firstNext.runs ??
                  (firstNext.text ? [{ text: firstNext.text }] : [])),
              ]
            : undefined;
        mergedBlocks[mergedBlocks.length - 1] = {
          ...prev,
          text: mergedText,
          ...(mergedRuns && mergedRuns.length > 0 ? { runs: mergedRuns } : {}),
        };
        mergedBlocks.push(...nextBlocks.slice(1));
      } else {
        mergedBlocks.push(...nextBlocks);
      }
    }

    const effectiveLayout = resolveArticleEffectiveLayout(
      layout,
      page.articleLayoutOverride,
    );
    const box = computePageContentBox(
      w,
      h,
      effectiveLayout,
      pxPerMm,
      resolvePageBanxinSide(
        expanded.length,
        Math.max(pages.length, expanded.length + 1),
        openDirection,
        pages,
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
      mergedBlocks,
      suppressTitle,
      effectiveLayout,
      pxPerMm,
      imageAspectRatios,
      page.writingDirection,
    );

    if (group.length === 1 && chunks.length <= 1) {
      expanded.push(page);
      if (!isUnnumbered) nextInteriorPageNo += 1;
      continue;
    }

    anyExpanded = true;
    if (!isUnnumbered) {
      for (let k = 1; k < group.length; k += 1) {
        oldToNewFirstPageNo.set(
          group[k].pageNo,
          newStartPageNo + Math.min(k, chunks.length - 1),
        );
      }
    }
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
  return remapBookCrossReferences(
    reconcileSpreadTierPlaques(expanded),
    oldToNewFirstPageNo,
    startPageNo,
  );
}
