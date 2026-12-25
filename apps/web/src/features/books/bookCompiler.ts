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
import { getCatalogVolumes } from './domain/bookCatalog';
import {
  appendHtmlDocumentPages,
  buildSystemNodeHtml,
  computeCatalogPageRanges,
  expandCompiledTocPages,
  resolveChartPersons,
  sliceLineagePersons,
  splitHtmlIntoPages,
} from './domain/bookCompilerHelpers';
import { reconcileSpreadTierPlaques } from './domain/bookFlipReaderModel';
import { buildFrontMatterPages } from './domain/bookFrontMatter';
import { resolveBookLayoutOptions } from './domain/bookLayoutPresets';
import { computeIndexRowsPerPage } from './domain/bookIndexLayout';
import { appendLineagePages } from './domain/bookLineagePages';
import { sortIndexRowsGlobally } from './domain/chineseIndexGrouper';
import { remapEulerGridPageCrossRefs } from './domain/eulerRegisterLayout';
import {
  applyBookStartPageNumbering,
  computeTocPageCapacity,
  normalizeBookArticleHtml,
} from './domain/bookTypesettingEngine';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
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
  const projectedIdxPages =
    deferredIndexRows.length > 0 &&
    lineageStartPageIndex !== null &&
    lineageTocInsertIndex !== null
      ? Math.max(1, Math.ceil(deferredIndexRows.length / indexRowsPerPage))
      : 0;
  const projectedTocCount =
    (tocEntries.length > 0 ? tocEntries.length : prefaceTocEntries.length) +
    (projectedIdxPages > 0 ? 1 : 0);
  const projectedExtraTocPages =
    projectedTocCount <= tocCapacity.firstPage
      ? 0
      : Math.ceil(
          (projectedTocCount - tocCapacity.firstPage) /
            Math.max(1, tocCapacity.continuationPage),
        );
  const preLineageParityShift = projectedIdxPages + projectedExtraTocPages;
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
  }

  // 在「正文」与「世系」之间插入全书统一「索引」段，并顺延其后全部页码与跨页引用（ADR-0186）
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
      pages[i] = {
        ...pg,
        pageNo: pg.pageNo + totalIdxPages,
        ...(pg.indexRows
          ? {
              indexRows: pg.indexRows.map((row) => ({
                ...row,
                pageRef: shiftRef(row.pageRef),
              })),
            }
          : {}),
        ...(pg.treePersons
          ? {
              treePersons: pg.treePersons.map((tp) => ({
                ...tp,
                ...(tp.shixiPageRef
                  ? { shixiPageRef: shiftRef(tp.shixiPageRef) }
                  : {}),
                ...(tp.continuationPageRef
                  ? { continuationPageRef: shiftRef(tp.continuationPageRef) }
                  : {}),
                ...(tp.continuationFromPageRef
                  ? {
                      continuationFromPageRef: shiftRef(
                        tp.continuationFromPageRef,
                      ),
                    }
                  : {}),
              })),
            }
          : {}),
        ...(pg.eulerGridPage
          ? {
              eulerGridPage: remapEulerGridPageCrossRefs(
                pg.eulerGridPage,
                shiftRef,
              ),
            }
          : {}),
        ...(pg.lineageEntries
          ? {
              lineageEntries: pg.lineageEntries.map((entry) => ({
                ...entry,
                ...(entry.fatherPageRef
                  ? { fatherPageRef: shiftRef(entry.fatherPageRef) }
                  : {}),
                ...(entry.childrenRefs
                  ? {
                      childrenRefs: entry.childrenRefs.map((c) => ({
                        ...c,
                        ...(c.pageRef !== undefined
                          ? { pageRef: shiftRef(c.pageRef) }
                          : {}),
                      })),
                    }
                  : {}),
              })),
            }
          : {}),
      };
    }

    const sortedDeferredRows = sortIndexRowsGlobally(deferredIndexRows);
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
        eyebrowTitle: '索引',
        hallName: book.hallName || '',
        banxinTitle: '检索表',
        title: '检索表',
        indexRows: sliceRows,
      });
    }

    pages.splice(lineageStartPageIndex, 0, ...unifiedIndexPages);
    tocEntries.splice(lineageTocInsertIndex, 0, {
      title: '索引',
      sectionLabel: '索引',
      pageNo: lineageStartPageIndex + 1,
      level: 1,
    });
  }

  const finalTocEntries =
    tocEntries.length > 0 ? tocEntries : prefaceTocEntries;
  expandCompiledTocPages(
    pages,
    tocPageIndex,
    finalTocEntries,
    tocCapacity,
  );

  // 双面打印奇偶补白（ADR-0135）：若正文总页数为奇数，在封底内页前补 1 页纯素净空白衬页
  if (frontMatter.backPages.length > 0 && pages.length % 2 === 1) {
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

  // Back cover (封底内页 + 封底：随封面组开关追加至全书末页，不入总目录)
  for (const bp of frontMatter.backPages) {
    pages.push({
      ...bp,
      pageNo: pages.length + 1,
    });
  }

  const reconciledPages = reconcileSpreadTierPlaques(pages);
  const numberedPages = applyBookStartPageNumbering(
    reconciledPages,
    resolvedLayout.startPageNo,
  );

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
