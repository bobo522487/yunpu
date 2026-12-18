import type { BookPaperSize } from './types';
export {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '@/lib/banxinTypography';

export const PAPER_SIZE_LABELS: Record<BookPaperSize, string> = {
  thread_185x290: '标准线装 (18.5cm x 29.0cm)',
  a4_210x297: '大十六开 A4 (21.0cm x 29.7cm)',
  k16_185x260: '正度16开 (185×260mm)',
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

export interface BanxinMiddleParts {
  /** Bold Heiti volume label when book.volumeNo is set (e.g. "卷一") */
  volumeNo: string;
  /** Regular Songti text: "章节 · 谱文标题" (deduplicated) or right-page book subtitle */
  bodyText: string;
}

/**
 * Resolve banxin middle rail content for left/right spreads (ADR-0114):
 * - Left page: optional bold volumeNo + "章节 · 谱文标题" (deduplicated)
 * - Right page: book subtitle when present, otherwise falls back to left-page rule
 */
export function formatBanxinMiddleParts(opts: {
  railOnLeft: boolean;
  volumeNo?: string;
  chapterTitle?: string;
  articleTitle?: string;
  bookSubtitle?: string;
}): BanxinMiddleParts {
  const vol = (opts.volumeNo ?? '').trim();
  const chapter = (opts.chapterTitle ?? '').trim();
  const article = (opts.articleTitle ?? '').trim();
  const subtitle = (opts.bookSubtitle ?? '').trim();

  let chapterAndTitle: string;
  if (chapter && article) {
    if (
      article === chapter ||
      article.startsWith(`${chapter} ·`) ||
      article.startsWith(`${chapter}·`)
    ) {
      chapterAndTitle = article;
    } else if (chapter.endsWith(article)) {
      chapterAndTitle = chapter;
    } else {
      chapterAndTitle = `${chapter} · ${article}`;
    }
  } else {
    chapterAndTitle = chapter || article;
  }

  if (opts.railOnLeft) {
    return { volumeNo: vol, bodyText: chapterAndTitle };
  }
  if (subtitle) {
    return { volumeNo: '', bodyText: subtitle };
  }
  return { volumeNo: vol, bodyText: chapterAndTitle };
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
