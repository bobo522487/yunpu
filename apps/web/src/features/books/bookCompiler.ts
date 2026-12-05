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
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CompiledLineageEntry,
  CompiledPage,
  CompiledTocEntry,
} from './types';
import { formatTimestampNow } from './bookFormat';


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

function splitHtmlIntoPages(html: string, maxCharsPerPage: number): string[] {
  const plain = extractPlainTextFromHtml(html);
  if (!plain || plain.length <= maxCharsPerPage) {
    return [html || '<p>暂无正文内容。</p>'];
  }

  // Split by paragraph / heading boundaries when available
  const blocks = html
    .split(/(?=<(?:p|h[1-6]|blockquote|table|ul|ol)[\s>])/i)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length <= 1) {
    return [html];
  }

  const pages: string[] = [];
  let currentBlocks: string[] = [];
  let currentChars = 0;

  for (const block of blocks) {
    const blockLen = extractPlainTextFromHtml(block).length || 20;
    if (currentChars > 0 && currentChars + blockLen > maxCharsPerPage) {
      pages.push(currentBlocks.join('\n'));
      currentBlocks = [block];
      currentChars = blockLen;
    } else {
      currentBlocks.push(block);
      currentChars += blockLen;
    }
  }

  if (currentBlocks.length > 0) {
    pages.push(currentBlocks.join('\n'));
  }

  return pages.length > 0 ? pages : [html];
}

function flattenSectionLeaves(
  nodes: CatalogNode[],
  chapterTitle?: string
): Array<{ leaf: CatalogLeafNode; chapterTitle?: string }> {
  const items: Array<{ leaf: CatalogLeafNode; chapterTitle?: string }> = [];
  for (const node of nodes) {
    if (node.nodeType === 'chapter') {
      items.push(...flattenSectionLeaves(node.children, node.title));
    } else {
      items.push({ leaf: node, chapterTitle });
    }
  }
  return items;
}

export interface CompileBookParams {
  projectId: string;
  book: BookRecord;
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  projectSurname?: string;
  generationWords?: string[];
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
  const pub = book.layoutConfig.publishingMeta;
  if (node.kind === 'title_page') {
    const rows: Array<[string, string]> = [
      ['谱书名号', `《${book.bookName}》`],
      ['卷次', book.volumeNo || '卷一'],
      ['堂号', book.hallName || '—'],
      ['郡望', pub?.junwang?.trim() || '—'],
      ['修谱年份', book.compilationDate || '—'],
      ['续修届次', pub?.editionRound?.trim() || '—'],
      ['主编 / 编者', book.editor || '家族编委会'],
      ['印行单位', pub?.publisher?.trim() || '—'],
      ['存档编号', pub?.archiveCode?.trim() || '—'],
    ];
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

  if (node.kind === 'zibei') {
    const cleanWords = generationWords.map((w) => w.trim()).filter(Boolean);
    if (cleanWords.length === 0) {
      return '<p>当前家族尚未配置字辈，请在「谱系」页面设置字辈后自动同步至本页。</p>';
    }
    const cells = cleanWords
      .map(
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

  // colophon: 付印事项登记
  const rows: Array<[string, string]> = [
    ['编纂单位', pub?.publisher?.trim() || (book.hallName ? `${book.hallName}编纂委员会` : '家族编纂委员会')],
    ['主编', book.editor || '—'],
    ['修谱日期', book.compilationDate || '—'],
    ['颁谱日期', pub?.issueDate?.trim() || book.compilationDate || '—'],
    ['存档编号', pub?.archiveCode?.trim() || '—'],
  ];
  const tableRows = rows
    .map(
      ([k, v]) =>
        `<tr><th style="width:32%;text-align:left;padding:6px 8px;border:1px solid #d6cfc2;background:#f7f4ee">${escapeHtml(k)}</th><td style="padding:6px 8px;border:1px solid #d6cfc2">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse;margin:8px 0"><tbody>${tableRows}</tbody></table>`;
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
  const codes: CatalogSectionCode[] = ['preface', 'body', 'lineage', 'appendix'];
  for (const code of codes) {
    for (const node of sections[code].items) {
      if (node.nodeType !== 'chapter') continue;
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
      }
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
    generationWords = [],
  } = params;
  const layout: BookLayoutConfig = { ...book.layoutConfig };

  const charsPerPage =
    layout.density === 'loose' ? 420 : layout.density === 'compact' ? 760 : 580;

  const pages: CompiledPage[] = [];
  const tocEntries: CompiledTocEntry[] = [];
  const uniqueMemberIds = new Set<string>();
  let totalWords = 0;

  // Page 1: Cover page (封面：不入总目录)
  pages.push({
    pageNo: 1,
    type: 'cover',
    sectionCode: 'cover',
    headerTitle: book.headerName || book.bookName,
    eyebrowTitle: book.volumeNo || '卷一',
    hallName: book.hallName || '宗亲堂',
    title: book.bookName,
    author: book.editor || '家族编委会',
  });

  // Page 2 (optional, default enabled): Title page & editorial/copyright info (扉页与编委版权信息：不入总目录)
  if (layout.publishingMeta?.showTitlePage !== false) {
    const titlePageHtml = buildSystemNodeHtml(
      {
        id: 'system-title-page',
        nodeType: 'system',
        kind: 'title_page',
        displayTitle: '扉页与编委版权信息',
      },
      book,
      generationWords,
    );
    pages.push({
      pageNo: pages.length + 1,
      sourceNodeId: 'system-title-page',
      type: 'article',
      sectionCode: 'cover',
      headerTitle: book.headerName || book.bookName,
      eyebrowTitle: '扉页',
      hallName: book.hallName || '',
      title: `${book.bookName} · 扉页与编委`,
      author: book.editor || '家族编委会',
      contentHtml: titlePageHtml,
    });
  }

  // Compile preface items BEFORE TOC (卷首：显示在目录之前的内容)
  const prefaceLeaves = flattenSectionLeaves(book.sections.preface.items);
  const preTocPages: CompiledPage[] = [];

  const appendSystemPages = (
    targetList: CompiledPage[],
    sectionCode: CatalogSectionCode,
    sectionLabel: string,
    leaf: CatalogSystemNode,
    chapterTitle?: string,
    allowToc = true,
  ) => {
    const html = buildSystemNodeHtml(leaf, book, generationWords);
    totalWords += computeWordCount(html);
    const chunks = splitHtmlIntoPages(html, charsPerPage);
    const shouldToc = allowToc && leaf.inToc !== false;
    chunks.forEach((chunkHtml, idx) => {
      const pageNo =
        targetList === preTocPages ? pages.length + 1 + preTocPages.length : targetList.length + 1;
      if (idx === 0 && shouldToc) {
        tocEntries.push({
          title: leaf.displayTitle,
          sectionLabel: chapterTitle || sectionLabel,
          pageNo,
          level: chapterTitle ? 2 : 1,
        });
      }
      targetList.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'article',
        sectionCode,
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: chapterTitle || sectionLabel,
        hallName: book.hallName || '',
        chapterTitle,
        title: idx === 0 ? leaf.displayTitle : `${leaf.displayTitle}（续）`,
        author: book.editor || '家族编委会',
        contentHtml: chunkHtml,
      });
    });
  };

  const appendArticlePages = (
    targetList: CompiledPage[],
    sectionCode: CatalogSectionCode,
    sectionLabel: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'article' }>,
    chapterTitle?: string,
    recordToc = true
  ) => {
    if (!leaf.sourceArticleId.trim()) return;
    const key = makeArticleStorageKey(projectId, leaf.sourceArticleId);
    const doc = articlesByKey[key];
    const html = doc?.contentJson
      ? contentJsonToOutputHtml(doc.contentJson, { projectId, personsByChart })
      : `<p>「${leaf.displayTitle}」引用自谱文《${leaf.sourceTitle}》，当前暂无正文或原谱文已被移除。</p>`;
    const wc = doc ? doc.wordCount : computeWordCount(html);
    totalWords += wc;

    const chunks = splitHtmlIntoPages(html, charsPerPage);
    chunks.forEach((chunkHtml, idx) => {
      const pageNo = targetList === preTocPages ? pages.length + 1 + preTocPages.length : 0;
      if (idx === 0 && recordToc && leaf.inToc !== false) {
        tocEntries.push({
          title: leaf.displayTitle,
          sectionLabel: chapterTitle || sectionLabel,
          pageNo,
          level: chapterTitle ? 2 : 1,
        });
      }
      targetList.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'article',
        sectionCode,
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: chapterTitle || sectionLabel,
        hallName: book.hallName || '',
        chapterTitle,
        title: idx === 0 ? leaf.displayTitle : `${leaf.displayTitle}（续）`,
        author: doc?.author || book.editor,
        contentHtml: chunkHtml,
      });
    });
  };

  for (const item of prefaceLeaves) {
    if (item.leaf.nodeType === 'article') {
      appendArticlePages(
        preTocPages,
        'preface',
        '卷首',
        item.leaf,
        item.chapterTitle,
        false
      );
    } else if (item.leaf.nodeType === 'system') {
      appendSystemPages(
        preTocPages,
        'preface',
        '卷首',
        item.leaf,
        item.chapterTitle,
        false
      );
    }
  }

  pages.push(...preTocPages);

  // Reserve TOC page right after preface
  const tocPageIndex = pages.length;
  const tocPageNo = tocPageIndex + 1;
  pages.push({
    pageNo: tocPageNo,
    type: 'toc',
    sectionCode: 'toc',
    headerTitle: book.headerName || book.bookName,
    eyebrowTitle: '目录',
    hallName: book.hallName || '',
    title: '谱书总目',
    tocEntries: [],
  });

  // Helper to append post-TOC content
  const appendPostTocArticle = (
    sectionCode: CatalogSectionCode,
    sectionLabel: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'article' }>,
    chapterTitle?: string
  ) => {
    if (!leaf.sourceArticleId.trim()) return;
    const key = makeArticleStorageKey(projectId, leaf.sourceArticleId);
    const doc = articlesByKey[key];
    const html = doc?.contentJson
      ? contentJsonToOutputHtml(doc.contentJson, { projectId, personsByChart })
      : `<p>「${leaf.displayTitle}」引用自谱文《${leaf.sourceTitle}」，暂无正文内容。</p>`;
    const wc = doc ? doc.wordCount : computeWordCount(html);
    totalWords += wc;

    const chunks = splitHtmlIntoPages(html, charsPerPage);
    chunks.forEach((chunkHtml, idx) => {
      const pageNo = pages.length + 1;
      if (idx === 0 && leaf.inToc !== false) {
        tocEntries.push({
          title: leaf.displayTitle,
          sectionLabel: chapterTitle || sectionLabel,
          pageNo,
          level: chapterTitle ? 2 : 1,
        });
      }
      pages.push({
        pageNo,
        sourceNodeId: leaf.id,
        type: 'article',
        sectionCode,
        headerTitle: book.headerName || book.bookName,
        eyebrowTitle: chapterTitle || sectionLabel,
        hallName: book.hallName || '',
        chapterTitle,
        title: idx === 0 ? leaf.displayTitle : `${leaf.displayTitle}（续）`,
        author: doc?.author || book.editor,
        contentHtml: chunkHtml,
      });
    });
  };

  const appendLineagePages = (
    leaf: CatalogLineageNode,
    chapterTitle?: string
  ) => {
    const { persons: chartPersons } = resolveChartPersons(
      projectId,
      leaf.chartId,
      lineageTree,
      personsByChart,
      projectSurname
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

    const childrenMap = new Map<string, string[]>();
    for (const p of sliced) {
      const parentId = resolveParentId(p);
      if (parentId && !isAttachedSpouse(p)) {
        const arr = childrenMap.get(parentId) || [];
        arr.push(getPersonGivenName(p));
        childrenMap.set(parentId, arr);
      }
    }

    const eyebrow = leaf.eyebrowTitle || '谱系';
    const totalTitle = leaf.totalTitle || book.bookName;

    const readModel = createLineageReadModel(
      chartPersons,
      chartGraphIndex,
      projectSurname,
      projectId,
    );

    // 1. 世系表 (allocate page numbers first or collect entries)
    const entries: CompiledLineageEntry[] = sliced.map((p) => {
      const parentId = resolveParentId(p);
      const father = parentId ? personById.get(parentId) : undefined;
      const kids = childrenMap.get(p.id) || [];
      const spouses = readModel.getSpouses(p.id);
      const rank = readModel.getRankLabel(p.id);
      const aliasesText = readModel.getAliasesText(p.id) || undefined;
      const summary = readModel.getSummary(p.id, {
        rankOverride: rank,
        childrenNamesOverride: kids,
      });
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
        childrenNames: kids,
      };
    });

    // Calculate approximate page start for shixi entries
    const indexPagesCount =
      leaf.indexConfig.enabled && sliced.length > 0
        ? Math.max(1, Math.ceil(sliced.length / 18))
        : 0;
    const diaoxianPagesCount =
      leaf.diaoxianConfig.enabled && sliced.length > 0 ? 1 : 0;

    const firstShixiPageNo =
      pages.length + 1 + indexPagesCount + diaoxianPagesCount;

    // 1. 族丁检索表
    if (leaf.indexConfig.enabled) {
      const rowsPerPage = 18;
      const totalIdxPages = Math.max(1, Math.ceil(sliced.length / rowsPerPage));
      for (let i = 0; i < totalIdxPages; i++) {
        const pageNo = pages.length + 1;
        if (i === 0 && leaf.indexConfig.inToc) {
          tocEntries.push({
            title: `${leaf.eyebrowTitle} · ${leaf.indexConfig.tocTitle || '族丁检索表'}`,
            sectionLabel: chapterTitle || '谱系',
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
              firstShixiPageNo + Math.floor((i * rowsPerPage + idx) / 6),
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
          title: leaf.indexConfig.tocTitle || '族丁检索表',
          indexRows: sliceRows,
        });
      }
    }

    // 2. 吊线图
    if (leaf.diaoxianConfig.enabled) {
      const pageNo = pages.length + 1;
      if (leaf.diaoxianConfig.inToc) {
        tocEntries.push({
          title: `${leaf.eyebrowTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
          sectionLabel: chapterTitle || '谱系',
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
        title: `${totalTitle} · ${leaf.diaoxianConfig.tocTitle || '吊线图'}`,
        treePersons: sliced.slice(0, 32).map((p) => ({
          id: p.id,
          name: getPersonGivenName(p),
          generation: getPersonGeneration(p.id, chartGraphIndex),
          fatherId: resolveParentId(p),
          rank: readModel.getRankLabel(p.id) || undefined,
        })),
      });
    }

    // 3. 世系表
    if (leaf.shixiConfig.enabled) {
      const entriesPerPage =
        layout.density === 'loose' ? 4 : layout.density === 'compact' ? 8 : 6;
      const totalShixiPages = Math.max(
        1,
        Math.ceil(entries.length / entriesPerPage)
      );
      for (let i = 0; i < totalShixiPages; i++) {
        const pageNo = pages.length + 1;
        if (i === 0 && leaf.shixiConfig.inToc) {
          tocEntries.push({
            title: `${leaf.eyebrowTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
            sectionLabel: chapterTitle || '谱系',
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
          title: `${totalTitle} · ${leaf.shixiConfig.tocTitle || '谱系表'}`,
          lineageEntries: entries.slice(
            i * entriesPerPage,
            (i + 1) * entriesPerPage
          ),
          lineageStyle: layout.lineageStyle,
        });
      }
    }
  };

  const postSections: Array<{
    code: CatalogSectionCode;
    label: string;
    nodes: CatalogNode[];
  }> = [
    {
      code: 'body',
      label: '正文',
      nodes: [
        ...book.sections.body.items,
        ...(book.sections.lineage?.items ?? []),
      ],
    },
    {
      code: 'appendix',
      label: '卷末',
      nodes: book.sections.appendix.items,
    },
  ];

  for (const sec of postSections) {
    const nodes = sec.nodes;
    for (const node of nodes) {
      if (node.nodeType === 'chapter') {
        const chapterStartPage = pages.length + 1;
        const tocInsertIndex = tocEntries.length;
        for (const child of node.children) {
          if (child.nodeType === 'article') {
            appendPostTocArticle(sec.code, sec.label, child, node.title);
          } else if (child.nodeType === 'system') {
            appendSystemPages(pages, sec.code, sec.label, child, node.title, true);
          } else {
            appendLineagePages(child, node.title);
          }
        }
        if (pages.length >= chapterStartPage && node.inToc !== false) {
          tocEntries.splice(tocInsertIndex, 0, {
            title: node.title,
            sectionLabel: sec.label,
            pageNo: chapterStartPage,
            level: 1,
          });
        }
      } else if (node.nodeType === 'article') {
        appendPostTocArticle(sec.code, sec.label, node);
      } else if (node.nodeType === 'system') {
        appendSystemPages(pages, sec.code, sec.label, node, undefined, true);
      } else {
        appendLineagePages(node);
      }
    }
  }

  // Update TOC entries
  pages[tocPageIndex] = {
    ...pages[tocPageIndex],
    tocEntries,
  };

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
    layoutSnapshot: layout,
    pages,
  };
}
