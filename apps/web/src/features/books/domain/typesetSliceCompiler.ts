import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import { contentJsonToOutputHtml } from '../../articles/domain/articleContentCodec';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import { buildLineageGraphIndex, type LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type {
  BookLayoutConfig,
  BookRecord,
  CatalogLineageNode,
  CompiledPage,
  CompiledTocEntry,
} from '../types';
import { appendHtmlDocumentPages } from './bookCompilerHelpers';
import { normalizeBookArticleHtml } from './bookTypesettingEngine';
import { iterCatalogLeaves } from './bookCatalog';
import { buildFrontMatterPages } from './bookFrontMatter';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import { appendLineagePages } from './bookLineagePages';
import { applyBookStartPageNumbering } from './bookPageNumbering';
import {
  generateCompiledPagesPdfBlob,
  type BookPdfGenerationOptions,
  type BookPdfGenerationResult,
} from './bookPdfGenerator';

export type TypesetSliceKind = 'cover' | 'article' | 'lineage';

export interface TypesetSliceResult {
  kind: TypesetSliceKind;
  title: string;
  fileName: string;
  book: BookRecord;
  resolvedHall: string;
  pages: CompiledPage[];
}

export interface SliceBookFallbackMeta {
  projectId: string;
  familyName?: string;
  hallName?: string | null;
  layoutOverride?: BookLayoutConfig;
}

/**
 * 构建无谱书时的内存默认谱书壳，使封面/谱文/谱系在项目尚未建书时也可直接套用默认版式预览与导出 PDF（ADR-0135）。
 */
export function buildSyntheticDefaultBook(
  meta: SliceBookFallbackMeta,
): BookRecord {
  const familyName = meta.familyName?.trim() || '家族';
  const bookName = familyName.endsWith('谱')
    ? familyName
    : `${familyName}族谱`;
  const hallName = meta.hallName?.trim() || '';
  const now = new Date().toISOString();
  return {
    id: `synthetic-default-book-${meta.projectId || 'local'}`,
    projectId: meta.projectId,
    bookName,
    headerName: bookName,
    hallName,
    volumeNo: '卷一',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: meta.layoutOverride ?? { ...DEFAULT_BOOK_LAYOUT },
    editions: [],
    updatedAt: now,
  };
}

function bookContainsLineageChart(book: BookRecord, chartId: string): boolean {
  let found = false;
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'lineage' && leaf.chartId === chartId) {
      found = true;
    }
  });
  return found;
}

function bookContainsArticleId(book: BookRecord, articleId: string): boolean {
  let found = false;
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'article' && leaf.sourceArticleId === articleId) {
      found = true;
    }
  });
  return found;
}

/**
 * 共享四级谱书/版式解析器（ADR-0135）：
 * 1. 引用该谱文/谱系的谱书（若多本则优先 selectedBookId）；
 * 2. 当前选中的谱书（selectedBookId）；
 * 3. 项目首部谱书；
 * 4. 内存默认谱书（不强制用户先建书）。
 */
export function resolveActiveBookForSlice(params: {
  books?: readonly BookRecord[];
  articleId?: string;
  chartId?: string;
  selectedBookId?: string | null;
  fallback: SliceBookFallbackMeta;
}): BookRecord {
  const { books, articleId, chartId, selectedBookId, fallback } = params;
  if (!books || books.length === 0) {
    return buildSyntheticDefaultBook(fallback);
  }

  if (articleId) {
    const referencing = books.filter((b) => bookContainsArticleId(b, articleId));
    if (referencing.length > 0) {
      const preferred = selectedBookId
        ? referencing.find((b) => b.id === selectedBookId)
        : undefined;
      return preferred ?? referencing[0];
    }
  }

  if (chartId) {
    const referencing = books.filter((b) => bookContainsLineageChart(b, chartId));
    if (referencing.length > 0) {
      const preferred = selectedBookId
        ? referencing.find((b) => b.id === selectedBookId)
        : undefined;
      return preferred ?? referencing[0];
    }
  }

  if (selectedBookId) {
    const selected = books.find((b) => b.id === selectedBookId);
    if (selected) return selected;
  }

  return books[0];
}

function sanitizePdfFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ');
  return cleaned || '云谱排印';
}

export interface CompileCoverSliceInput {
  kind: 'cover';
  book: BookRecord;
  resolvedHall?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
}

export interface CompileArticleSliceInput {
  kind: 'article';
  projectId: string;
  article: ArticleDocument;
  /** 编辑器中尚未落库的实时 HTML（优先于 article.contentJson） */
  liveHtml?: string;
  book: BookRecord;
  resolvedHall?: string;
  personsByChart?: Record<string, PersonDto[]>;
}

export interface CompileLineageSliceInput {
  kind: 'lineage';
  projectId: string;
  chartId: string;
  chartName: string;
  lineageTree: TreeItem[];
  members: PersonDto[];
  graphIndex?: LineageGraphIndex;
  projectSurname?: string;
  book: BookRecord;
  resolvedHall?: string;
}

export type CompileTypesetSliceInput =
  | CompileCoverSliceInput
  | CompileArticleSliceInput
  | CompileLineageSliceInput;

function pickRootMemberForChart(
  members: PersonDto[],
  graphIndex: LineageGraphIndex,
): PersonDto | null {
  if (members.length === 0) return null;
  const sorted = [...members].sort((a, b) => {
    const ga = graphIndex.projectionByPerson.get(a.id)?.generation ?? Number.MAX_SAFE_INTEGER;
    const gb = graphIndex.projectionByPerson.get(b.id)?.generation ?? Number.MAX_SAFE_INTEGER;
    if (ga !== gb) return ga - gb;
    const aHasParent = (graphIndex.parentsByChild.get(a.id)?.length ?? 0) > 0 ? 1 : 0;
    const bHasParent = (graphIndex.parentsByChild.get(b.id)?.length ?? 0) > 0 ? 1 : 0;
    if (aHasParent !== bHasParent) return aHasParent - bHasParent;
    return 0;
  });
  return sorted[0] ?? null;
}

/**
 * 统一排印切片编译器（ADR-0135）：
 * 封面（固定 6 页：封一/封二/扉页正/扉页版权/封三/封四）、单篇谱文、单棵谱系均走与全书同源的编译引擎，
 * 独立切片页码始终从第 1 页起编、不持久化、不占用 `BookEdition` 配额。
 */
export function compileTypesetSlice(
  input: CompileTypesetSliceInput,
): TypesetSliceResult {
  const resolvedHall = (
    input.resolvedHall ??
    input.book.hallName ??
    ''
  ).trim();

  if (input.kind === 'cover') {
    const frontMatter = buildFrontMatterPages(input.book, {
      resolvedHall: input.resolvedHall,
      qrImageDataUrl: input.qrImageDataUrl,
      qrUrl: input.qrUrl,
    });
    const baseName = `${input.book.bookName || '谱书'}${input.book.volumeNo ? `-${input.book.volumeNo}` : ''}-封面扉页`;
    return {
      kind: 'cover',
      title: `${input.book.bookName || '谱书'} · 封面扉页`,
      fileName: `${sanitizePdfFilename(baseName)}.pdf`,
      book: input.book,
      resolvedHall,
      pages: frontMatter.fullFrontBackPages,
    };
  }

  if (input.kind === 'article') {
    const layout = input.book.layoutConfig;
    const pages: CompiledPage[] = [];
    const tocEntries: CompiledTocEntry[] = [];
    const prefaceTocEntries: CompiledTocEntry[] = [];
    const displayTitle = input.article.title?.trim() || '未命名谱文';
    const rawHtml =
      input.liveHtml !== undefined
        ? normalizeBookArticleHtml(input.liveHtml)
        : input.article.contentJson
          ? normalizeBookArticleHtml(
              contentJsonToOutputHtml(input.article.contentJson, {
                projectId: input.projectId,
                personsByChart: input.personsByChart ?? {},
              }),
            )
          : `<p>「${displayTitle}」暂无正文内容。</p>`;
    const docAuthor = input.article.author?.trim() || '';
    const bookEditor = input.book.editor?.trim() || '';
    const author =
      docAuthor && docAuthor !== bookEditor ? docAuthor : undefined;

    appendHtmlDocumentPages({
      pages,
      tocEntries,
      prefaceTocEntries,
      book: input.book,
      layout,
      sectionCode: 'body',
      volumeTitle: '谱文',
      sourceNodeId: input.article.id,
      displayTitle,
      html: rawHtml,
      author,
    });

    const numbered = applyBookStartPageNumbering(pages, 1);
    return {
      kind: 'article',
      title: displayTitle,
      fileName: `${sanitizePdfFilename(displayTitle)}.pdf`,
      book: input.book,
      resolvedHall,
      pages: numbered,
    };
  }

  // kind === 'lineage'
  const layout = input.book.layoutConfig;
  const resolvedLayout = resolveBookLayoutOptions(layout);
  const graphIndex = input.graphIndex ?? buildLineageGraphIndex({ persons: input.members, relations: [] });
  const rootMember = pickRootMemberForChart(input.members, graphIndex);
  const pages: CompiledPage[] = [];
  const tocEntries: CompiledTocEntry[] = [];
  const uniqueMemberIds = new Set<string>();
  const chartTitle = input.chartName?.trim() || '谱系';

  if (rootMember) {
    const virtualLeaf: CatalogLineageNode = {
      id: `slice-lineage-${input.chartId}`,
      nodeType: 'lineage',
      totalTitle: chartTitle,
      eyebrowTitle: chartTitle,
      chartId: input.chartId,
      chartName: chartTitle,
      startMemberId: rootMember.id,
      startMemberName: rootMember.displayName || '始祖',
      descendantScope: 'all',
      indexConfig: { enabled: true, tocTitle: '族丁检索表', inToc: true },
      diaoxianConfig: { enabled: true, tocTitle: '吊线图', inToc: true },
      shixiConfig: { enabled: true, tocTitle: '谱系表', inToc: true },
    };

    appendLineagePages({
      projectId: input.projectId,
      book: input.book,
      layout,
      resolvedLayout,
      lineageTree: input.lineageTree,
      personsByChart: { [input.chartId]: input.members },
      graphIndexByChart: { [input.chartId]: graphIndex },
      projectSurname: input.projectSurname,
      pages,
      tocEntries,
      uniqueMemberIds,
      sectionCode: 'lineage',
      volumeTitle: '谱系',
      leaf: virtualLeaf,
    });
  }

  const numbered = applyBookStartPageNumbering(pages, 1);
  return {
    kind: 'lineage',
    title: chartTitle,
    fileName: `${sanitizePdfFilename(`${chartTitle}-谱系`)}.pdf`,
    book: input.book,
    resolvedHall,
    pages: numbered,
  };
}

/**
 * 将任意排印切片经统一 PDF 引擎渲染为 `.pdf` 并触发浏览器下载（ADR-0135）。
 */
export async function downloadTypesetSlicePdf(
  slice: TypesetSliceResult,
  options: Omit<BookPdfGenerationOptions, 'resolvedHall' | 'documentTitle'> = {},
): Promise<BookPdfGenerationResult> {
  if (slice.pages.length === 0) {
    throw new Error('当前内容无可导出页面，请检查内容或版式显示开关');
  }
  const result = await generateCompiledPagesPdfBlob(slice.book, slice.pages, {
    mode: options.mode ?? 'proof',
    resolvedHall: slice.resolvedHall,
    documentTitle: slice.title,
    onProgress: options.onProgress,
    signal: options.signal,
  });

  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = slice.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return result;
}
