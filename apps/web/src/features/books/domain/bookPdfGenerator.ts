import { formatPageNumberLabel } from '@/lib/banxinTypography';
import { resolvePageChromeSpec } from './banxinChromeModel';
import { computeClassicalCoverSceneGeometry } from './frontMatterScene';
import type { BookEdition, BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  buildSealText,
  COVER_PALETTE_BY_STYLE,
  getFrontMatterFontStack,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  sanitizeQrImageDataUrl,
  TITLE_TEMPLATE_VISUALS,
} from './bookCover';
import {
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from './bookFrontMatter';
import { resolvePageBanxinSide, type BanxinSide } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import {
  partitionChildrenRefsBySex,
  mergeBiographyRunsWithBoldNames,
  type BiographyTextSpan,
} from './bookBiographyHighlight';
import {
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
} from './bookSpouseFormat';
import {
  articleBlocksToHtml,
  createCanvasTextMeasurer,
  formatCompactPageNo,
  getBookFontStack as getCanvasFontFamily,
  htmlToArticleBlocks,
  isUnnumberedFrontBackPage,
  paginateArticlePages,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  ptToPx,
  resolveArticleMetrics,
  resolvePaperDimensionsMm,
  shouldSuppressArticlePageTitle,
  splitArticleBlocksToFit,
  type ArticleBlock as PdfArticleBlock,
  type ArticleTableRow,
  type ContentBox,
} from './bookTypesettingEngine';
export {
  articleBlocksToHtml,
  htmlToArticleBlocks,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  resolvePaperDimensionsMm,
  type PdfArticleBlock,
};
import { groupIndexRowsByStrokeAndPinyin } from './chineseIndexGrouper';
import {
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
} from './diaoxianLayout';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './bookMiniProgramQr';
import {
  buildPdfDocument,
  dataUrlToBytes,
  mmToPt,
  type PdfJpegPageInput,
  type PdfOutlineItem,
} from './pdfBinaryWriter';

export interface BookPdfGenerationOptions {
  mode?: 'proof' | 'print';
  resolvedHall?: string;
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface BookPdfGenerationResult {
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  widthMm: number;
  heightMm: number;
}

const CN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function toChineseGenerationLabel(gen: number): string {
  if (!Number.isFinite(gen) || gen <= 0) return '一世';
  if (gen < 10) return `${CN_DIGITS[gen]}世`;
  if (gen === 10) return '十世';
  if (gen < 20) return `十${CN_DIGITS[gen % 10]}世`;
  if (gen < 100) {
    const tens = Math.floor(gen / 10);
    const ones = gen % 10;
    return `${CN_DIGITS[tens]}十${ones > 0 ? CN_DIGITS[ones] : ''}世`;
  }
  return `${gen}世`;
}

function loadImageFromSrc(src: string, crossOrigin?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return null;
  if (src.startsWith('data:') || src.startsWith('blob:')) {
    return loadImageFromSrc(src);
  }
  const isSameOriginRelative = src.startsWith('/') && !src.startsWith('//');
  if (isSameOriginRelative && typeof fetch === 'function' && typeof URL !== 'undefined') {
    try {
      const resp = await fetch(src, { credentials: 'include' });
      if (resp.ok) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const img = await loadImageFromSrc(objectUrl);
          if (img) return img;
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    } catch {
      // Fall through to direct Image load
    }
    return loadImageFromSrc(src);
  }
  return loadImageFromSrc(src, 'anonymous');
}

function drawVerticalColumn(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  stepY: number,
  maxY: number,
): number {
  let y = startY;
  const chars = Array.from(text);
  for (const ch of chars) {
    if (y > maxY) break;
    ctx.fillText(ch, centerX, y);
    y += stepY;
  }
  return y;
}

function drawSingleVerticalColumnFit(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  topY: number,
  bottomY: number,
  maxFontSize: number,
  fontWeight: string,
  fontFamily: string,
  lineRatio = 1.22,
  align: 'top' | 'center' | 'bottom' = 'center',
): void {
  const chars = Array.from(text.trim());
  const availH = Math.max(12, bottomY - topY);
  if (chars.length === 0) return;
  const minFont = Math.max(9, Math.round(maxFontSize * 0.62));
  const rawFit = Math.floor(availH / (chars.length * lineRatio));
  const fontSize = Math.max(minFont, Math.min(maxFontSize, rawFit));
  const maxChars = Math.max(1, Math.floor(availH / (fontSize * lineRatio)));
  const renderChars =
    chars.length > maxChars
      ? [...chars.slice(0, Math.max(1, maxChars - 1)), '…']
      : chars;
  const stepY = fontSize * lineRatio;
  const totalH = (renderChars.length - 1) * stepY + fontSize;
  let startY = topY + fontSize;
  if (align === 'center') {
    startY = topY + Math.max(0, (availH - totalH) / 2) + fontSize * 0.88;
  } else if (align === 'bottom') {
    startY = bottomY - (renderChars.length - 1) * stepY - fontSize * 0.16;
  }
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  let y = startY;
  for (const ch of renderChars) {
    ctx.fillText(ch, centerX, y);
    y += stepY;
  }
}

function drawVerticalTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  colGap: number,
  lineHeightRatio = 1.24,
  startFromRight = true,
  maxCols?: number,
): number {
  const stepY = fontSize * lineHeightRatio;
  const stepX = fontSize + colGap;
  const availableCols = Math.max(
    1,
    Math.min(maxCols ?? 999, Math.floor(rect.w / stepX)),
  );
  let colIdx = 0;
  let y = rect.y + fontSize;
  const maxY = rect.y + rect.h - fontSize * 0.3;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const chars = Array.from(text);
  for (const ch of chars) {
    if (ch === '\n') {
      colIdx += 1;
      y = rect.y + fontSize;
      if (colIdx >= availableCols) break;
      continue;
    }
    if (y > maxY) {
      colIdx += 1;
      y = rect.y + fontSize;
      if (colIdx >= availableCols) break;
    }
    const cx = startFromRight
      ? rect.x + rect.w - fontSize * 0.55 - colIdx * stepX
      : rect.x + fontSize * 0.55 + colIdx * stepX;
    ctx.fillText(ch, cx, y);
    y += stepY;
  }
  return colIdx + 1;
}

function wrapHorizontalLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of Array.from(text)) {
    if (ch === '\n') {
      lines.push(current);
      current = '';
      continue;
    }
    const candidate = current + ch;
    if (current && ctx.measureText(candidate).width > maxWidth) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawWrappedRichHorizontalLines(
  ctx: CanvasRenderingContext2D,
  spans: readonly BiographyTextSpan[],
  startX: number,
  startY: number,
  maxWidth: number,
  lineStep: number,
  maxY: number,
  normalFont: string,
  boldFont: string,
  normalColor: string,
  boldColor: string,
): number {
  let y = startY;
  let lineRuns: Array<{ text: string; bold: boolean }> = [];
  let lineW = 0;

  const flushLine = () => {
    if (y > maxY) {
      lineRuns = [];
      lineW = 0;
      return;
    }
    let cx = startX;
    ctx.textAlign = 'left';
    for (const run of lineRuns) {
      ctx.font = run.bold ? boldFont : normalFont;
      ctx.fillStyle = run.bold ? boldColor : normalColor;
      ctx.fillText(run.text, cx, y);
      cx += ctx.measureText(run.text).width;
    }
    y += lineStep;
    lineRuns = [];
    lineW = 0;
  };

  for (const span of spans) {
    ctx.font = span.bold ? boldFont : normalFont;
    for (const ch of Array.from(span.text)) {
      if (ch === '\n') {
        flushLine();
        if (y > maxY) return y;
        continue;
      }
      const cw = ctx.measureText(ch).width;
      if (lineRuns.length > 0 && lineW + cw > maxWidth) {
        flushLine();
        if (y > maxY) return y;
        ctx.font = span.bold ? boldFont : normalFont;
      }
      const prev = lineRuns[lineRuns.length - 1];
      if (prev && prev.bold === span.bold) {
        prev.text += ch;
      } else {
        lineRuns.push({ text: ch, bold: span.bold });
      }
      lineW += cw;
    }
  }
  if (lineRuns.length > 0 && y <= maxY) {
    flushLine();
  }
  return y;
}

function drawVerticalRichTextBlock(
  ctx: CanvasRenderingContext2D,
  spans: readonly BiographyTextSpan[],
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  colGap: number,
  lineHeightRatio: number,
  startFromRight: boolean,
  maxCols: number | undefined,
  normalFont: string,
  boldFont: string,
  normalColor: string,
  boldColor: string,
): number {
  const stepY = fontSize * lineHeightRatio;
  const stepX = fontSize + colGap;
  const availableCols = Math.max(
    1,
    Math.min(maxCols ?? 999, Math.floor(rect.w / stepX)),
  );
  let colIdx = 0;
  let y = rect.y + fontSize;
  const maxY = rect.y + rect.h - fontSize * 0.3;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  for (const span of spans) {
    ctx.font = span.bold ? boldFont : normalFont;
    ctx.fillStyle = span.bold ? boldColor : normalColor;
    for (const ch of Array.from(span.text)) {
      if (ch === '\n') {
        colIdx += 1;
        y = rect.y + fontSize;
        if (colIdx >= availableCols) return colIdx;
        continue;
      }
      if (y > maxY) {
        colIdx += 1;
        y = rect.y + fontSize;
        if (colIdx >= availableCols) return colIdx;
      }
      const cx = startFromRight
        ? rect.x + rect.w - fontSize * 0.55 - colIdx * stepX
        : rect.x + fontSize * 0.55 + colIdx * stepX;
      ctx.fillText(ch, cx, y);
      y += stepY;
    }
  }
  return colIdx + 1;
}

function drawHorizontalParagraphs(
  ctx: CanvasRenderingContext2D,
  paragraphs: string[],
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  lineHeight: number,
  indentPx = 0,
  paraGap = 10,
  align: 'left' | 'center' | 'right' = 'left',
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const anchorX =
    align === 'center'
      ? rect.x + rect.w / 2
      : align === 'right'
        ? rect.x + rect.w
        : rect.x;
  let y = rect.y + fontSize;
  const maxY = rect.y + rect.h;

  for (const para of paragraphs) {
    const firstIndent = indentPx > 0 && align === 'left' ? '\u3000\u3000' : '';
    const lines = wrapHorizontalLines(ctx, `${firstIndent}${para}`, rect.w);
    for (const line of lines) {
      if (y > maxY) return y;
      ctx.fillText(line, anchorX, y);
      y += lineHeight;
    }
    y += paraGap;
    if (y > maxY) return y;
  }
  return y;
}

function drawFishtail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  direction: 'up' | 'down',
  filled: boolean,
  ink: string,
  paper: string,
) {
  ctx.save();
  ctx.beginPath();
  if (direction === 'down') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w / 2, y + h * 0.55);
    ctx.lineTo(x, y + h);
  } else {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w / 2, y + h * 0.45);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? ink : paper;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}



function drawChamferedPlaque(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontPx: number,
) {
  const cut = Math.max(3, Math.round(Math.min(w, h) * 0.24));
  const traceOct = (ox: number, oy: number, ow: number, oh: number, oc: number) => {
    ctx.beginPath();
    ctx.moveTo(ox + oc, oy);
    ctx.lineTo(ox + ow - oc, oy);
    ctx.lineTo(ox + ow, oy + oc);
    ctx.lineTo(ox + ow, oy + oh - oc);
    ctx.lineTo(ox + ow - oc, oy + oh);
    ctx.lineTo(ox + oc, oy + oh);
    ctx.lineTo(ox, oy + oh - oc);
    ctx.lineTo(ox, oy + oc);
    ctx.closePath();
  };
  ctx.save();
  ctx.fillStyle = '#1c1815';
  traceOct(x, y, w, h, cut);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, Math.round(h * 0.05));
  const inset = Math.max(2, Math.round(h * 0.1));
  traceOct(x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(2, cut - 1));
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${fontPx}px ${PDF_HEADING_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

function drawPageChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall: string,
  paperBg: string,
  pxPerMm: number,
  banxinSide?: BanxinSide,
): ContentBox {
  const opts = resolveBookLayoutOptions(layout);
  const font = getCanvasFontFamily(layout.fontFamily);
  const ink = '#1c1815';
  const muted = '#5c544d';
  const chrome = resolvePageChromeSpec({
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
  });
  const headerName = chrome.headerNameText;
  const hallName = chrome.hallNameText;
  const pageNoLabel = chrome.pageNumberLabel;

  ctx.fillStyle = paperBg;
  ctx.fillRect(0, 0, w, h);

  const banxinSongFont = getCanvasFontFamily('song');

  // Borderless modern header (无边框 / style_3) — all Songti, left-macro / right-detail navigation
  if (chrome.variant === 'borderless_header') {
    const padX = Math.round(w * 0.085);
    const topY = Math.round(h * 0.06);
    const botY = Math.round(h * 0.945);
    const headerFontPx = ptToPx(9.5, pxPerMm);
    const metaFontPx = ptToPx(8.8, pxPerMm);
    const navText = chrome.middleCombinedText;

    ctx.fillStyle = ink;
    ctx.font = `700 ${headerFontPx}px ${banxinSongFont}`;
    ctx.textAlign = 'left';
    const leftParts: string[] = [];
    if (layout.showHeaderName !== false && headerName) leftParts.push(headerName);
    if (layout.showHallName !== false && hallName) leftParts.push(hallName);
    if (leftParts.length > 0) {
      ctx.fillText(leftParts.join(' · '), padX, topY);
    }

    if (navText) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${metaFontPx}px ${banxinSongFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(navText, w - padX, topY);
    }

    const ruleY = topY + Math.round(headerFontPx * 0.65);
    ctx.strokeStyle = '#8b1e1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, ruleY);
    ctx.lineTo(w - padX, ruleY);
    ctx.stroke();

    // Footer
    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    ctx.strokeStyle = '#d6cfc7';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padX, footerRuleY);
    ctx.lineTo(w - padX, footerRuleY);
    ctx.stroke();

    ctx.fillStyle = muted;
    ctx.font = `400 ${metaFontPx}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      layout.pageNumberStyle === 'chinese' ? pageNoLabel : `第 ${pageNoLabel} 页`,
      w / 2,
      botY + 4,
    );

    const contentTop = ruleY + Math.round(pxPerMm * 5);
    return {
      x: padX,
      y: contentTop,
      w: w - padX * 2,
      h: footerRuleY - Math.round(pxPerMm * 4) - contentTop,
    };
  }

  // Classical double-border + banxin rail (style_1 black fishtail / style_2 white fishtail)
  const marginX = Math.round(w * 0.068);
  const marginY = Math.round(h * 0.052);
  const frameW = w - marginX * 2;
  const frameH = h - marginY * 2;

  ctx.strokeStyle = ink;
  if (layout.borderStyle === 'double') {
    ctx.lineWidth = 5;
    ctx.strokeRect(marginX, marginY, frameW, frameH);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(marginX + 9, marginY + 9, frameW - 18, frameH - 18);
  } else {
    ctx.lineWidth = 2.5;
    ctx.strokeRect(marginX + 4, marginY + 4, frameW - 8, frameH - 8);
  }

  const innerX = marginX + 10;
  const innerY = marginY + 10;
  const innerW = frameW - 20;
  const innerH = frameH - 20;

  const railW = Math.round(w * 0.064);
  const railOnLeft = banxinSide ? banxinSide === 'left' : opts.openDirection === 'right';
  const railX = railOnLeft ? innerX : innerX + innerW - railW;
  const railCenterX = railX + railW / 2;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const dividerX = railOnLeft ? railX + railW : railX;
  ctx.moveTo(dividerX, innerY);
  ctx.lineTo(dividerX, innerY + innerH);
  ctx.stroke();

  const filledFishtail = opts.headerStyle !== 'style_2' && layout.fishtailStyle !== 'white';
  const headerTargetFont = Math.round(railW * 0.48);
  const headerCharCount =
    layout.showHeaderName !== false && headerName ? Array.from(headerName.trim()).length : 0;
  const minUpperFishY = innerY + Math.round(innerH * 0.21);
  const maxUpperFishY = innerY + Math.round(innerH * 0.42);
  const neededHeaderSpan =
    headerCharCount > 0 ? Math.round(headerCharCount * headerTargetFont * 1.24) + 28 : 0;
  // Auto-expand top title box downward so longer book names stay at full bold Heiti size
  const upperFishY = Math.max(
    minUpperFishY,
    Math.min(maxUpperFishY, innerY + neededHeaderSpan),
  );
  const lowerFishY = innerY + Math.round(innerH * 0.74);
  const fishH = Math.round(innerH * 0.032);
  const fishPad = 6;

  // Book header name above upper fishtail (bold Songti, one size larger than middle/hall)
  if (layout.showHeaderName !== false && headerName) {
    ctx.fillStyle = ink;
    drawSingleVerticalColumnFit(
      ctx,
      headerName,
      railCenterX,
      innerY + 12,
      upperFishY - 10,
      headerTargetFont,
      '700',
      banxinSongFont,
      1.22,
      'center',
    );
  }

  const isModernBook = layout.lineageStyle === 'modern_double';

  // Upper fishtail
  drawFishtail(
    ctx,
    railX + fishPad,
    upperFishY,
    railW - fishPad * 2,
    fishH,
    'down',
    filledFishtail,
    ink,
    paperBg,
  );

  if (isModernBook) {
    // Lower black bar (matching classical-1 modern book style)
    const barH = Math.round(innerH * 0.024);
    const barY = innerY + Math.round(innerH * 0.77);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(railX, barY - 4);
    ctx.lineTo(railX + railW, barY - 4);
    ctx.stroke();
    if (filledFishtail) {
      ctx.fillStyle = ink;
      ctx.fillRect(railX, barY, railW, barH);
    } else {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(railX + 2, barY, railW - 4, barH);
    }

    // Left-macro / right-detail banxin navigation (all Songti, ADR-0114)
    const midParts = {
      volumeNo: chrome.middleVolumeNo,
      bodyText: chrome.middleBodyText,
    };
    const midMaxFont = Math.round(railW * 0.34);
    const midTop = upperFishY + fishH + 16;
    const midBot = barY - 14;
    let bodyTopY = midTop;
    if (midParts.volumeNo) {
      const volChars = Array.from(midParts.volumeNo).length;
      const volBoxH = Math.min(
        Math.round((midBot - midTop) * 0.32),
        Math.round(volChars * midMaxFont * 1.24) + 4,
      );
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        midParts.volumeNo,
        railCenterX,
        midTop,
        midTop + volBoxH,
        midMaxFont,
        '700',
        banxinSongFont,
        1.22,
        'top',
      );
      bodyTopY = midTop + volBoxH + Math.round(midMaxFont * 0.45);
    }
    if (midParts.bodyText && bodyTopY < midBot - midMaxFont) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        midParts.bodyText,
        railCenterX,
        bodyTopY,
        midBot,
        midMaxFont,
        '400',
        banxinSongFont,
        1.22,
        'top',
      );
    }

    // Bottom section: vertical hall name + centered horizontal page number at foot (Songti)
    const footPageFont = Math.max(12, Math.round(railW * 0.3));
    const footPageY = innerY + innerH - Math.round(footPageFont * 0.85);
    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        barY + barH + 12,
        footPageY - footPageFont - 8,
        midMaxFont,
        '400',
        banxinSongFont,
        1.24,
        'center',
      );
    }
    ctx.fillStyle = ink;
    ctx.font = `400 ${footPageFont}px ${banxinSongFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(formatCompactPageNo(page.pageNo, layout.pageNumberStyle), railCenterX, footPageY);
  } else {
    drawFishtail(
      ctx,
      railX + fishPad,
      lowerFishY,
      railW - fishPad * 2,
      fishH,
      'up',
      filledFishtail,
      ink,
      paperBg,
    );

    // Middle [bold volumeNo] + 章节 · 谱文标题 + page number
    const midMaxFont = Math.round(railW * 0.34);
    const midTop = upperFishY + fishH + 12;
    const midBot = lowerFishY - 10;
    const pageCodeBoxH = Math.min(Math.round(midMaxFont * 5.2), Math.round((midBot - midTop) * 0.32));
    const classicalMidParts = {
      volumeNo: chrome.middleVolumeNo,
      bodyText: chrome.middleBodyText,
    };
    const textBot = midBot - pageCodeBoxH - 8;
    let classicalBodyTop = midTop;
    ctx.fillStyle = ink;
    if (classicalMidParts.volumeNo) {
      const volChars = Array.from(classicalMidParts.volumeNo).length;
      const volBoxH = Math.min(
        Math.round((textBot - midTop) * 0.34),
        Math.round(volChars * midMaxFont * 1.24) + 4,
      );
      drawSingleVerticalColumnFit(
        ctx,
        classicalMidParts.volumeNo,
        railCenterX,
        midTop,
        midTop + volBoxH,
        midMaxFont,
        '700',
        banxinSongFont,
        1.22,
        'top',
      );
      classicalBodyTop = midTop + volBoxH + Math.round(midMaxFont * 0.4);
    }
    if (classicalMidParts.bodyText && classicalBodyTop < textBot - midMaxFont) {
      drawSingleVerticalColumnFit(
        ctx,
        classicalMidParts.bodyText,
        railCenterX,
        classicalBodyTop,
        textBot,
        midMaxFont,
        '400',
        banxinSongFont,
        1.22,
        'top',
      );
    }
    drawSingleVerticalColumnFit(
      ctx,
      pageNoLabel,
      railCenterX,
      midBot - pageCodeBoxH,
      midBot,
      midMaxFont,
      '400',
      font,
      1.18,
      'bottom',
    );

    // Hall name below lower fishtail (matches subtitle/eyebrow font & size)
    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        lowerFishY + fishH + 12,
        innerY + innerH - 12,
        midMaxFont,
        '400',
        font,
        1.24,
        'center',
      );
    }
  }

  const contentPad = Math.round(w * 0.024);
  const contentX = railOnLeft ? railX + railW + contentPad : innerX + contentPad;
  const contentW = innerW - railW - contentPad * 2;
  return {
    x: contentX,
    y: innerY + contentPad,
    w: contentW,
    h: innerH - contentPad * 2,
  };
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const targetRatio = dw / dh;
  const imgRatio = iw / ih;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function buildFieldCanvasFont(
  fieldKey: string,
  style: BookRecord['layoutConfig']['publishingMeta'] extends infer _ ? Parameters<typeof resolveFieldTypography>[1] : never,
  fieldStyles: Parameters<typeof resolveFieldTypography>[2],
  scale: number,
  options?: { boldIfNonCalligraphy?: boolean; maxFontPx?: number },
): { fontCss: string; fontSize: number; letterSpacing: number; fontFamily: string } {
  const typo = resolveFieldTypography(fieldKey, style, fieldStyles);
  const rawSize = Math.round(typo.fontSize * scale);
  const fontSize = options?.maxFontPx ? Math.min(options.maxFontPx, rawSize) : rawSize;
  const letterSpacing = typo.letterSpacing * scale;
  const stack = getFrontMatterFontStack(typo.fontFamily);
  const isCalligraphy =
    typo.fontFamily === 'qijic' || typo.fontFamily === 'mashanzheng';
  const weight =
    options?.boldIfNonCalligraphy && !isCalligraphy ? '600' : '400';
  return {
    fontCss: `${weight} ${fontSize}px ${stack}`,
    fontSize,
    letterSpacing,
    fontFamily: stack,
  };
}

function drawSpacedHorizontalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  letterSpacing: number,
) {
  if (!text) return;
  if (Math.abs(letterSpacing) < 0.5) {
    ctx.textAlign = 'center';
    ctx.fillText(text, centerX, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW =
    widths.reduce((acc, cw) => acc + cw, 0) +
    Math.max(0, chars.length - 1) * letterSpacing;
  ctx.textAlign = 'left';
  let x = centerX - totalW / 2;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + letterSpacing;
  }
  ctx.textAlign = 'center';
}

async function warmFrontMatterFonts(
  book: BookRecord,
  pages: CompiledPage[],
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const fontSet = document.fonts;
  const tasks: Promise<unknown>[] = [];
  const seen = new Set<string>();

  const queue = (fontStack: string, sampleText: string) => {
    const text = sampleText.trim();
    if (!text) return;
    const primaryFamily = fontStack.split(',')[0]?.trim() || fontStack;
    const families = primaryFamily.includes('QIJIC')
      ? ['"QIJIC"', '"QIJIFALLBACK"', primaryFamily]
      : [primaryFamily];
    for (const fam of families) {
      const key = `${fam}::${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tasks.push(fontSet.load(`400 36px ${fam}`, text));
    }
  };

  for (const page of pages) {
    if (
      page.type !== 'cover' &&
      page.type !== 'title_page' &&
      page.type !== 'copyright'
    ) {
      continue;
    }
    const payload = page.frontMatter;
    const isCover = page.type === 'cover';
    const style = isCover
      ? normalizeCoverStyle(
          page.pageTemplate ??
            payload?.style ??
            book.layoutConfig.publishingMeta?.pageTemplates?.cover,
        )
      : normalizeTitleStyle(
          page.pageTemplate ??
            payload?.style ??
            book.layoutConfig.publishingMeta?.pageTemplates?.title,
        );
    const overrides = payload?.fieldStyles ?? book.layoutConfig.publishingMeta?.fieldStyles;
    const prefix = isCover ? 'cover' : 'title';
    const pairs: Array<[string, string]> = [
      [`${prefix}.title`, payload?.title || book.bookName || ''],
      [`${prefix}.subtitle`, payload?.subtitle || ''],
      [`${prefix}.junwang`, payload?.junwang || ''],
      [`${prefix}.hall`, payload?.hallName || book.hallName || ''],
      [`${prefix}.volume`, payload?.volumeNo || book.volumeNo || ''],
      ['title.compilationDate', payload?.compilationDate || book.compilationDate || ''],
      ['title.editor', payload?.editor || book.editor || ''],
      ['title.responsibleEditor', payload?.responsibleEditor || ''],
    ];
    for (const [key, val] of pairs) {
      if (!val) continue;
      const typo = resolveFieldTypography(key, style, overrides);
      queue(getFrontMatterFontStack(typo.fontFamily), val);
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
  await Promise.race([
    fontSet.ready,
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);
}

function drawCoverPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
) {
  const pub = book.layoutConfig.publishingMeta;
  const payload = page.frontMatter ?? {
    style: normalizeCoverStyle(pub?.pageTemplates?.cover),
    fieldStyles: pub?.fieldStyles,
  };
  const coverStyle = normalizeCoverStyle(
    page.pageTemplate ?? payload.style ?? pub?.pageTemplates?.cover,
  );
  const palette = COVER_PALETTE_BY_STYLE[coverStyle];
  const fieldStyles = payload.fieldStyles ?? pub?.fieldStyles;
  const scale = w / 560;

  const title = (
    payload.title !== undefined ? payload.title : (book.bookName ?? '')
  ).trim();
  const subtitle = (payload.subtitle ?? '').trim();
  const hall = (
    payload.hallName !== undefined
      ? payload.hallName
      : book.hallName !== undefined
        ? book.hallName
        : resolvedHall
  ).trim();
  const junwang = (payload.junwang ?? '').trim();
  const volumeNo = (
    payload.volumeNo !== undefined ? payload.volumeNo : (book.volumeNo ?? '')
  ).trim();
  const sealText = payload.sealText || buildSealText(hall);
  const sealFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  if (palette.isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);

    // Subtle radial depth matching FrontMatterPage
    const grad = ctx.createRadialGradient(
      w * 0.68,
      h * 0.36,
      0,
      w * 0.68,
      h * 0.36,
      Math.max(w, h) * 0.78,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.045)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const coverSpineOnRight =
      resolveBookLayoutOptions(book.layoutConfig).openDirection === 'right';
    if (book.layoutConfig.bindingStyle === 'thread') {
      // Vertical spine line + 4-hole thread binding stitches on spine side
      const coverScene = computeClassicalCoverSceneGeometry(
        w,
        h,
        coverSpineOnRight ? 'right' : 'left',
      );
      const stitchX = coverScene.stitchLineX;
      const edgeX = coverSpineOnRight ? w : 0;
      ctx.strokeStyle = palette.threadColor;
      ctx.lineWidth = Math.max(1.8, 1.5 * scale);
      ctx.beginPath();
      ctx.moveTo(stitchX, 0);
      ctx.lineTo(stitchX, h);
      ctx.stroke();

      const holeYs = coverScene.stitchHoleYs;
      for (const hy of holeYs) {
        ctx.beginPath();
        ctx.moveTo(edgeX, hy);
        ctx.lineTo(stitchX, hy);
        ctx.stroke();
        ctx.fillStyle = palette.threadColor;
        ctx.beginPath();
        ctx.arc(stitchX, hy, Math.max(3, 2.5 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Subtle hardcover spine crease groove on spine side
      const creaseX = Math.round(w * (coverSpineOnRight ? 0.96 : 0.04));
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = Math.max(1, 1 * scale);
      ctx.beginPath();
      ctx.moveTo(creaseX, 0);
      ctx.lineTo(creaseX, h);
      ctx.stroke();
    }

    // Title slip (题签) away from spine side (right-open -> left, left-open -> right)
    const {
      x: slipX,
      y: slipY,
      w: slipW,
      h: slipH,
    } = computeClassicalCoverSceneGeometry(
      w,
      h,
      coverSpineOnRight ? 'right' : 'left',
    ).titleSlipRect;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 6 * scale;
    ctx.fillStyle = palette.slipBg;
    ctx.fillRect(slipX, slipY, slipW, slipH);
    ctx.restore();

    const padOuter = Math.round(7 * scale);
    const padInner = Math.round(12 * scale);
    ctx.strokeStyle = palette.slipBorder;
    ctx.lineWidth = Math.max(2, 2 * scale);
    ctx.strokeRect(
      slipX + padOuter,
      slipY + padOuter,
      slipW - padOuter * 2,
      slipH - padOuter * 2,
    );
    ctx.lineWidth = Math.max(1, 1 * scale);
    ctx.strokeRect(
      slipX + padInner,
      slipY + padInner,
      slipW - padInner * 2,
      slipH - padInner * 2,
    );

    const innerTop = slipY + padInner + Math.round(14 * scale);
    const innerBot = slipY + slipH - padInner - Math.round(14 * scale);
    const innerH = innerBot - innerTop;

    // Main title (center column) using configured cover.title font
    if (title) {
      const titleChars = Array.from(title);
      const maxFitSize = Math.floor(
        (innerH - 16 * scale) / Math.max(4, titleChars.length) / 1.12,
      );
      const titleTypo = buildFieldCanvasFont(
        'cover.title',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: maxFitSize },
      );
      const stepY = titleTypo.fontSize + Math.max(2 * scale, titleTypo.letterSpacing);
      const totalH = titleChars.length * stepY;
      ctx.fillStyle = palette.slipText;
      ctx.font = titleTypo.fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawVerticalColumn(
        ctx,
        title,
        slipX + slipW / 2,
        innerTop + (innerH - totalH) / 2 + titleTypo.fontSize * 0.88,
        stepY,
        innerBot,
      );
    }

    // Right column: junwang · hall (top) + volumeNo (bottom)
    const rightColX = slipX + slipW - padInner - Math.round(16 * scale);
    const eyebrowText = [junwang, hall].filter(Boolean).join('·');
    if (eyebrowText) {
      const eyebrowTypo = buildFieldCanvasFont(
        junwang ? 'cover.junwang' : 'cover.hall',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      ctx.fillStyle = palette.slipText;
      ctx.font = eyebrowTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        eyebrowText,
        rightColX,
        innerTop + eyebrowTypo.fontSize,
        eyebrowTypo.fontSize + Math.max(1.5 * scale, eyebrowTypo.letterSpacing),
        innerTop + innerH * 0.65,
      );
    }
    if (volumeNo) {
      const volTypo = buildFieldCanvasFont(
        'cover.volume',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      const volStep = volTypo.fontSize + Math.max(1.5 * scale, volTypo.letterSpacing);
      const volH = Array.from(volumeNo).length * volStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = volTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        volumeNo,
        rightColX,
        innerBot - volH + volTypo.fontSize * 0.88,
        volStep,
        innerBot + 4,
      );
    }

    // Left column: subtitle + vermilion seal
    const leftColX = slipX + padInner + Math.round(16 * scale);
    const sealSize = Math.round(Math.min(slipW * 0.16, 24 * scale));
    if (subtitle) {
      const subTypo = buildFieldCanvasFont(
        'cover.subtitle',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.13) },
      );
      const subStep = subTypo.fontSize + Math.max(1.5 * scale, subTypo.letterSpacing);
      const subMaxY = innerBot - sealSize - 16 * scale;
      const subTotalH = Array.from(subtitle).length * subStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = subTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        subtitle,
        leftColX,
        Math.max(innerTop + subTypo.fontSize, subMaxY - subTotalH + subTypo.fontSize * 0.88),
        subStep,
        subMaxY,
      );
    }

    // Vermilion seal
    const sealX = leftColX - sealSize / 2;
    const sealY = innerBot - sealSize;
    ctx.fillStyle = palette.sealBg;
    ctx.fillRect(sealX, sealY, sealSize, sealSize);
    ctx.fillStyle = '#fff8f0';
    const sealCharFont = Math.round(sealSize * 0.4);
    ctx.font = `700 ${sealCharFont}px ${sealFont}`;
    ctx.textAlign = 'center';
    const sChars = Array.from(sealText).slice(0, 4);
    if (sChars.length >= 2) {
      ctx.fillText(sChars[0], sealX + sealSize * 0.72, sealY + sealSize * 0.44);
      ctx.fillText(sChars[1], sealX + sealSize * 0.72, sealY + sealSize * 0.84);
      if (sChars[2]) ctx.fillText(sChars[2], sealX + sealSize * 0.28, sealY + sealSize * 0.44);
      if (sChars[3]) ctx.fillText(sChars[3], sealX + sealSize * 0.28, sealY + sealSize * 0.84);
    }
    return;
  }

  // Modern hardcover cover
  ctx.fillStyle = palette.clothBg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(31,41,51,0.75)';
  ctx.lineWidth = Math.max(2, 1.5 * scale);
  ctx.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
  ctx.lineWidth = Math.max(1, 0.8 * scale);
  ctx.strokeRect(w * 0.092, h * 0.072, w * 0.816, h * 0.856);

  ctx.textAlign = 'center';
  const eyebrowText = [junwang, hall].filter(Boolean).join(' · ');
  if (eyebrowText) {
    const ebTypo = buildFieldCanvasFont('cover.hall', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = ebTypo.fontCss;
    drawSpacedHorizontalText(ctx, eyebrowText, w / 2, h * 0.22, ebTypo.letterSpacing);
  }

  if (title) {
    const titleTypo = buildFieldCanvasFont('cover.title', 'modern', fieldStyles, scale, {
      boldIfNonCalligraphy: true,
    });
    ctx.fillStyle = '#1F2933';
    ctx.font = titleTypo.fontCss;
    drawSpacedHorizontalText(ctx, title, w / 2, h * 0.46, titleTypo.letterSpacing);
  }

  if (subtitle) {
    const subTypo = buildFieldCanvasFont('cover.subtitle', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = subTypo.fontCss;
    drawSpacedHorizontalText(ctx, subtitle, w / 2, h * 0.54, subTypo.letterSpacing);
  }
  if (volumeNo) {
    const volTypo = buildFieldCanvasFont('cover.volume', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#8b1e1e';
    ctx.font = volTypo.fontCss;
    drawSpacedHorizontalText(ctx, volumeNo, w / 2, h * 0.64, volTypo.letterSpacing);
  }
}

async function drawTitlePage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
) {
  const pub = book.layoutConfig.publishingMeta;
  const payload = page.frontMatter;
  const titleStyle = normalizeTitleStyle(
    page.pageTemplate ?? payload?.style ?? pub?.pageTemplates?.title,
  );
  const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
  const fieldStyles = payload?.fieldStyles ?? pub?.fieldStyles;
  const scale = w / 560;

  const title = (
    payload?.title !== undefined ? payload.title : (book.bookName ?? '')
  ).trim();
  const subtitle = (payload?.subtitle ?? '').trim();
  const junwang = (payload?.junwang ?? '').trim();
  const hall = (
    payload?.hallName !== undefined
      ? payload.hallName
      : book.hallName !== undefined
        ? book.hallName
        : resolvedHall
  ).trim();
  const volumeNo = (
    payload?.volumeNo !== undefined ? payload.volumeNo : (book.volumeNo ?? '')
  ).trim();
  const dateStr = (
    payload?.compilationDate !== undefined
      ? payload.compilationDate
      : (book.compilationDate ?? '')
  ).trim();

  if (titleStyle !== 'modern') {
    ctx.fillStyle = visual.titlePaperBg;
    ctx.fillRect(0, 0, w, h);

    if (visual.bgImageUrl) {
      const bgImg = await loadImage(visual.bgImageUrl);
      if (bgImg) {
        drawImageCover(ctx, bgImg, 0, 0, w, h);
      }
    } else {
      // Classical double frame + center title guide lines (traditional template)
      ctx.strokeStyle = '#3b332c';
      ctx.lineWidth = Math.max(3, 2.5 * scale);
      ctx.strokeRect(w * 0.065, h * 0.05, w * 0.87, h * 0.9);
      ctx.lineWidth = Math.max(1.2, 1 * scale);
      ctx.strokeRect(w * 0.078, h * 0.062, w * 0.844, h * 0.876);

      ctx.strokeStyle = 'rgba(59,51,44,0.35)';
      ctx.lineWidth = Math.max(1, 0.9 * scale);
      ctx.beginPath();
      ctx.moveTo(w * 0.41, h * 0.062);
      ctx.lineTo(w * 0.41, h * 0.938);
      ctx.moveTo(w * 0.59, h * 0.062);
      ctx.lineTo(w * 0.59, h * 0.938);
      ctx.stroke();
    }

    // Center vertical main title
    if (title) {
      const tChars = Array.from(title);
      const maxTitlePx = Math.floor(
        (h * 0.72) / Math.max(4, tChars.length) / 1.12,
      );
      const titleTypo = buildFieldCanvasFont(
        'title.title',
        titleStyle,
        fieldStyles,
        scale,
        { maxFontPx: maxTitlePx },
      );
      const stepY = titleTypo.fontSize + Math.max(3 * scale, titleTypo.letterSpacing);
      const totalH = tChars.length * stepY;
      ctx.fillStyle = '#1A1816';
      ctx.font = titleTypo.fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawVerticalColumn(
        ctx,
        title,
        w / 2,
        (h - totalH) / 2 + titleTypo.fontSize * 0.88,
        stepY,
        h * 0.88,
      );
    }

    // Top-right vertical subtitle
    if (subtitle) {
      const subTypo = buildFieldCanvasFont(
        'title.subtitle',
        titleStyle,
        fieldStyles,
        scale,
      );
      const subX = visual.insetFrame ? w * (1 - 0.115) : w * (1 - 0.095);
      const subY = visual.insetFrame ? h * 0.115 : h * 0.075;
      ctx.fillStyle = '#2C2824';
      ctx.font = subTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        subtitle,
        subX,
        subY + subTypo.fontSize,
        subTypo.fontSize + Math.max(2 * scale, subTypo.letterSpacing),
        h * 0.65,
      );
    }

    // Bottom-left two vertical columns: right col (junwang·hall + volumeNo), left col (compilationDate)
    const rightMetaParts = [
      [junwang, hall].filter(Boolean).join('·'),
      volumeNo,
    ].filter(Boolean);
    const hasMeta = rightMetaParts.length > 0 || Boolean(dateStr);
    if (hasMeta) {
      const baseLeftX = visual.insetFrame ? w * 0.115 : w * 0.095;
      const baseBotY = visual.insetFrame ? h * (1 - 0.1) : h * (1 - 0.075);
      const colGap = Math.round(24 * scale);

      const metaTypo = buildFieldCanvasFont(
        junwang ? 'title.junwang' : hall ? 'title.hall' : 'title.volume',
        titleStyle,
        fieldStyles,
        scale,
      );
      const dateTypo = buildFieldCanvasFont(
        'title.compilationDate',
        titleStyle,
        fieldStyles,
        scale,
      );

      const metaStr = rightMetaParts.join('\u3000');
      const metaStep = metaTypo.fontSize + Math.max(1.5 * scale, metaTypo.letterSpacing);
      const dateStep = dateTypo.fontSize + Math.max(1.5 * scale, dateTypo.letterSpacing);
      const metaH = Array.from(metaStr).length * metaStep;
      const dateH = Array.from(dateStr).length * dateStep;
      const maxColH = Math.max(metaH, dateH);

      if (visual.insetFrame) {
        const bgPad = Math.round(8 * scale);
        const colsW = (metaStr && dateStr ? colGap : 0) + Math.max(metaTypo.fontSize, dateTypo.fontSize) + bgPad * 2;
        ctx.fillStyle = 'rgba(246, 240, 224, 0.78)';
        ctx.fillRect(
          baseLeftX - Math.max(metaTypo.fontSize, dateTypo.fontSize) / 2 - bgPad,
          baseBotY - maxColH - bgPad,
          colsW,
          maxColH + bgPad * 2,
        );
      }

      ctx.fillStyle = '#2E2A26';
      ctx.textAlign = 'center';
      if (dateStr) {
        ctx.font = dateTypo.fontCss;
        drawVerticalColumn(
          ctx,
          dateStr,
          baseLeftX,
          baseBotY - dateH + dateTypo.fontSize * 0.88,
          dateStep,
          baseBotY + 4,
        );
      }
      if (metaStr) {
        const rightMetaX = dateStr ? baseLeftX + colGap : baseLeftX;
        ctx.font = metaTypo.fontCss;
        drawVerticalColumn(
          ctx,
          metaStr,
          rightMetaX,
          baseBotY - metaH + metaTypo.fontSize * 0.88,
          metaStep,
          baseBotY + 4,
        );
      }
    }
    return;
  }

  // Modern title page
  ctx.fillStyle = visual.titlePaperBg;
  ctx.fillRect(0, 0, w, h);

  const padX = Math.round(w * 0.09);
  const topLineY = Math.round(h * 0.08);
  const botLineY = Math.round(h * 0.92);
  ctx.strokeStyle = 'rgba(31, 41, 51, 0.75)';
  ctx.lineWidth = Math.max(1.5, 1.2 * scale);
  ctx.beginPath();
  ctx.moveTo(padX, topLineY);
  ctx.lineTo(w - padX, topLineY);
  ctx.moveTo(padX, botLineY);
  ctx.lineTo(w - padX, botLineY);
  ctx.stroke();

  ctx.textAlign = 'center';
  const eyebrow = [junwang, hall].filter(Boolean).join(' · ');
  if (eyebrow) {
    const ebTypo = buildFieldCanvasFont('title.hall', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = ebTypo.fontCss;
    drawSpacedHorizontalText(ctx, eyebrow, w / 2, topLineY + 48 * scale, ebTypo.letterSpacing);
  }

  if (title) {
    const titleTypo = buildFieldCanvasFont('title.title', 'modern', fieldStyles, scale, {
      boldIfNonCalligraphy: true,
    });
    ctx.fillStyle = '#1F2933';
    ctx.font = titleTypo.fontCss;
    drawSpacedHorizontalText(ctx, title, w / 2, h * 0.48, titleTypo.letterSpacing);
  }
  if (subtitle) {
    const subTypo = buildFieldCanvasFont('title.subtitle', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = subTypo.fontCss;
    drawSpacedHorizontalText(ctx, subtitle, w / 2, h * 0.56, subTypo.letterSpacing);
  }
  if (volumeNo) {
    const volTypo = buildFieldCanvasFont('title.volume', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = volTypo.fontCss;
    drawSpacedHorizontalText(ctx, volumeNo, w / 2, botLineY - 56 * scale, volTypo.letterSpacing);
  }
  if (dateStr) {
    const dtTypo = buildFieldCanvasFont('title.compilationDate', 'modern', fieldStyles, scale);
    ctx.fillStyle = '#52606D';
    ctx.font = dtTypo.fontCss;
    drawSpacedHorizontalText(ctx, dateStr, w / 2, botLineY - 28 * scale, dtTypo.letterSpacing);
  }
}

async function drawCopyrightPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
) {
  const pub = book.layoutConfig.publishingMeta;
  const payload = page.frontMatter;
  const titleStyle = normalizeTitleStyle(
    page.pageTemplate ?? payload?.style ?? pub?.pageTemplates?.title,
  );
  const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
  const fieldStyles = payload?.fieldStyles ?? pub?.fieldStyles;
  const scale = w / 560;
  const bodyFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  ctx.fillStyle = visual.copyrightPaperBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = titleStyle === 'modern' ? 'rgba(31,41,51,0.4)' : '#5c4b3c';
  ctx.lineWidth = Math.max(1.8, 1.4 * scale);
  ctx.strokeRect(w * 0.085, h * 0.065, w * 0.83, h * 0.87);

  // Mini-program QR medallion in center-upper area matching FrontMatterPage
  const qrSrc =
    sanitizeQrImageDataUrl(payload?.qrImageDataUrl) || BOOK_MINIPROGRAM_QR_DATA_URL;
  const qrImg = await loadImage(qrSrc);
  const qrSize = Math.round(w * 0.24);
  const qrX = (w - qrSize) / 2;
  const qrY = h * 0.2;

  ctx.save();
  ctx.strokeStyle = 'rgba(139, 30, 30, 0.28)';
  ctx.lineWidth = Math.max(2, 1.8 * scale);
  ctx.beginPath();
  ctx.arc(w / 2, qrY + qrSize / 2, qrSize * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  } else {
    ctx.strokeStyle = '#9ca3af';
    ctx.strokeRect(qrX, qrY, qrSize, qrSize);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6b635b';
  ctx.font = `400 ${Math.round(w * 0.017)}px ${bodyFont}`;
  ctx.fillText('微信扫码 · 随时查阅电子家谱', w / 2, qrY + qrSize + Math.round(30 * scale));

  // Book title using title.title font family
  const titleText = (payload?.title ?? book.bookName ?? '').trim();
  const titleTypo = buildFieldCanvasFont('title.title', titleStyle, fieldStyles, scale, {
    boldIfNonCalligraphy: true,
    maxFontPx: Math.round(w * 0.044),
  });
  ctx.fillStyle = '#1f1a17';
  ctx.font = titleTypo.fontCss;
  if (titleText) {
    ctx.fillText(titleText, w / 2, h * 0.56);
  }

  ctx.strokeStyle = '#d6cfc7';
  ctx.lineWidth = Math.max(1.2, 1 * scale);
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.585);
  ctx.lineTo(w * 0.78, h * 0.585);
  ctx.stroke();

  const editor = (payload?.editor ?? book.editor ?? '').trim();
  const respEditor = (payload?.responsibleEditor ?? pub?.responsibleEditor ?? '').trim();
  const hall = (payload?.hallName ?? book.hallName ?? resolvedHall ?? '').trim();
  const dateStr = (payload?.compilationDate ?? book.compilationDate ?? '').trim();

  const rows: Array<[string, string]> = [];
  if (hall) rows.push(['堂\u3000\u3000号', hall]);
  if (editor) rows.push(['编\u3000\u3000纂', editor]);
  if (respEditor) rows.push(['责任编辑', respEditor]);
  if (dateStr) rows.push(['编修时间', dateStr]);
  rows.push(['典藏说明', FRONT_MATTER_CUSTODY_NOTE]);

  const editorTypo = buildFieldCanvasFont('title.editor', titleStyle, fieldStyles, scale, {
    maxFontPx: Math.round(w * 0.022),
  });
  ctx.font = editorTypo.fontCss;
  ctx.textAlign = 'left';
  let y = h * 0.635;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#6b635b';
    ctx.fillText(`${label}：`, w * 0.2, y);
    ctx.fillStyle = '#1f1a17';
    const wrapped = wrapHorizontalLines(ctx, value, w * 0.46);
    for (const line of wrapped) {
      ctx.fillText(line, w * 0.36, y);
      y += editorTypo.fontSize * 1.65;
    }
    y += editorTypo.fontSize * 0.35;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6b635b';
  ctx.font = `400 ${Math.round(w * 0.017)}px ${bodyFont}`;
  ctx.fillText(FRONT_MATTER_COPYRIGHT_FOOTER, w / 2, h * 0.89);
}

function drawBackCoverPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
) {
  const payload = page.frontMatter ?? { style: 'pine_gold' as const };
  const coverStyle = normalizeCoverStyle(page.pageTemplate ?? payload.style);
  const palette = COVER_PALETTE_BY_STYLE[coverStyle];
  if (palette.isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);
    const backSpineOnLeft =
      resolveBookLayoutOptions(book.layoutConfig).openDirection === 'right';
    if (book.layoutConfig.bindingStyle === 'thread') {
      const stitchX = Math.round(w * (backSpineOnLeft ? 0.072 : 0.928));
      const edgeX = backSpineOnLeft ? 0 : w;
      ctx.strokeStyle = palette.threadColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(stitchX, 0);
      ctx.lineTo(stitchX, h);
      ctx.stroke();
      for (const hy of [h * 0.16, h * 0.39, h * 0.61, h * 0.84]) {
        ctx.beginPath();
        ctx.moveTo(stitchX, hy);
        ctx.lineTo(edgeX, hy);
        ctx.stroke();
      }
    } else {
      const creaseX = Math.round(w * (backSpineOnLeft ? 0.04 : 0.96));
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(creaseX, 0);
      ctx.lineTo(creaseX, h);
      ctx.stroke();
    }
    return;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#8b1e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
}

function deriveFallbackTocEntries(
  allPages: CompiledPage[],
): NonNullable<CompiledPage['tocEntries']> {
  const derived: NonNullable<CompiledPage['tocEntries']> = [];
  const seen = new Set<string>();
  for (const pg of allPages) {
    if (
      pg.type === 'cover' ||
      pg.type === 'title_page' ||
      pg.type === 'copyright' ||
      pg.type === 'back_cover' ||
      pg.type === 'toc'
    ) {
      continue;
    }
    const rawTitle = (pg.title || pg.eyebrowTitle || '').trim();
    if (!rawTitle) continue;
    const key = `${pg.sourceNodeId || rawTitle}::${pg.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    derived.push({
      title: rawTitle,
      sectionLabel: pg.eyebrowTitle || '',
      pageNo: pg.pageNo,
      level: 2,
    });
  }
  return derived;
}

function drawTocPage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  page: CompiledPage,
  layout: BookLayoutConfig,
  pxPerMm: number,
  allPages: CompiledPage[] = [],
) {
  const opts = resolveBookLayoutOptions(layout);
  const font = getCanvasFontFamily(layout.fontFamily);
  const rawEntries = page.tocEntries ?? [];
  const entries =
    rawEntries.length > 0 ? rawEntries : deriveFallbackTocEntries(allPages);
  const ink = '#1c1815';
  const secondary = '#332e2a';
  const muted = '#5c544d';
  const headingFont = PDF_HEADING_FONT_STACK;
  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.title, pxPerMm);
  const volFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.volume, pxPerMm);
  const itemFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.item, pxPerMm);

  if (opts.tocStyle === 'vertical') {
    let colX = box.x + box.w - itemFont * 1.1;
    if (page.title?.trim()) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${headingFont}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        page.title.trim(),
        box.x + box.w - titleFont * 0.85,
        box.y + titleFont + 10,
        titleFont * 1.28,
        box.y + box.h,
      );
      colX = box.x + box.w - titleFont * 2.35;
    }

    if (entries.length === 0) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${itemFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText('暂无目录条目', box.x + box.w / 2, box.y + box.h * 0.45);
      return;
    }

    const colStep = Math.round(volFont * 1.95);
    for (const entry of entries) {
      if (colX < box.x + itemFont) break;
      const isVol = entry.level === 1;
      const curFont = isVol ? volFont : itemFont;
      ctx.fillStyle = isVol ? ink : secondary;
      ctx.font = `${isVol ? 700 : 400} ${curFont}px ${isVol ? headingFont : font}`;
      const indentY = isVol ? 0 : Math.round(itemFont * 1.6);
      const pageStr = formatPageNumberLabel(entry.pageNo, layout.pageNumberStyle);
      drawVerticalColumn(
        ctx,
        entry.title.slice(0, 18),
        colX,
        box.y + curFont + 14 + indentY,
        curFont * 1.22,
        box.y + box.h - itemFont * 4.2,
      );
      ctx.fillStyle = muted;
      ctx.font = `400 ${itemFont}px ${font}`;
      drawVerticalColumn(
        ctx,
        pageStr,
        colX,
        box.y + box.h - itemFont * 3.3,
        itemFont * 1.15,
        box.y + box.h - 6,
      );
      colX -= colStep;
    }
    return;
  }

  // Horizontal TOC
  let y = box.y + Math.round(volFont * 1.2);
  if (page.title?.trim()) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${headingFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(page.title.trim(), box.x + box.w / 2, box.y + titleFont + 8);
    y = box.y + titleFont + Math.round(titleFont * 1.35);
  }

  if (entries.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${itemFont}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText('暂无目录条目', box.x + box.w / 2, y + itemFont * 2);
    return;
  }

  const rowStep = Math.round(volFont * 1.9);
  const indentPx = Math.round(itemFont * 1.6);
  for (const entry of entries) {
    if (y > box.y + box.h - 12) break;
    const isVol = entry.level === 1;
    const curFont = isVol ? volFont : itemFont;
    const indent = isVol ? 0 : indentPx;
    const entryFontStack = isVol ? headingFont : font;
    ctx.fillStyle = isVol ? ink : secondary;
    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${entryFontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(entry.title, box.x + indent, y);

    const pageStr = formatPageNumberLabel(entry.pageNo, layout.pageNumberStyle);
    ctx.fillStyle = muted;
    ctx.font = `400 ${itemFont}px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(pageStr, box.x + box.w, y);

    // Dotted leader
    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${entryFontStack}`;
    const titleW = ctx.measureText(entry.title).width;
    ctx.font = `400 ${itemFont}px ${font}`;
    const pageW = ctx.measureText(pageStr).width;
    const lineStart = box.x + indent + titleW + 12;
    const lineEnd = box.x + box.w - pageW - 12;
    if (lineEnd > lineStart + 10) {
      ctx.save();
      ctx.strokeStyle = '#c8bfb5';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(lineStart, y - curFont * 0.3);
      ctx.lineTo(lineEnd, y - curFont * 0.3);
      ctx.stroke();
      ctx.restore();
    }
    y += rowStep;
  }
}

/**
 * Split a single article's blocks into 1+ pages using real Canvas text measurement
 * so PDF output never silently truncates text at the bottom/left edge (ADR-0113).
 */
export function splitArticleBlocksToFitCanvas(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  pageTitle: string,
  pageAuthor: string,
  blocks: PdfArticleBlock[],
  suppressPageTitle: boolean,
  layout: BookLayoutConfig,
  pxPerMm: number,
): PdfArticleBlock[][] {
  return splitArticleBlocksToFit(
    createCanvasTextMeasurer(ctx),
    box,
    pageTitle,
    pageAuthor,
    blocks,
    suppressPageTitle,
    layout,
    pxPerMm,
  );
}

function paginateArticlePagesForPdf(
  ctx: CanvasRenderingContext2D,
  pages: CompiledPage[],
  layout: BookLayoutConfig,
  w: number,
  h: number,
  pxPerMm: number,
): CompiledPage[] {
  return paginateArticlePages(
    createCanvasTextMeasurer(ctx),
    pages,
    layout,
    w,
    h,
    pxPerMm,
  );
}

function drawArticleTable(
  ctx: CanvasRenderingContext2D,
  rows: ArticleTableRow[],
  rect: { x: number; y: number; w: number; maxY: number },
  bodyFont: number,
  fontStack: string,
  ink: string,
): number {
  if (rows.length === 0) return rect.y;
  const colCount = Math.max(
    1,
    ...rows.map((r) =>
      r.cells.reduce((acc, c) => acc + Math.max(1, c.colSpan ?? 1), 0),
    ),
  );
  const colW = rect.w / colCount;
  const cellFont = Math.max(9, Math.round(bodyFont * 0.84));
  const lineH = Math.round(cellFont * 1.45);
  const padX = Math.max(4, Math.round(cellFont * 0.45));
  const padY = Math.max(4, Math.round(cellFont * 0.4));

  let curY = rect.y;
  for (const row of rows) {
    // Measure all cells in this row first
    const prepared = row.cells.map((cell) => {
      const span = Math.max(1, cell.colSpan ?? 1);
      const cellW = colW * span;
      const innerW = Math.max(cellFont * 1.5, cellW - padX * 2);
      ctx.font = `${cell.isHeader ? 700 : 400} ${cellFont}px ${fontStack}`;
      const lines = wrapHorizontalLines(ctx, cell.text || '', innerW);
      return { cell, span, cellW, lines };
    });
    const maxLines = Math.max(1, ...prepared.map((p) => p.lines.length));
    const rowH = maxLines * lineH + padY * 2;
    if (curY + rowH > rect.maxY + 4 && curY > rect.y) {
      break;
    }

    let curX = rect.x;
    for (const item of prepared) {
      const { cell, cellW, lines } = item;
      if (cell.isHeader) {
        ctx.fillStyle = '#f3efe6';
        ctx.fillRect(curX, curY, cellW, rowH);
      }
      ctx.strokeStyle = '#6b635a';
      ctx.lineWidth = 1;
      ctx.strokeRect(curX, curY, cellW, rowH);

      ctx.fillStyle = ink;
      ctx.font = `${cell.isHeader ? 700 : 400} ${cellFont}px ${fontStack}`;
      ctx.textBaseline = 'alphabetic';
      const align = cell.align ?? (cell.isHeader ? 'center' : 'left');
      ctx.textAlign = align;
      const textX =
        align === 'center'
          ? curX + cellW / 2
          : align === 'right'
            ? curX + cellW - padX
            : curX + padX;
      let textY = curY + padY + cellFont;
      for (const line of lines) {
        if (textY <= curY + rowH - padY + 2) {
          ctx.fillText(line, textX, textY);
        }
        textY += lineH;
      }
      curX += cellW;
    }
    curY += rowH;
  }
  return curY;
}

async function drawArticleImageBlock(
  ctx: CanvasRenderingContext2D,
  block: Extract<PdfArticleBlock, { kind: 'image' }>,
  rect: { x: number; y: number; w: number; maxY: number },
  bodyFont: number,
  fontStack: string,
  muted: string,
): Promise<number> {
  const availH = Math.max(24, rect.maxY - rect.y);
  const pct = Math.max(20, Math.min(100, block.widthPct ?? 80)) / 100;
  const maxDrawW = Math.round(rect.w * pct);
  const capFont = Math.max(9, Math.round(bodyFont * 0.8));
  const capH = block.caption ? Math.round(capFont * 1.7) : 0;
  const maxDrawH = Math.max(24, Math.min(Math.round(availH - capH), Math.round(rect.w * 0.72)));

  const img = await loadImage(block.src);
  let drawW = maxDrawW;
  let drawH = Math.min(maxDrawH, Math.round(maxDrawW * 0.65));

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const ratio = img.naturalWidth / img.naturalHeight;
    drawW = maxDrawW;
    drawH = Math.round(drawW / ratio);
    if (drawH > maxDrawH) {
      drawH = maxDrawH;
      drawW = Math.round(drawH * ratio);
    }
  }

  const align = block.align ?? 'center';
  const drawX =
    align === 'left'
      ? rect.x
      : align === 'right'
        ? rect.x + rect.w - drawW
        : rect.x + Math.round((rect.w - drawW) / 2);

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.drawImage(img, drawX, rect.y, drawW, drawH);
    ctx.strokeStyle = '#d8d0c4';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX, rect.y, drawW, drawH);
  } else {
    ctx.fillStyle = '#f7f4ee';
    ctx.fillRect(drawX, rect.y, drawW, drawH);
    ctx.strokeStyle = '#c4bbb0';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX, rect.y, drawW, drawH);
    ctx.fillStyle = muted;
    ctx.font = `400 ${capFont}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      block.caption || block.alt || '图片加载失败',
      drawX + drawW / 2,
      rect.y + drawH / 2,
    );
    ctx.textBaseline = 'alphabetic';
  }

  let endY = rect.y + drawH;
  if (block.caption) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${capFont}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(block.caption, drawX + drawW / 2, endY + Math.round(capFont * 1.25));
    endY += capH;
  }
  return endY;
}

async function drawArticlePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  page: CompiledPage,
  layout: BookLayoutConfig,
  pxPerMm: number,
) {
  const m = resolveArticleMetrics(layout, pxPerMm);
  const blocks = htmlToArticleBlocks(page.contentHtml);
  const ink = '#1c1815';
  const muted = '#5c544d';
  const pageTitle = (page.title || '').trim();
  const pageAuthor = (page.author || '').trim();
  const suppressTitle = shouldSuppressArticlePageTitle(pageTitle, page.contentHtml);
  const showPageTitle = Boolean(pageTitle && !suppressTitle);

  if (m.isVertical) {
    // Classical vertical article layout
    let rightEdge = box.x + box.w;
    if (showPageTitle) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${m.titleFont}px ${m.headingFont}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        pageTitle,
        rightEdge - m.titleFont * 0.8,
        box.y + m.titleFont + 10,
        m.titleFont * 1.22,
        box.y + box.h - 10,
      );
      rightEdge -= m.titleFont * 1.95;
      if (pageAuthor) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${m.authorFont}px ${m.font}`;
        drawVerticalColumn(
          ctx,
          pageAuthor,
          rightEdge - m.authorFont * 0.55,
          box.y + m.authorFont * 2.4,
          m.authorFont * 1.2,
          box.y + box.h - 10,
        );
        rightEdge -= m.authorFont * 1.65;
      }
    }
    const bodyColGap = Math.round(m.bodyFont * 0.78);
    for (let idx = 0; idx < blocks.length; idx += 1) {
      const block = blocks[idx];
      const availW = rightEdge - box.x;
      if (availW < m.bodyFont) break;
      ctx.fillStyle = ink;
      if (block.kind === 'hr') {
        const lineX = rightEdge - Math.round(m.bodyFont * 0.6);
        ctx.strokeStyle = '#9b948c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lineX, box.y + 12);
        ctx.lineTo(lineX, box.y + box.h - 12);
        ctx.stroke();
        rightEdge -= Math.round(m.bodyFont * 1.2);
      } else if (block.kind === 'image') {
        const bandW = Math.min(availW, Math.max(m.bodyFont * 6, box.w * ((block.widthPct ?? 60) / 100) * 0.6));
        await drawArticleImageBlock(
          ctx,
          { ...block, widthPct: 100, align: 'center' },
          { x: rightEdge - bandW, y: box.y + 12, w: bandW, maxY: box.y + box.h - 12 },
          m.bodyFont,
          m.font,
          muted,
        );
        rightEdge -= bandW + Math.round(m.bodyFont * 0.8);
      } else if (block.kind === 'table') {
        const bandW = Math.min(availW, Math.max(m.bodyFont * 8, box.w * 0.48));
        drawArticleTable(
          ctx,
          block.rows,
          { x: rightEdge - bandW, y: box.y + 12, w: bandW, maxY: box.y + box.h - 12 },
          m.bodyFont,
          m.font,
          ink,
        );
        rightEdge -= bandW + Math.round(m.bodyFont * 0.8);
      } else if (block.kind !== 'p') {
        const hFont =
          idx === 0 && suppressTitle ? m.titleFont : m.headingSizePx[block.kind];
        const hColGap = Math.round(hFont * 0.65);
        ctx.font = `700 ${hFont}px ${m.headingFont}`;
        const cols = drawVerticalTextBlock(
          ctx,
          block.text,
          { x: box.x, y: box.y + 8, w: availW, h: box.h - 16 },
          hFont,
          hColGap,
          1.2,
          true,
        );
        rightEdge -= cols * (hFont + hColGap) + Math.round(hFont * 0.35);
        if (idx === 0 && suppressTitle && pageAuthor && rightEdge - box.x >= m.authorFont) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${m.authorFont}px ${m.font}`;
          drawVerticalColumn(
            ctx,
            pageAuthor,
            rightEdge - m.authorFont * 0.55,
            box.y + m.authorFont * 2.4,
            m.authorFont * 1.2,
            box.y + box.h - 10,
          );
          rightEdge -= m.authorFont * 1.65;
        }
      } else {
        ctx.font = `400 ${m.bodyFont}px ${m.font}`;
        const cols = drawVerticalTextBlock(
          ctx,
          block.noIndent ? block.text : `\u3000\u3000${block.text}`,
          { x: box.x, y: box.y + 8, w: availW, h: box.h - 16 },
          m.bodyFont,
          bodyColGap,
          1.18,
          true,
        );
        rightEdge -= cols * (m.bodyFont + bodyColGap);
      }
    }
    return;
  }

  // Horizontal modern article layout
  let y = box.y + Math.round(pxPerMm * 2);
  if (showPageTitle) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${m.titleFont}px ${m.headingFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(pageTitle, box.x + box.w / 2, y + m.titleFont);
    y += Math.round(m.titleFont * (pageAuthor ? 1.55 : 2.15));
    if (pageAuthor) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${m.authorFont}px ${m.font}`;
      ctx.textAlign = 'center';
      ctx.fillText(pageAuthor, box.x + box.w / 2, y + m.authorFont);
      y += Math.round(m.authorFont * 2.2);
    }
  }
  const maxY = box.y + box.h;

  for (let idx = 0; idx < blocks.length; idx += 1) {
    const block = blocks[idx];
    if (y > maxY) break;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';

    if (block.kind === 'hr') {
      const midY = y + Math.round(m.bodyLineH * 0.45);
      ctx.strokeStyle = '#b8b0a4';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(box.x, midY);
      ctx.lineTo(box.x + box.w, midY);
      ctx.stroke();
      y += Math.round(m.bodyLineH * 0.9);
      continue;
    }

    if (block.kind === 'table') {
      y += m.bodyParaGap;
      y = drawArticleTable(
        ctx,
        block.rows,
        { x: box.x, y, w: box.w, maxY },
        m.bodyFont,
        m.font,
        ink,
      );
      y += m.bodyParaGap;
      continue;
    }

    if (block.kind === 'image') {
      y += m.bodyParaGap;
      y = await drawArticleImageBlock(
        ctx,
        block,
        { x: box.x, y, w: box.w, maxY },
        m.bodyFont,
        m.font,
        muted,
      );
      y += m.bodyParaGap;
      continue;
    }

    if (block.kind !== 'p') {
      const isLeadingCenteredHeading = idx === 0 && suppressTitle;
      const hFont = isLeadingCenteredHeading ? m.titleFont : m.headingSizePx[block.kind];
      if (idx > 0) y += Math.round(hFont * 0.5);
      ctx.font = `700 ${hFont}px ${m.headingFont}`;
      const hAlign = isLeadingCenteredHeading ? 'center' : (block.align ?? 'left');
      ctx.textAlign = hAlign;
      const hAnchorX =
        hAlign === 'center'
          ? box.x + box.w / 2
          : hAlign === 'right'
            ? box.x + box.w
            : box.x;
      const hLineH = Math.round(hFont * 1.4);
      const lines = wrapHorizontalLines(ctx, block.text, box.w);
      y += hFont;
      for (const line of lines) {
        if (y > maxY) break;
        ctx.fillText(line, hAnchorX, y);
        y += hLineH;
      }
      y -= hFont;
      y += isLeadingCenteredHeading
        ? Math.round(hFont * (pageAuthor ? 0.35 : 0.75))
        : Math.round(hFont * 0.35);

      if (isLeadingCenteredHeading && pageAuthor && y <= maxY) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${m.authorFont}px ${m.font}`;
        ctx.textAlign = 'center';
        ctx.fillText(pageAuthor, box.x + box.w / 2, y + m.authorFont);
        y += Math.round(m.authorFont * 2.2);
      }
    } else {
      const pAlign = block.align ?? 'left';
      ctx.font = `400 ${m.bodyFont}px ${m.font}`;
      y =
        drawHorizontalParagraphs(
          ctx,
          [block.text],
          { x: box.x, y, w: box.w, h: Math.max(0, maxY - y) },
          m.bodyFont,
          m.bodyLineH,
          block.noIndent || pAlign !== 'left' ? 0 : m.bodyFont * 2,
          m.bodyParaGap,
          pAlign,
        ) - m.bodyFont;
    }
  }
}

function drawLineageIndexPage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  page: CompiledPage,
  layout: BookLayoutConfig,
  pxPerMm: number,
) {
  const opts = resolveBookLayoutOptions(layout);
  const font = getCanvasFontFamily(layout.fontFamily);
  const rows = page.indexRows ?? [];
  const cols = opts.indexTableColumns;
  const colW = box.w / cols;

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.index.title, pxPerMm);
  ctx.fillStyle = '#1c1815';
  ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText(page.title || '族人检索表', box.x + box.w / 2, box.y + titleFont + 4);

  const startY = box.y + titleFont + Math.round(titleFont * 0.9);
  const availH = box.h - (startY - box.y);

  if (layout.lineageStyle === 'modern_double') {
    const colGap = Math.max(8, Math.round(box.w * 0.018));
    const colWidth = (box.w - colGap * (cols - 1)) / cols;
    // Vertical column dividers
    ctx.strokeStyle = '#9b948c';
    ctx.lineWidth = 1;
    for (let c = 1; c < cols; c++) {
      const divX = box.x + c * colWidth + (c - 0.5) * colGap;
      ctx.beginPath();
      ctx.moveTo(divX, startY);
      ctx.lineTo(divX, box.y + box.h - 6);
      ctx.stroke();
    }

    const groups = groupIndexRowsByStrokeAndPinyin(rows);
    type FlatIdxItem =
      | { kind: 'stroke'; label: string }
      | { kind: 'initial'; label: string }
      | { kind: 'row'; name: string; pageRef: number };
    const flat: FlatIdxItem[] = [];
    for (const g of groups) {
      flat.push({ kind: 'stroke', label: g.strokeLabel });
      for (const ig of g.initialGroups) {
        flat.push({ kind: 'initial', label: `【 ${ig.initial} 】` });
        for (const r of ig.rows) {
          flat.push({ kind: 'row', name: r.name, pageRef: r.pageRef });
        }
      }
    }

    const cellFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm), Math.round(colWidth * 0.12)),
    );
    const pillH = Math.round(cellFont * 1.65);
    const initH = Math.round(cellFont * 1.5);
    const rowH = Math.round(cellFont * 1.62);
    const maxY = box.y + box.h - 8;

    let colIdx = 0;
    let cursorY = startY;
    for (let i = 0; i < flat.length; i++) {
      const item = flat[i];
      const itemH =
        item.kind === 'stroke'
          ? pillH + 6
          : item.kind === 'initial'
            ? initH + 2
            : rowH;
      const lookaheadH =
        item.kind === 'stroke'
          ? pillH + initH + rowH + 8
          : item.kind === 'initial'
            ? initH + rowH + 4
            : rowH;
      if (cursorY + lookaheadH > maxY && cursorY > startY) {
        colIdx += 1;
        cursorY = startY;
      }
      if (colIdx >= cols) break;

      const cx = box.x + colIdx * (colWidth + colGap);
      if (item.kind === 'stroke') {
        const radius = Math.max(3, Math.round(pillH * 0.2));
        ctx.fillStyle = '#1c1815';
        ctx.beginPath();
        ctx.roundRect(cx + 2, cursorY, colWidth - 4, pillH, radius);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(cellFont * 0.96)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + pillH * 0.72);
      } else if (item.kind === 'initial') {
        ctx.fillStyle = '#1c1815';
        ctx.font = `700 ${Math.round(cellFont * 0.92)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + initH * 0.74);
      } else {
        ctx.fillStyle = '#1c1815';
        ctx.font = `400 ${cellFont}px ${font}`;
        ctx.textAlign = 'left';
        ctx.fillText(item.name, cx + 4, cursorY + rowH * 0.72);
        ctx.textAlign = 'right';
        ctx.fillText(
          formatCompactPageNo(item.pageRef, layout.pageNumberStyle),
          cx + colWidth - 4,
          cursorY + rowH * 0.72,
        );
      }
      cursorY += itemH;
    }
    return;
  }
  const targetCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm);
  const minCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm);
  const cellFont = Math.max(
    minCellFont,
    Math.min(targetCellFont, Math.round(colW * 0.11)),
  );
  const rowH = Math.max(Math.round(cellFont * 1.68), Math.round(box.w * 0.038));
  const rowsPerCol = Math.max(1, Math.floor(availH / rowH));

  ctx.font = `400 ${cellFont}px ${font}`;
  rows.forEach((row, idx) => {
    const colIdx = Math.floor(idx / rowsPerCol);
    if (colIdx >= cols) return;
    const rowIdx = idx % rowsPerCol;
    const cx =
      opts.indexTableStyle === 'vertical'
        ? box.x + box.w - (colIdx + 1) * colW
        : box.x + colIdx * colW;
    const cy = startY + rowIdx * rowH;

    ctx.strokeStyle = '#d6cfc7';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 2, cy, colW - 4, rowH);

    ctx.fillStyle = '#1c1815';
    ctx.textAlign = 'left';
    const label = `${row.name}（${toChineseGenerationLabel(row.generation)}）`;
    ctx.fillText(label, cx + 8, cy + rowH * 0.66);

    ctx.fillStyle = '#6b635b';
    ctx.textAlign = 'right';
    ctx.fillText(
      `P.${formatPageNumberLabel(row.pageRef, layout.pageNumberStyle)}`,
      cx + colW - 8,
      cy + rowH * 0.66,
    );
  });
}

function drawLineageTreePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  page: CompiledPage,
  layout: BookLayoutConfig,
  pxPerMm: number,
) {
  const font = getCanvasFontFamily(layout.fontFamily);
  const persons = page.treePersons ?? [];
  const ink = '#1c1815';

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
  const treeTitleText = (page.title ?? '吊线图').trim();
  if (treeTitleText) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(treeTitleText, box.x + box.w / 2, box.y + titleFont + 4);
  }

  if (persons.length === 0) return;

  const opts = resolveBookLayoutOptions(layout);
  const startY = box.y + titleFont + Math.round(titleFont * 0.95);

  if (layout.lineageStyle === 'modern_double' || opts.lineageTreeStyle === 'horizontal') {
    const hLayout = computeHorizontalDiaoxianLayout(
      persons,
      opts.lineageTreeGenerations || 9,
    );
    const { minGen, colCount, totalRows, nodes, edges, topContinuationNodes } = hLayout;
    const red = '#c81e1e';
    const colGap = Math.max(Math.round(pxPerMm * 2.0), Math.round(box.w * 0.014));
    const colW = (box.w - colGap * (colCount - 1)) / colCount;
    const hasTitle = Boolean((page.title || '').trim());
    const plaqueTopY = hasTitle ? startY : box.y + Math.round(pxPerMm * 1.5);

    // Top row of horizontal chamfered plaques (e.g. 1世–9世 or 9世–17世)
    const plaqueH = Math.max(22, Math.round(pxPerMm * 6.8));
    const plaqueFont = Math.max(
      ptToPx(9, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm), Math.round(colW * 0.28)),
    );
    for (let c = 0; c < colCount; c++) {
      const gx = box.x + c * (colW + colGap);
      drawChamferedPlaque(
        ctx,
        gx,
        plaqueTopY,
        colW,
        plaqueH,
        `${minGen + c}世`,
        plaqueFont,
      );
    }

    const treeTop = plaqueTopY + plaqueH + Math.round(pxPerMm * 5);
    const treeAvailH = Math.max(60, box.y + box.h - treeTop - 12);
    const maxRowStep = Math.round(pxPerMm * 14.5);
    const minRowStep = Math.round(pxPerMm * 8.6);
    const rowStep = Math.max(
      minRowStep,
      Math.min(maxRowStep, Math.floor(treeAvailH / totalRows)),
    );

    const baseNameFont = Math.max(
      ptToPx(10.5, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm), Math.round(colW * 0.34)),
    );
    const minNameFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeNameMin, pxPerMm);
    const refFont = ptToPx(6.8, pxPerMm);
    const dotR = Math.max(2.6, Math.round(baseNameFont * 0.17));
    const dotTextGap = Math.max(6, Math.round(pxPerMm * 1.8));
    // Reserve symmetric margins so centered names + left red dots never collide with column gutters
    const maxNameBoxW = Math.max(
      Math.round(baseNameFont * 1.4),
      colW - (dotR * 2 + dotTextGap + 8),
    );

    const nodeAnchor = new Map<
      string,
      {
        colIdx: number;
        colCenterX: number;
        dotX: number;
        rightX: number;
        y: number;
        fittedFont: number;
        label: string;
        isFemale: boolean;
      }
    >();

    for (const node of nodes) {
      const { person: p, colIdx, rowIdx } = node;
      const gx = box.x + colIdx * (colW + colGap);
      const colCenterX = Math.round(gx + colW / 2);
      const ny = Math.round(treeTop + rowIdx * rowStep + rowStep * 0.34);
      if (ny > box.y + box.h - 14) continue;

      const label = p.name.slice(0, 3);
      let fittedFont = baseNameFont;
      ctx.font = `700 ${fittedFont}px ${font}`;
      let nameW = ctx.measureText(label).width;
      while (nameW > maxNameBoxW && fittedFont > minNameFont) {
        fittedFont -= 1;
        ctx.font = `700 ${fittedFont}px ${font}`;
        nameW = ctx.measureText(label).width;
      }

      // Center name + 图XX under the generation plaque; place red dot immediately left of name
      const dotX = Math.max(
        Math.round(gx + dotR + 2),
        Math.round(colCenterX - nameW / 2 - dotTextGap - dotR),
      );
      const rightX = Math.min(
        Math.round(gx + colW - 2),
        Math.round(colCenterX + nameW / 2 + 4),
      );
      nodeAnchor.set(p.id, {
        colIdx,
        colCenterX,
        dotX,
        rightX,
        y: ny,
        fittedFont,
        label,
        isFemale: p.sex === 'female',
      });
    }

    // Draw crisp RED orthogonal connectors terminating directly at each child's red dot center (no arrowheads)
    ctx.strokeStyle = red;
    ctx.lineWidth = 1.25;

    const contTopY = plaqueTopY + plaqueH + Math.round(pxPerMm * 1.2);
    const segments = computeHorizontalDiaoxianConnectors({
      edges,
      topContinuationNodes,
      getAnchor: (id) => nodeAnchor.get(id),
      getSpineXForColumn: (colIdx, fallbackX) => {
        if (colIdx >= 0) {
          const colLeft = box.x + colIdx * (colW + colGap);
          return Math.max(box.x + 2, Math.round(colLeft - colGap / 2));
        }
        const approxX = fallbackX ?? box.x + 2;
        const approxCol = Math.max(0, Math.round((approxX - box.x) / (colW + colGap)));
        const colLeft = box.x + approxCol * (colW + colGap);
        return Math.max(box.x + 2, Math.round(colLeft - colGap / 2));
      },
      contTopY,
    });
    ctx.beginPath();
    for (const seg of segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Short incoming red stub on left of horizontal continuation anchors (page 2+ gen-9 anchors)
    for (const node of nodes) {
      if (!node.person.continuationFromPageRef) continue;
      const pos = nodeAnchor.get(node.person.id);
      if (!pos) continue;
      const stubStart = Math.max(box.x + 1, pos.dotX - Math.round(pxPerMm * 3.0));
      if (pos.dotX - stubStart >= 3) {
        ctx.beginPath();
        ctx.moveTo(stubStart, pos.y);
        ctx.lineTo(pos.dotX, pos.y);
        ctx.stroke();
      }
    }

    // Draw nodes: hollow red circle ○ for female members, solid red dot ● for male/unknown + centered Songti name + refs (ADR-0119)
    for (const node of nodes) {
      const p = node.person;
      const pos = nodeAnchor.get(p.id);
      if (!pos) continue;

      if (pos.isFemale) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = red;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pos.dotX, pos.y, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = red;
        ctx.beginPath();
        ctx.arc(pos.dotX, pos.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = ink;
      ctx.font = `700 ${pos.fittedFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pos.label, pos.colCenterX, pos.y);

      let subY = pos.y + Math.round(pos.fittedFont * 0.62);
      if (opts.showTreeSpouse) {
        const spouseCaption = formatDiaoxianSpouseCaption(p.spousesText, 6);
        if (spouseCaption) {
          const spouseFont = Math.max(
            ptToPx(6.8, pxPerMm),
            Math.round(pos.fittedFont * 0.62),
          );
          ctx.fillStyle = '#5c544d';
          ctx.font = `400 ${spouseFont}px ${font}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(spouseCaption, pos.colCenterX, subY);
          subY += Math.round(spouseFont * 1.25);
        }
      }
      if (p.continuationPageRef) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `↘${formatCompactPageNo(p.continuationPageRef, layout.pageNumberStyle)}`,
          pos.colCenterX,
          subY,
        );
        subY += Math.round(refFont * 1.2);
      }
      if (p.continuationFromPageRef) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `↖${formatCompactPageNo(p.continuationFromPageRef, layout.pageNumberStyle)}`,
          pos.colCenterX,
          subY,
        );
      }
    }
    ctx.textBaseline = 'alphabetic';
    return;
  }
  const treeH = box.h - (startY - box.y);
  const gens = Array.from(new Set(persons.map((p) => p.generation))).sort((a, b) => a - b);
  const tierCount = Math.max(1, gens.length);
  const tierH = treeH / tierCount;
  const nodePositions = new Map<string, { x: number; y: number; w: number; h: number }>();

  gens.forEach((gen, gIdx) => {
    const tierPersons = persons.filter((p) => p.generation === gen);
    const tierY = startY + gIdx * tierH;

    // Tier divider dashed line
    if (gIdx > 0) {
      ctx.save();
      ctx.strokeStyle = '#d6cfc7';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(box.x, tierY);
      ctx.lineTo(box.x + box.w, tierY);
      ctx.stroke();
      ctx.restore();
    }

    // Generation label on right (11pt physical Heiti)
    const badgeFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm);
    ctx.fillStyle = '#6b635b';
    ctx.font = `600 ${badgeFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(toChineseGenerationLabel(gen), box.x + box.w - 4, tierY + badgeFont + 8);

    const usableW = box.w - Math.max(64, Math.round(badgeFont * 3.4));
    const maxNodeW = Math.round(pxPerMm * 15);
    const minNodeW = Math.round(pxPerMm * 8.5);
    const maxNodeH = Math.round(pxPerMm * 19);
    const minNodeH = Math.round(pxPerMm * 11);
    const nodeW = Math.min(
      maxNodeW,
      Math.max(minNodeW, Math.floor(usableW / Math.max(1, tierPersons.length) - pxPerMm * 1.6)),
    );
    const nodeH = Math.min(maxNodeH, Math.max(minNodeH, Math.floor(tierH * 0.64)));
    const step = usableW / Math.max(1, tierPersons.length);

    tierPersons.forEach((p, pIdx) => {
      const cx = box.x + step * (pIdx + 0.5);
      const ny = tierY + (tierH - nodeH) / 2;
      nodePositions.set(p.id, { x: cx, y: ny, w: nodeW, h: nodeH });
    });
  });

  // Draw orthogonal connectors
  ctx.strokeStyle = '#c81e1e';
  ctx.lineWidth = 1.6;
  for (const p of persons) {
    if (!p.fatherId) continue;
    const parentPos = nodePositions.get(p.fatherId);
    const childPos = nodePositions.get(p.id);
    if (!parentPos || !childPos) continue;
    const midY = (parentPos.y + parentPos.h + childPos.y) / 2;
    ctx.beginPath();
    ctx.moveTo(parentPos.x, parentPos.y + parentPos.h);
    ctx.lineTo(parentPos.x, midY);
    ctx.lineTo(childPos.x, midY);
    ctx.lineTo(childPos.x, childPos.y);
    ctx.stroke();
  }

  // Draw node boxes
  for (const p of persons) {
    const pos = nodePositions.get(p.id);
    if (!pos) continue;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pos.x - pos.w / 2, pos.y, pos.w, pos.h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pos.x - pos.w / 2, pos.y, pos.w, pos.h);

    const nameFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeNameMin, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm), Math.round(pos.w * 0.42)),
    );
    const spouseCaption = opts.showTreeSpouse
      ? formatDiaoxianSpouseCaption(p.spousesText, 5)
      : undefined;
    ctx.fillStyle = ink;
    ctx.font = `700 ${nameFont}px ${font}`;
    ctx.textAlign = 'center';
    drawVerticalColumn(
      ctx,
      p.name.slice(0, 3),
      spouseCaption ? pos.x + Math.round(nameFont * 0.42) : pos.x,
      pos.y + nameFont + 6,
      nameFont * 1.15,
      pos.y + pos.h - 4,
    );
    if (spouseCaption) {
      const spouseFont = Math.max(
        ptToPx(6.5, pxPerMm),
        Math.round(nameFont * 0.62),
      );
      ctx.fillStyle = '#5c544d';
      ctx.font = `400 ${spouseFont}px ${font}`;
      drawVerticalColumn(
        ctx,
        spouseCaption,
        pos.x - Math.round(nameFont * 0.48),
        pos.y + spouseFont + 6,
        spouseFont * 1.12,
        pos.y + pos.h - 4,
      );
    }
  }
}

function drawLineageTablePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  page: CompiledPage,
  layout: BookLayoutConfig,
  pxPerMm: number,
) {
  const opts = resolveBookLayoutOptions(layout);
  const font = getCanvasFontFamily(layout.fontFamily);
  const entries = page.lineageEntries ?? [];
  const style = page.lineageStyle ?? layout.lineageStyle;
  const ink = '#1c1815';
  const muted = '#5c544d';

  // Modern book full-width biography (行传·不分栏 + 居中黑框世次牌 + PN 互见页码)
  if (style === 'modern_double' || opts.headerStyle === 'style_3') {
    const grouped = new Map<number, typeof entries>();
    for (const entry of entries) {
      const list = grouped.get(entry.generation) ?? [];
      list.push(entry);
      grouped.set(entry.generation, list);
    }
    const gens = Array.from(grouped.keys()).sort((a, b) => a - b);
    let y = box.y + 4;
    const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
    const headFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernGenHeader, pxPerMm);
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernName, pxPerMm);
    const bodyFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernBody, pxPerMm);
    const refFont = Math.max(ptToPx(7.5, pxPerMm), Math.round(bodyFont * 0.72));
    const indentX = box.x + Math.round(bodyFont * 2);

    if (page.title) {
      const genRangeLabel =
        gens.length > 1
          ? `  第${toChineseGenerationLabel(gens[0])}—第${toChineseGenerationLabel(gens[gens.length - 1])}`
          : '';
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${page.title}${genRangeLabel}`, box.x + box.w / 2, y + titleFont);
      y += titleFont + Math.round(titleFont * 0.75);
    }

    const cnCount = (n: number) => {
      const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
      return n <= 10 ? digits[n] : String(n);
    };

    for (const gen of gens) {
      if (y > box.y + box.h - 48) break;
      const plaqueW = Math.min(Math.round(box.w * 0.28), Math.round(headFont * 9));
      const plaqueH = Math.round(headFont * 1.95);
      drawChamferedPlaque(
        ctx,
        box.x + (box.w - plaqueW) / 2,
        y,
        plaqueW,
        plaqueH,
        `第${toChineseGenerationLabel(gen)}`,
        headFont,
      );
      y += plaqueH + Math.round(bodyFont * 1.45);

      for (const entry of grouped.get(gen) ?? []) {
        if (y > box.y + box.h - 24) break;
        // Bold left-aligned name
        ctx.fillStyle = ink;
        ctx.font = `700 ${nameFont}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.fillText(entry.name, box.x + 6, y);
        y += Math.round(nameFont * 1.38);

        const hasRenderedBio = Boolean(opts.showBiography && entry.summaryText);
        if (hasRenderedBio) {
          const bioSpans = mergeBiographyRunsWithBoldNames(
            entry.summaryRuns,
            entry.summaryText,
            entry.highlightNames,
          );
          y = drawWrappedRichHorizontalLines(
            ctx,
            bioSpans,
            indentX,
            y,
            box.w - (indentX - box.x) - 8,
            Math.round(bodyFont * 1.5),
            box.y + box.h - 14,
            `400 ${bodyFont}px ${font}`,
            `700 ${bodyFont}px ${font}`,
            '#2c2724',
            ink,
          );
        } else {
          // Fallback structure when biography is hidden or empty (ADR-0119)
          if (entry.fatherName && y <= box.y + box.h - 14) {
            const rankText = entry.rank ? entry.rank : '之子';
            ctx.textAlign = 'left';
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${font}`;
            ctx.fillText(entry.fatherName, indentX, y);
            let fx = indentX + ctx.measureText(entry.fatherName).width;
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${font}`;
            ctx.fillText(rankText, fx, y);
            fx += ctx.measureText(rankText).width;
            if (entry.fatherPageRef) {
              ctx.fillStyle = muted;
              ctx.font = `400 ${refFont}px ${font}`;
              ctx.fillText(
                ` P${formatCompactPageNo(entry.fatherPageRef, layout.pageNumberStyle)}`,
                fx + 2,
                y,
              );
            }
            y += Math.round(bodyFont * 1.48);
          }

          const spouseFallback = formatSpouseFallbackLine(entry);
          if (spouseFallback && y <= box.y + box.h - 14) {
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${font}`;
            const prefixText = `${spouseFallback.prefix} `;
            ctx.fillText(prefixText, indentX, y);
            const prefixW = ctx.measureText(prefixText).width;
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
            ctx.fillText(spouseFallback.names, indentX + prefixW, y);
            y += Math.round(bodyFont * 1.48);
          }

          const { sons, daughters } = partitionChildrenRefsBySex(entry.childrenRefs);
          const childGroups: Array<{ label: string; items: typeof sons }> = [];
          if (sons.length > 0) childGroups.push({ label: `子${cnCount(sons.length)} `, items: sons });
          if (daughters.length > 0) childGroups.push({ label: `女${cnCount(daughters.length)} `, items: daughters });

          if (childGroups.length > 0 && y <= box.y + box.h - 14) {
            let cx = indentX;
            const maxRight = box.x + box.w - 8;
            ctx.textAlign = 'left';
            for (let gIdx = 0; gIdx < childGroups.length; gIdx++) {
              const grp = childGroups[gIdx];
              if (gIdx > 0 && cx > indentX) {
                cx += Math.round(bodyFont * 0.6);
              }
              ctx.fillStyle = '#2c2724';
              ctx.font = `400 ${bodyFont}px ${font}`;
              const labelW = ctx.measureText(grp.label).width;
              if (cx + labelW > maxRight && cx > indentX) {
                y += Math.round(bodyFont * 1.48);
                if (y > box.y + box.h - 14) break;
                cx = indentX;
              }
              ctx.fillText(grp.label, cx, y);
              cx += labelW;

              for (const child of grp.items) {
                ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
                const nw = ctx.measureText(child.name).width;
                const refLabel = child.pageRef
                  ? ` P${formatCompactPageNo(child.pageRef, layout.pageNumberStyle)}`
                  : '';
                ctx.font = `400 ${refFont}px ${font}`;
                const rw = refLabel ? ctx.measureText(refLabel).width : 0;
                const segW = nw + rw + Math.round(bodyFont * 0.65);
                if (cx + segW > maxRight && cx > indentX) {
                  y += Math.round(bodyFont * 1.48);
                  if (y > box.y + box.h - 14) break;
                  cx = indentX;
                }
                ctx.fillStyle = ink;
                ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
                ctx.fillText(child.name, cx, y);
                cx += nw;
                if (refLabel) {
                  ctx.fillStyle = muted;
                  ctx.font = `400 ${refFont}px ${font}`;
                  ctx.fillText(refLabel, cx + 1, y);
                  cx += rw + 1;
                }
                cx += Math.round(bodyFont * 0.65);
              }
            }
            y += Math.round(bodyFont * 1.5);
          }
        }

        y += Math.round(bodyFont * 0.65);
      }
    }
    return;
  }

  // Classical Ou-style / Su-style 5-tier horizontal rows with vertical text (matching 00003.png..00009.png)
  const tierCount = Math.min(10, Math.max(5, opts.lineageTreeGenerations || 5));
  const minGen =
    entries.length > 0 ? Math.min(...entries.map((e) => e.generation)) : 1;
  const tierH = box.h / tierCount;
  const badgeW = Math.round(box.w * 0.082);

  for (let i = 0; i < tierCount; i++) {
    const gen = minGen + i;
    const tierY = box.y + i * tierH;

    // Horizontal divider between generations
    if (i > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(box.x, tierY);
      ctx.lineTo(box.x + box.w, tierY);
      ctx.stroke();
    }

    // Right-hand decorative generation badge (e.g., 十三世)
    const badgeX = box.x + box.w - badgeW + 6;
    const badgeH = Math.min(tierH - 20, Math.round(badgeW * 2.15));
    const badgeY = tierY + (tierH - badgeH) / 2;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(badgeX, badgeY, badgeW - 12, badgeH);
    ctx.lineWidth = 0.9;
    ctx.strokeRect(badgeX + 4, badgeY + 4, badgeW - 20, badgeH - 8);

    const badgeText = toChineseGenerationLabel(gen);
    const badgeFont = Math.min(
      Math.round((badgeW - 24) * 0.62),
      Math.floor((badgeH - 18) / Math.max(2, Array.from(badgeText).length) / 1.15),
    );
    ctx.fillStyle = ink;
    ctx.font = `700 ${badgeFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    const bChars = Array.from(badgeText);
    const bTotalH = bChars.length * badgeFont * 1.18;
    drawVerticalColumn(
      ctx,
      badgeText,
      badgeX + (badgeW - 12) / 2,
      badgeY + (badgeH - bTotalH) / 2 + badgeFont,
      badgeFont * 1.18,
      badgeY + badgeH - 6,
    );

    // Entries in this generation: vertical right-to-left columns
    const tierEntries = entries.filter((e) => e.generation === gen);
    if (tierEntries.length === 0) continue;

    const textAreaW = box.w - badgeW - 18;
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalName, pxPerMm);
    const bioFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBioMin, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBio, pxPerMm), Math.round(tierH * 0.12)),
    );
    const colGap = Math.round(bioFont * 0.42);
    let cursorRightX = box.x + textAreaW;

    for (const entry of tierEntries) {
      if (cursorRightX < box.x + bioFont * 2) break;
      // Member name column (bold)
      ctx.fillStyle = ink;
      ctx.font = `700 ${nameFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        entry.name,
        cursorRightX - nameFont * 0.6,
        tierY + 14 + nameFont,
        nameFont * 1.2,
        tierY + tierH - 12,
      );
      cursorRightX -= nameFont + colGap + 6;

      const spouseFallback = formatSpouseFallbackLine(entry);
      const bioSpans: BiographyTextSpan[] = [];
      if (opts.showBiography && entry.summaryText) {
        bioSpans.push(
          ...mergeBiographyRunsWithBoldNames(
            entry.summaryRuns,
            entry.summaryText,
            entry.highlightNames,
          ),
        );
      } else if (spouseFallback) {
        bioSpans.push(
          { text: `${spouseFallback.prefix} `, bold: false },
          { text: spouseFallback.names, bold: true },
        );
      }
      if (bioSpans.length > 0) {
        const colsUsed = drawVerticalRichTextBlock(
          ctx,
          bioSpans,
          {
            x: box.x + 8,
            y: tierY + 12,
            w: Math.max(20, cursorRightX - box.x - 8),
            h: tierH - 22,
          },
          bioFont,
          colGap,
          1.2,
          true,
          Math.max(2, Math.floor(textAreaW / (bioFont + colGap) / Math.max(1, tierEntries.length))),
          `400 ${bioFont}px ${font}`,
          `700 ${bioFont}px ${font}`,
          muted,
          ink,
        );
        cursorRightX -= colsUsed * (bioFont + colGap) + bioFont * 0.8;
      }
    }
  }
}

async function renderCompiledPageToCanvas(
  canvas: HTMLCanvasElement,
  page: CompiledPage,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall: string,
  mode: 'proof' | 'print',
  banxinSide?: BanxinSide,
  allPages: CompiledPage[] = [],
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D 渲染，无法生成 PDF');
  }
  const w = canvas.width;
  const h = canvas.height;
  const paperBg = '#ffffff';

  if (page.type === 'cover') {
    drawCoverPage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'title_page') {
    await drawTitlePage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'copyright') {
    await drawCopyrightPage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'back_cover') {
    drawBackCoverPage(ctx, w, h, page, book);
    return;
  }

  const pxPerMm = mode === 'print' ? 7 : 5.5;
  const box = drawPageChrome(ctx, w, h, page, book, layout, resolvedHall, paperBg, pxPerMm, banxinSide);
  switch (page.type) {
    case 'toc':
      drawTocPage(ctx, box, page, layout, pxPerMm, allPages);
      break;
    case 'article':
      await drawArticlePage(ctx, box, page, layout, pxPerMm);
      break;
    case 'lineage_index':
      drawLineageIndexPage(ctx, box, page, layout, pxPerMm);
      break;
    case 'lineage_tree':
      drawLineageTreePage(ctx, box, page, layout, pxPerMm);
      break;
    case 'lineage_table':
      drawLineageTablePage(ctx, box, page, layout, pxPerMm);
      break;
    default:
      await drawArticlePage(ctx, box, page, layout, pxPerMm);
      break;
  }
}

/**
 * 根据前两步（目录编排 + 版式设置）编译出的谱书版本，生成标准多页 PDF 文档（ADR-0110）。
 */
export async function generateBookPdfBlob(
  book: BookRecord,
  edition: BookEdition,
  options: BookPdfGenerationOptions = {},
): Promise<BookPdfGenerationResult> {
  const mode = options.mode ?? 'proof';
  const layout = edition.layoutSnapshot ?? book.layoutConfig;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    edition.paperSize ?? layout.paperSize,
  );
  const widthPt = mmToPt(widthMm);
  const heightPt = mmToPt(heightMm);
  const pxPerMm = mode === 'print' ? 7 : 5.5;
  const pixelWidth = Math.round(widthMm * pxPerMm);
  const pixelHeight = Math.round(heightMm * pxPerMm);

  const rawPages = edition.pages ?? [];
  const pdfPages: PdfJpegPageInput[] = [];

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const resolvedHall = options.resolvedHall ?? book.hallName ?? '';
  const openDirection = resolveBookLayoutOptions(layout).openDirection;
  const jpegQuality = mode === 'print' ? 0.94 : 0.88;

  await warmFrontMatterFonts(book, rawPages);

  const measureCtx = canvas.getContext('2d');
  const pages = measureCtx
    ? paginateArticlePagesForPdf(measureCtx, rawPages, layout, pixelWidth, pixelHeight, pxPerMm)
    : rawPages;
  const total = pages.length;

  for (let i = 0; i < total; i++) {
    if (options.signal?.aborted) {
      throw new DOMException('PDF 生成已取消', 'AbortError');
    }
    await renderCompiledPageToCanvas(
      canvas,
      pages[i],
      book,
      layout,
      resolvedHall,
      mode,
      resolvePageBanxinSide(i, total, openDirection),
      pages,
    );
    const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
    pdfPages.push({
      jpegBytes: dataUrlToBytes(dataUrl),
      pixelWidth,
      pixelHeight,
      widthPt,
      heightPt,
    });
    options.onProgress?.(i + 1, total);

    // Yield occasionally so UI progress stays smooth on long books
    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const outlines: PdfOutlineItem[] = [];
  const pageIndexByNo = new Map<number, number>();
  pages.forEach((pg, idx) => {
    if (!isUnnumberedFrontBackPage(pg.type) || !pageIndexByNo.has(pg.pageNo)) {
      pageIndexByNo.set(pg.pageNo, idx);
    }
  });
  const coverIdx = pages.findIndex((pg) => pg.type === 'cover');
  if (coverIdx >= 0) {
    outlines.push({ title: '封面', pageIndex: coverIdx });
  }
  const firstTocIdx = pages.findIndex((pg) => pg.type === 'toc');
  if (firstTocIdx >= 0) {
    outlines.push({ title: '谱书总目', pageIndex: firstTocIdx });
  }
  const mergedTocEntries = pages
    .filter((pg) => pg.type === 'toc')
    .flatMap((pg) => pg.tocEntries ?? []);
  const outlineEntries =
    mergedTocEntries.length > 0
      ? mergedTocEntries
      : deriveFallbackTocEntries(pages);
  for (const entry of outlineEntries) {
    const idx = pageIndexByNo.get(entry.pageNo);
    if (idx !== undefined) {
      outlines.push({ title: entry.title, pageIndex: idx });
    }
  }

  const bytes = buildPdfDocument(pdfPages, {
    title: `${book.bookName}${book.volumeNo ? ` ${book.volumeNo}` : ''}`,
    creator: '云谱修谱排版引擎',
    outlines,
  });
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/pdf',
  });

  return {
    blob,
    bytes,
    pageCount: total,
    widthMm,
    heightMm,
  };
}
