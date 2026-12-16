import type { BookLayoutConfig } from '../types';

const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
const EARTHLY_BRANCHES = [
  '子',
  '丑',
  '寅',
  '卯',
  '辰',
  '巳',
  '午',
  '未',
  '申',
  '酉',
  '戌',
  '亥',
] as const;
const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

export interface BuildEyebrowOptions {
  showJunwang?: boolean;
  showHall?: boolean;
}

/**
 * 派生眉题：`[郡望, 堂号].filter(Boolean).join('·')`（如 `颍川郡·聚兴堂`）。
 * 空项或关闭显示项不输出，不补假默认。
 */
export function buildEyebrow(
  junwang?: string | null,
  hallName?: string | null,
  options?: BuildEyebrowOptions,
): string {
  const parts: string[] = [];
  if (options?.showJunwang !== false) {
    const clean = (junwang ?? '').trim();
    if (clean) parts.push(clean);
  }
  if (options?.showHall !== false) {
    const clean = (hallName ?? '').trim();
    if (clean) parts.push(clean);
  }
  return parts.join('·');
}

function parseIsoDateParts(
  dateStr?: string | null,
): { year: number; month: number; day: number } | null {
  const raw = (dateStr ?? '').trim();
  if (!raw) return null;
  const full = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    if (Number.isFinite(year) && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }
  const yearOnly = raw.match(/^(\d{4})/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (Number.isFinite(year)) {
      return { year, month: 6, day: 1 };
    }
  }
  return null;
}

/**
 * 按立春（2 月 4 日）为年界计算六十甲子干支年。
 * 示例：2026-12-16 -> 丙午，2026-01-15 -> 乙巳，2026-02-05 -> 丙午。
 */
export function ganzhiYear(dateStr?: string | null): string {
  const parsed = parseIsoDateParts(dateStr);
  if (!parsed) return '';
  let effectiveYear = parsed.year;
  if (parsed.month < 2 || (parsed.month === 2 && parsed.day < 4)) {
    effectiveYear -= 1;
  }
  const offset = (((effectiveYear - 4) % 60) + 60) % 60;
  return `${HEAVENLY_STEMS[offset % 10]}${EARTHLY_BRANCHES[offset % 12]}`;
}

/**
 * 1–99 整数转汉字序数（3 -> 三，10 -> 十，12 -> 十二，23 -> 二十三）。
 */
export function toChineseOrdinal(n?: number | null): string {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 99) {
    return '';
  }
  if (n < 10) return CHINESE_DIGITS[n] ?? '';
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  const tensStr = tens === 1 ? '十' : `${CHINESE_DIGITS[tens]}十`;
  return ones === 0 ? tensStr : `${tensStr}${CHINESE_DIGITS[ones]}`;
}

const CHINESE_NUM_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

function parseChineseSmallInt(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 99 ? n : null;
  }
  if (s === '十') return 10;
  if (s.startsWith('十') && s.length === 2) {
    const ones = CHINESE_NUM_MAP[s[1]];
    return ones ? 10 + ones : null;
  }
  if (s.endsWith('十') && s.length === 2) {
    const tens = CHINESE_NUM_MAP[s[0]];
    return tens && tens < 10 ? tens * 10 : null;
  }
  if (s.length === 3 && s[1] === '十') {
    const tens = CHINESE_NUM_MAP[s[0]];
    const ones = CHINESE_NUM_MAP[s[2]];
    return tens && ones ? tens * 10 + ones : null;
  }
  if (s.length === 1 && CHINESE_NUM_MAP[s]) {
    return CHINESE_NUM_MAP[s];
  }
  return null;
}

/**
 * 兼容旧 `editionRound` 文本（如「第三届续修」-> `{ editionNo: 3 }`）；
 * 无法解析出 1–99 届次时保留为 `subtitleOverride`。
 */
export function parseLegacyEditionRound(
  raw?: string | null,
): { editionNo?: number; subtitleOverride?: string } {
  const clean = (raw ?? '').trim();
  if (!clean) return {};
  const match = clean.match(/第?\s*([一二三四五六七八九十]+|\d{1,2})\s*[届次修]/);
  if (match) {
    const parsed = parseChineseSmallInt(match[1]);
    if (parsed != null) {
      return { editionNo: parsed };
    }
  }
  return { subtitleOverride: clean };
}

export interface BuildSubtitleArgs {
  ancestorLine?: string | null;
  editionNo?: number | null;
  date?: string | null;
  subtitleOverride?: string | null;
  showAncestorLine?: boolean;
  showEditionNo?: boolean;
}

/**
 * 派生副题：`[支系题, 届次 ? 干支 + 汉字(届次) + '修' : ''].filter(Boolean).join(' · ')`。
 * 若 `subtitleOverride` 非空且两段未全部关闭，优先使用 `subtitleOverride` 作兼容兜底。
 */
export function buildSubtitle(args: BuildSubtitleArgs): string {
  const showLine = args.showAncestorLine !== false;
  const showEdition = args.showEditionNo !== false;
  if (!showLine && !showEdition) return '';

  const linePart = showLine ? (args.ancestorLine ?? '').trim() : '';
  const ord = showEdition ? toChineseOrdinal(args.editionNo) : '';
  const gz = ord ? ganzhiYear(args.date) : '';
  const editionPart = ord ? `${gz}${ord}修` : '';

  const derived = [linePart, editionPart].filter(Boolean).join(' · ');
  if (derived) return derived;

  const override = (args.subtitleOverride ?? '').trim();
  return override;
}

/**
 * 生成默认存档编号：`YP-{年份}-{三位流水}`（如 `YP-2026-001`）。
 */
export function buildArchiveCode(
  yearOrDate?: string | number | null,
  seq = 1,
): string {
  const parsedYear =
    typeof yearOrDate === 'number'
      ? String(yearOrDate)
      : (parseIsoDateParts(yearOrDate)?.year ?? new Date().getFullYear());
  const safeSeq = Math.max(1, Math.floor(seq));
  return `YP-${parsedYear}-${String(safeSeq).padStart(3, '0')}`;
}

/**
 * 将 ISO 日期格式化为「公元 · 干支年」展示文本（如 `2026年12月16日 · 丙午年`）。
 */
export function formatDateWithGanzhi(dateStr?: string | null): string {
  const raw = (dateStr ?? '').trim();
  if (!raw) return '';
  const parsed = parseIsoDateParts(raw);
  if (!parsed) return raw;
  const gz = ganzhiYear(raw);
  const full = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const base = full
    ? `${parsed.year}年${parsed.month}月${parsed.day}日`
    : `${parsed.year}年`;
  return gz ? `${base} · ${gz}年` : base;
}

/**
 * 判断某前置/封底字段是否被隐藏；同时向后兼容旧 `showCoverHallName` / `showCoverVolume` 开关。
 */
export function isFieldHidden(
  hiddenFields: readonly string[] | undefined,
  fieldKey: string,
  legacyLayout?: Pick<BookLayoutConfig, 'showCoverHallName' | 'showCoverVolume'>,
): boolean {
  if (hiddenFields?.includes(fieldKey)) return true;
  if (hiddenFields === undefined && legacyLayout) {
    if (
      (fieldKey === 'cover.hall' || fieldKey === 'cover.junwang') &&
      legacyLayout.showCoverHallName === false
    ) {
      return true;
    }
    if (fieldKey === 'cover.volume' && legacyLayout.showCoverVolume === false) {
      return true;
    }
  }
  return false;
}
