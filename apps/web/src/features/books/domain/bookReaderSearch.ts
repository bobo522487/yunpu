import { BINDING_LABELS, LINEAGE_STYLE_LABELS } from '../bookFormat';
import type { BookLayoutConfig, BookPaperSize, CompiledPage } from '../types';

export interface ReaderSearchHit {
  pageIndex: number;
  pageNo: number;
  sectionLabel: string;
  snippet: string;
  matchStart: number;
  matchEnd: number;
  matchCount: number;
}

export interface BookLayoutSpecSummary {
  bindingLabel: string;
  styleLabel: string;
  dimensionsCm: string;
  dimensionsMm: string;
  compactSummary: string;
  paperLabel: string;
}

const PAPER_DIMENSIONS_CM: Record<BookPaperSize, string> = {
  thread_185x290: '18.5×29',
  d16_210x285: '21×28.5',
  k16_185x260: '18.5×26',
};

const PAPER_DIMENSIONS_MM: Record<BookPaperSize, string> = {
  thread_185x290: '185 × 290 mm',
  d16_210x285: '210 × 285 mm',
  k16_185x260: '185 × 260 mm',
};

const PAPER_NAME_LABELS: Record<BookPaperSize, string> = {
  thread_185x290: '标准线装',
  d16_210x285: '大度16开',
  k16_185x260: '正度16开',
};

const GEN_NUM_LABELS: Record<number, string> = {
  3: '三世',
  4: '四世',
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
  9: '九世',
  10: '十世',
};

/**
 * 格式化左侧栏与文档属性展示的版式摘要（装帧、体例与物理尺寸厘米）。
 */
export function formatBookLayoutSpecSummary(
  layout: BookLayoutConfig,
): BookLayoutSpecSummary {
  const bindingLabel =
    layout.bindingStyle === 'hardcover'
      ? '硬壳精装'
      : BINDING_LABELS[layout.bindingStyle] ?? '古籍线装';

  const baseStyle = LINEAGE_STYLE_LABELS[layout.lineageStyle] ?? '现代版';
  const stylePrefix =
    layout.lineageStyle === 'modern_double' ? '现代版' : baseStyle;
  const genCount = layout.lineageTreeGenerations ?? 5;
  const genLabel = GEN_NUM_LABELS[genCount] ?? `${genCount}世`;
  const styleLabel = `${stylePrefix} ${genLabel}`;

  const dimensionsCm = PAPER_DIMENSIONS_CM[layout.paperSize] ?? '21×28.5';
  const dimensionsMm = PAPER_DIMENSIONS_MM[layout.paperSize] ?? '210 × 285 mm';
  const paperLabel = PAPER_NAME_LABELS[layout.paperSize] ?? layout.paperSize;
  const compactSummary = `${bindingLabel} ${styleLabel}   ${dimensionsMm}`;

  return {
    bindingLabel,
    styleLabel,
    dimensionsCm,
    dimensionsMm,
    compactSummary,
    paperLabel,
  };
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 提取单个编译页的所有可检索纯文本（章节标题、谱文正文、检索表、吊线图与谱系表人名/行传）。
 */
export function extractPageSearchableText(page: CompiledPage): string {
  const parts: string[] = [];

  if (page.chapterTitle) parts.push(page.chapterTitle);
  if (page.banxinTitle) parts.push(page.banxinTitle);
  if (page.title) parts.push(page.title);
  if (page.author) parts.push(page.author);

  if (page.frontMatter) {
    const fm = page.frontMatter as unknown as Record<string, unknown>;
    for (const key of [
      'bookName',
      'title',
      'subtitle',
      'hallName',
      'junwang',
      'volumeNo',
      'editor',
      'backSummary',
      'summary',
    ]) {
      const val = fm[key];
      if (typeof val === 'string' && val.trim()) parts.push(val);
    }
  }

  if (page.contentHtml) {
    const clean = stripHtmlTags(page.contentHtml);
    if (clean) parts.push(clean);
  }

  if (page.tocEntries && page.tocEntries.length > 0) {
    for (const entry of page.tocEntries) {
      parts.push(entry.title);
    }
  }

  if (page.indexRows && page.indexRows.length > 0) {
    for (const row of page.indexRows) {
      parts.push(row.name);
      if (row.fatherName) parts.push(row.fatherName);
    }
  }

  if (page.treePersons && page.treePersons.length > 0) {
    for (const person of page.treePersons) {
      parts.push(person.name);
      if (person.briefBio) parts.push(person.briefBio);
      if (person.spousesText) parts.push(person.spousesText);
    }
  }

  if (page.lineageEntries && page.lineageEntries.length > 0) {
    for (const entry of page.lineageEntries) {
      parts.push(entry.name);
      if (entry.aliasesText) parts.push(entry.aliasesText);
      if (entry.fatherName) parts.push(entry.fatherName);
      if (entry.spousesText) parts.push(entry.spousesText);
      if (entry.summaryText) parts.push(entry.summaryText);
      if (entry.childrenNames && entry.childrenNames.length > 0) {
        parts.push(entry.childrenNames.join(' '));
      }
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function resolveSectionLabel(page: CompiledPage, pageIndex: number): string {
  if (page.type === 'cover') return '封面';
  if (page.type === 'cover_inside') return '封面内页';
  if (page.type === 'title_page') return '扉页';
  if (page.type === 'copyright') return '版权页';
  if (page.type === 'toc') return '谱书总目';
  if (page.type === 'back_cover_inside') return '封底内页';
  if (page.type === 'back_cover') return '封底';
  return page.banxinTitle || page.title || page.chapterTitle || `第 ${pageIndex + 1} 页`;
}

/**
 * 对全书 CompiledPage[] 执行关键词全文检索（大小写不敏感），每命中一页返回首处上下文片段与命中计数。
 */
export function searchCompiledPages(
  pages: readonly CompiledPage[],
  rawQuery: string,
): ReaderSearchHit[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const lowerQuery = query.toLowerCase();
  const hits: ReaderSearchHit[] = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const text = extractPageSearchableText(page);
    if (!text) continue;
    const lowerText = text.toLowerCase();
    const firstIdx = lowerText.indexOf(lowerQuery);
    if (firstIdx < 0) continue;

    let matchCount = 0;
    let searchFrom = 0;
    while (searchFrom <= lowerText.length) {
      const pos = lowerText.indexOf(lowerQuery, searchFrom);
      if (pos < 0) break;
      matchCount += 1;
      searchFrom = pos + lowerQuery.length;
    }

    const contextBefore = 14;
    const contextAfter = 22;
    const start = Math.max(0, firstIdx - contextBefore);
    const end = Math.min(text.length, firstIdx + query.length + contextAfter);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    const rawSnippet = text.slice(start, end);
    const snippet = `${prefix}${rawSnippet}${suffix}`;
    const matchStart = prefix.length + (firstIdx - start);
    const matchEnd = matchStart + query.length;

    hits.push({
      pageIndex: i,
      pageNo: page.pageNo || i + 1,
      sectionLabel: resolveSectionLabel(page, i),
      snippet,
      matchStart,
      matchEnd,
      matchCount,
    });
  }

  return hits;
}
