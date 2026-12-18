import type { TreeItem } from '../../components/common/Tree/types';
import { createEntityId } from '../../lib/id';
import { findTreeNode } from '../../lib/treeOps';
import type { ArticleDocument } from '../articles/types';
import {
  computeWordCount,
  extractPlainTextFromHtml,
  makeArticleStorageKey,
} from '../articles/articleData';
import { contentJsonToOutputHtml } from '../articles/domain/articleContentCodec';
import {
  getChildren,
  getPrimaryParentId,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../lineage/domain/lineageGraphIndex';
import { createLineageReadModel } from '../lineage/domain/lineageReadModel';
import { generatePersonBiography } from '../lineage/domain/personBiographyGenerator';
import type { PersonDto } from '../lineage/api';
import {
  getPersonGeneration,
  getPersonGivenName,
} from '../lineage/utils/personDisplay';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CompiledLineageEntry,
  CompiledPage,
  CompiledTocEntry,
} from './types';
import { formatTimestampNow } from './bookFormat';
import { getCatalogVolumes } from './domain/bookCatalog';
import { buildFrontMatterPages } from './domain/bookFrontMatter';
import { resolveBookLayoutOptions } from './domain/bookLayoutPresets';
import {
  normalizeBookArticleHtml,
  shouldSuppressArticlePageTitle,
} from './domain/articleHeadingDedup';
import { buildHorizontalDiaoxianWindows } from './domain/diaoxianLayout';


export function resolveChartPersons(
  projectId: string,
  chartId: string,
  lineageTree: TreeItem[],
  personsByChart: Record<string, PersonDto[]>,
  _projectSurname?: string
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
  graphIndex?: LineageGraphIndex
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

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolvePaperMmForPagination(paperSize?: string): { w: number; h: number } {
  if (paperSize === 'a4_210x297') return { w: 210, h: 297 };
  if (paperSize === 'k8_260x370') return { w: 260, h: 370 };
  return { w: 185, h: 260 };
}

function computeArticlePageBudget(
  layout: BookLayoutConfig,
  headerStyle: string,
  hasRenderedTitle: boolean,
  hasRenderedAuthor: boolean,
): ArticlePageBudget {
  const { w, h } = resolvePaperMmForPagination(layout.paperSize);
  const mmToPt = 72 / 25.4;
  const usableWidthMm = headerStyle === 'style_3' ? w * 0.83 : w * 0.74;
  const usableHeightMm = headerStyle === 'style_3' ? h * 0.80 : h * 0.82;
  const bodyPt =
    layout.density === 'compact' ? 10.5 : layout.density === 'loose' ? 13.5 : 12;
  const lineHeightRatio =
    layout.density === 'compact' ? 1.4 : layout.density === 'loose' ? 1.75 : 1.5;

  const charsPerLine = Math.max(
    14,
    Math.floor(((usableWidthMm * mmToPt) / bodyPt) * 0.94),
  );
  const maxLinesPerPage = Math.max(
    9,
    Math.floor(((usableHeightMm * mmToPt) / (bodyPt * lineHeightRatio)) * 0.9),
  );

  let firstPageReservedLines = 0;
  if (hasRenderedTitle) firstPageReservedLines += 2.6;
  if (hasRenderedAuthor) firstPageReservedLines += 1.6;

  return { charsPerLine, maxLinesPerPage, firstPageReservedLines };
}

function splitLongParagraphText(text: string, maxChars: number): [string, string] {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return [text, ''];
  const minBreak = Math.max(1, Math.floor(maxChars * 0.55));
  // Prefer breaking after Chinese/ASCII sentence-ending punctuation
  for (let i = maxChars; i >= minBreak; i--) {
    if (/[。！？；.!?;]/.test(chars[i - 1])) {
      return [chars.slice(0, i).join(''), chars.slice(i).join('').trimStart()];
    }
  }
  // Fallback to clause punctuation
  for (let i = maxChars; i >= minBreak; i--) {
    if (/[，、,：:]/.test(chars[i - 1])) {
      return [chars.slice(0, i).join(''), chars.slice(i).join('').trimStart()];
    }
  }
  return [chars.slice(0, maxChars).join(''), chars.slice(maxChars).join('')];
}

function estimateBlockLines(blockHtml: string, charsPerLine: number): number {
  const plain = extractPlainTextFromHtml(blockHtml);
  const len = Array.from(plain).length;
  const headingMatch = blockHtml.match(/^<(h[1-3])(?:\s|>)/i);
  if (headingMatch) {
    const tag = headingMatch[1].toLowerCase();
    const scale = tag === 'h1' ? 1.75 : tag === 'h2' ? 1.45 : 1.25;
    const hCharsPerLine = Math.max(8, Math.floor(charsPerLine / scale));
    const lines = Math.max(1, Math.ceil(len / hCharsPerLine));
    return lines * scale * 0.85 + 1.0;
  }
  const isCont = /data-cont=["']1["']/i.test(blockHtml);
  const effectiveLen = len + (isCont ? 0 : 2);
  return Math.max(1, Math.ceil(effectiveLen / charsPerLine)) + 0.4;
}

export function splitHtmlIntoPages(
  html: string,
  budgetOrMaxChars: number | ArticlePageBudget,
): string[] {
  const budget: ArticlePageBudget =
    typeof budgetOrMaxChars === 'number'
      ? {
          charsPerLine: 26,
          maxLinesPerPage: Math.max(8, Math.floor(budgetOrMaxChars / 26)),
          firstPageReservedLines: 0,
        }
      : budgetOrMaxChars;

  const plain = extractPlainTextFromHtml(html);
  if (!plain) {
    return [html || '<p>暂无正文内容。</p>'];
  }

  // Split by block boundaries when available
  const rawBlocks = html
    .split(/(?=<(?:p|h[1-6]|blockquote|table|ul|ol)[\s>])/i)
    .map((b) => b.trim())
    .filter(Boolean);

  const queue: string[] = rawBlocks.length > 0 ? [...rawBlocks] : [`<p>${escapeHtmlText(plain)}</p>`];
  const pages: string[] = [];
  let currentBlocks: string[] = [];
  let currentLines = budget.firstPageReservedLines;

  while (queue.length > 0) {
    const block = queue.shift()!;
    const blockLines = estimateBlockLines(block, budget.charsPerLine);
    const remainingLines = budget.maxLinesPerPage - currentLines;

    if (blockLines <= remainingLines) {
      currentBlocks.push(block);
      currentLines += blockLines;
      continue;
    }

    const isPlainParagraph = /^<p(?:\s[^>]*)?>[\s\S]*<\/p>$/i.test(block);
    const hasInlineMarkup = /<(?!\/?p\b)[a-z]/i.test(block);

    // If a plain paragraph overflows (either remaining space or full page), split it cleanly
    if (isPlainParagraph && !hasInlineMarkup) {
      const text = extractPlainTextFromHtml(block);
      const isCont = /data-cont=["']1["']/i.test(block);
      const usableLinesHere = Math.floor(remainingLines - 0.4);

      if (usableLinesHere >= 2) {
        const maxCharsHere = Math.max(
          budget.charsPerLine,
          usableLinesHere * budget.charsPerLine - (isCont ? 0 : 2),
        );
        const [head, tail] = splitLongParagraphText(text, maxCharsHere);
        if (head && tail) {
          currentBlocks.push(
            isCont
              ? `<p data-cont="1">${escapeHtmlText(head)}</p>`
              : `<p>${escapeHtmlText(head)}</p>`,
          );
          pages.push(currentBlocks.join('\n'));
          currentBlocks = [];
          currentLines = 0;
          queue.unshift(`<p data-cont="1">${escapeHtmlText(tail)}</p>`);
          continue;
        }
      }

      if (currentBlocks.length > 0) {
        pages.push(currentBlocks.join('\n'));
        currentBlocks = [];
        currentLines = 0;
        queue.unshift(block);
        continue;
      }

      // Single paragraph exceeds an entire fresh page
      const fullPageChars = Math.max(
        budget.charsPerLine * 2,
        Math.floor(budget.maxLinesPerPage - 0.5) * budget.charsPerLine - (isCont ? 0 : 2),
      );
      const [head, tail] = splitLongParagraphText(text, fullPageChars);
      if (head && tail) {
        pages.push(
          isCont
            ? `<p data-cont="1">${escapeHtmlText(head)}</p>`
            : `<p>${escapeHtmlText(head)}</p>`,
        );
        queue.unshift(`<p data-cont="1">${escapeHtmlText(tail)}</p>`);
        continue;
      }
    }

    if (currentBlocks.length > 0) {
      pages.push(currentBlocks.join('\n'));
      currentBlocks = [block];
      currentLines = blockLines;
    } else {
      currentBlocks.push(block);
      currentLines += blockLines;
    }
  }

  if (currentBlocks.length > 0) {
    pages.push(currentBlocks.join('\n'));
  }

  return pages.length > 0 ? pages : [html];
}

export interface CompileBookParams {
  projectId: string;
  book: BookRecord;
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  projectSurname?: string;
  resolvedHall?: string;
  generationWords?: string[];
  qrImageDataUrl?: string;
  qrUrl?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildSystemNodeHtml(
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

export function compileBookEdition(params: CompileBookParams): BookEdition {
  const {
    projectId,
    book,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    resolvedHall,
    generationWords = [],
    qrImageDataUrl,
    qrUrl,
  } = params;
  const layout: BookLayoutConfig = { ...book.layoutConfig };
  const resolvedLayout = resolveBookLayoutOptions(layout);



  const pages: CompiledPage[] = [];
  const tocEntries: CompiledTocEntry[] = [];
  const prefaceTocEntries: CompiledTocEntry[] = [];
  const uniqueMemberIds = new Set<string>();
  let totalWords = 0;

  // Front matter pages (封面 / 扉页正面 / 扉页背面版权，不入总目录；由 buildFrontMatterPages 统一派生)
  const frontMatter = buildFrontMatterPages(book, { resolvedHall, qrImageDataUrl, qrUrl });
  for (const fp of frontMatter.frontPages) {
    pages.push({
      ...fp,
      pageNo: pages.length + 1,
    });
  }


  const appendSystemPages = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: CatalogSystemNode,
    chapterTitle?: string,
  ) => {
    const html = buildSystemNodeHtml(leaf, book, generationWords);
    totalWords += computeWordCount(html);
    const hasSysTitle = !shouldSuppressArticlePageTitle(leaf.displayTitle, html);
    const chunks = splitHtmlIntoPages(
      html,
      computeArticlePageBudget(layout, resolvedLayout.headerStyle, hasSysTitle, false),
    );
    chunks.forEach((chunkHtml, idx) => {
      const pageNo = pages.length + 1;
      if (idx === 0) {
        const entry = {
          title: leaf.displayTitle,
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
        sourceNodeId: leaf.id,
        type: 'article',
        sectionCode,
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: chapterTitle || volumeTitle,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: leaf.displayTitle,
        title: idx === 0 ? leaf.displayTitle : '',
        author: undefined,
        contentHtml: chunkHtml,
      });
    });
  };

  const appendArticlePages = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'article' }>,
    chapterTitle?: string,
  ) => {
    if (!leaf.sourceArticleId.trim()) return;
    const key = makeArticleStorageKey(projectId, leaf.sourceArticleId);
    const doc = articlesByKey[key];
    const html = doc?.contentJson
      ? normalizeBookArticleHtml(
          contentJsonToOutputHtml(doc.contentJson, { projectId, personsByChart }),
        )
      : `<p>「${leaf.displayTitle}」引用自谱文《${leaf.sourceTitle}》，暂无正文内容。</p>`;
    const wc = doc ? doc.wordCount : computeWordCount(html);
    totalWords += wc;

    const docAuthor = doc?.author?.trim() || '';
    const bookEditor = book.editor?.trim() || '';
    const hasArtAuthor = Boolean(docAuthor && docAuthor !== bookEditor);
    const hasArtTitle = !shouldSuppressArticlePageTitle(leaf.displayTitle, html);
    const chunks = splitHtmlIntoPages(
      html,
      computeArticlePageBudget(layout, resolvedLayout.headerStyle, hasArtTitle, hasArtAuthor),
    );
    chunks.forEach((chunkHtml, idx) => {
      const pageNo = pages.length + 1;
      if (idx === 0) {
        const entry = {
          title: leaf.displayTitle,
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
      const pageAuthor = idx === 0 && hasArtAuthor ? docAuthor : undefined;
      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'article',
        sectionCode,
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: chapterTitle || volumeTitle,
        hallName: book.hallName || '',
        chapterTitle,
        banxinTitle: leaf.displayTitle,
        title: idx === 0 ? leaf.displayTitle : '',
        author: pageAuthor,
        contentHtml: chunkHtml,
      });
    });
  };

  const appendLineagePages = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: CatalogLineageNode,
    chapterTitle?: string,
  ) => {
    const { persons: chartPersons } = resolveChartPersons(
      projectId,
      leaf.chartId,
      lineageTree,
      personsByChart,
      projectSurname,
    );
    const chartGraphIndex =
      graphIndexByChart[`${projectId}::${leaf.chartId}`] ??
      graphIndexByChart[leaf.chartId];
    if (!chartGraphIndex) return;
    const sliced = sliceLineagePersons(chartPersons, leaf, chartGraphIndex);
    sliced.forEach((p) => uniqueMemberIds.add(p.id));

    const personById = new Map(chartPersons.map((p) => [p.id, p]));
    const resolveParentId = (p: PersonDto): string | null =>
      chartGraphIndex.personById.has(p.id)
        ? getPrimaryParentId(chartGraphIndex, p.id)
        : null;
    const isAttachedSpouse = (p: PersonDto): boolean =>
      Boolean(resolveAttachedSpouseAnchorId(chartGraphIndex, p.id));

    const childrenMap = new Map<string, Array<{ id: string; name: string }>>();
    for (const p of sliced) {
      const parentId = resolveParentId(p);
      if (parentId && !isAttachedSpouse(p)) {
        const arr = childrenMap.get(parentId) || [];
        arr.push({ id: p.id, name: getPersonGivenName(p) });
        childrenMap.set(parentId, arr);
      }
    }

    const eyebrow = leaf.eyebrowTitle || volumeTitle || '谱系';
    const totalTitle = leaf.totalTitle || book.bookName;

    const readModel = createLineageReadModel(
      chartPersons,
      chartGraphIndex,
      projectSurname,
      projectId,
    );

    const entries: CompiledLineageEntry[] = sliced
      .map((p) => {
        const parentId = resolveParentId(p);
        const father = parentId ? personById.get(parentId) : undefined;
        const kids = childrenMap.get(p.id) || [];
        const spouses = readModel.getSpouses(p.id);
        const rank = readModel.getRankLabel(p.id);
        const aliasesText = readModel.getAliasesText(p.id) || undefined;
        const manualBio = p.biography?.trim() || '';
        const summary = !resolvedLayout.showBiography
          ? ''
          : manualBio ||
            generatePersonBiography(p, chartPersons, chartGraphIndex, {
              clanSurname: projectSurname,
              format: {
                fields: resolvedLayout.biographyFields,
                biographyPunctuation: resolvedLayout.biographyPunctuation,
                childrenPunctuation: resolvedLayout.childrenPunctuation,
                emptyBiographyPolicy: resolvedLayout.emptyBiographyPolicy,
                birthDateFormat: resolvedLayout.birthDateFormat,
                deathDateFormat: resolvedLayout.deathDateFormat,
              },
            });
        if (
          resolvedLayout.showBiography &&
          !summary &&
          (resolvedLayout.emptyBiographyPolicy === 'none' ||
            (resolvedLayout.emptyBiographyPolicy === 'male_only' &&
              p.sex === 'female') ||
            (resolvedLayout.emptyBiographyPolicy === 'female_only' &&
              p.sex !== 'female'))
        ) {
          return null;
        }
        const given = getPersonGivenName(p);
        totalWords += given.length + summary.length;
        return {
          id: p.id,
          name: given,
          surname: p.surname ?? undefined,
          aliasesText,
          generation: getPersonGeneration(p.id, chartGraphIndex),
          rank: rank || undefined,
          fatherName: father ? getPersonGivenName(father) : undefined,
          spousesText:
            spouses.map((s) => getPersonGivenName(s)).join('、') || undefined,
          summaryText: summary,
          childrenNames: kids.map((c) => c.name),
          avatarUrl:
            resolvedLayout.photoDisplayMode !== 'none'
              ? (p.avatarKey ?? undefined)
              : undefined,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null);

    const effectiveIndexEnabled =
      resolvedLayout.showIndexTable && leaf.indexConfig.enabled;
    const indexRowsPerPage = layout.lineageStyle === 'modern_double' ? 60 : 18;
    const indexPagesCount =
      effectiveIndexEnabled && sliced.length > 0
        ? Math.max(1, Math.ceil(sliced.length / indexRowsPerPage))
        : 0;
    const isHorizontalDiaoxian =
      layout.lineageStyle === 'modern_double' ||
      resolvedLayout.lineageTreeStyle === 'horizontal';
    const rawTreePersons = leaf.diaoxianConfig.enabled
      ? sliced.map((p) => ({
          id: p.id,
          name: getPersonGivenName(p),
          generation: getPersonGeneration(p.id, chartGraphIndex),
          fatherId: resolveParentId(p),
          rank: readModel.getRankLabel(p.id) || undefined,
        }))
      : [];
    const maxDiaoxianRowsPerPage = layout.paperSize === 'k16_185x260' ? 14 : 16;
    const horizontalDiaoxianWindows =
      leaf.diaoxianConfig.enabled && isHorizontalDiaoxian
        ? buildHorizontalDiaoxianWindows(
            rawTreePersons,
            resolvedLayout.lineageTreeGenerations || 9,
            maxDiaoxianRowsPerPage,
          )
        : [];
    const diaoxianPagesCount =
      leaf.diaoxianConfig.enabled && sliced.length > 0
        ? isHorizontalDiaoxian
          ? Math.max(1, horizontalDiaoxianWindows.length)
          : 1
        : 0;

    const firstShixiPageNo =
      pages.length + 1 + indexPagesCount + diaoxianPagesCount;
    const entriesPerPage =
      layout.density === 'loose' ? 4 : layout.density === 'compact' ? 8 : 6;
    const shixiPageByPersonId = new Map<string, number>();
    entries.forEach((entry, idx) => {
      shixiPageByPersonId.set(
        entry.id,
        firstShixiPageNo + Math.floor(idx / entriesPerPage),
      );
    });
    for (const entry of entries) {
      const person = personById.get(entry.id);
      const pid = person ? resolveParentId(person) : null;
      if (pid) {
        entry.fatherPageRef = shixiPageByPersonId.get(pid);
      }
      const kidObjs = childrenMap.get(entry.id) || [];
      if (kidObjs.length > 0) {
        entry.childrenRefs = kidObjs.map((c) => ({
          name: c.name,
          pageRef: shixiPageByPersonId.get(c.id),
        }));
      }
    }

    // 1. 族丁检索表
    if (effectiveIndexEnabled) {
      const rowsPerPage = indexRowsPerPage;
      const totalIdxPages = Math.max(1, Math.ceil(sliced.length / rowsPerPage));
      for (let i = 0; i < totalIdxPages; i++) {
        const pageNo = pages.length + 1;
        if (i === 0 && sectionCode !== 'preface') {
          tocEntries.push({
            title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.indexConfig.tocTitle || '族丁检索表'}`,
            sectionLabel: chapterTitle || volumeTitle,
            pageNo,
            level: 2,
          });
        }
        const sliceRows = sliced
          .slice(i * rowsPerPage, (i + 1) * rowsPerPage)
          .map((p, idx) => ({
            name: getPersonGivenName(p),
            generation: getPersonGeneration(p.id, chartGraphIndex),
            fatherName:
              (() => {
                const pid = resolveParentId(p);
                const parent = pid ? personById.get(pid) : undefined;
                return parent ? getPersonGivenName(parent) : undefined;
              })() || '—',
            pageRef:
              shixiPageByPersonId.get(p.id) ??
              firstShixiPageNo + Math.floor((i * rowsPerPage + idx) / entriesPerPage),
          }));

        pages.push({
          pageNo,
          sourceNodeId: leaf.id,
          type: 'lineage_index',
          sectionCode: 'lineage',
          headerTitle: book.headerName || book.bookName,
          eyebrowTitle: eyebrow,
          hallName: book.hallName || '',
          chapterTitle,
          banxinTitle: leaf.indexConfig.tocTitle || totalTitle,
          title: leaf.indexConfig.tocTitle || '族丁检索表',
          indexRows: sliceRows,
        });
      }
    }

    // 2. 吊线图
    if (leaf.diaoxianConfig.enabled) {
      if (isHorizontalDiaoxian && horizontalDiaoxianWindows.length > 0) {
        const firstDiaoxianPageNo = pages.length + 1;
        // Map (startGen, personId) -> pageNo for bidirectional cross-window refs (↘ N / ↖ N)
        const pageByWindowAndPerson = new Map<string, number>();
        horizontalDiaoxianWindows.forEach((win, wIdx) => {
          const pNo = firstDiaoxianPageNo + wIdx;
          for (const tp of win.persons) {
            const key = `${win.startGen}:${tp.id}`;
            if (!pageByWindowAndPerson.has(key)) {
              pageByWindowAndPerson.set(key, pNo);
            }
          }
        });

        horizontalDiaoxianWindows.forEach((win, wIdx) => {
          const pageNo = pages.length + 1;
          if (wIdx === 0 && sectionCode !== 'preface') {
            tocEntries.push({
              title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
              sectionLabel: chapterTitle || volumeTitle,
              pageNo,
              level: 2,
            });
          }
          const prevStartGen = win.startGen - Math.max(1, (resolvedLayout.lineageTreeGenerations || 9) - 1);

          pages.push({
            pageNo,
            sourceNodeId: leaf.id,
            type: 'lineage_tree',
            sectionCode: 'lineage',
            headerTitle: book.headerName || book.bookName,
            eyebrowTitle: eyebrow,
            hallName: book.hallName || '',
            chapterTitle,
            banxinTitle: totalTitle,
            title:
              wIdx === 0
                ? `${totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`
                : '',
            treePersons: win.persons.map((tp) => {
              const forwardRef =
                tp.generation === win.endGen
                  ? pageByWindowAndPerson.get(`${win.endGen}:${tp.id}`)
                  : undefined;
              const backwardRef =
                win.isHorizontalContinuation && tp.generation === win.startGen
                  ? pageByWindowAndPerson.get(`${prevStartGen}:${tp.id}`)
                  : undefined;
              return {
                ...tp,
                shixiPageRef: shixiPageByPersonId.get(tp.id),
                ...(forwardRef && forwardRef !== pageNo
                  ? { continuationPageRef: forwardRef }
                  : {}),
                ...(backwardRef && backwardRef !== pageNo
                  ? { continuationFromPageRef: backwardRef }
                  : {}),
              };
            }),
          });
        });
      } else {
        const pageNo = pages.length + 1;
        if (sectionCode !== 'preface') {
          tocEntries.push({
            title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
            sectionLabel: chapterTitle || volumeTitle,
            pageNo,
            level: 2,
          });
        }
        pages.push({
          pageNo,
          sourceNodeId: leaf.id,
          type: 'lineage_tree',
          sectionCode: 'lineage',
          headerTitle: book.headerName || book.bookName,
          eyebrowTitle: eyebrow,
          hallName: book.hallName || '',
          chapterTitle,
          banxinTitle: totalTitle,
          title: `${totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
          treePersons: (() => {
            const minGen = sliced.reduce(
              (acc, p) => Math.min(acc, getPersonGeneration(p.id, chartGraphIndex)),
              Infinity,
            );
            const maxGen =
              Number.isFinite(minGen)
                ? minGen + resolvedLayout.lineageTreeGenerations - 1
                : Infinity;
            return sliced
              .filter((p) => getPersonGeneration(p.id, chartGraphIndex) <= maxGen)
              .slice(0, 48);
          })().map((p) => ({
            id: p.id,
            name: getPersonGivenName(p),
            generation: getPersonGeneration(p.id, chartGraphIndex),
            fatherId: resolveParentId(p),
            rank: readModel.getRankLabel(p.id) || undefined,
            shixiPageRef: shixiPageByPersonId.get(p.id),
          })),
        });
      }
    }

    // 3. 谱系表
    if (leaf.shixiConfig.enabled) {
      const totalShixiPages = Math.max(
        1,
        Math.ceil(entries.length / entriesPerPage),
      );
      for (let i = 0; i < totalShixiPages; i++) {
        const pageNo = pages.length + 1;
        if (i === 0 && sectionCode !== 'preface') {
          tocEntries.push({
            title: `${leaf.eyebrowTitle || totalTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
            sectionLabel: chapterTitle || volumeTitle,
            pageNo,
            level: 2,
          });
        }
        pages.push({
          pageNo,
          sourceNodeId: leaf.id,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: book.headerName || book.bookName,
          eyebrowTitle: eyebrow,
          hallName: book.hallName || '',
          chapterTitle,
          banxinTitle: totalTitle,
          title: `${totalTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
          lineageEntries: entries.slice(
            i * entriesPerPage,
            (i + 1) * entriesPerPage,
          ),
          lineageStyle: layout.lineageStyle,
        });
      }
    }
  };

  const compileVolume = (vol: ReturnType<typeof getCatalogVolumes>[number]) => {
    const sectionCode: CatalogSectionCode =
      vol.id === 'preface' ||
      vol.id === 'body' ||
      vol.id === 'lineage' ||
      vol.id === 'appendix'
        ? vol.id
        : 'body';
    const volumeStartPage = pages.length + 1;
    const volumeTocInsertIndex = tocEntries.length;

    for (const node of vol.items) {
      if (node.nodeType === 'chapter') {
        const chapterStartPage = pages.length + 1;
        const chapterTocInsertIndex = tocEntries.length;
        for (const child of node.children) {
          if (child.nodeType === 'article') {
            appendArticlePages(sectionCode, vol.title, child, node.title);
          } else if (child.nodeType === 'system') {
            appendSystemPages(sectionCode, vol.title, child, node.title);
          } else {
            appendLineagePages(sectionCode, vol.title, child, node.title);
          }
        }
        if (pages.length >= chapterStartPage && sectionCode !== 'preface') {
          tocEntries.splice(chapterTocInsertIndex, 0, {
            title: node.title,
            sectionLabel: vol.title,
            pageNo: chapterStartPage,
            level: 2,
          });
        }
      } else if (node.nodeType === 'article') {
        appendArticlePages(sectionCode, vol.title, node);
      } else if (node.nodeType === 'system') {
        appendSystemPages(sectionCode, vol.title, node);
      } else {
        appendLineagePages(sectionCode, vol.title, node);
      }
    }

    const shouldAddVolumeHeading =
      pages.length >= volumeStartPage && vol.id !== 'preface';
    if (shouldAddVolumeHeading) {
      tocEntries.splice(volumeTocInsertIndex, 0, {
        title: vol.title,
        sectionLabel: vol.title,
        pageNo: volumeStartPage,
        level: 1,
      });
    }
  };

  const volumes = getCatalogVolumes(book.sections);
  // 1. 卷首排在总目之前（ADR-0108：封面/扉页/版权 → 卷首 → 谱书总目 → 正文 → 谱系 → 附录 → 封底）
  for (const vol of volumes) {
    if (vol.id === 'preface') compileVolume(vol);
  }

  // 2. 谱书总目紧接卷首之后
  const tocPageIndex = pages.length;
  pages.push({
    pageNo: tocPageIndex + 1,
    type: 'toc',
    sectionCode: 'toc',
    headerTitle: book.headerName || book.bookName,
    eyebrowTitle: '目录',
    hallName: book.hallName || '',
    title: '谱书总目',
    tocEntries: [],
  });

  // 3. 正文 / 谱系 / 附录排在总目之后
  for (const vol of volumes) {
    if (vol.id !== 'preface') compileVolume(vol);
  }

  // Update TOC entries (fallback to preface entries when body/lineage/appendix are empty)
  const finalTocEntries =
    tocEntries.length > 0 ? tocEntries : prefaceTocEntries;
  const maxEntriesPerTocPage = resolvedLayout.tocStyle === 'vertical' ? 14 : 20;
  if (tocPageIndex >= 0) {
    const tocPageCount = Math.max(
      1,
      Math.ceil(finalTocEntries.length / maxEntriesPerTocPage),
    );
    const extraTocPages = tocPageCount - 1;
    if (extraTocPages > 0) {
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
                  ...(tp.continuationPageRef && tp.continuationPageRef > tocFirstPageNo
                    ? { continuationPageRef: tp.continuationPageRef + extraTocPages }
                    : {}),
                  ...(tp.continuationFromPageRef && tp.continuationFromPageRef > tocFirstPageNo
                    ? { continuationFromPageRef: tp.continuationFromPageRef + extraTocPages }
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
    } else {
      pages[tocPageIndex] = {
        ...pages[tocPageIndex],
        tocEntries: finalTocEntries,
      };
    }
  }

  // Back cover (封底：随封面组开关追加至全书末页，不入总目录)
  for (const bp of frontMatter.backPages) {
    pages.push({
      ...bp,
      pageNo: pages.length + 1,
    });
  }

  return {
    id: createEntityId('ed'),
    createdAt: formatTimestampNow(),
    bindingStyle: layout.bindingStyle,
    lineageStyle: layout.lineageStyle,
    paperSize: layout.paperSize,
    pageCount: pages.length,
    memberCount: uniqueMemberIds.size,
    wordCount: totalWords,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: layout,
    pages,
  };
}
