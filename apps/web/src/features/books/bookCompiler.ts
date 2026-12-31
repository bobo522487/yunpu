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
import { getCatalogVolumes, hasEnabledFixedPage } from './domain/bookCatalog';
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
            appendArticleNode(sectionCode, vol.title, child, node.title);
          } else if (child.nodeType === 'system') {
            appendSystemNode(sectionCode, vol.title, child, node.title);
          } else if (child.nodeType === 'canvas_page') {
            appendCanvasPageNode(sectionCode, vol.title, child, node.title);
          } else {
            appendLineageNode(sectionCode, vol.title, child, node.title);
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
        appendArticleNode(sectionCode, vol.title, node);
      } else if (node.nodeType === 'system') {
        appendSystemNode(sectionCode, vol.title, node);
      } else if (node.nodeType === 'canvas_page') {
        appendCanvasPageNode(sectionCode, vol.title, node);
      } else {
        appendLineageNode(sectionCode, vol.title, node);
      }
    }

    if (pages.length >= volumeStartPage && vol.id !== 'preface') {
      tocEntries.splice(volumeTocInsertIndex, 0, {
        title: vol.title,
        sectionLabel: vol.title,
        pageNo: volumeStartPage,
        level: 1,
      });
    }
  };

  const volumes = getCatalogVolumes(book.sections);
  // 1. 卷首排在总目之前（ADR-0108：封面/扉页/版权 → 卷首 → 谱书总目 → 正文 → 世系 → 附录 → 封底）
  for (const vol of volumes) {
    if (vol.id === 'preface') compileVolume(vol);
  }

  // 2. 谱书总目紧接卷首之后（showToc === false 时跳过生成）
  const showToc = layout.showToc !== false && hasEnabledFixedPage(book.sections, 'toc');
  const tocPageIndex = showToc ? pages.length : -1;
  if (showToc) {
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
  }

  // 3. 正文 / 索引（自动汇总）/ 世系 / 附录排在总目之后（ADR-0186）
  let lineageStartPageIndex: number | null = null;
  let lineageTocInsertIndex: number | null = null;
  let lineageVolumeStartIdx: number | null = null;
  let preLineageWords = 0;
  let preLineageMemberIds: Set<string> | null = null;
  for (let vIdx = 0; vIdx < volumes.length; vIdx++) {
    const vol = volumes[vIdx]!;
    if (vol.id === 'preface') continue;
    if (vol.id === 'lineage' && lineageStartPageIndex === null) {
      lineageStartPageIndex = pages.length;
      lineageTocInsertIndex = tocEntries.length;
      lineageVolumeStartIdx = vIdx;
      preLineageWords = totalWords;
      preLineageMemberIds = new Set(uniqueMemberIds);
    }
    compileVolume(vol);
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
  const showIndex = hasEnabledFixedPage(book.sections, 'index');
  if (!showIndex) {
    deferredIndexRows.length = 0;
  }
  const { preLineageParityShift } = computePreLineageParityShift({
    deferredIndexRowsCount: deferredIndexRows.length,
    hasLineageAnchor:
      lineageStartPageIndex !== null && lineageTocInsertIndex !== null,
    tocEntriesCount: tocEntries.length,
    prefaceTocEntriesCount: prefaceTocEntries.length,
    tocCapacity,
    indexRowsPerPage,
    showToc,
  });
  if (
    lineageStartPageIndex !== null &&
    lineageTocInsertIndex !== null &&
    lineageVolumeStartIdx !== null &&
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
    for (let vIdx = lineageVolumeStartIdx; vIdx < volumes.length; vIdx++) {
      const vol = volumes[vIdx]!;
      if (vol.id === 'preface') continue;
      compileVolume(vol);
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
    lineageStartPageIndex,
    lineageTocInsertIndex,
    backPages: frontMatter.backPages,
    startPageNo: resolvedLayout.startPageNo,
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
