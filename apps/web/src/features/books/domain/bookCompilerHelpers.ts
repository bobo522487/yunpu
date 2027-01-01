import type { TreeItem } from '../../../components/common/Tree/types';
import { findTreeNode } from '../../../lib/treeOps';
import {
  computeWordCount,
  extractPlainTextFromHtml,
} from '../../articles/articleData';
import type { PersonDto } from '../../lineage/api';
import {
  normalizeArticleLayoutOverride,
  resolveArticleEffectiveLayout,
} from './bookArticleLayoutOverride';
import type {
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookWritingDirection,
} from '@yunpu/shared';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import { buildBookLineagePlan } from './bookLineageOrdering';
import { reconcileSpreadTierPlaques } from './bookFlipReaderModel';
import {
  applyBookStartPageNumbering,
  isUnnumberedBookPage,
  remapCompiledPageCrossRefs,
  type TocPageCapacity,
} from './bookPageNumbering';
import { sortIndexRowsByGeneration } from './bookIndexLayout';
import { sortIndexRowsGlobally } from './chineseIndexGrouper';
import type {
  ArticleLayoutOverride,
  BookLayoutConfig,
  BookRecord,
  CatalogLineageNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CompiledPage,
  CompiledTocEntry,
} from '../types';
import { getCatalogVolumes } from './bookCatalog';
import {
  resolveDefaultTextMeasurer,
  shouldSuppressArticlePageTitle,
  splitArticleHtmlToPages,
} from './bookTypesettingEngine';

/**
 * 谱书编译辅助层（P4-3C）：
 * 负责图谱人物解析、世系切片、HTML 分页、系统节点 HTML 生成、目录页码区间与总目跨页重映射。
 */

export function resolveChartPersons(
  projectId: string,
  chartId: string,
  lineageTree: TreeItem[],
  personsByChart: Record<string, PersonDto[]>,
  _projectSurname?: string,
): { chartName: string; persons: PersonDto[] } {
  const node = findTreeNode(lineageTree, chartId);
  const chartName = node?.data?.name || '世系图';
  const key = `${projectId}::${chartId}`;
  return {
    chartName,
    persons: personsByChart[key] ?? personsByChart[chartId] ?? [],
  };
}

export function sliceLineagePersons(
  allPersons: PersonDto[],
  node: CatalogLineageNode,
  graphIndex?: LineageGraphIndex,
  options?: {
    lineageEntryOrder?: BookLineageEntryOrder;
    childrenOrderPolicy?: BookChildrenOrderPolicy;
  },
): PersonDto[] {
  return buildBookLineagePlan({
    allPersons,
    node,
    graphIndex,
    lineageEntryOrder: options?.lineageEntryOrder ?? 'by_branch',
    childrenOrderPolicy: options?.childrenOrderPolicy ?? 'sons_first',
  }).orderedPersons;
}

interface ArticlePageBudget {
  charsPerLine: number;
  maxLinesPerPage: number;
  firstPageReservedLines: number;
}

export function splitHtmlIntoPages(
  html: string,
  budgetOrMaxChars: number | ArticlePageBudget,
): string[] {
  const plain = extractPlainTextFromHtml(html);
  if (!plain) {
    return [html || '<p>暂无正文内容。</p>'];
  }
  const hasRichBlock = /<(?:table|ul|ol)[\s>]/i.test(html);
  if (hasRichBlock) {
    // Keep non-prose HTML tables/lists intact without stripping their structure.
    return [html];
  }
  const density =
    typeof budgetOrMaxChars === 'number'
      ? 'standard'
      : budgetOrMaxChars.charsPerLine >= 32
        ? 'compact'
        : budgetOrMaxChars.charsPerLine <= 22
          ? 'loose'
          : 'standard';
  const syntheticLayout: BookLayoutConfig = {
    paperSize: 'k16_185x260',
    bindingStyle: 'hardcover',
    lineageStyle: 'modern_double',
    borderStyle: 'double',
    fishtailStyle: 'black',
    fontFamily: 'song',
    density,
    pageNumberStyle: 'arabic',
    showHeaderName: true,
    showHallName: true,
  };
  return splitArticleHtmlToPages(html, {
    layout: syntheticLayout,
    pageTitle: '',
    suppressPageTitle: true,
    measurer: resolveDefaultTextMeasurer(),
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 生成字辈表或扉页活数据系统节点的 HTML。 */
export function buildSystemNodeHtml(
  node: CatalogSystemNode,
  book: BookRecord,
  generationWords: string[],
): string {
  if (node.kind === 'zibei') {
    const cleanWords = generationWords.map((w) => w.trim()).filter(Boolean);
    if (cleanWords.length === 0) {
      return '<p>当前家族尚未配置字辈，请在「世系」页面设置字辈后自动同步至本页。</p>';
    }
    const cells = cleanWords.map(
      (word, idx) =>
        `<td style="text-align:center;padding:8px 6px;border:1px solid #d6cfc2"><div style="font-size:18px;font-weight:700">${escapeHtml(word)}</div><div style="font-size:11px;color:#6b6257">第 ${idx + 1} 世</div></td>`,
    );
    const cols = 5;
    const trs: string[] = [];
    for (let i = 0; i < cells.length; i += cols) {
      const slice = cells.slice(i, i + cols);
      while (slice.length < cols) {
        slice.push('<td style="border:1px solid #d6cfc2"></td>');
      }
      trs.push(`<tr>${slice.join('')}</tr>`);
    }
    return `<p>本族字辈全文共 <strong>${cleanWords.length}</strong> 字：${escapeHtml(cleanWords.join(' · '))}</p><table style="width:100%;border-collapse:collapse;margin:10px 0"><tbody>${trs.join('')}</tbody></table>`;
  }

  // title_page (目录中手动保留的扉页活数据节点，仅展示非空字段)
  const pub = book.layoutConfig.publishingMeta;
  const rows: Array<[string, string]> = [
    ['谱书名称', book.bookName ? `《${book.bookName}》` : ''],
    ['卷次', book.volumeNo || ''],
    ['堂号', book.hallName || ''],
    ['郡望', pub?.junwang?.trim() || ''],
    ['成谱日期', book.compilationDate || ''],
    ['主编', book.editor || ''],
    ['责任编辑', pub?.responsibleEditor?.trim() || ''],
    ['编纂单位', pub?.publisher?.trim() || ''],
    ['存档编号', pub?.archiveCode?.trim() || ''],
  ].filter(([, v]) => Boolean(v.trim())) as Array<[string, string]>;
  const tableRows = rows
    .map(
      ([k, v]) =>
        `<tr><th style="width:32%;text-align:left;padding:6px 8px;border:1px solid #d6cfc2;background:#f7f4ee">${escapeHtml(k)}</th><td style="padding:6px 8px;border:1px solid #d6cfc2">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  const boardText = pub?.editorialBoard?.trim();
  const boardHtml = boardText
    ? `<h3>编委会名录</h3><p style="white-space:pre-wrap">${escapeHtml(boardText)}</p>`
    : '';
  return `<table style="width:100%;border-collapse:collapse;margin:8px 0 14px"><tbody>${tableRows}</tbody></table>${boardHtml}`;
}

/** 复用谱文与系统节点的分页与目录登记管线。 */
export function appendHtmlDocumentPages(params: {
  pages: CompiledPage[];
  tocEntries: CompiledTocEntry[];
  prefaceTocEntries: CompiledTocEntry[];
  book: BookRecord;
  layout: BookLayoutConfig;
  sectionCode: CatalogSectionCode;
  volumeTitle: string;
  chapterTitle?: string;
  sourceNodeId: string;
  displayTitle: string;
  html: string;
  author?: string;
  wordCount?: number;
  writingDirection?: BookWritingDirection;
  layoutOverride?: ArticleLayoutOverride;
  inToc?: boolean;
}): number {
  const {
    pages,
    tocEntries,
    prefaceTocEntries,
    book,
    layout,
    sectionCode,
    volumeTitle,
    chapterTitle,
    sourceNodeId,
    displayTitle,
    html,
    author,
    wordCount,
    writingDirection,
    layoutOverride,
    inToc,
  } = params;
  const normalizedOverride = normalizeArticleLayoutOverride(layoutOverride);
  const effectiveLayout = resolveArticleEffectiveLayout(layout, normalizedOverride);
  if (normalizedOverride?.startOnOddPage && (pages.length + 1) % 2 === 0) {
    pages.push({
      pageNo: pages.length + 1,
      type: 'blank_spacer',
      sectionCode,
      headerTitle: book.headerName || book.bookName,
      eyebrowTitle: '',
      hallName: book.hallName || '',
      banxinTitle: '',
      title: '',
    });
  }
  const addedWords = wordCount ?? computeWordCount(html);
  const hasTitle = !shouldSuppressArticlePageTitle(displayTitle, html);
  const chunks = splitArticleHtmlToPages(html, {
    layout: effectiveLayout,
    pageTitle: displayTitle,
    pageAuthor: author,
    suppressPageTitle: !hasTitle,
    writingDirection,
  });
  chunks.forEach((chunkHtml, idx) => {
    const pageNo = pages.length + 1;
    if (idx === 0 && (inToc !== false || sectionCode === 'preface')) {
      const entry = {
        title: displayTitle,
        sectionLabel: chapterTitle || volumeTitle,
        pageNo,
        level: (chapterTitle ? 3 : 2) as 1 | 2 | 3,
      };
      if (sectionCode === 'preface') {
        prefaceTocEntries.push(entry);
      } else {
        tocEntries.push(entry);
      }
    }
    pages.push({
      pageNo,
      sourceNodeId,
      type: 'article',
      sectionCode,
      headerTitle: book.headerName || book.bookName,
      eyebrowTitle: chapterTitle || volumeTitle,
      hallName: book.hallName || '',
      chapterTitle,
      banxinTitle: displayTitle,
      title: idx === 0 ? displayTitle : '',
      author: idx === 0 ? author : undefined,
      contentHtml: chunkHtml,
      ...(writingDirection ? { writingDirection } : {}),
      ...(normalizedOverride ? { articleLayoutOverride: normalizedOverride } : {}),
    });
  });
  if (normalizedOverride?.endWithEvenPage && pages.length % 2 === 1) {
    pages.push({
      pageNo: pages.length + 1,
      type: 'blank_spacer',
      sectionCode,
      headerTitle: book.headerName || book.bookName,
      eyebrowTitle: '',
      hallName: book.hallName || '',
      banxinTitle: '',
      title: '',
    });
  }
  return addedWords;
}

/** 展开总目占位页并同步顺延后续所有页面与跨页引用页码。 */
export function expandCompiledTocPages(
  pages: CompiledPage[],
  tocPageIndex: number,
  finalTocEntries: CompiledTocEntry[],
  maxEntriesPerTocPage: number | { firstPage: number; continuationPage: number },
): void {
  if (tocPageIndex < 0) return;

  const firstCap = Math.max(
    1,
    typeof maxEntriesPerTocPage === 'number'
      ? maxEntriesPerTocPage
      : maxEntriesPerTocPage.firstPage,
  );
  const contCap = Math.max(
    1,
    typeof maxEntriesPerTocPage === 'number'
      ? maxEntriesPerTocPage
      : maxEntriesPerTocPage.continuationPage,
  );

  const chunks: CompiledTocEntry[][] = [];
  if (finalTocEntries.length === 0) {
    chunks.push([]);
  } else {
    let cursor = 0;
    while (cursor < finalTocEntries.length) {
      const cap = chunks.length === 0 ? firstCap : contCap;
      chunks.push(finalTocEntries.slice(cursor, cursor + cap));
      cursor += cap;
    }
  }

  const tocPageCount = chunks.length;
  const extraTocPages = tocPageCount - 1;
  if (extraTocPages === 0) {
    pages[tocPageIndex] = {
      ...pages[tocPageIndex],
      tocEntries: finalTocEntries,
    };
    return;
  }

  const tocFirstPageNo = tocPageIndex + 1;
  for (const entry of finalTocEntries) {
    if (entry.pageNo > tocFirstPageNo) {
      entry.pageNo += extraTocPages;
    }
  }
  const shiftTocRef = (oldNo: number) =>
    oldNo > tocFirstPageNo ? oldNo + extraTocPages : oldNo;
  for (let i = tocPageIndex + 1; i < pages.length; i++) {
    const pg = pages[i];
    pages[i] = remapCompiledPageCrossRefs(pg, shiftTocRef, {
      pageNo: pg.pageNo + extraTocPages,
    });
  }

  const baseTocPage = pages[tocPageIndex];
  const expandedTocPages: CompiledPage[] = [];
  for (let t = 0; t < tocPageCount; t++) {
    expandedTocPages.push({
      ...baseTocPage,
      pageNo: tocPageIndex + 1 + t,
      title: t === 0 ? '谱书总目' : '',
      tocEntries: chunks[t] ?? [],
    });
  }
  pages.splice(tocPageIndex, 1, ...expandedTocPages);
}

export function computeCatalogPageRanges(
  pages: CompiledPage[],
  sections: BookRecord['sections'],
): Record<string, { start: number; end: number }> {
  const ranges: Record<string, { start: number; end: number }> = {};
  for (const page of pages) {
    if (!page.sourceNodeId || isUnnumberedBookPage(page)) continue;
    const prev = ranges[page.sourceNodeId];
    if (!prev) {
      ranges[page.sourceNodeId] = { start: page.pageNo, end: page.pageNo };
    } else {
      prev.start = Math.min(prev.start, page.pageNo);
      prev.end = Math.max(prev.end, page.pageNo);
    }
  }
  for (const vol of getCatalogVolumes(sections)) {
    let volStart = Number.POSITIVE_INFINITY;
    let volEnd = 0;
    for (const node of vol.items) {
      if (node.nodeType === 'chapter') {
        let start = Number.POSITIVE_INFINITY;
        let end = 0;
        for (const child of node.children) {
          const childRange = ranges[child.id];
          if (!childRange) continue;
          start = Math.min(start, childRange.start);
          end = Math.max(end, childRange.end);
        }
        if (Number.isFinite(start) && end > 0) {
          ranges[node.id] = { start, end };
          volStart = Math.min(volStart, start);
          volEnd = Math.max(volEnd, end);
        }
      } else {
        const leafRange = ranges[node.id];
        if (leafRange) {
          volStart = Math.min(volStart, leafRange.start);
          volEnd = Math.max(volEnd, leafRange.end);
        }
      }
    }
    if (Number.isFinite(volStart) && volEnd > 0) {
      ranges[vol.id] = { start: volStart, end: volEnd };
    }
  }
  return ranges;
}


export interface PreLineageParityShiftParams {
  deferredIndexRowsCount: number;
  hasLineageAnchor: boolean;
  tocEntriesCount: number;
  prefaceTocEntriesCount: number;
  tocCapacity: TocPageCapacity;
  indexRowsPerPage: number;
  showToc?: boolean;
}

/**
 * 预估世系段之前将要插入的全书「索引」页与多页「总目」续页总数，
 * 供整书编译器在奇偶翻面时按精确前序偏移量执行二遍重排（ADR-0186）。
 */
export function computePreLineageParityShift(
  params: PreLineageParityShiftParams,
): {
  projectedIdxPages: number;
  projectedExtraTocPages: number;
  preLineageParityShift: number;
} {
  const {
    deferredIndexRowsCount,
    hasLineageAnchor,
    tocEntriesCount,
    prefaceTocEntriesCount,
    tocCapacity,
    indexRowsPerPage,
    showToc = true,
  } = params;
  const projectedIdxPages =
    deferredIndexRowsCount > 0 && hasLineageAnchor
      ? Math.max(1, Math.ceil(deferredIndexRowsCount / indexRowsPerPage))
      : 0;
  const projectedTocCount =
    (tocEntriesCount > 0 ? tocEntriesCount : prefaceTocEntriesCount) +
    (projectedIdxPages > 0 ? 1 : 0);
  const projectedExtraTocPages = !showToc
    ? 0
    : projectedTocCount <= tocCapacity.firstPage
      ? 0
      : Math.ceil(
          (projectedTocCount - tocCapacity.firstPage) /
            Math.max(1, tocCapacity.continuationPage),
        );
  return {
    projectedIdxPages,
    projectedExtraTocPages,
    preLineageParityShift: projectedIdxPages + projectedExtraTocPages,
  };
}

export interface FinalizeCompiledBookPagesParams {
  book: Pick<BookRecord, 'bookName' | 'headerName' | 'hallName'>;
  pages: CompiledPage[];
  tocPageIndex: number;
  tocEntries: CompiledTocEntry[];
  prefaceTocEntries: CompiledTocEntry[];
  tocCapacity: TocPageCapacity;
  deferredIndexRows: NonNullable<CompiledPage['indexRows']>;
  indexRowsPerPage: number;
  indexTableStyle?: 'horizontal' | 'vertical';
  lineageStartPageIndex: number | null;
  lineageTocInsertIndex: number | null;
  backPages: readonly CompiledPage[];
  startPageNo?: number;
  indexTitle?: string;
  indexInToc?: boolean;
}

/**
 * 谱书终审定稿单一深模块管线：
 * 严格按不可逆顺序完成：
 * 1) 在正文与世系之间插入全书统一「索引」段并同步顺延互见页码；
 * 2) 展开多页「谱书总目」并同步顺延互见页码；
 * 3) 双面打印奇偶补白（空白衬页）；
 * 4) 追加封底内页与封底；
 * 5) 校正对开世数牌左右归属（reconcileSpreadTierPlaques）；
 * 6) 按 startPageNo 编排正文印刷页码并做终轮全书互见重映射。
 */
export function finalizeCompiledBookPages(
  params: FinalizeCompiledBookPagesParams,
): CompiledPage[] {
  const {
    book,
    pages,
    tocPageIndex,
    tocEntries,
    prefaceTocEntries,
    tocCapacity,
    deferredIndexRows,
    indexRowsPerPage,
    indexTableStyle = 'horizontal',
    lineageStartPageIndex,
    lineageTocInsertIndex,
    backPages,
    startPageNo,
    indexTitle,
    indexInToc = true,
  } = params;

  // 1) 在「正文」与「世系」之间插入全书统一「索引」段，并顺延其后全部页码与跨页引用（ADR-0186）
  if (
    deferredIndexRows.length > 0 &&
    lineageStartPageIndex !== null &&
    lineageTocInsertIndex !== null
  ) {
    const totalIdxPages = Math.max(
      1,
      Math.ceil(deferredIndexRows.length / indexRowsPerPage),
    );
    const threshold = lineageStartPageIndex;
    const shiftRef = (oldNo: number) =>
      oldNo > threshold ? oldNo + totalIdxPages : oldNo;

    for (const entry of tocEntries) {
      if (entry.pageNo > threshold) {
        entry.pageNo += totalIdxPages;
      }
    }

    for (let i = lineageStartPageIndex; i < pages.length; i++) {
      const pg = pages[i];
      pages[i] = remapCompiledPageCrossRefs(pg, shiftRef, {
        pageNo: pg.pageNo + totalIdxPages,
      });
    }

    const sortedDeferredRows =
      indexTableStyle === 'vertical'
        ? sortIndexRowsByGeneration(deferredIndexRows)
        : sortIndexRowsGlobally(deferredIndexRows);
    const unifiedIndexPages: CompiledPage[] = [];
    for (let i = 0; i < totalIdxPages; i++) {
      const sliceRows = sortedDeferredRows
        .slice(i * indexRowsPerPage, (i + 1) * indexRowsPerPage)
        .map((row) => ({
          ...row,
          pageRef: shiftRef(row.pageRef),
        }));
      unifiedIndexPages.push({
        pageNo: lineageStartPageIndex + 1 + i,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: indexTitle && indexTitle !== '检索表' ? indexTitle : '索引',
        hallName: book.hallName || '',
        banxinTitle: indexTitle || '检索表',
        title: indexTitle || '检索表',
        indexRows: sliceRows,
      });
    }

    pages.splice(lineageStartPageIndex, 0, ...unifiedIndexPages);
    if (indexInToc !== false) {
      const idxTocTitle = indexTitle && indexTitle !== '检索表' ? indexTitle : '索引';
      tocEntries.splice(lineageTocInsertIndex, 0, {
        title: idxTocTitle,
        sectionLabel: idxTocTitle,
        pageNo: lineageStartPageIndex + 1,
        level: 1,
      });
    }
  }

  // 2) 展开多页总目并顺延后续页码与互见引用（showToc === false 时 tocPageIndex < 0，跳过）
  if (tocPageIndex >= 0) {
    const finalTocEntries =
      tocEntries.length > 0 ? tocEntries : prefaceTocEntries;
    expandCompiledTocPages(pages, tocPageIndex, finalTocEntries, tocCapacity);
  }

  // 3) 双面打印奇偶补白（ADR-0135）：若正文总页数为奇数，在封底内页前补 1 页纯素净空白衬页
  if (backPages.length > 0 && pages.length % 2 === 1) {
    pages.push({
      pageNo: pages.length + 1,
      type: 'blank_spacer',
      sectionCode: 'blank_spacer',
      headerTitle: (book.headerName || book.bookName || '').trim(),
      eyebrowTitle: '',
      hallName: (book.hallName || '').trim(),
      title: '空白衬页',
    });
  }

  // 4) 追加封底内页与封底（不入总目录）
  for (const bp of backPages) {
    pages.push({
      ...bp,
      pageNo: pages.length + 1,
    });
  }

  // 5) 全书插页全部落位后再校正对开世数牌，6) 最后按 startPageNo 重编印刷页码与互见
  const reconciledPages = reconcileSpreadTierPlaques(pages);
  return applyBookStartPageNumbering(reconciledPages, startPageNo);
}
