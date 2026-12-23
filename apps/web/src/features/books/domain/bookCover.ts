import {
  FONT_REGISTRY,
  LEGACY_FONT_ID_ALIASES,
  FRONT_MATTER_FONT_OPTIONS as REGISTRY_FRONT_MATTER_FONT_OPTIONS,
  getFontCssStack,
  readFrontMatterFieldStyle,
  resolveEffectiveFontId,
} from '@yunpu/book-engine';
import type {
  BookFrontMatterStyle,
  BookLayoutConfig,
  BookPublishingMeta,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
} from '../types';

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

export const QIJIC_FONT_CSS_URL = 'https://fontsapi.zeoseven.com/81/main/result.css';
export const QIJIC_CHINA_CDN_CSS_URL =
  'https://registry.npmmirror.com/@chinese-fonts/hldqjt/3.0.0/files/dist/qiji-fallback/result.css';
export const QIJIC_FONT_CSS_URLS: readonly string[] = [
  QIJIC_CHINA_CDN_CSS_URL,
  QIJIC_FONT_CSS_URL,
];

export interface FrontMatterFontOption {
  value: FrontMatterFontFamily;
  label: string;
  shortLabel: string;
  stack: string;
}

export const FRONT_MATTER_FONT_OPTIONS: readonly FrontMatterFontOption[] =
  REGISTRY_FRONT_MATTER_FONT_OPTIONS;

const SAFE_QR_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_QR_REMOTE_URL_RE = /^(?:https?:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]+)$/i;

export function sanitizeQrImageDataUrl(
  url?: string | null,
): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (SAFE_QR_DATA_URL_RE.test(trimmed) || SAFE_QR_REMOTE_URL_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function getFrontMatterFontStack(
  fontFamily?: FrontMatterFontFamily | null,
): string {
  return getFontCssStack(fontFamily, 'zhaohua');
}

export type NormalizedCoverStyle =
  | 'pine_gold'
  | 'indigo_gold'
  | 'ochre_ivory'
  | 'cinnabar_gold'
  | 'modern';

export type NormalizedTitleStyle =
  | 'traditional'
  | 'song_landscape'
  | 'palace_dragon'
  | 'modern';

export interface TitleTemplateVisual {
  style: NormalizedTitleStyle;
  bgImageUrl?: string;
  titlePaperBg: string;
  copyrightPaperBg: string;
  insetFrame: boolean;
}

export const TITLE_TEMPLATE_VISUALS: Record<
  NormalizedTitleStyle,
  TitleTemplateVisual
> = {
  traditional: {
    style: 'traditional',
    titlePaperBg: '#FFFFFF',
    copyrightPaperBg: '#FFFFFF',
    insetFrame: false,
  },
  song_landscape: {
    style: 'song_landscape',
    bgImageUrl: '/images/front-matter/title-song-landscape.jpg',
    titlePaperBg: '#FFFFFF',
    copyrightPaperBg: '#FFFFFF',
    insetFrame: false,
  },
  palace_dragon: {
    style: 'palace_dragon',
    bgImageUrl: '/images/front-matter/title-palace-dragon.jpg',
    titlePaperBg: '#FFFFFF',
    copyrightPaperBg: '#FFFFFF',
    insetFrame: true,
  },
  modern: {
    style: 'modern',
    titlePaperBg: '#FFFFFF',
    copyrightPaperBg: '#FFFFFF',
    insetFrame: false,
  },
};

export interface ChineseFontSizeOption {
  label: string;
  px: number;
}

/** 国标常用 13 档中文字号（底层持久化为 px，兼容历史数据） */
export const CHINESE_FONT_SIZE_OPTIONS: readonly ChineseFontSizeOption[] = [
  { label: '初号', px: 56 },
  { label: '小初', px: 48 },
  { label: '一号', px: 35 },
  { label: '小一', px: 32 },
  { label: '二号', px: 29 },
  { label: '小二', px: 24 },
  { label: '三号', px: 21 },
  { label: '小三', px: 20 },
  { label: '四号', px: 19 },
  { label: '小四', px: 16 },
  { label: '五号', px: 14 },
  { label: '小五', px: 12 },
  { label: '六号', px: 10 },
] as const;

export function snapToChineseFontSize(px: number): number {
  let best = CHINESE_FONT_SIZE_OPTIONS[0];
  let bestDiff = Math.abs(px - best.px);
  for (const opt of CHINESE_FONT_SIZE_OPTIONS) {
    const diff = Math.abs(px - opt.px);
    if (diff < bestDiff) {
      best = opt;
      bestDiff = diff;
    }
  }
  return best.px;
}

export function formatChineseFontSizeLabel(px: number): string {
  const snapped = snapToChineseFontSize(px);
  return (
    CHINESE_FONT_SIZE_OPTIONS.find((opt) => opt.px === snapped)?.label ??
    `${px}px`
  );
}

export interface CoverTemplatePalette {
  style: NormalizedCoverStyle;
  name: string;
  clothBg: string;
  clothBorder: string;
  threadColor: string;
  slipBg: string;
  slipBorder: string;
  slipText: string;
  sealBg: string;
  isThreadBound: boolean;
}

const CINNABAR_GOLD_PALETTE: CoverTemplatePalette = {
  style: 'cinnabar_gold',
  name: '绛红',
  clothBg: '#8C221C',
  clothBorder: '#631612',
  threadColor: '#FAF5EB',
  slipBg: '#F4DA6B',
  slipBorder: '#161412',
  slipText: '#141210',
  sealBg: '#B8332A',
  isThreadBound: true,
};

const PINE_GOLD_PALETTE: CoverTemplatePalette = {
  style: 'pine_gold',
  name: '墨绿',
  clothBg: '#132220',
  clothBorder: '#0B1615',
  threadColor: '#F3F4F2',
  slipBg: '#F4DA6B',
  slipBorder: '#161412',
  slipText: '#141210',
  sealBg: '#B8332A',
  isThreadBound: true,
};

const INDIGO_GOLD_PALETTE: CoverTemplatePalette = {
  style: 'indigo_gold',
  name: '藏青',
  clothBg: '#2C5081',
  clothBorder: '#1E3A63',
  threadColor: '#F3F4F6',
  slipBg: '#F4DA6B',
  slipBorder: '#161412',
  slipText: '#141210',
  sealBg: '#B8332A',
  isThreadBound: true,
};

const OCHRE_IVORY_PALETTE: CoverTemplatePalette = {
  style: 'ochre_ivory',
  name: '宣黄',
  clothBg: '#C9A735',
  clothBorder: '#A88824',
  threadColor: '#FAF7EE',
  slipBg: '#FAF7EE',
  slipBorder: '#1B1916',
  slipText: '#1A1815',
  sealBg: '#B8332A',
  isThreadBound: true,
};

/** 历史「现代素雅」封面配色：不再出现在选择器中，仅保留给已发布历史快照渲染兼容。 */
const MODERN_COVER_PALETTE: CoverTemplatePalette = {
  style: 'modern',
  name: '现代素雅',
  clothBg: '#FAFAF8',
  clothBorder: '#E4E2DC',
  threadColor: '#1F2933',
  slipBg: '#FAFAF8',
  slipBorder: '#1F2933',
  slipText: '#1F2933',
  sealBg: '#B8332A',
  isThreadBound: false,
};

/** 封面选择器展示顺序：朱红鎏金排第一位（默认），去除现代素雅。 */
export const COVER_TEMPLATE_PALETTES: readonly CoverTemplatePalette[] = [
  INDIGO_GOLD_PALETTE,
  CINNABAR_GOLD_PALETTE,
  OCHRE_IVORY_PALETTE,
  PINE_GOLD_PALETTE,
] as const;

export type CoverTitleSlipStyle = 'white' | 'gold';

export interface CoverTitleSlipOption {
  id: CoverTitleSlipStyle;
  label: string;
  swatchBg: string;
  swatchBorder: string;
}

export const COVER_TITLE_SLIP_OPTIONS: readonly CoverTitleSlipOption[] = [
  {
    id: 'white',
    label: '白色',
    swatchBg: '#FDFBF7',
    swatchBorder: '#8C7B65',
  },
  {
    id: 'gold',
    label: '鎏金',
    swatchBg: '#F6E6B8',
    swatchBorder: '#B88A2E',
  },
];

export function resolveCoverTitleSlipPalette(
  palette: CoverTemplatePalette,
  titleSlipStyle?: CoverTitleSlipStyle | null,
): CoverTemplatePalette {
  if (titleSlipStyle === 'gold') {
    return {
      ...palette,
      slipBg: '#F4DA6B',
      slipBorder: '#161412',
      slipText: '#141210',
    };
  }
  return {
    ...palette,
    slipBg: '#FDFBF7',
    slipBorder: '#3E362E',
    slipText: '#1F1B16',
  };
}

export type ActiveCoverPatternId =
  | 'none'
  | 'pattern_1'
  | 'plum'
  | 'round_dragon';

export type CoverPatternId =
  | ActiveCoverPatternId
  | 'pattern_2'
  | 'pattern_3'
  | 'pattern_4';

export interface CoverPatternOption {
  id: ActiveCoverPatternId;
  label: string;
}

export const COVER_PATTERN_OPTIONS: readonly CoverPatternOption[] = [
  { id: 'none', label: '无' },
  { id: 'pattern_1', label: '回纹' },
  { id: 'plum', label: '梅花' },
  { id: 'round_dragon', label: '团龙' },
] as const;

/** 归一化暗纹枚举：历史已下线的菱纹/云纹/龟背（pattern_2~4）静默回退为无。 */
export function normalizeCoverPattern(
  pattern?: CoverPatternId | null,
): ActiveCoverPatternId {
  if (pattern === 'pattern_1' || pattern === 'plum' || pattern === 'round_dragon') {
    return pattern;
  }
  return 'none';
}

/** 构造单朵五瓣梅花 SVG 片段（用于梅花织锦暗纹无缝平铺）。 */
function buildPlumBlossomSvg(cx: number, cy: number, r: number, rotDeg: number): string {
  const petals: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const a = ((rotDeg + i * 72) * Math.PI) / 180;
    const px = (cx + Math.cos(a) * r * 0.62).toFixed(1);
    const py = (cy + Math.sin(a) * r * 0.62).toFixed(1);
    petals.push(`<circle cx='${px}' cy='${py}' r='${(r * 0.44).toFixed(1)}'/>`);
  }
  return `<g>${petals.join('')}<circle cx='${cx}' cy='${cy}' r='${(r * 0.22).toFixed(1)}' fill='none'/></g>`;
}

/** 构造单枚双环团龙圆章 SVG 片段（用于团龙织锦暗纹错位平铺）。 */
function buildRoundDragonMedallionSvg(cx: number, cy: number): string {
  return [
    `<g transform='translate(${cx},${cy})'>`,
    // 外双环锦框
    `<circle cx='0' cy='0' r='26' fill='none' stroke-width='1.2'/>`,
    `<circle cx='0' cy='0' r='23.2' fill='none' stroke-width='0.7' stroke-dasharray='2.4 1.6'/>`,
    // 盘曲龙身（S 形首尾回抱，环绕中心火珠）
    `<path d='M-4 -17 C8 -19 19 -11 18 1 C17 12 8 18 -3 17 C-14 16 -19 7 -15 -3 C-12 -10 -4 -12 3 -8 C9 -5 10 3 5 7 C1 10 -5 8 -6 3' fill='none' stroke-width='3.2' stroke-linecap='round'/>`,
    `<path d='M-4 -17 C8 -19 19 -11 18 1 C17 12 8 18 -3 17 C-14 16 -19 7 -15 -3 C-12 -10 -4 -12 3 -8 C9 -5 10 3 5 7 C1 10 -5 8 -6 3' fill='none' stroke-width='1.1' stroke-dasharray='1.6 2.2' stroke-linecap='round'/>`,
    // 龙头、龙角与龙须
    `<path d='M-4 -17 L-10 -15 L-13 -11 L-7 -10 Z' stroke-width='0.9'/>`,
    `<path d='M-7 -17 C-9 -21 -6 -22 -3 -20 M-10 -14 C-14 -16 -16 -13 -13 -11 M-13 -10 C-17 -8 -16 -5 -12 -6' fill='none' stroke-width='0.85' stroke-linecap='round'/>`,
    // 龙爪与云气
    `<path d='M13 -9 L18 -11 M16 -8 L19 -6 M12 12 L16 15 M10 14 L12 18 M-14 7 L-19 9 M-12 10 L-16 14' fill='none' stroke-width='0.95' stroke-linecap='round'/>`,
    `<path d='M-2 -2 C1 -4 4 -1 2 2 C0 4 -3 2 -2 -2 Z' stroke-width='0.9'/>`,
    `<circle cx='0' cy='0' r='2.1' stroke-width='0.8'/>`,
    `</g>`,
  ].join('');
}

/** 内置轻量化 SVG 无缝平铺暗纹（低对比度，正交叠加于封面与封底底色之上）。 */
export function getCoverPatternCssUrl(
  pattern?: CoverPatternId | null,
  inkHex = '#ffffff',
): string | undefined {
  const normalized = normalizeCoverPattern(pattern);
  if (normalized === 'none') return undefined;
  const ink = encodeURIComponent(inkHex);
  if (normalized === 'pattern_1') {
    // 回纹：传统几何方回纹
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 48 48' fill='none' stroke='${ink}' stroke-opacity='0.095' stroke-width='1.1'><path d='M4 4h40v40H4zM10 10h28v28H10zM16 16h16v16H16z'/></svg>`;
    return `url("data:image/svg+xml,${svg}")`;
  }
  if (normalized === 'plum') {
    // 梅花：古籍冰梅暗花织锦（错落五瓣梅花 + 细枝花蕾 + 冰裂锦地）
    const blossoms = [
      buildPlumBlossomSvg(22, 24, 11.5, 12),
      buildPlumBlossomSvg(78, 18, 9, 36),
      buildPlumBlossomSvg(104, 52, 12, 22),
      buildPlumBlossomSvg(54, 64, 13, 8),
      buildPlumBlossomSvg(18, 86, 9.5, 48),
      buildPlumBlossomSvg(84, 98, 11.5, 18),
    ].join('');
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'>` +
      // 冰裂织锦底纹
      `<g fill='none' stroke='${ink}' stroke-opacity='0.065' stroke-width='0.8'>` +
      `<path d='M0 32 L36 12 L68 38 L120 20 M0 88 L40 62 L76 86 L120 72 M28 0 L36 12 L24 54 L40 62 L30 120 M84 0 L68 38 L94 64 L76 86 L88 120'/>` +
      `</g>` +
      // 细枝与花蕾
      `<g fill='none' stroke='${ink}' stroke-opacity='0.095' stroke-width='0.95' stroke-linecap='round'>` +
      `<path d='M0 44 Q24 34 46 48 T98 42 T120 44 M10 108 Q36 92 64 102 T120 108 M44 0 Q54 28 48 56 T58 120'/>` +
      `</g>` +
      // 错落五瓣梅花
      `<g fill='${ink}' fill-opacity='0.065' stroke='${ink}' stroke-opacity='0.115' stroke-width='0.8'>` +
      blossoms +
      `</g>` +
      `<g fill='${ink}' fill-opacity='0.11'>` +
      `<circle cx='42' cy='38' r='1.8'/><circle cx='92' cy='32' r='1.6'/><circle cx='34' cy='72' r='1.7'/><circle cx='106' cy='82' r='1.6'/><circle cx='66' cy='112' r='1.8'/>` +
      `</g></svg>`;
    return `url("data:image/svg+xml,${svg}")`;
  }
  // 团龙：传统双环圆框团龙 + 细密锦地网格（错位砖形平铺）
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='144' height='144' viewBox='0 0 144 144'>` +
    `<defs><pattern id='bg' width='12' height='12' patternUnits='userSpaceOnUse'>` +
    `<path d='M6 0L12 6L6 12L0 6Z' fill='none' stroke='${ink}' stroke-opacity='0.075' stroke-width='0.7'/>` +
    `<circle cx='6' cy='6' r='1.2' fill='${ink}' fill-opacity='0.055'/>` +
    `</pattern></defs>` +
    `<rect width='144' height='144' fill='url(%23bg)'/>` +
    `<g fill='${ink}' fill-opacity='0.055' stroke='${ink}' stroke-opacity='0.145'>` +
    buildRoundDragonMedallionSvg(36, 36) +
    buildRoundDragonMedallionSvg(108, 108) +
    `</g></svg>`;
  return `url("data:image/svg+xml,${svg}")`;
}

export const COVER_PALETTE_BY_STYLE: Record<
  NormalizedCoverStyle,
  CoverTemplatePalette
> = {
  cinnabar_gold: CINNABAR_GOLD_PALETTE,
  pine_gold: PINE_GOLD_PALETTE,
  indigo_gold: INDIGO_GOLD_PALETTE,
  ochre_ivory: OCHRE_IVORY_PALETTE,
  modern: MODERN_COVER_PALETTE,
};

/**
 * 归一化封面模板键：缺省或历史 `'traditional'` 统一映射为 `'cinnabar_gold'`（朱红鎏金）；
 * 已保存的 `'modern'` 仍原样保留，确保历史快照渲染兼容。
 */
export function normalizeCoverStyle(
  style?: BookFrontMatterStyle | null,
): NormalizedCoverStyle {
  if (style === 'cinnabar_gold') return 'cinnabar_gold';
  if (style === 'pine_gold') return 'pine_gold';
  if (style === 'indigo_gold') return 'indigo_gold';
  if (style === 'ochre_ivory') return 'ochre_ivory';
  if (style === 'modern') return 'modern';
  return 'cinnabar_gold';
}

/**
 * 归一化扉页模板键：缺省或非扉页模板键统一映射为 `'palace_dragon'`（宫廷双龙）；
 * 已保存的 `'traditional'` 仍原样保留，确保历史快照渲染兼容。
 */
export function normalizeTitleStyle(
  style?: BookFrontMatterStyle | null,
): NormalizedTitleStyle {
  if (style === 'palace_dragon') return 'palace_dragon';
  if (style === 'song_landscape') return 'song_landscape';
  if (style === 'modern') return 'modern';
  if (style === 'traditional') return 'traditional';
  return 'palace_dragon';
}

export interface ResolvedFieldTypography {
  fontFamily: FrontMatterFontFamily;
  fontSize: number;
  letterSpacing: number;
}

const MODERN_HEADING_FIELD_KEYS = new Set<string>([
  'cover.title',
  'title.title',
]);

export const DEFAULT_FRONT_MATTER_FIELD_STYLES: Readonly<
  Record<string, ResolvedFieldTypography>
> = {
  'cover.title': { fontFamily: 'zhaohua', fontSize: 35, letterSpacing: 5 },
  'cover.subtitle': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'cover.junwang': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'cover.hall': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'cover.volume': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 3 },
  'title.title': { fontFamily: 'zhaohua', fontSize: 48, letterSpacing: 8 },
  'title.subtitle': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'title.junwang': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'title.hall': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'title.volume': { fontFamily: 'zhaohua', fontSize: 14, letterSpacing: 2 },
  'title.compilationDate': { fontFamily: 'kinghwa', fontSize: 12, letterSpacing: 2 },
  'title.editor': { fontFamily: 'kinghwa', fontSize: 12, letterSpacing: 1 },
  'title.responsibleEditor': { fontFamily: 'kinghwa', fontSize: 12, letterSpacing: 1 },
};

export function resolveFieldTypography(
  fieldKey: string,
  style: BookFrontMatterStyle,
  overrides?: Record<string, FrontMatterFieldTypography>,
): ResolvedFieldTypography {
  const base = DEFAULT_FRONT_MATTER_FIELD_STYLES[fieldKey] ?? {
    fontFamily: 'zhaohua' as const,
    fontSize: 14,
    letterSpacing: 2,
  };
  const defaultFont: FrontMatterFontFamily =
    style === 'modern'
      ? MODERN_HEADING_FIELD_KEYS.has(fieldKey)
        ? 'hei'
        : 'song'
      : base.fontFamily;
  const custom = readFrontMatterFieldStyle(overrides, fieldKey);
  const resolvedFont: FrontMatterFontFamily =
    typeof custom?.fontFamily === 'string' &&
    (Object.hasOwn(FONT_REGISTRY, custom.fontFamily) ||
      Object.hasOwn(LEGACY_FONT_ID_ALIASES, custom.fontFamily))
      ? resolveEffectiveFontId(custom.fontFamily)
      : defaultFont;
  return {
    fontFamily: resolvedFont,
    fontSize:
      typeof custom?.fontSize === 'number' && Number.isFinite(custom.fontSize)
        ? Math.min(72, Math.max(8, custom.fontSize))
        : base.fontSize,
    letterSpacing:
      typeof custom?.letterSpacing === 'number' &&
      Number.isFinite(custom.letterSpacing)
        ? Math.min(40, Math.max(-4, custom.letterSpacing))
        : base.letterSpacing,
  };
}

/**
 * 由堂号自动派生 4 字朱文印章文本（如 `聚兴堂` -> `聚兴堂印`，无堂号回退 `宗谱珍藏`）。
 */
export function buildSealText(hallName?: string | null): string {
  const clean = (hallName ?? '').trim().replace(/\s+/g, '');
  if (!clean) return '宗谱珍藏';
  if (clean.length === 1) return `${clean}氏珍藏`;
  if (clean.length === 2) return `${clean}之印`;
  if (clean.length === 3) return `${clean}印`;
  return clean.slice(0, 4);
}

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
): { year: number; month: number; day: number; hasMonth: boolean; hasDay: boolean } | null {
  const raw = (dateStr ?? '').trim();
  if (!raw) return null;
  const full = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    if (Number.isFinite(year) && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day, hasMonth: true, hasDay: true };
    }
  }
  const ym = raw.match(/^(\d{4})-(\d{1,2})$/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (Number.isFinite(year) && month >= 1 && month <= 12) {
      return { year, month, day: 1, hasMonth: true, hasDay: false };
    }
  }
  const yearOnly = raw.match(/^(\d{4})$/);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (Number.isFinite(year)) {
      return { year, month: 6, day: 1, hasMonth: false, hasDay: false };
    }
  }
  return null;
}

/**
 * 将 ISO 日期格式化为古籍扉页中文年月（如 `2026-10-16` -> `二零二六年十月`）。
 * 若输入已是中文文本（非 ISO 格式），原样返回。
 */
export function formatChineseYearMonth(dateStr?: string | null): string {
  const raw = (dateStr ?? '').trim();
  if (!raw) return '';
  const parsed = parseIsoDateParts(raw);
  if (!parsed) return raw;
  const yearChars = String(parsed.year)
    .split('')
    .map((ch) => CHINESE_DIGITS[Number(ch)] ?? ch)
    .join('');
  if (!parsed.hasMonth) {
    return `${yearChars}年`;
  }
  const monthStr = toChineseOrdinal(parsed.month);
  return `${yearChars}年${monthStr}月`;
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

  const override = (args.subtitleOverride ?? '').trim();
  if (override) return override;

  const linePart = showLine ? (args.ancestorLine ?? '').trim() : '';
  const ord = showEdition ? toChineseOrdinal(args.editionNo) : '';
  const gz = ord ? ganzhiYear(args.date) : '';
  const editionPart = ord ? `${gz}${ord}修` : '';

  return [linePart, editionPart].filter(Boolean).join(' · ');
}

/**
 * 解析封面/扉页统一副标题（ADR-0103）：
 * 若用户显式设置过 `coverSubtitle`（包括清空为 `""`），严格按其值；
 * 否则兼容读取历史 `subtitleOverride` / `ancestorLine + editionNo` / `editionRound`。
 */
export function resolveCoverSubtitle(
  pub?: BookPublishingMeta | null,
  compilationDate?: string | null,
): string {
  if (pub && pub.coverSubtitle !== undefined) {
    return pub.coverSubtitle.trim();
  }
  const legacyEdition =
    pub?.editionNo == null && !pub?.subtitleOverride && pub?.editionRound
      ? parseLegacyEditionRound(pub.editionRound)
      : {};
  return buildSubtitle({
    ancestorLine: pub?.ancestorLine,
    editionNo: pub?.editionNo ?? legacyEdition.editionNo,
    date: compilationDate,
    subtitleOverride: pub?.subtitleOverride ?? legacyEdition.subtitleOverride,
  });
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
  const base = parsed.hasDay
    ? `${parsed.year}年${parsed.month}月${parsed.day}日`
    : parsed.hasMonth
      ? `${parsed.year}年${parsed.month}月`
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
