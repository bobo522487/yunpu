import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { EDITOR_CSS_PX_PER_MM } from '@yunpu/book-engine';
import type { JSONContent } from '@tiptap/core';
import type { BanxinSide } from '@/lib/banxinTypography';
import type { BookLayoutConfig } from '../../books/types';
import type { PageChromeGeometry } from '../../books/domain/banxinChromeModel';
import {
  ARTICLE_PAGE_GAP,
  type ArticleSheetSpec,
} from './articleBookLayout';
import {
  LEGACY_FULL_WIDTH_KEY,
  PAGELESS_BG_KEY,
  PAGELESS_WIDTH_KEY,
  isPagelessWidthId,
  type PagelessBackgroundId,
  type PagelessWidthId,
} from './pagelessPrefs';

export type ArticlePageMode = 'pages' | 'pageless';
export type ArticlePaperOrientation = 'portrait' | 'landscape';
export type ArticlePagePaperSize =
  | 'k16_185x260'
  | 'd16_210x285'
  | 'thread_185x290'
  | 'a4'
  | 'b5'
  | 'a5'
  | 'letter';

export interface ArticlePageMarginsMm {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ArticlePageSetup {
  mode: ArticlePageMode;
  orientation: ArticlePaperOrientation;
  paperSize: ArticlePagePaperSize;
  pageColor: string;
  marginsMm: ArticlePageMarginsMm;
  pagelessBackgroundColor: string;
  pagelessWidth: PagelessWidthId;
}

export interface ArticlePaperSizeOption {
  id: ArticlePagePaperSize;
  label: string;
  widthMm: number;
  heightMm: number;
  group: 'book' | 'office';
}

export const ARTICLE_PAGE_PAPER_SIZES: readonly ArticlePaperSizeOption[] = [
  {
    id: 'k16_185x260',
    label: '正度16开（185 × 260 mm）',
    widthMm: 185,
    heightMm: 260,
    group: 'book',
  },
  {
    id: 'd16_210x285',
    label: '大度16开（210 × 285 mm）',
    widthMm: 210,
    heightMm: 285,
    group: 'book',
  },
  {
    id: 'thread_185x290',
    label: '标准线装（185 × 290 mm）',
    widthMm: 185,
    heightMm: 290,
    group: 'book',
  },
  {
    id: 'a4',
    label: 'A4（210 × 297 mm）',
    widthMm: 210,
    heightMm: 297,
    group: 'office',
  },
  {
    id: 'b5',
    label: 'B5（176 × 250 mm）',
    widthMm: 176,
    heightMm: 250,
    group: 'office',
  },
  {
    id: 'a5',
    label: 'A5（148 × 210 mm）',
    widthMm: 148,
    heightMm: 210,
    group: 'office',
  },
  {
    id: 'letter',
    label: '信纸（216 × 279 mm）',
    widthMm: 216,
    heightMm: 279,
    group: 'office',
  },
];

export interface ArticlePaperColorSwatch {
  label: string;
  color: string;
}

/** 顶部 4 个写作高频纸色 */
export const ARTICLE_PAPER_PRIMARY_COLORS: readonly ArticlePaperColorSwatch[] = [
  { label: '纯白', color: '#FFFFFF' },
  { label: '暖宣', color: '#FBF8F1' },
  { label: '护眼灰', color: '#F3F5F7' },
  { label: '青瓷', color: '#F1F6F4' },
];

/** 下方 16 个淡雅低饱和纸色色块（确保深色中文正文清晰可读） */
export const ARTICLE_PAPER_EXTENDED_COLORS: readonly ArticlePaperColorSwatch[] = [
  { label: '象牙白', color: '#FFFFF0' },
  { label: '绢帛黄', color: '#FAF3E0' },
  { label: '宣草米', color: '#F5EEDC' },
  { label: '浅茶褐', color: '#F2EAE1' },
  { label: '云母灰', color: '#F5F5F4' },
  { label: '石膏浅灰', color: '#ECEEF1' },
  { label: '雾蓝', color: '#EFF4FA' },
  { label: '天青', color: '#E8F1F5' },
  { label: '豆沙绿', color: '#EEF5EC' },
  { label: '竹青', color: '#E6F0EA' },
  { label: '薄荷霜', color: '#ECF6F5' },
  { label: '藕荷粉', color: '#F8EFF2' },
  { label: '樱花白', color: '#FBF0F0' },
  { label: '淡紫烟', color: '#F3F0F8' },
  { label: '琥珀纸', color: '#FBF3E4' },
  { label: '冷灰蓝', color: '#E8EDF2' },
];

export const ARTICLE_PAGE_SETUP_DEFAULT_KEY = 'yunpu:article-page-setup-default';

export const DEFAULT_ARTICLE_PAGE_SETUP: ArticlePageSetup = {
  mode: 'pageless',
  orientation: 'portrait',
  paperSize: 'a4',
  pageColor: '#FFFFFF',
  marginsMm: {
    top: 25,
    bottom: 25,
    left: 25,
    right: 25,
  },
  pagelessBackgroundColor: '#FFFFFF',
  pagelessWidth: 'standard',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MIN_MARGIN_MM = 0;
const MAX_MARGIN_MM = 80;
const MIN_CONTENT_BOX_PX = 120;

const PAPER_SIZE_MAP = new Map<ArticlePagePaperSize, ArticlePaperSizeOption>(
  ARTICLE_PAGE_PAPER_SIZES.map((opt) => [opt.id, opt]),
);

const LEGACY_BG_HEX: Record<PagelessBackgroundId, string> = {
  white: '#FFFFFF',
  rice: '#FBF8F1',
  mist: '#F3F5F7',
};

export function isHexPaperColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizePaperColor(value: unknown, fallback = '#FFFFFF'): string {
  if (!isHexPaperColor(value)) return fallback;
  return value.trim().toUpperCase();
}

export function clampMarginMm(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(MAX_MARGIN_MM, Math.max(MIN_MARGIN_MM, num)) * 10) / 10;
}

export function isArticlePagePaperSize(value: unknown): value is ArticlePagePaperSize {
  return typeof value === 'string' && PAPER_SIZE_MAP.has(value as ArticlePagePaperSize);
}

export function sanitizeArticlePageSetup(
  raw: unknown,
  fallback: ArticlePageSetup = DEFAULT_ARTICLE_PAGE_SETUP,
): ArticlePageSetup {
  if (!raw || typeof raw !== 'object') {
    return clonePageSetup(fallback);
  }
  const obj = raw as Record<string, unknown>;
  const rawMargins =
    obj.marginsMm && typeof obj.marginsMm === 'object'
      ? (obj.marginsMm as Record<string, unknown>)
      : {};

  return {
    mode: obj.mode === 'pages' || obj.mode === 'pageless' ? obj.mode : fallback.mode,
    orientation:
      obj.orientation === 'portrait' || obj.orientation === 'landscape'
        ? obj.orientation
        : fallback.orientation,
    paperSize: isArticlePagePaperSize(obj.paperSize)
      ? obj.paperSize
      : fallback.paperSize,
    pageColor: normalizePaperColor(obj.pageColor, fallback.pageColor),
    marginsMm: {
      top: clampMarginMm(rawMargins.top, fallback.marginsMm.top),
      bottom: clampMarginMm(rawMargins.bottom, fallback.marginsMm.bottom),
      left: clampMarginMm(rawMargins.left, fallback.marginsMm.left),
      right: clampMarginMm(rawMargins.right, fallback.marginsMm.right),
    },
    pagelessBackgroundColor: normalizePaperColor(
      obj.pagelessBackgroundColor,
      fallback.pagelessBackgroundColor,
    ),
    pagelessWidth: isPagelessWidthId(obj.pagelessWidth)
      ? obj.pagelessWidth
      : fallback.pagelessWidth,
  };
}

export function clonePageSetup(setup: ArticlePageSetup): ArticlePageSetup {
  return {
    ...setup,
    marginsMm: { ...setup.marginsMm },
  };
}

export function extractArticlePageSetup(
  contentJson: JSONContent | null | undefined,
): ArticlePageSetup | null {
  const raw = contentJson?.attrs?.pageSetup;
  if (!raw || typeof raw !== 'object') return null;
  return sanitizeArticlePageSetup(raw, DEFAULT_ARTICLE_PAGE_SETUP);
}

export function loadDefaultArticlePageSetup(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): ArticlePageSetup {
  try {
    const raw = storage?.getItem(ARTICLE_PAGE_SETUP_DEFAULT_KEY);
    if (raw) {
      return sanitizeArticlePageSetup(JSON.parse(raw), DEFAULT_ARTICLE_PAGE_SETUP);
    }
    // Gracefully migrate legacy pageless preferences if new default key is absent
    const legacyBgRaw = storage?.getItem(PAGELESS_BG_KEY);
    const legacyWidthRaw = storage?.getItem(PAGELESS_WIDTH_KEY);
    const legacyFullWidth = storage?.getItem(LEGACY_FULL_WIDTH_KEY);
    const migratedBg =
      legacyBgRaw === 'rice' || legacyBgRaw === 'mist' || legacyBgRaw === 'white'
        ? LEGACY_BG_HEX[legacyBgRaw]
        : DEFAULT_ARTICLE_PAGE_SETUP.pagelessBackgroundColor;
    const migratedWidth: PagelessWidthId = isPagelessWidthId(legacyWidthRaw)
      ? legacyWidthRaw
      : legacyFullWidth === '1'
        ? 'full'
        : DEFAULT_ARTICLE_PAGE_SETUP.pagelessWidth;
    return {
      ...clonePageSetup(DEFAULT_ARTICLE_PAGE_SETUP),
      pagelessBackgroundColor: migratedBg,
      pagelessWidth: migratedWidth,
    };
  } catch {
    return clonePageSetup(DEFAULT_ARTICLE_PAGE_SETUP);
  }
}

export function saveDefaultArticlePageSetup(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  setup: ArticlePageSetup,
): void {
  try {
    const clean = sanitizeArticlePageSetup(setup, DEFAULT_ARTICLE_PAGE_SETUP);
    storage?.setItem(ARTICLE_PAGE_SETUP_DEFAULT_KEY, JSON.stringify(clean));
    // Keep legacy keys in sync for any readers still consulting pagelessPrefs
    const bgPreset = resolvePagelessBackgroundPresetId(clean.pagelessBackgroundColor);
    if (bgPreset !== 'custom') {
      storage?.setItem(PAGELESS_BG_KEY, bgPreset);
    }
    storage?.setItem(PAGELESS_WIDTH_KEY, clean.pagelessWidth);
    storage?.setItem(LEGACY_FULL_WIDTH_KEY, clean.pagelessWidth === 'full' ? '1' : '0');
  } catch {
    // ignore storage errors in restricted environments
  }
}

/**
 * Precedence: per-article `contentJson.attrs.pageSetup` > local default > system default.
 */
export function resolveEffectiveArticlePageSetup(
  contentJson: JSONContent | null | undefined,
  storage: Pick<Storage, 'getItem'> | null | undefined,
): ArticlePageSetup {
  const localDefault = loadDefaultArticlePageSetup(storage);
  const raw = contentJson?.attrs?.pageSetup;
  if (raw && typeof raw === 'object') {
    return sanitizeArticlePageSetup(raw, localDefault);
  }
  return localDefault;
}

export function resolvePagelessBackgroundPresetId(
  hexColor: string,
): PagelessBackgroundId | 'custom' {
  const upper = hexColor.trim().toUpperCase();
  if (upper === '#FFFFFF') return 'white';
  if (upper === '#FBF8F1') return 'rice';
  if (upper === '#F3F5F7') return 'mist';
  return 'custom';
}

export function resolvePaperDimensionsForSetup(setup: Pick<ArticlePageSetup, 'paperSize' | 'orientation'>): {
  widthMm: number;
  heightMm: number;
} {
  const spec = PAPER_SIZE_MAP.get(setup.paperSize) ?? PAPER_SIZE_MAP.get('a4')!;
  if (setup.orientation === 'landscape') {
    return {
      widthMm: Math.max(spec.widthMm, spec.heightMm),
      heightMm: Math.min(spec.widthMm, spec.heightMm),
    };
  }
  return {
    widthMm: Math.min(spec.widthMm, spec.heightMm),
    heightMm: Math.max(spec.widthMm, spec.heightMm),
  };
}

/**
 * Builds a clean standalone `ArticleSheetSpec` at 96dpi for `WordArticleEditor`
 * `pages` mode (no book Banxin rail, no book header/border, exact 4-side margins).
 * Strictly isolated from book compilation & PDF output.
 */
export function resolveStandaloneArticleSheetSpec(
  setup: ArticlePageSetup,
  baseLayout?: BookLayoutConfig | null,
): ArticleSheetSpec {
  const pxPerMm = EDITOR_CSS_PX_PER_MM;
  const dimsMm = resolvePaperDimensionsForSetup(setup);
  const pageWidth = Math.round(dimsMm.widthMm * pxPerMm);
  const pageHeight = Math.round(dimsMm.heightMm * pxPerMm);
  const pageGap = ARTICLE_PAGE_GAP;

  let marginTop = Math.round(setup.marginsMm.top * pxPerMm);
  let marginBottom = Math.round(setup.marginsMm.bottom * pxPerMm);
  let marginLeft = Math.round(setup.marginsMm.left * pxPerMm);
  let marginRight = Math.round(setup.marginsMm.right * pxPerMm);

  // Clamp horizontal/vertical margins so content box is always at least 120x120px
  const maxHorizontalMargins = Math.max(0, pageWidth - MIN_CONTENT_BOX_PX);
  if (marginLeft + marginRight > maxHorizontalMargins) {
    const ratio = maxHorizontalMargins / (marginLeft + marginRight);
    marginLeft = Math.floor(marginLeft * ratio);
    marginRight = Math.floor(marginRight * ratio);
  }
  const maxVerticalMargins = Math.max(0, pageHeight - MIN_CONTENT_BOX_PX);
  if (marginTop + marginBottom > maxVerticalMargins) {
    const ratio = maxVerticalMargins / (marginTop + marginBottom);
    marginTop = Math.floor(marginTop * ratio);
    marginBottom = Math.floor(marginBottom * ratio);
  }

  const contentBox = {
    x: marginLeft,
    y: marginTop,
    w: Math.max(MIN_CONTENT_BOX_PX, pageWidth - marginLeft - marginRight),
    h: Math.max(MIN_CONTENT_BOX_PX, pageHeight - marginTop - marginBottom),
  };

  const makeGeom = (side: BanxinSide): PageChromeGeometry => ({
    variant: 'none',
    headerStyle: 'none',
    banxinLayout: 'standard',
    isSplitTongzi: false,
    outerSide: side,
    effectiveBanxinSide: side,
    railOnLeft: side === 'left',
    edgeMarginsMm: {
      topMm: setup.marginsMm.top,
      bottomMm: setup.marginsMm.bottom,
      leftMm: setup.marginsMm.left,
      rightMm: setup.marginsMm.right,
    },
    marginLeftPx: marginLeft,
    marginRightPx: marginRight,
    marginTopPx: marginTop,
    marginBottomPx: marginBottom,
    frameRect: { x: 0, y: 0, w: pageWidth, h: pageHeight },
    innerInsetPx: 0,
    innerRect: { ...contentBox },
    railWidthPx: 0,
    railRect: null,
    contentPadPx: 0,
    noneBorderPadPx: 0,
    style3: null,
    contentBox: { ...contentBox },
  });

  const leftGeom = makeGeom('left');
  const rightGeom = makeGeom('right');
  const effectiveBase = baseLayout ?? DEFAULT_BOOK_LAYOUT;
  const standaloneLayout: BookLayoutConfig = {
    ...effectiveBase,
    headerStyle: 'none',
    borderStyle: 'none',
  };

  const canonicalBookPaper =
    setup.paperSize === 'k16_185x260' ||
    setup.paperSize === 'd16_210x285' ||
    setup.paperSize === 'thread_185x290'
      ? setup.paperSize
      : effectiveBase.paperSize;

  return {
    pageWidth,
    pageHeight,
    pageGap,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    contentMarginTop: 0,
    contentMarginBottom: 0,
    oddExtraMarginLeft: 0,
    oddExtraMarginRight: 0,
    evenExtraMarginLeft: 0,
    evenExtraMarginRight: 0,
    frameTopPx: marginTop,
    frameBottomPx: marginBottom,
    frameLeftPx: marginLeft,
    frameRightPx: marginRight,
    railWidthPx: 0,
    headerStyle: 'none',
    borderStyle: 'none',
    fishtailStyle: effectiveBase.fishtailStyle,
    pageNumberStyle: effectiveBase.pageNumberStyle,
    showHeaderName: false,
    showHallName: false,
    paperSize: canonicalBookPaper,
    paperWidthMm: dimsMm.widthMm,
    paperHeightMm: dimsMm.heightMm,
    bindingStyle: effectiveBase.bindingStyle,
    marginsMm: {
      topMm: setup.marginsMm.top,
      bottomMm: setup.marginsMm.bottom,
      spineMm: setup.marginsMm.left,
      foreEdgeMm: setup.marginsMm.right,
    },
    layoutConfig: standaloneLayout,
    chromeGeometry: leftGeom,
    chromeGeometryBySide: {
      left: leftGeom,
      right: rightGeom,
    },
  };
}

/**
 * Builds the dynamic `@media print { @page ... }` stylesheet strictly from the
 * standalone article's own page setup (ADR-0223 Q5). Never reads or falls back
 * to book layout configuration.
 */
export function buildArticlePrintPageCss(
  setup: Pick<ArticlePageSetup, 'paperSize' | 'orientation' | 'marginsMm'>,
): string {
  const dims = resolvePaperDimensionsForSetup(setup);
  const { top, right, bottom, left } = setup.marginsMm;
  return `@media print {
  @page {
    size: ${dims.widthMm}mm ${dims.heightMm}mm;
    margin: ${top}mm ${right}mm ${bottom}mm ${left}mm;
  }
}`;
}
