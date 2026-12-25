import {
  resolveArticleWritingDirection,
  resolveBookProseTypography,
  type BookWritingDirection,
} from '@yunpu/shared';
import type { BookLayoutConfig } from '../types';
import {
  getBookFontStack,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  ptToPx,
  resolveDensityToken,
} from './bookTypesettingSpec';

/**
 * 文本测量与单轨道字体度量 seam（Canvas-first + SSR/Node 确定性兜底，P3-2A）。
 */

export interface TextMeasurer {
  setFont(fontSpec: string): void;
  measureWidth(text: string): number;
}

/**
 * Deterministic CJK/ASCII glyph-width measurer for Node tests, SSR, and any
 * environment where Canvas 2D is unavailable.
 */
export function createDeterministicTextMeasurer(
  initialFontPx = 12,
): TextMeasurer {
  let fontPx = initialFontPx;
  const parseFontPx = (fontSpec: string): number => {
    const match = fontSpec.match(/(\d+(?:\.\d+)?)px/);
    return match ? Number(match[1]) : fontPx;
  };
  return {
    setFont(fontSpec: string) {
      fontPx = parseFontPx(fontSpec);
    },
    measureWidth(text: string) {
      let width = 0;
      for (const ch of Array.from(text)) {
        const code = ch.codePointAt(0) ?? 0;
        if (code === 0x3000) {
          width += fontPx;
        } else if (code <= 0x7f) {
          width += fontPx * 0.54;
        } else {
          width += fontPx * 1.02;
        }
      }
      return width;
    },
  };
}

export function createCanvasTextMeasurer(
  ctx: { font: string; measureText(text: string): { readonly width: number } },
): TextMeasurer {
  return {
    setFont(fontSpec: string) {
      ctx.font = fontSpec;
    },
    measureWidth(text: string) {
      return ctx.measureText(text).width;
    },
  };
}

export function resolveDefaultTextMeasurer(): TextMeasurer {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return createCanvasTextMeasurer(ctx);
    }
  }
  return createDeterministicTextMeasurer();
}

export function wrapHorizontalText(
  measurer: TextMeasurer,
  text: string,
  maxWidth: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      continue;
    }
    const next = cur + ch;
    if (measurer.measureWidth(next) > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = next;
    }
  }
  if (cur.length > 0) lines.push(cur);
  return lines.length > 0 ? lines : [''];
}

export interface ArticleMetrics {
  font: string;
  headingFont: string;
  headingFontFamilies: { h1: string; h2: string; h3: string };
  bodyFont: number;
  titleFont: number;
  authorFont: number;
  headingSizePx: { h1: number; h2: number; h3: number };
  bodyLineH: number;
  bodyParaGap: number;
  lineRatio: number;
  writingDirection: BookWritingDirection;
  isVertical: boolean;
  verticalColStepX: number;
  verticalColGap: number;
  verticalCharStepRatio: number;
}

export const VERTICAL_ARTICLE_CHAR_STEP_RATIO = 1.08;
export const VERTICAL_MIN_COL_PITCH_RATIO = 1.35;

/**
 * 精确浮点竖排列距（去除逐列 Math.ceil 累计漂移，保证与 CSS line-height 一致）。
 */
export function computeVerticalColumnPitch(
  fontPx: number,
  lineRatio: number,
): number {
  return fontPx * Math.max(VERTICAL_MIN_COL_PITCH_RATIO, lineRatio);
}

export function resolveArticleMetrics(
  layout: BookLayoutConfig,
  pxPerMm: number,
  writingDirection?: BookWritingDirection,
): ArticleMetrics {
  const token = resolveDensityToken(layout.density);
  const pt = layout.proseTypography;
  const prose = resolveBookProseTypography(layout);
  const bodyPt = pt?.body?.fontSizePt ?? token.bodyPt;
  const bodyFont = ptToPx(bodyPt, pxPerMm);
  const bodyFontFamily = pt?.body?.fontFamily ?? layout.fontFamily;
  const headingFontFamilies = {
    h1: getBookFontStack(prose.h1.fontFamily),
    h2: getBookFontStack(prose.h2.fontFamily),
    h3: getBookFontStack(prose.h3.fontFamily),
  };
  const headingFont = pt?.h1?.fontFamily
    ? getBookFontStack(pt.h1.fontFamily)
    : PDF_HEADING_FONT_STACK;
  const lineRatio = pt?.lineHeight ?? token.lineHeightRatio;
  const effectiveDirection = resolveArticleWritingDirection(
    layout,
    writingDirection ?? null,
  );
  const verticalColStepX = computeVerticalColumnPitch(bodyFont, lineRatio);
  const verticalColGap = Math.max(
    Math.round(bodyFont * 0.35),
    verticalColStepX - bodyFont,
  );
  return {
    font: getBookFontStack(bodyFontFamily),
    headingFont,
    headingFontFamilies,
    bodyFont,
    titleFont: ptToPx(
      pt?.h1?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.pageTitle,
      pxPerMm,
    ),
    authorFont: ptToPx(PDF_TYPOGRAPHY_PT.article.author, pxPerMm),
    headingSizePx: {
      h1: ptToPx(pt?.h1?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h1, pxPerMm),
      h2: ptToPx(pt?.h2?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h2, pxPerMm),
      h3: ptToPx(pt?.h3?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h3, pxPerMm),
    },
    bodyLineH: Math.round(bodyFont * lineRatio),
    bodyParaGap: Math.round(bodyFont * 0.4),
    lineRatio,
    writingDirection: effectiveDirection,
    isVertical: effectiveDirection === 'vertical',
    verticalColStepX,
    verticalColGap,
    verticalCharStepRatio: VERTICAL_ARTICLE_CHAR_STEP_RATIO,
  };
}

export const REGISTER_FIXED_FONT_SIZE_PT = 12;

export interface RegisterTypographyMetrics {
  bodyFontFamily: string;
  bodyFontPx: number;
  bodyFontPt: number;
  nameFontFamily: string;
  nameFontPx: number;
  headingFontFamily: string;
  headingFontPx: number;
  plaqueFontPx: number;
  titleFontFamily: string;
  titleFontPx: number;
  lineHeight: number;
}

/**
 * 世系表排版字体与字号单一真相源：
 * - 字体家族与行距直读「版式设置 → 字体设置」(`proseTypography`)；
 * - 正文、人物名、房派小标、跨页引注与世数框字号统一固定为小四（12pt），不放大不缩小。
 */
export function resolveRegisterTypography(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'proseTypography'>,
  pxPerMm: number,
): RegisterTypographyMetrics {
  const prose = resolveBookProseTypography(layout);
  const fixedPx = ptToPx(REGISTER_FIXED_FONT_SIZE_PT, pxPerMm);
  return {
    bodyFontFamily: getBookFontStack(prose.body.fontFamily),
    bodyFontPx: fixedPx,
    bodyFontPt: REGISTER_FIXED_FONT_SIZE_PT,
    nameFontFamily: getBookFontStack(prose.h3.fontFamily),
    nameFontPx: fixedPx,
    headingFontFamily: getBookFontStack(prose.h2.fontFamily),
    headingFontPx: fixedPx,
    plaqueFontPx: fixedPx,
    titleFontFamily: getBookFontStack(prose.h1.fontFamily),
    titleFontPx: ptToPx(prose.h1.fontSizePt, pxPerMm),
    lineHeight: prose.lineHeight,
  };
}

export const VERTICAL_ASCII_HEIGHT_WEIGHT = 0.56;
export const VERTICAL_ASCII_SPACE_WEIGHT = 0.4;

const VERTICAL_CJK_PUNCT_MAP: Readonly<Record<string, string>> = {
  '（': '︵',
  '）': '︶',
  '【': '︻',
  '】': '︼',
  '《': '︽',
  '》': '︾',
  '〈': '︿',
  '〉': '﹀',
  '「': '﹁',
  '」': '﹂',
  '『': '﹃',
  '』': '﹄',
  '—': '︱',
  '－': '︱',
  '…': '︙',
};

/**
 * 竖排世系表标点映射（遵循 GB/T 15835 第 13 条）：
 * 仅映射全角中文括号/书名号/破折号等为竖排形态，保留半角 ASCII `(` `)` 等符号与数字/字母顺时针转 90°。
 */
export function mapVerticalRegisterPunctuation(text: string): string {
  if (!text) return text;
  const compact = text.replace(/\s*·\s*/g, '·');
  let out = '';
  for (const ch of compact) {
    out += VERTICAL_CJK_PUNCT_MAP[ch] ?? ch;
  }
  return out;
}

export interface VerticalTextToken {
  text: string;
  sideways: boolean;
  weight: number;
}

/**
 * GB/T 15835《出版物上数字用法》第 13 条竖排分词：
 * - 汉字与全角标点保持直立（`sideways: false`，高度权重 `1.0`）；
 * - 阿拉伯数字、外文字母与半角 ASCII 符号顺时针旋转 90°（`sideways: true`，权重 `0.56`）；
 * - ASCII 空格权重 `0.4`。
 */
export function tokenizeVerticalRegisterText(
  text: string,
): VerticalTextToken[] {
  if (!text) return [];
  const tokens: VerticalTextToken[] = [];
  for (const ch of Array.from(text)) {
    if (ch === '\n') {
      tokens.push({ text: '\n', sideways: false, weight: 0 });
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x20) {
      tokens.push({
        text: ch,
        sideways: true,
        weight: VERTICAL_ASCII_SPACE_WEIGHT,
      });
    } else if (code >= 0x21 && code <= 0x7e) {
      tokens.push({
        text: ch,
        sideways: true,
        weight: VERTICAL_ASCII_HEIGHT_WEIGHT,
      });
    } else {
      tokens.push({ text: ch, sideways: false, weight: 1.0 });
    }
  }
  return tokens;
}

/**
 * 竖排谱文单字符映射分词（分页与 PDF 渲染单一真相源，ADR-0185）：
 * 逐字符映射全角竖排标点而不折叠 `·` 两侧空格，确保 `planVerticalTokenColumns`
 * 返回的 `consumedCount` 与原始 `block.text` 字符索引严格 1:1 对齐。
 */
export function buildCharMappedVerticalTokens(text: string): VerticalTextToken[] {
  const chars = Array.from(text);
  const tokens: VerticalTextToken[] = [];
  for (const ch of chars) {
    if (ch === '\n') {
      tokens.push({ text: '\n', sideways: false, weight: 0 });
      continue;
    }
    const mapped = VERTICAL_CJK_PUNCT_MAP[ch] ?? ch;
    const tokenized = tokenizeVerticalRegisterText(mapped);
    tokens.push(tokenized[0] ?? { text: ch, sideways: false, weight: 1.0 });
  }
  return tokens;
}

export interface VerticalArticleHeaderMetrics {
  titlePitch: number;
  authorPitch: number;
  headerTrailingGap: number;
}

export function resolveVerticalArticleHeaderMetrics(
  m: Pick<ArticleMetrics, 'titleFont' | 'authorFont' | 'bodyFont' | 'lineRatio'>,
): VerticalArticleHeaderMetrics {
  return {
    titlePitch: computeVerticalColumnPitch(m.titleFont, m.lineRatio),
    authorPitch: computeVerticalColumnPitch(m.authorFont, m.lineRatio),
    headerTrailingGap: Math.round(m.bodyFont * 0.8),
  };
}

export function isZeroIndentVerticalParagraph(block: {
  noIndent?: boolean;
  isQuote?: boolean;
  listMarker?: string;
  align?: string;
}): boolean {
  return (
    Boolean(block.noIndent) ||
    Boolean(block.isQuote) ||
    Boolean(block.listMarker) ||
    block.align === 'center' ||
    block.align === 'right'
  );
}

/**
 * 竖排避行首标点禁则集合（GB/T 15834 / 现代标点竖排规范）：
 * 这些后置/句末标点禁止出现在竖列顶端。
 */
export const VERTICAL_LINE_START_FORBIDDEN_CHARS: ReadonlySet<string> = new Set([
  '，', '。', '、', '；', '：', '！', '？',
  '》', '」', '』', '）', '】', '〉',
  '︶', '︾', '﹂', '﹄', '︼', '﹀',
  '·', '…', '︙',
  '.', ',', ';', ':', '!', '?', ')', ']',
]);

export interface PlannedVerticalTokenPlacement<T extends VerticalTextToken> {
  token: T;
  index: number;
  yOffset: number;
  advance: number;
}

export interface PlannedVerticalColumn<T extends VerticalTextToken> {
  colIndex: number;
  items: PlannedVerticalTokenPlacement<T>[];
}

export interface PlanVerticalColumnsResult<T extends VerticalTextToken> {
  columns: PlannedVerticalColumn<T>[];
  consumedCount: number;
  overflowed: boolean;
}

/**
 * 竖排分列与避行首禁则规划器（分页引擎与 PDF 渲染单一真相源，ADR-0185）：
 * - 按 `stepY * token.weight` 步进（汉字 1.0、旋转 ASCII 0.56、ASCII 空格 0.4）；
 * - 支持首列缩进（普通段低二格）与全列顶缩进（引文低二格）；
 * - 遇到避行首标点超界时：优先允许列尾悬挂（≤ 0.55 × stepY）；仍超界则执行禁则推下（连同前一字移至下一列）。
 */
export function planVerticalTokenColumns<T extends VerticalTextToken>(
  tokens: readonly T[],
  options: {
    maxHeight: number;
    stepY: number;
    firstColIndentUnits?: number;
    allColsTopIndentUnits?: number;
    maxCols?: number;
  },
): PlanVerticalColumnsResult<T> {
  const stepY = Math.max(1, options.stepY);
  const maxHeight = Math.max(stepY, options.maxHeight);
  const topIndent = (options.allColsTopIndentUnits ?? 0) * stepY;
  const firstIndent = topIndent + (options.firstColIndentUnits ?? 0) * stepY;
  const maxCols =
    options.maxCols !== undefined ? Math.max(1, options.maxCols) : undefined;

  const columns: PlannedVerticalColumn<T>[] = [];
  let colIndex = 0;
  let curItems: PlannedVerticalTokenPlacement<T>[] = [];
  let y = firstIndent;
  let overflowed = false;
  let consumedCount = 0;

  const commitColumn = () => {
    columns.push({ colIndex, items: curItems });
    curItems = [];
    colIndex += 1;
    y = topIndent;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.text === '\n') {
      consumedCount = i + 1;
      if (maxCols !== undefined && colIndex + 1 >= maxCols) {
        overflowed = i + 1 < tokens.length;
        break;
      }
      commitColumn();
      continue;
    }

    const adv = token.weight * stepY;
    const fitsNormally = y + adv <= maxHeight + 0.01;
    if (fitsNormally || curItems.length === 0) {
      curItems.push({ token, index: i, yOffset: y, advance: adv });
      y += adv;
      consumedCount = i + 1;
      continue;
    }

    const isForbidden = VERTICAL_LINE_START_FORBIDDEN_CHARS.has(token.text);
    if (isForbidden && y + adv <= maxHeight + stepY * 0.55) {
      curItems.push({ token, index: i, yOffset: y, advance: adv });
      y += adv;
      consumedCount = i + 1;
      continue;
    }

    if (
      isForbidden &&
      curItems.length > 1 &&
      !VERTICAL_LINE_START_FORBIDDEN_CHARS.has(
        curItems[curItems.length - 1].token.text,
      )
    ) {
      if (maxCols !== undefined && colIndex + 1 >= maxCols) {
        const popped = curItems.pop()!;
        consumedCount = popped.index;
        overflowed = true;
        break;
      }
      const popped = curItems.pop()!;
      commitColumn();
      curItems.push({
        token: popped.token,
        index: popped.index,
        yOffset: y,
        advance: popped.advance,
      });
      y += popped.advance;
      curItems.push({ token, index: i, yOffset: y, advance: adv });
      y += adv;
      consumedCount = i + 1;
      continue;
    }

    if (maxCols !== undefined && colIndex + 1 >= maxCols) {
      consumedCount = i;
      overflowed = true;
      break;
    }
    commitColumn();
    curItems.push({ token, index: i, yOffset: y, advance: adv });
    y += adv;
    consumedCount = i + 1;
  }

  if (curItems.length > 0 || columns.length === 0) {
    columns.push({ colIndex, items: curItems });
  }

  return { columns, consumedCount, overflowed };
}
