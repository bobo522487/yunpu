import type { TreeItem } from '../../../components/common/Tree/types';
import { findTreeNode } from '../../../lib/treeOps';
import {
  computeWordCount,
  extractPlainTextFromHtml,
} from '../../articles/articleData';
import type { PersonDto } from '../../lineage/api';
import {
  getChildren,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type {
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
 * 负责图谱人物解析、谱系切片、HTML 分页、系统节点 HTML 生成、目录页码区间与总目跨页重映射。
 */

export function resolveChartPersons(
  projectId: string,
  chartId: string,
  lineageTree: TreeItem[],
  personsByChart: Record<string, PersonDto[]>,
  _projectSurname?: string,
): { chartName: string; persons: PersonDto[] } {
  const node = findTreeNode(lineageTree, chartId);
  const chartName = node?.data?.name || '谱系图谱';
  const key = `${projectId}::${chartId}`;
  return {
    chartName,
    persons: personsByChart[key] ?? [],
  };
}

export function sliceLineagePersons(
  allPersons: PersonDto[],
  node: CatalogLineageNode,
  graphIndex?: LineageGraphIndex,
): PersonDto[] {
  if (!allPersons.length) return [];

  const startPerson =
    allPersons.find((p) => p.id === node.startMemberId) || allPersons[0];
  if (!startPerson) return [];

  const getGen = (id: string) =>
    graphIndex ? getPersonGeneration(id, graphIndex) : 1;

  const startGen = getGen(startPerson.id);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, PersonDto[]>();
  if (graphIndex) {
    for (const person of allPersons) {
      for (const edge of getChildren(graphIndex, person.id)) {
        const child = personById.get(edge.childId);
        if (!child) continue;
        const list = childrenByParent.get(person.id) || [];
        list.push(child);
        childrenByParent.set(person.id, list);
      }
    }
  }

  const result: PersonDto[] = [];
  const visited = new Set<string>();

  const traverse = (person: PersonDto) => {
    if (visited.has(person.id)) return;

    if (
      node.descendantScope === 'generations' &&
      node.maxGenerations &&
      getGen(person.id) - startGen + 1 > node.maxGenerations
    ) {
      return;
    }

    if (
      node.descendantScope === 'member' &&
      node.endMemberId &&
      person.id === node.endMemberId
    ) {
      return;
    }

    visited.add(person.id);
    result.push(person);

    if (
      node.descendantScope === 'member_inclusive' &&
      node.endMemberId &&
      person.id === node.endMemberId
    ) {
      return;
    }

    const kids = childrenByParent.get(person.id) || [];
    for (const child of kids) {
      traverse(child);
    }
  };

  traverse(startPerson);
  return result;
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
      return '<p>当前家族尚未配置字辈，请在「谱系」页面设置字辈后自动同步至本页。</p>';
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
  } = params;
  const addedWords = wordCount ?? computeWordCount(html);
  const hasTitle = !shouldSuppressArticlePageTitle(displayTitle, html);
  const chunks = splitArticleHtmlToPages(html, {
    layout,
    pageTitle: displayTitle,
    pageAuthor: author,
    suppressPageTitle: !hasTitle,
  });
  chunks.forEach((chunkHtml, idx) => {
    const pageNo = pages.length + 1;
    if (idx === 0) {
      const entry = {
        title: displayTitle,
        sectionLabel: chapterTitle || volumeTitle,
        pageNo,
        level: 2 as const,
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
    });
  });
  return addedWords;
}

/** 展开总目占位页并同步顺延后续所有页面与跨页引用页码。 */
export function expandCompiledTocPages(
  pages: CompiledPage[],
  tocPageIndex: number,
  finalTocEntries: CompiledTocEntry[],
  maxEntriesPerTocPage: number,
): void {
  if (tocPageIndex < 0) return;

  const tocPageCount = Math.max(
    1,
    Math.ceil(finalTocEntries.length / maxEntriesPerTocPage),
  );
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
  for (let i = tocPageIndex + 1; i < pages.length; i++) {
    const pg = pages[i];
    pages[i] = {
      ...pg,
      pageNo: pg.pageNo + extraTocPages,
      ...(pg.indexRows
        ? {
            indexRows: pg.indexRows.map((row) => ({
              ...row,
              pageRef:
                row.pageRef > tocFirstPageNo
                  ? row.pageRef + extraTocPages
                  : row.pageRef,
            })),
          }
        : {}),
      ...(pg.treePersons
        ? {
            treePersons: pg.treePersons.map((tp) => ({
              ...tp,
              ...(tp.shixiPageRef && tp.shixiPageRef > tocFirstPageNo
                ? { shixiPageRef: tp.shixiPageRef + extraTocPages }
                : {}),
              ...(tp.continuationPageRef &&
              tp.continuationPageRef > tocFirstPageNo
                ? {
                    continuationPageRef:
                      tp.continuationPageRef + extraTocPages,
                  }
                : {}),
              ...(tp.continuationFromPageRef &&
              tp.continuationFromPageRef > tocFirstPageNo
                ? {
                    continuationFromPageRef:
                      tp.continuationFromPageRef + extraTocPages,
                  }
                : {}),
            })),
          }
        : {}),
      ...(pg.lineageEntries
        ? {
            lineageEntries: pg.lineageEntries.map((entry) => ({
              ...entry,
              ...(entry.fatherPageRef && entry.fatherPageRef > tocFirstPageNo
                ? { fatherPageRef: entry.fatherPageRef + extraTocPages }
                : {}),
              ...(entry.childrenRefs
                ? {
                    childrenRefs: entry.childrenRefs.map((c) => ({
                      ...c,
                      ...(c.pageRef && c.pageRef > tocFirstPageNo
                        ? { pageRef: c.pageRef + extraTocPages }
                        : {}),
                    })),
                  }
                : {}),
            })),
          }
        : {}),
    };
  }

  const baseTocPage = pages[tocPageIndex];
  const expandedTocPages: CompiledPage[] = [];
  for (let t = 0; t < tocPageCount; t++) {
    expandedTocPages.push({
      ...baseTocPage,
      pageNo: tocPageIndex + 1 + t,
      title: t === 0 ? '谱书总目' : '',
      tocEntries: finalTocEntries.slice(
        t * maxEntriesPerTocPage,
        (t + 1) * maxEntriesPerTocPage,
      ),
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
    if (!page.sourceNodeId) continue;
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
