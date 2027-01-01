import {
  extractArticleWritingModeOverride,
  resolveArticleWritingDirection,
  resolveDefaultArticleDirection,
} from '@yunpu/shared';
import type { TreeItem } from '../../components/common/Tree/types';
import { createEntityId } from '../../lib/id';
import {
  computeWordCount,
  makeArticleStorageKey,
} from '../articles/articleData';
import { contentJsonToOutputHtml } from '../articles/domain/articleContentCodec';
import type { ArticleDocument } from '../articles/types';
import type { PersonDto } from '../lineage/api';
import type { LineageGraphIndex } from '../lineage/domain/lineageGraphIndex';
import { formatTimestampNow } from './bookFormat';
import {
  getCatalogVolumes,
  hasEnabledFixedPage,
  resolveFixedInToc,
  resolveFixedLabel,
  resolveTopLevelCatalogOrder,
  resolveVolumeInToc,
} from './domain/bookCatalog';
import { resolveCanvasPageWidgets } from './domain/bookCanvasWidgetResolver';
import {
  appendHtmlDocumentPages,
  buildSystemNodeHtml,
  computeCatalogPageRanges,
  computePreLineageParityShift,
  finalizeCompiledBookPages,
  resolveChartPersons,
  sliceLineagePersons,
  splitHtmlIntoPages,
} from './domain/bookCompilerHelpers';
import { buildFrontMatterPages } from './domain/bookFrontMatter';
import { resolveBookLayoutOptions } from './domain/bookLayoutPresets';
import { computeIndexRowsPerPage } from './domain/bookIndexLayout';
import { appendLineagePages } from './domain/bookLineagePages';
import {
  computeTocPageCapacity,
  normalizeBookArticleHtml,
} from './domain/bookTypesettingEngine';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
  CatalogCanvasPageNode,
  CatalogLeafNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CompiledPage,
  CompiledTocEntry,
} from './types';

/**
 * 谱书编译协调器与统一门面（P4-3C）：
 * 内部拆分为 `domain/bookCompilerHelpers.ts`（辅助/系统节点/总目展开）与
 * `domain/bookLineagePages.ts`（检索表/吊线图/世系表），保留全部既有公开导出契约。
 */

export {
  computeCatalogPageRanges,
  resolveChartPersons,
  sliceLineagePersons,
  splitHtmlIntoPages,
};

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
  const deferredIndexRows: NonNullable<CompiledPage['indexRows']> = [];
  const uniqueMemberIds = new Set<string>();
  let totalWords = 0;

  // Front matter pages (封面 / 扉页正面 / 扉页背面版权，不入总目录；由 buildFrontMatterPages 统一派生)
  const frontMatter = buildFrontMatterPages(book, {
    resolvedHall,
    qrImageDataUrl,
    qrUrl,
  });
  for (const fp of frontMatter.frontPages) {
    pages.push({
      ...fp,
      pageNo: pages.length + 1,
    });
  }

  const familyStatsSummary = (() => {
    const memberIds = new Set<string>();
    const generations = new Set<number>();
    const chartKeys = Object.keys(personsByChart);
    for (const [chartId, list] of Object.entries(personsByChart)) {
      const projection = graphIndexByChart[chartId]?.projectionByPerson;
      for (const p of list ?? []) {
        memberIds.add(p.id);
        const gen = projection?.get(p.id)?.generation;
        if (typeof gen === 'number' && gen > 0) {
          generations.add(gen);
        }
      }
    }
    return {
      members: memberIds.size,
      generations: generations.size,
      charts: chartKeys.length,
      articles: Object.keys(articlesByKey).length,
    };
  })();

  const appendCanvasPageNode = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: CatalogCanvasPageNode,
    chapterTitle?: string,
  ) => {
    const pageNo = pages.length + 1;
    pages.push({
      pageNo,
      sourceNodeId: leaf.id,
      type: 'canvas_page',
      sectionCode,
      headerTitle: leaf.displayTitle,
      eyebrowTitle: chapterTitle || volumeTitle,
      hallName: resolvedHall ?? '',
      title: leaf.displayTitle,
      canvasPage: {
        gridLayout: leaf.gridLayout ?? 'single',
        ...(leaf.preset ? { preset: leaf.preset } : {}),
        ...(leaf.direction ? { direction: leaf.direction } : {}),
        ...(leaf.backgroundColor ? { backgroundColor: leaf.backgroundColor } : {}),
        ...(leaf.backgroundImage ? { backgroundImage: leaf.backgroundImage } : {}),
        widgets: leaf.widgets ?? [],
        stats: familyStatsSummary,
        qrImageDataUrl,
        resolvedWidgets: resolveCanvasPageWidgets({
          widgets: leaf.widgets ?? [],
          lineageTree,
          personsByChart,
          graphIndexByChart,
          generationWords,
        }),
      },
    });
    if (leaf.inToc !== false) {
      const entry = {
        title: leaf.displayTitle,
        sectionLabel: volumeTitle,
        pageNo,
        level: (chapterTitle ? 3 : 2) as 1 | 2 | 3,
      };
      if (sectionCode === 'preface') {
        prefaceTocEntries.push(entry);
      } else {
        tocEntries.push(entry);
      }
    }
  };

  const appendSystemNode = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: CatalogSystemNode,
    chapterTitle?: string,
  ) => {
    const html = buildSystemNodeHtml(leaf, book, generationWords);
    totalWords += appendHtmlDocumentPages({
      pages,
      tocEntries,
      prefaceTocEntries,
      book,
      layout,
      sectionCode,
      volumeTitle,
      chapterTitle,
      sourceNodeId: leaf.id,
      displayTitle: leaf.displayTitle,
      html,
      writingDirection: resolveDefaultArticleDirection(layout),
      inToc: leaf.inToc !== false,
    });
  };

  const appendArticleNode = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'article' }>,
    chapterTitle?: string,
  ) => {
    if (!leaf.sourceArticleId.trim()) return;
    const key = makeArticleStorageKey(projectId, leaf.sourceArticleId);
    const doc = articlesByKey[key];
    // 原谱文已删除或不存在时直接跳过，避免生成虚假占位正文页（见 ADR-0108 2026-12-24 修订）。
    if (!doc) return;
    const html = doc.contentJson
      ? normalizeBookArticleHtml(
          contentJsonToOutputHtml(doc.contentJson, {
            projectId,
            personsByChart,
          }),
        )
      : '';
    if (!html.trim()) return;
    const docAuthor = doc.author?.trim() || '';
    const bookEditor = book.editor?.trim() || '';
    const author = docAuthor && docAuthor !== bookEditor ? docAuthor : undefined;
    const writingDirection = resolveArticleWritingDirection(
      layout,
      extractArticleWritingModeOverride(doc.contentJson),
    );
    totalWords += appendHtmlDocumentPages({
      pages,
      tocEntries,
      prefaceTocEntries,
      book,
      layout,
      sectionCode,
      volumeTitle,
      chapterTitle,
      sourceNodeId: leaf.id,
      displayTitle: leaf.displayTitle,
      html,
      author,
      wordCount: doc ? doc.wordCount : computeWordCount(html),
      writingDirection,
      layoutOverride: leaf.layoutOverride,
      inToc: leaf.inToc !== false,
    });
  };

  let lineagePageIndexOffset = 0;

  const appendLineageNode = (
    sectionCode: CatalogSectionCode,
    volumeTitle: string,
    leaf: Extract<CatalogLeafNode, { nodeType: 'lineage' }>,
    chapterTitle?: string,
  ) => {
    totalWords += appendLineagePages({
      projectId,
      book,
      layout,
      resolvedLayout,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname,
      pages,
      tocEntries,
      uniqueMemberIds,
      sectionCode,
      volumeTitle,
      chapterTitle,
      leaf,
      deferredIndexRows,
      pageIndexOffset: lineagePageIndexOffset,
    });
  };

  const showToc =
    layout.showToc !== false && hasEnabledFixedPage(book.sections, 'toc');
  const showIndex = hasEnabledFixedPage(book.sections, 'index');
  const volumes = getCatalogVolumes(book.sections);
  const volumeById = new Map(volumes.map((vol) => [vol.id, vol]));
  const topLevelOrder = resolveTopLevelCatalogOrder(book.sections);
  const tocOrderIdx = showToc ? topLevelOrder.indexOf('binding:toc') : -1;

  const preTocVolumes: Array<ReturnType<typeof getCatalogVolumes>[number]> = [];
  const postTocEntries: Array<
    | { kind: 'volume'; vol: ReturnType<typeof getCatalogVolumes>[number] }
    | { kind: 'index' }
  > = [];

  for (let i = 0; i < topLevelOrder.length; i++) {
    const key = topLevelOrder[i]!;
    if (key === 'binding:index') {
      if (showIndex) {
        postTocEntries.push({ kind: 'index' });
      }
      continue;
    }
    if (!key.startsWith('vol:')) continue;
    const vol = volumeById.get(key.slice('vol:'.length));
    if (!vol) continue;
    if (tocOrderIdx >= 0 && i < tocOrderIdx) {
      preTocVolumes.push(vol);
    } else if (tocOrderIdx < 0 && vol.id === 'preface') {
      preTocVolumes.push(vol);
    } else {
      postTocEntries.push({ kind: 'volume', vol });
    }
  }

  const compileVolume = (
    vol: ReturnType<typeof getCatalogVolumes>[number],
    isBeforeToc: boolean,
  ) => {
    const sectionCode: CatalogSectionCode = isBeforeToc
      ? 'preface'
      : vol.id === 'lineage' || vol.id === 'appendix'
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
            appendArticleNode(sectionCode, vol.title, child, node.title);
          } else if (child.nodeType === 'system') {
            appendSystemNode(sectionCode, vol.title, child, node.title);
          } else if (child.nodeType === 'canvas_page') {
            appendCanvasPageNode(sectionCode, vol.title, child, node.title);
          } else {
            appendLineageNode(sectionCode, vol.title, child, node.title);
          }
        }
        if (
          pages.length >= chapterStartPage &&
          sectionCode !== 'preface' &&
          node.inToc !== false
        ) {
          tocEntries.splice(chapterTocInsertIndex, 0, {
            title: node.title,
            sectionLabel: vol.title,
            pageNo: chapterStartPage,
            level: 2,
          });
        }
      } else if (node.nodeType === 'article') {
        appendArticleNode(sectionCode, vol.title, node);
      } else if (node.nodeType === 'system') {
        appendSystemNode(sectionCode, vol.title, node);
      } else if (node.nodeType === 'canvas_page') {
        appendCanvasPageNode(sectionCode, vol.title, node);
      } else {
        appendLineageNode(sectionCode, vol.title, node);
      }
    }

    if (
      pages.length >= volumeStartPage &&
      sectionCode !== 'preface' &&
      resolveVolumeInToc(vol)
    ) {
      tocEntries.splice(volumeTocInsertIndex, 0, {
        title: vol.title,
        sectionLabel: vol.title,
        pageNo: volumeStartPage,
        level: 1,
      });
    }
  };

  // 1. 位于总目之前的卷（默认「卷首」；ADR-0236：不计页码）
  for (const vol of preTocVolumes) {
    compileVolume(vol, true);
  }

  // 2. 谱书总目紧接前序卷之后（showToc === false 时跳过生成）
  const tocPageIndex = showToc ? pages.length : -1;
  if (showToc) {
    const tocLabel = resolveFixedLabel(book.sections, 'binding:toc', '目录');
    pages.push({
      pageNo: tocPageIndex + 1,
      type: 'toc',
      sectionCode: 'toc',
      headerTitle: book.headerName || book.bookName,
      eyebrowTitle: tocLabel,
      hallName: book.hallName || '',
      title: tocLabel === '目录' ? '谱书总目' : tocLabel,
      tocEntries: [],
    });
  }

  // 3. 总目之后的卷与全书索引按顶层目录树顺序线性编译（ADR-0186 / ADR-0236）
  let indexInsertPageIndex: number | null = null;
  let indexTocInsertIndex: number | null = null;
  let lineageStartPageIndex: number | null = null;
  let lineageTocInsertIndex: number | null = null;
  let lineageEntryStartIdx: number | null = null;
  let preLineageWords = 0;
  let preLineageMemberIds: Set<string> | null = null;

  const hasLineageLeafInVolume = (
    vol: ReturnType<typeof getCatalogVolumes>[number],
  ) =>
    vol.id === 'lineage' ||
    vol.items.some((item) =>
      item.nodeType === 'chapter'
        ? item.children.some((c) => c.nodeType === 'lineage')
        : item.nodeType === 'lineage',
    );

  for (let eIdx = 0; eIdx < postTocEntries.length; eIdx++) {
    const entry = postTocEntries[eIdx]!;
    if (entry.kind === 'index') {
      indexInsertPageIndex = pages.length;
      indexTocInsertIndex = tocEntries.length;
      continue;
    }
    const vol = entry.vol;
    if (hasLineageLeafInVolume(vol) && lineageStartPageIndex === null) {
      lineageStartPageIndex = pages.length;
      lineageTocInsertIndex = tocEntries.length;
      lineageEntryStartIdx = eIdx;
      preLineageWords = totalWords;
      preLineageMemberIds = new Set(uniqueMemberIds);
    }
    compileVolume(vol, false);
  }

  // 奇偶收敛二遍重排（ADR-0186 修订）：
  // 全书统一「索引」段与多页「目录」会在世系段之前插入页面；若插入总数为奇数，
  // 会导致世系图/世系表的物理对开左右页翻面。此处以精确的前序偏移量重编世系段，
  // 确保无世数标签页真正享有更宽列容量且跨页横梁严格对齐。
  const tocCapacity = computeTocPageCapacity(layout, resolvedLayout.tocStyle);
  const indexRowsPerPage = computeIndexRowsPerPage(
    resolvedLayout.indexTableStyle,
    resolvedLayout.indexTableColumns,
  );
  if (!showIndex) {
    deferredIndexRows.length = 0;
  }
  const effectiveIndexPageIndex = indexInsertPageIndex ?? lineageStartPageIndex;
  const effectiveIndexTocIndex = indexTocInsertIndex ?? lineageTocInsertIndex;
  const indexBeforeLineage =
    effectiveIndexPageIndex !== null &&
    lineageStartPageIndex !== null &&
    effectiveIndexPageIndex <= lineageStartPageIndex;
  const { preLineageParityShift } = computePreLineageParityShift({
    deferredIndexRowsCount: indexBeforeLineage ? deferredIndexRows.length : 0,
    hasLineageAnchor:
      effectiveIndexPageIndex !== null && effectiveIndexTocIndex !== null,
    tocEntriesCount: tocEntries.length,
    prefaceTocEntriesCount: prefaceTocEntries.length,
    tocCapacity,
    indexRowsPerPage,
    showToc,
  });
  if (
    lineageStartPageIndex !== null &&
    lineageTocInsertIndex !== null &&
    lineageEntryStartIdx !== null &&
    preLineageParityShift % 2 === 1
  ) {
    pages.length = lineageStartPageIndex;
    tocEntries.length = lineageTocInsertIndex;
    deferredIndexRows.length = 0;
    totalWords = preLineageWords;
    uniqueMemberIds.clear();
    if (preLineageMemberIds) {
      for (const id of preLineageMemberIds) uniqueMemberIds.add(id);
    }
    lineagePageIndexOffset = preLineageParityShift;
    for (let eIdx = lineageEntryStartIdx; eIdx < postTocEntries.length; eIdx++) {
      const entry = postTocEntries[eIdx]!;
      if (entry.kind === 'index') {
        indexInsertPageIndex = pages.length;
        indexTocInsertIndex = tocEntries.length;
        continue;
      }
      compileVolume(entry.vol, false);
    }
    if (!showIndex) {
      deferredIndexRows.length = 0;
    }
  }

  const numberedPages = finalizeCompiledBookPages({
    book,
    pages,
    tocPageIndex,
    tocEntries,
    prefaceTocEntries,
    tocCapacity,
    deferredIndexRows,
    indexRowsPerPage,
    indexTableStyle: resolvedLayout.indexTableStyle,
    lineageStartPageIndex: indexInsertPageIndex ?? lineageStartPageIndex,
    lineageTocInsertIndex: indexTocInsertIndex ?? lineageTocInsertIndex,
    backPages: frontMatter.backPages,
    startPageNo: resolvedLayout.startPageNo,
    indexTitle: resolveFixedLabel(book.sections, 'binding:index', '检索表'),
    indexInToc: resolveFixedInToc(book.sections, 'binding:index', true),
  });

  return {
    id: createEntityId('ed'),
    createdAt: formatTimestampNow(),
    bindingStyle: layout.bindingStyle,
    lineageStyle: layout.lineageStyle,
    paperSize: layout.paperSize,
    pageCount: numberedPages.length,
    memberCount: uniqueMemberIds.size,
    wordCount: totalWords,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: layout,
    pages: numberedPages,
  };
}
