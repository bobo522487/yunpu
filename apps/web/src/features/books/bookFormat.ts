import {
  formatPageNumberLabel,
  toChineseNumeral,
  type BanxinPageNumberStyle,
} from '@/lib/banxinTypography';
import { groupIndexRowsByStrokeAndPinyin } from './domain/chineseIndexGrouper';
import type { BookPaperSize, CompiledPage } from './types';
export {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '@/lib/banxinTypography';

export const PAPER_SIZE_LABELS: Record<BookPaperSize, string> = {
  thread_185x290: '标准线装 (185×290mm)',
  d16_210x285: '大度16开 (210×285mm)',
  k16_185x260: '正度16开 (185×260mm)',
};

export const PAPER_SIZE_SHORT_LABELS: Record<BookPaperSize, string> = {
  thread_185x290: '标准线装',
  d16_210x285: '大度16开',
  k16_185x260: '正度16开',
};

export const BINDING_LABELS: Record<'thread' | 'hardcover', string> = {
  thread: '古籍线装',
  hardcover: '现代精装',
};

export const LINEAGE_STYLE_LABELS: Record<
  'euler' | 'su' | 'modern_double',
  string
> = {
  euler: '欧式',
  su: '苏式',
  modern_double: '现代书籍',
};

export function sanitizeVolumeNo(raw: string): string {
  // 限5个汉字或字符，保留常见中文数字与卷标识
  const trimmed = raw.trim();
  const chars = Array.from(trimmed);
  return chars.slice(0, 5).join('');
}

/**
 * 将版本时间戳统一格式化为紧凑本地时间 `YYYY-MM-DD HH:mm`，避免原始 ISO 字符串撑乱列表。
 */
export function formatEditionTimestamp(raw?: string | null): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value)) {
    return value.slice(0, 16);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface BanxinMiddleParts {
  /** Bold Songti volume label when book.volumeNo is set (e.g. "卷一") */
  volumeNo: string;
  /** Regular Songti navigation text */
  bodyText: string;
}

/**
 * Format generation numbers into concise Chinese range text for banxin navigation:
 * - Single gen: "第七世"
 * - Range: "一至九世" / "九至十七世"
 */
export function formatGenerationRangeText(generations: number[]): string {
  const valid = generations.filter((g) => Number.isFinite(g) && g > 0);
  if (valid.length === 0) return '';
  const minGen = Math.min(...valid);
  const maxGen = Math.max(...valid);
  if (minGen === maxGen) {
    return `第${toChineseNumeral(minGen)}世`;
  }
  return `${toChineseNumeral(minGen)}至${toChineseNumeral(maxGen)}世`;
}

/**
 * Derive fine-grained page-level navigation title for right-page banxin (recto)
 * based on page content type (ADR-0114):
 * - article: article title (persisted across continuation pages via banxinTitle)
 * - lineage_tree / lineage_table: "支系/世系名·世代范围" (e.g. "陈氏源流世系·一至九世")
 * - lineage_index: "索引·四画至十四画"
 * - toc: ""（目录页正文区已显示唯一主标题「目录」，版心/页眉留空避免重复）
 */
export function derivePageBanxinNavTitle(
  page: Pick<
    CompiledPage,
    | 'type'
    | 'title'
    | 'banxinTitle'
    | 'treePersons'
    | 'lineageEntries'
    | 'eulerGridPage'
    | 'indexRows'
  >,
): string {
  if (page.type === 'toc') {
    return '';
  }

  const rawBase = (page.banxinTitle || page.title || '')
    .replace(/\s*第[一二三四五六七八九十百千0-9]+世\s*[-—–至]\s*第?[一二三四五六七八九十百千0-9]+世\s*$/, '')
    .trim();

  if (page.type === 'lineage_tree') {
    const range = formatGenerationRangeText(
      (page.treePersons ?? []).map((p) => p.generation),
    );
    if (rawBase && range) return `${rawBase}·${range}`;
    return range || rawBase || '吊线图';
  }

  if (page.type === 'lineage_table') {
    if (page.eulerGridPage?.windowRangeTitle) {
      return page.eulerGridPage.windowRangeTitle;
    }
    const range = formatGenerationRangeText(
      (page.lineageEntries ?? []).map((e) => e.generation),
    );
    if (rawBase && range) return `${rawBase}·${range}`;
    return range || rawBase || '世系表';
  }

  if (page.type === 'lineage_index') {
    const rows = page.indexRows ?? [];
    if (rows.length > 0) {
      const groups = groupIndexRowsByStrokeAndPinyin(rows);
      if (groups.length === 1) {
        return `索引·${groups[0].strokeLabel}`;
      }
      if (groups.length > 1) {
        return `索引·${groups[0].strokeLabel}至${groups[groups.length - 1].strokeLabel}`;
      }
    }
    return rawBase || '索引';
  }

  return rawBase;
}

function joinDedupNav(chapter: string, detail: string): string {
  if (chapter && detail) {
    if (
      detail === chapter ||
      detail.startsWith(`${chapter} ·`) ||
      detail.startsWith(`${chapter}·`)
    ) {
      return detail;
    }
    if (chapter.endsWith(detail)) {
      return chapter;
    }
    return `${chapter}·${detail}`;
  }
  return chapter || detail;
}

/**
 * Resolve banxin middle rail content using publishing "left-macro / right-detail" hierarchy (ADR-0114):
 * - Spread left page (verso): optional bold Songti volumeNo + top-level chapter name
 * - Spread right page (recto): fine-grained current-page locator (article title / branch + gen range / stroke range)
 * - Single-side / classical mode: optional bold Songti volumeNo + deduplicated "chapter·detail"
 */
export function formatBanxinMiddleParts(opts: {
  railOnLeft: boolean;
  mode?: 'spread' | 'single';
  volumeNo?: string;
  chapterTitle?: string;
  articleTitle?: string;
  rightNavTitle?: string;
  /** True on lineage pages (table/tree/index) whose in-page titles are hidden so left pages also show fine-grained location. */
  alwaysShowDetail?: boolean;
}): BanxinMiddleParts {
  const vol = (opts.volumeNo ?? '').trim();
  const chapter = (opts.chapterTitle ?? '').trim();
  const detail = (opts.rightNavTitle || opts.articleTitle || '').trim();

  if (opts.mode === 'single') {
    return {
      volumeNo: vol,
      bodyText: joinDedupNav(chapter, detail),
    };
  }

  if (opts.railOnLeft) {
    return {
      volumeNo: vol,
      bodyText: opts.alwaysShowDetail ? detail || chapter : chapter || detail,
    };
  }

  return {
    volumeNo: '',
    bodyText: detail || chapter,
  };
}

/**
 * Formats a compiled catalog page range for the Book Content Checklist & toolbar
 * badges using the active book's `pageNumberStyle` without `P.` / `第` / `页`
 * (ADR-0184): e.g. `一` / `一-三` (chinese) or `1` / `1-3` (arabic).
 */
export function formatCatalogPageRange(
  range: { start: number; end: number } | undefined,
  pageNumberStyle: BanxinPageNumberStyle = 'arabic',
): string {
  if (!range) return '';
  const startLabel = formatPageNumberLabel(range.start, pageNumberStyle);
  if (range.start === range.end) return startLabel;
  const endLabel = formatPageNumberLabel(range.end, pageNumberStyle);
  return `${startLabel}-${endLabel}`;
}

export function formatTimestampNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}
