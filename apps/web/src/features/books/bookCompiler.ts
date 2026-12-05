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
  CompiledLineageEntry,
  CompiledPage,
  CompiledTocEntry,
} from './types';
import { formatTimestampNow } from './bookFormat';

export {
  BINDING_LABELS,
  formatPageNumberLabel,
  formatTimestampNow,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
  sanitizeVolumeNo,
  toChineseNumeral,
} from './bookFormat';
export { generateProofHtmlDocument } from './bookProofHtml';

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
  } = params;
  const layout: BookLayoutConfig = { ...book.layoutConfig };

  const charsPerPage =
    layout.density === 'loose' ? 420 : layout.density === 'compact' ? 760 : 580;

  const pages: CompiledPage[] = [];
  const tocEntries: CompiledTocEntry[] = [];
  const uniqueMemberIds = new Set<string>();
  let totalWords = 0;

  // Page 1: Cover page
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

  // Compile preface items BEFORE TOC (卷首：显示在目录之前的内容)
  const prefaceLeaves = flattenSectionLeaves(book.sections.preface.items);
  const preTocPages: CompiledPage[] = [];

  const appendArticlePages = (
    targetList: CompiledPage[],
    sectionCode: CatalogSectionCode,
    sectionLabel: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'article' }>,
    chapterTitle?: string,
    recordToc = true
  ) => {
    const key = makeArticleStorageKey(projectId, leaf.sourceArticleId);
    const doc = articlesByKey[key];
    const html = doc?.contentJson
      ? contentJsonToOutputHtml(doc.contentJson, { projectId, personsByChart })
      : `<p>「${leaf.displayTitle}」引用自谱文《${leaf.sourceTitle}》，当前暂无正文或原谱文已被移除。</p>`;
    const wc = doc ? doc.wordCount : computeWordCount(html);
    totalWords += wc;

    const chunks = splitHtmlIntoPages(html, charsPerPage);
    chunks.forEach((chunkHtml, idx) => {
      const pageNo = targetList === preTocPages ? 2 + preTocPages.length : 0;
      if (idx === 0 && recordToc) {
        tocEntries.push({
          title: leaf.displayTitle,
          sectionLabel: chapterTitle || sectionLabel,
          pageNo,
          level: chapterTitle ? 2 : 1,
        });
      }
      targetList.push({
        pageNo,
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
      if (idx === 0) {
        tocEntries.push({
          title: leaf.displayTitle,
          sectionLabel: chapterTitle || sectionLabel,
          pageNo,
          level: chapterTitle ? 2 : 1,
        });
      }
      pages.push({
        pageNo,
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

  const postSections: Array<{ code: CatalogSectionCode; label: string }> = [
    { code: 'body', label: '正文' },
    { code: 'lineage', label: '谱系' },
    { code: 'appendix', label: '附录' },
  ];

  for (const sec of postSections) {
    const nodes = book.sections[sec.code].items;
    for (const node of nodes) {
      if (node.nodeType === 'chapter') {
        const chapterStartPage = pages.length + 1;
        if (node.children.length > 0) {
          tocEntries.push({
            title: node.title,
            sectionLabel: sec.label,
            pageNo: chapterStartPage,
            level: 1,
          });
        }
        for (const child of node.children) {
          if (child.nodeType === 'article') {
            appendPostTocArticle(sec.code, sec.label, child, node.title);
          } else {
            appendLineagePages(child, node.title);
          }
        }
      } else if (node.nodeType === 'article') {
        appendPostTocArticle(sec.code, sec.label, node);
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
