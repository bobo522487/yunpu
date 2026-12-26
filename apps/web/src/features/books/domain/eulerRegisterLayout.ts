import type { BookRegisterDirection } from '@yunpu/shared';
import { toChineseNumeral } from '@yunpu/genealogy-core';
import { EULER_CHILDREN_SLOT_TOKEN } from '../../lineage/domain/biography/facts';
import {
  formatChildPageSuffix,
  unescapeBiographyAffix,
} from '../../lineage/domain/biographyTemplate';
import { formatGenerationRangeText } from '../bookFormat';
import type {
  BookLayoutConfig,
  CompiledLineageEntry,
  EulerGridAvatarSlot,
  EulerGridChildColumnMeta,
  EulerGridColumnSpan,
  EulerGridEntryFragment,
  EulerGridHorizontalLine,
  EulerGridTextColumn,
  EulerGridTierSlice,
  EulerRegisterPageData,
} from '../types';
import { computePageContentBox } from './banxinChromeModel';
import {
  mergeBiographyRunsWithBoldNames,
  partitionChildrenRefsBySex,
} from './bookBiographyHighlight';
import type { BookOpenDirection } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import { formatSpouseFallbackLine } from './bookSpouseFormat';
import {
  mapVerticalRegisterPunctuation,
  resolveRegisterTypography,
  tokenizeVerticalRegisterText,
} from './bookTextMeasurer';
import { resolvePaperDimensionsMm } from './bookTypesettingSpec';

export const EULER_BADGE_WIDTH_RATIO = 0.082;
export const EULER_CHAR_STEP_RATIO = 1.08;

export function computeEulerTitleReserveH(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'proseTypography'>,
  pxPerMm: number,
): number {
  return Math.round(resolveRegisterTypography(layout, pxPerMm).titleFontPx * 1.6);
}

export function computeEulerTierVertPadPx(pxPerMm: number): number {
  return Math.max(4, Math.round(pxPerMm * 1.35));
}

export interface EulerTypographyPx {
  bodyFontFamily: string;
  nameFontFamily: string;
  titleFontFamily: string;
  titleFontPx: number;
  nameFontPx: number;
  bioFontPx: number;
  refFontPx: number;
  lineHeight: number;
  stepY: number;
  nameStepY: number;
  refStepY: number;
  colStepPx: number;
  tierVertPadPx: number;
}

/**
 * 欧式五世横格竖排字号、字体与行距（Web DOM / 电子 PDF / 印刷 PDF 同源）。
 * 严格直读 `layout.proseTypography`，不做缩放、钳制或自动缩字。
 */
export function computeEulerTypographyPx(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'proseTypography'>,
  pxPerMm: number,
): EulerTypographyPx {
  const reg = resolveRegisterTypography(layout, pxPerMm);
  const stepY = reg.bodyFontPx * EULER_CHAR_STEP_RATIO;
  const nameStepY = reg.nameFontPx * EULER_CHAR_STEP_RATIO;
  const colStepPx = Math.max(
    reg.bodyFontPx + 2,
    Math.round(reg.bodyFontPx * reg.lineHeight),
  );
  const tierVertPadPx = computeEulerTierVertPadPx(pxPerMm);
  return {
    bodyFontFamily: reg.bodyFontFamily,
    nameFontFamily: reg.nameFontFamily,
    titleFontFamily: reg.titleFontFamily,
    titleFontPx: reg.titleFontPx,
    nameFontPx: reg.nameFontPx,
    bioFontPx: reg.bodyFontPx,
    refFontPx: reg.bodyFontPx,
    lineHeight: reg.lineHeight,
    stepY,
    nameStepY,
    refStepY: stepY,
    colStepPx,
    tierVertPadPx,
  };
}

/** 纯中文世次标牌文案（不含「第」字，复用 `@yunpu/genealogy-core` 的 `toChineseNumeral` 单一真相源）。 */
export function formatEulerGenerationLabel(gen: number): string {
  const safe = Number.isFinite(gen) && gen > 0 ? Math.floor(gen) : 1;
  return `${toChineseNumeral(safe)}世`;
}

/**
 * 与 `buildFlipSpreads` + `resolveSpreadVisualSlots` 完全一致的对开左右页判定：
 * - 有封面且含真实 `cover_inside` 时封面占索引 0，内页从 [1,2], [3,4]... 配对（奇数先读、偶数后读）；
 * - 有封面但无 `cover_inside` 时 `buildFlipSpreads` 插入虚拟 `[null,1]`，内页从 [2,3], [4,5]... 配对（偶数先读、奇数后读）；
 * - 无封面切片时从 [0,1], [2,3]... 配对（偶数先读、奇数后读）；
 * - 右开（线装）先读项在右页，左开（精装）先读项在左页。
 */
/**
 * 判定指定页索引在物理对开中是否为阅读起手页（古籍右开即右页，现代左开即左页）。
 */
export function isReadingStartPageInSpread(
  pageIndex: number,
  startsWithCover: boolean,
  hasRealInsideCover = true,
): boolean {
  return startsWithCover
    ? hasRealInsideCover
      ? pageIndex % 2 === 1
      : pageIndex % 2 === 0
    : pageIndex % 2 === 0;
}

export function resolveEulerPageSpreadSide(
  pageIndex: number,
  startsWithCover: boolean,
  openDirection: BookOpenDirection,
  hasRealInsideCover = true,
): 'left' | 'right' {
  const isFirstInSpread = isReadingStartPageInSpread(
    pageIndex,
    startsWithCover,
    hasRealInsideCover,
  );
  if (openDirection === 'right') {
    return isFirstInSpread ? 'right' : 'left';
  }
  return isFirstInSpread ? 'left' : 'right';
}

export interface EulerPageMetrics {
  direction: BookRegisterDirection;
  tierCount: number;
  titleReserveH: number;
  tierH: number;
  badgeWidthPx: number;
  nameFontPx: number;
  bioFontPx: number;
  colGapPx: number;
  colStepPx: number;
  colsWithPlaque: number;
  colsWithoutPlaque: number;
  charsPerColumn: number;
  nameCharsPerColumn: number;
  avatarColSpan: number;
  lineStepY: number;
  linesPerCell: number;
  charsPerLine: number;
}

export function computeEulerPageMetrics(
  layout: BookLayoutConfig,
  hasPageTitle: boolean,
  pxPerMm = 4,
  direction: BookRegisterDirection = 'vertical',
): EulerPageMetrics {
  const resolved = resolveBookLayoutOptions(layout);
  const { widthMm, heightMm } = resolvePaperDimensionsMm(layout.paperSize);
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(heightMm * pxPerMm);
  const box = computePageContentBox(
    w,
    h,
    layout,
    pxPerMm,
    direction === 'horizontal' ? 'left' : 'right',
  );

  const tierCount = Math.min(
    6,
    Math.max(5, resolved.lineageTreeGenerations || 5),
  );
  const titleReserveH = hasPageTitle
    ? computeEulerTitleReserveH(layout, pxPerMm)
    : 0;
  const tierH = Math.max(60, (box.h - titleReserveH) / tierCount);
  const badgeWidthPx = Math.round(box.w * EULER_BADGE_WIDTH_RATIO);
  const typo = computeEulerTypographyPx(layout, pxPerMm);
  const { nameFontPx, bioFontPx, colStepPx } = typo;
  const colGapPx = Math.max(2, colStepPx - bioFontPx);

  const textAreaWWithPlaque = Math.max(60, box.w - badgeWidthPx - 14);
  const textAreaWWithoutPlaque = Math.max(80, box.w - 14);
  const usableTierH = Math.max(20, tierH - typo.tierVertPadPx * 2);

  if (direction === 'horizontal') {
    const lineStepY = Math.max(
      bioFontPx + 2,
      Math.round(bioFontPx * typo.lineHeight),
    );
    const linesPerCell = Math.max(2, Math.floor(usableTierH / lineStepY));
    const targetCellW = Math.max(bioFontPx * 8, 128);
    const colsWithPlaque = Math.max(
      2,
      Math.floor(textAreaWWithPlaque / targetCellW),
    );
    const colsWithoutPlaque = Math.max(
      colsWithPlaque,
      Math.floor(textAreaWWithoutPlaque / targetCellW),
    );
    const actualCellW = textAreaWWithPlaque / colsWithPlaque;
    const charsPerLine = Math.max(
      4,
      Math.floor((actualCellW - 10) / (bioFontPx * 1.02)),
    );
    return {
      direction: 'horizontal',
      tierCount,
      titleReserveH,
      tierH,
      badgeWidthPx,
      nameFontPx,
      bioFontPx,
      colGapPx,
      colStepPx,
      colsWithPlaque,
      colsWithoutPlaque,
      charsPerColumn: charsPerLine,
      nameCharsPerColumn: charsPerLine,
      avatarColSpan: 1,
      lineStepY,
      linesPerCell,
      charsPerLine,
    };
  }

  const colsWithPlaque = Math.max(
    4,
    Math.floor(textAreaWWithPlaque / colStepPx),
  );
  const colsWithoutPlaque = Math.max(
    colsWithPlaque,
    Math.floor(textAreaWWithoutPlaque / colStepPx),
  );
  const charsPerColumn = Math.max(1, Math.floor(usableTierH / typo.stepY));
  const nameCharsPerColumn = Math.max(
    1,
    Math.floor(usableTierH / typo.nameStepY),
  );
  const avatarColSpan = Math.max(
    2,
    Math.min(3, Math.ceil((tierH * 0.62) / colStepPx)),
  );

  return {
    direction: 'vertical',
    tierCount,
    titleReserveH,
    tierH,
    badgeWidthPx,
    nameFontPx,
    bioFontPx,
    colGapPx,
    colStepPx,
    colsWithPlaque,
    colsWithoutPlaque,
    charsPerColumn,
    nameCharsPerColumn,
    avatarColSpan,
    lineStepY: Math.round(typo.stepY),
    linesPerCell: charsPerColumn,
    charsPerLine: charsPerColumn,
  };
}

export interface BuildEulerRegisterPagesParams {
  entries: readonly CompiledLineageEntry[];
  parentByPersonId: ReadonlyMap<string, string | null>;
  /** 仅主脉有序子女 ID 映射（可选，缺省时按 entries 顺序 + parentByPersonId 派生）。 */
  orderedChildIdsByParentId?: ReadonlyMap<string, readonly string[]>;
  layout: BookLayoutConfig;
  showBiography: boolean;
  photoDisplayMode: 'none' | 'inline_euler' | 'standalone';
  firstPageNo: number;
  firstPageIndex: number;
  startsWithCover: boolean;
  hasRealInsideCover?: boolean;
  hasPageTitle: boolean;
  rootAncestorName?: string;
  baseTitle?: string;
  pxPerMm?: number;
  /** 排布方向（ADR-0192）：默认为 vertical */
  direction?: BookRegisterDirection;
}

export interface BuiltEulerRegisterPage {
  entries: CompiledLineageEntry[];
  eulerGridPage: EulerRegisterPageData;
}

export interface BuildEulerRegisterPagesResult {
  pages: BuiltEulerRegisterPage[];
  primaryPageByPersonId: Map<string, number>;
}

interface PlacedColumn {
  absCol: number;
  spans: EulerGridColumnSpan[];
  isNameColumn?: boolean;
  isContinuationStart?: boolean;
  isCrossRefColumn?: boolean;
  childColumn?: EulerGridChildColumnMeta;
  horizontalLines?: EulerGridHorizontalLine[];
}

interface PlacedAvatar {
  absStartCol: number;
  colSpan: number;
  avatarUrl: string;
  alt: string;
}

interface PlacedEntry {
  entry: CompiledLineageEntry;
  startCol: number;
  endCol: number;
  isOverlapAnchor: boolean;
  continuationFromPageRef?: number;
  continuationToPageRef?: number;
  avatar?: PlacedAvatar;
  columns: PlacedColumn[];
}

interface PageLayoutHelper {
  showTierPlaques(pageIdx: number): boolean;
  pageCap(pageIdx: number): number;
  getPageRange(pageIdx: number): { pageStart: number; pageEnd: number; cap: number };
  locatePage(virtualCol: number): {
    pageIdx: number;
    pageStart: number;
    pageEnd: number;
    cap: number;
  };
}

function createPageLayoutHelper(
  metrics: EulerPageMetrics,
  globalStartPageIndex: number,
  startsWithCover: boolean,
  _openDirection: BookOpenDirection,
  hasRealInsideCover = true,
): PageLayoutHelper {
  const pageStarts: number[] = [0];

  const showTierPlaques = (pageIdx: number): boolean => {
    if (pageIdx === 0) return true;
    return isReadingStartPageInSpread(
      globalStartPageIndex + pageIdx,
      startsWithCover,
      hasRealInsideCover,
    );
  };

  const pageCap = (pageIdx: number): number =>
    showTierPlaques(pageIdx)
      ? metrics.colsWithPlaque
      : metrics.colsWithoutPlaque;

  const ensureStart = (pageIdx: number) => {
    while (pageStarts.length <= pageIdx + 1) {
      const idx = pageStarts.length - 1;
      pageStarts.push(pageStarts[idx] + pageCap(idx));
    }
  };

  const getPageRange = (pageIdx: number) => {
    ensureStart(pageIdx);
    const pageStart = pageStarts[pageIdx];
    const pageEnd = pageStarts[pageIdx + 1];
    return { pageStart, pageEnd, cap: pageEnd - pageStart };
  };

  const locatePage = (virtualCol: number) => {
    const safeCol = Math.max(0, virtualCol);
    let pageIdx = 0;
    while (true) {
      const range = getPageRange(pageIdx);
      if (safeCol < range.pageEnd) {
        return { pageIdx, ...range };
      }
      pageIdx += 1;
    }
  };

  return { showTierPlaques, pageCap, getPageRange, locatePage };
}

function splitNameColumns(
  name: string,
  charsPerCol: number,
): EulerGridColumnSpan[][] {
  const chars = Array.from(name.trim());
  if (chars.length === 0) return [];
  const cap = Math.max(2, charsPerCol);
  const cols: EulerGridColumnSpan[][] = [];
  for (let i = 0; i < chars.length; i += cap) {
    cols.push([{ text: chars.slice(i, i + cap).join(''), bold: true }]);
  }
  return cols;
}

function buildFallbackBodySpans(
  entry: CompiledLineageEntry,
): EulerGridColumnSpan[] {
  const spans: EulerGridColumnSpan[] = [];
  const pushLine = (segs: EulerGridColumnSpan[]) => {
    if (segs.length === 0) return;
    if (spans.length > 0) spans.push({ text: '\n', bold: false });
    spans.push(...segs);
  };

  if (entry.fatherName) {
    pushLine([
      { text: entry.fatherName, bold: true },
      { text: entry.rank ? entry.rank : '之子', bold: false },
    ]);
  }
  const spouseLine = formatSpouseFallbackLine(entry);
  if (spouseLine) {
    pushLine([
      { text: `${spouseLine.prefix} `, bold: false },
      { text: spouseLine.names, bold: true },
    ]);
  }
  const { sons, daughters } = partitionChildrenRefsBySex(entry.childrenRefs);
  const pushKids = (
    label: string,
    kids: readonly { name: string; annotation?: string }[],
  ) => {
    if (kids.length === 0) return;
    const segs: EulerGridColumnSpan[] = [{ text: `${label} `, bold: false }];
    kids.forEach((k, idx) => {
      if (idx > 0) segs.push({ text: ' ', bold: false });
      segs.push({ text: k.name, bold: true });
      if (k.annotation) {
        segs.push({ text: `（${k.annotation}）`, bold: false });
      }
    });
    pushLine(segs);
  };
  pushKids(`子${sons.length}`, sons);
  pushKids(`女${daughters.length}`, daughters);
  return spans;
}

function formatWindowRangeTitle(
  rootAncestorName: string | undefined,
  baseTitle: string | undefined,
  startGen: number,
  endGen: number,
): string {
  const rangeText = formatGenerationRangeText([startGen, endGen]);
  const root = rootAncestorName?.trim();
  if (root) {
    return `${root}派下${rangeText}`;
  }
  const base = baseTitle?.trim();
  if (base) {
    return `${base}·${rangeText}`;
  }
  return rangeText;
}

function splitSpansByChildSlotToken(
  spans: readonly EulerGridColumnSpan[],
): {
  hasSlot: boolean;
  before: EulerGridColumnSpan[];
  after: EulerGridColumnSpan[];
} {
  let hasSlot = false;
  const before: EulerGridColumnSpan[] = [];
  const after: EulerGridColumnSpan[] = [];
  for (const span of spans) {
    if (!hasSlot && span.text.includes(EULER_CHILDREN_SLOT_TOKEN)) {
      hasSlot = true;
      const idx = span.text.indexOf(EULER_CHILDREN_SLOT_TOKEN);
      const head = span.text.slice(0, idx);
      const tail = span.text
        .slice(idx + EULER_CHILDREN_SLOT_TOKEN.length)
        .replaceAll(EULER_CHILDREN_SLOT_TOKEN, '');
      if (head) before.push({ text: head, bold: span.bold });
      if (tail) after.push({ text: tail, bold: span.bold });
    } else {
      const cleaned = span.text.replaceAll(EULER_CHILDREN_SLOT_TOKEN, '');
      if (!cleaned) continue;
      (hasSlot ? after : before).push({ text: cleaned, bold: span.bold });
    }
  }
  return { hasSlot, before, after };
}

function buildEulerChildColumns(
  entry: CompiledLineageEntry,
  startCol: number,
  helper: PageLayoutHelper,
  entryStartCol: number,
): { columns: PlacedColumn[]; nextCol: number } {
  const refs = entry.childrenRefs ?? [];
  if (refs.length === 0) return { columns: [], nextCol: startCol };
  const { sons, daughters } = partitionChildrenRefsBySex(refs);
  const groups: Array<{
    groupChar: string;
    kids: typeof refs;
  }> = [];
  if (sons.length > 0) groups.push({ groupChar: '子', kids: sons });
  if (daughters.length > 0) groups.push({ groupChar: '女', kids: daughters });
  if (groups.length === 0) return { columns: [], nextCol: startCol };

  const leadPrefix = entry.eulerChildrenConfig?.leadPrefix?.trim() || '生';
  const suffixTemplate = entry.eulerChildrenConfig?.suffixTemplate ?? '';
  const cleanSuffixTemplate = unescapeBiographyAffix(suffixTemplate)
    .replace(/^\n+|\n+$/g, '')
    .trim();
  const hasPageVar = cleanSuffixTemplate.includes('$page');
  const isBracketedPageBadge =
    hasPageVar && /^\[([^[\]]+)\]$/.test(cleanSuffixTemplate);
  const plainSuffix =
    !hasPageVar && cleanSuffixTemplate ? cleanSuffixTemplate : undefined;
  const suffixReserveUnits = hasPageVar
    ? isBracketedPageBadge
      ? 1
      : Math.max(
          1,
          Array.from(cleanSuffixTemplate.replace(/\$page/g, '99')).length,
        )
    : plainSuffix
      ? Array.from(plainSuffix).length
      : 0;
  const reserveBottomUnits = Math.max(
    2,
    ...refs.map((k) => Array.from(k.name).length + suffixReserveUnits),
  );

  const columns: PlacedColumn[] = [];
  let cur = startCol;
  for (const grp of groups) {
    const header = `${leadPrefix}${grp.groupChar}${toChineseNumeral(grp.kids.length)}`;
    grp.kids.forEach((kid, idx) => {
      const loc = helper.locatePage(cur);
      const isContinuationStart = cur === loc.pageStart && cur > entryStartCol;
      const groupHeader = idx === 0 ? header : undefined;
      const parsedPage = hasPageVar
        ? formatChildPageSuffix(suffixTemplate, kid.pageRef)
        : null;
      const childColumn: EulerGridChildColumnMeta = {
        ...(groupHeader ? { groupHeader } : {}),
        childName: kid.name,
        ...(kid.id ? { childPersonId: kid.id } : {}),
        ...(kid.pageRef !== undefined ? { childPageRef: kid.pageRef } : {}),
        ...(hasPageVar ? { pageSuffixTemplate: suffixTemplate } : {}),
        ...(parsedPage?.boxedBadgeText
          ? { pageBadgeText: parsedPage.boxedBadgeText }
          : {}),
        ...(parsedPage && !parsedPage.boxedBadgeText
          ? { pageSuffixText: parsedPage.text }
          : plainSuffix
            ? { pageSuffixText: plainSuffix }
            : {}),
        reserveBottomUnits,
      };
      const fallbackText = [
        groupHeader,
        kid.name,
        parsedPage?.text ?? plainSuffix,
      ]
        .filter(Boolean)
        .join('');
      columns.push({
        absCol: cur,
        spans: [{ text: fallbackText, bold: false }],
        ...(isContinuationStart ? { isContinuationStart: true } : {}),
        childColumn,
      });
      cur += 1;
    });
  }
  return { columns, nextCol: cur };
}

function appendSpanText(
  spans: EulerGridColumnSpan[],
  text: string,
  bold: boolean,
): void {
  const prev = spans[spans.length - 1];
  if (prev && prev.bold === bold) {
    prev.text += text;
  } else {
    spans.push({ text, bold });
  }
}

function wrapSpansToColumns(
  bodySpans: readonly EulerGridColumnSpan[],
  startCol: number,
  baseCharsPerCol: number,
  options: {
    getColMeta?: (absCol: number) => { cap: number; isContinuationStart: boolean };
    maxAbsCol?: number;
  } = {},
): { columns: PlacedColumn[]; nextCol: number } {
  const columns: PlacedColumn[] = [];
  let cur = startCol;
  let colOpen = false;
  let colChars = 0;
  let colCap = baseCharsPerCol;
  let colSpans: EulerGridColumnSpan[] = [];
  let colIsCont = false;

  const flushCol = () => {
    if (!colOpen) return;
    columns.push({
      absCol: cur,
      spans: colSpans,
      ...(colIsCont ? { isContinuationStart: true } : {}),
    });
    cur += 1;
    colOpen = false;
    colChars = 0;
    colSpans = [];
    colIsCont = false;
  };

  const ensureCol = () => {
    if (colOpen) return;
    const meta = options.getColMeta
      ? options.getColMeta(cur)
      : { cap: baseCharsPerCol, isContinuationStart: false };
    colCap = meta.cap;
    colIsCont = meta.isContinuationStart;
    colOpen = true;
    colChars = 0;
    colSpans = [];
  };

  for (const span of bodySpans) {
    const tokens = tokenizeVerticalRegisterText(
      mapVerticalRegisterPunctuation(span.text),
    );
    for (const token of tokens) {
      if (options.maxAbsCol !== undefined && cur >= options.maxAbsCol) {
        flushCol();
        return { columns, nextCol: cur };
      }
      if (token.text === '\n') {
        if (colOpen) flushCol();
        continue;
      }
      if (colOpen && colChars + token.weight > colCap + 1e-6) {
        flushCol();
        if (options.maxAbsCol !== undefined && cur >= options.maxAbsCol) {
          return { columns, nextCol: cur };
        }
      }
      ensureCol();
      appendSpanText(colSpans, token.text, span.bold);
      colChars += token.weight;
    }
  }
  flushCol();
  return { columns, nextCol: cur };
}

function estimateHorizCharWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (ch === ' ') return 0.35;
  if (code <= 0x7f) return 0.55;
  return 1;
}

function wrapSpansToHorizontalLines(
  spans: readonly EulerGridColumnSpan[],
  charsPerLine: number,
  options?: {
    firstLineReserve?: number;
    maxLinesPerCell?: number;
  },
): EulerGridHorizontalLine[] {
  const lines: EulerGridHorizontalLine[] = [];
  let lineSpans: EulerGridColumnSpan[] = [];
  let lineWidth = 0;
  const maxLinesPerCell = options?.maxLinesPerCell ?? Number.POSITIVE_INFINITY;
  const lineCap = (lineIdx: number) => {
    const reserve =
      lineIdx % maxLinesPerCell === 0 && options?.firstLineReserve
        ? options.firstLineReserve
        : 0;
    return Math.max(2, charsPerLine - reserve);
  };

  const pushSpanChar = (ch: string, bold: boolean) => {
    const last = lineSpans[lineSpans.length - 1];
    if (last && last.bold === bold) {
      last.text += ch;
    } else {
      lineSpans.push({ text: ch, bold });
    }
  };

  const flushLine = (force = false) => {
    if (lineSpans.length > 0 || force) {
      lines.push({ spans: lineSpans });
      lineSpans = [];
      lineWidth = 0;
    }
  };

  for (const span of spans) {
    if (!span.text) continue;
    for (const ch of Array.from(span.text)) {
      if (ch === '\n') {
        flushLine(true);
        continue;
      }
      const w = estimateHorizCharWidth(ch);
      if (lineWidth > 0 && lineWidth + w > lineCap(lines.length)) {
        flushLine();
      }
      pushSpanChar(ch, span.bold);
      lineWidth += w;
    }
  }
  if (lineSpans.length > 0) {
    flushLine();
  }
  return lines;
}

function splitHorizontalLineForReserve(
  line: EulerGridHorizontalLine,
  maxWidth: number,
): [EulerGridHorizontalLine, EulerGridHorizontalLine | null] {
  const firstSpans: EulerGridColumnSpan[] = [];
  const restSpans: EulerGridColumnSpan[] = [];
  let width = 0;
  let overflowed = false;
  const push = (target: EulerGridColumnSpan[], ch: string, bold: boolean) => {
    const last = target[target.length - 1];
    if (last && last.bold === bold) {
      last.text += ch;
    } else {
      target.push({ text: ch, bold });
    }
  };
  for (const span of line.spans) {
    for (const ch of Array.from(span.text)) {
      const w = estimateHorizCharWidth(ch);
      if (!overflowed && (width === 0 || width + w <= maxWidth)) {
        push(firstSpans, ch, span.bold);
        width += w;
      } else {
        overflowed = true;
        push(restSpans, ch, span.bold);
      }
    }
  }
  const head: EulerGridHorizontalLine = {
    spans: firstSpans,
    ...(line.isNameLine ? { isNameLine: true } : {}),
    ...(line.isCrossRefLine ? { isCrossRefLine: true } : {}),
  };
  if (restSpans.length === 0) return [head, null];
  const tail: EulerGridHorizontalLine = {
    spans: restSpans,
    ...(line.isCrossRefLine ? { isCrossRefLine: true } : {}),
  };
  return [head, tail];
}

function packHorizontalLinesIntoCells(
  allLines: readonly EulerGridHorizontalLine[],
  startCol: number,
  linesPerCell: number,
  helper: PageLayoutHelper,
  entryStartCol: number,
  options?: { maxAbsCol?: number; charsPerLine?: number },
): { columns: PlacedColumn[]; nextCol: number } {
  const columns: PlacedColumn[] = [];
  const capLines = Math.max(1, linesPerCell);
  const queue: EulerGridHorizontalLine[] = [...allLines];
  let cur = startCol;
  let lineCursor = 0;
  while (lineCursor < queue.length) {
    if (options?.maxAbsCol !== undefined && cur >= options.maxAbsCol) break;
    const loc = helper.locatePage(cur);
    const isContinuationStart =
      cur === loc.pageStart && cur > entryStartCol;
    if (
      isContinuationStart &&
      options?.charsPerLine !== undefined &&
      !queue[lineCursor]!.isNameLine
    ) {
      const reservedCap = Math.max(2, options.charsPerLine - 1.5);
      const [head, tail] = splitHorizontalLineForReserve(
        queue[lineCursor]!,
        reservedCap,
      );
      if (tail) {
        queue.splice(lineCursor, 1, head, tail);
      }
    }
    const chunk = queue.slice(lineCursor, lineCursor + capLines);
    const flatSpans: EulerGridColumnSpan[] = chunk.map((l, idx) => ({
      text: (idx > 0 ? '\n' : '') + l.spans.map((s) => s.text).join(''),
      bold: Boolean(l.isNameLine),
    }));
    const hasCrossRef = chunk.some((l) => l.isCrossRefLine);
    columns.push({
      absCol: cur,
      spans: flatSpans,
      horizontalLines: chunk.map((l) => ({
        spans: l.spans.map((s) => ({ ...s })),
        ...(l.isNameLine ? { isNameLine: true } : {}),
        ...(l.isCrossRefLine ? { isCrossRefLine: true } : {}),
      })),
      ...(isContinuationStart ? { isContinuationStart: true } : {}),
      ...(hasCrossRef ? { isCrossRefColumn: true } : {}),
    });
    lineCursor += chunk.length;
    cur += 1;
  }
  return { columns, nextCol: cur };
}

export function buildEulerRegisterPages(
  params: BuildEulerRegisterPagesParams,
): BuildEulerRegisterPagesResult {
  const {
    entries,
    parentByPersonId,
    orderedChildIdsByParentId,
    layout,
    showBiography,
    photoDisplayMode,
    firstPageNo,
    firstPageIndex,
    startsWithCover,
    hasRealInsideCover = true,
    hasPageTitle,
    rootAncestorName,
    baseTitle,
    pxPerMm = 4,
    direction = 'vertical',
  } = params;

  const isHorizontal = direction === 'horizontal';
  const primaryPageByPersonId = new Map<string, number>();
  if (entries.length === 0) {
    return { pages: [], primaryPageByPersonId };
  }

  const resolved = resolveBookLayoutOptions(layout);
  const metrics = computeEulerPageMetrics(
    layout,
    hasPageTitle,
    pxPerMm,
    direction,
  );
  const tierCount = metrics.tierCount;
  const openDirection = resolved.openDirection;

  const entryById = new Map<string, CompiledLineageEntry>();
  for (const e of entries) {
    entryById.set(e.id, e);
  }

  // 构建主脉子女映射（严格遵循上游 childrenOrderPolicy 顺序）
  const childrenByParent = new Map<string, CompiledLineageEntry[]>();
  if (orderedChildIdsByParentId) {
    for (const [parentId, childIds] of orderedChildIdsByParentId.entries()) {
      const list: CompiledLineageEntry[] = [];
      for (const cid of childIds) {
        const childEntry = entryById.get(cid);
        if (childEntry) list.push(childEntry);
      }
      if (list.length > 0) childrenByParent.set(parentId, list);
    }
  } else {
    for (const e of entries) {
      const pid = parentByPersonId.get(e.id);
      if (!pid || !entryById.has(pid)) continue;
      const list = childrenByParent.get(pid) ?? [];
      list.push(e);
      childrenByParent.set(pid, list);
    }
  }

  const hasDescendantsBeyond = (personId: string, maxGen: number): boolean => {
    const stack = [...(childrenByParent.get(personId) ?? [])];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (seen.has(curr.id)) continue;
      seen.add(curr.id);
      if (curr.generation > maxGen) return true;
      const kids = childrenByParent.get(curr.id);
      if (kids) stack.push(...kids);
    }
    return false;
  };

  const hasAvatar = (entry: CompiledLineageEntry, isOverlapAnchor: boolean) =>
    !isOverlapAnchor &&
    photoDisplayMode === 'inline_euler' &&
    Boolean(entry.avatarUrl);

  const getNameColChunks = (entry: CompiledLineageEntry) =>
    splitNameColumns(entry.name, metrics.nameCharsPerColumn);

  const getOwnHeadCols = (
    entry: CompiledLineageEntry,
    isOverlapAnchor: boolean,
  ) =>
    isHorizontal
      ? (hasAvatar(entry, isOverlapAnchor) ? 1 : 0) + 1
      : (hasAvatar(entry, isOverlapAnchor) ? metrics.avatarColSpan : 0) +
        Math.max(1, getNameColChunks(entry).length);

  const computeSpineAtomicHead = (
    entry: CompiledLineageEntry,
    isOverlapAnchor: boolean,
    endGen: number,
  ): number => {
    let maxHead = getOwnHeadCols(entry, isOverlapAnchor);
    if (entry.generation < endGen) {
      const kids = (childrenByParent.get(entry.id) ?? []).filter(
        (k) => k.generation <= endGen,
      );
      if (kids.length > 0) {
        maxHead = Math.max(
          maxHead,
          computeSpineAtomicHead(kids[0], false, endGen),
        );
      }
    }
    return maxHead;
  };

  const minGen = Math.min(...entries.map((e) => e.generation));
  const maxGen = Math.max(...entries.map((e) => e.generation));
  const step = Math.max(1, tierCount - 1);

  // 第 0 窗根节点：顶层且其父不在当前窗集合中
  const initialRoots = entries.filter((e) => {
    const pid = parentByPersonId.get(e.id);
    if (!pid) return true;
    const parent = entryById.get(pid);
    return !parent || parent.generation < minGen;
  });

  // 按 entries 顺序保留所有在目标世次的节点，用作后续重叠窗根节点
  const overlapOrderIndex = new Map<string, number>();
  entries.forEach((e, idx) => overlapOrderIndex.set(e.id, idx));

  const pages: BuiltEulerRegisterPage[] = [];
  const windowPageStartIndices: number[] = [];

  let currentStartGen = minGen;
  let currentRoots: Array<{
    entry: CompiledLineageEntry;
    isOverlapAnchor: boolean;
  }> = initialRoots.map((entry) => ({ entry, isOverlapAnchor: false }));
  let windowIndex = 0;

  while (currentRoots.length > 0) {
    const startGen = currentStartGen;
    const endGen = startGen + tierCount - 1;
    const windowGlobalPageStart = firstPageIndex + pages.length;
    const helper = createPageLayoutHelper(
      metrics,
      windowGlobalPageStart,
      startsWithCover,
      openDirection,
      hasRealInsideCover,
    );

    const placedList: PlacedEntry[] = [];
    const nextOverlapMap = new Map<string, CompiledLineageEntry>();

    const flowEntryColumns = (
      entry: CompiledLineageEntry,
      startCol: number,
      isOverlapAnchor: boolean,
    ): PlacedEntry => {
      const columns: PlacedColumn[] = [];
      let cur = startCol;
      let avatar: PlacedAvatar | undefined;

      if (hasAvatar(entry, isOverlapAnchor)) {
        avatar = {
          absStartCol: cur,
          colSpan: metrics.avatarColSpan,
          avatarUrl: entry.avatarUrl!,
          alt: entry.name,
        };
        cur += metrics.avatarColSpan;
      }

      if (isHorizontal) {
        const horizLines: EulerGridHorizontalLine[] = [];
        const nameLine: EulerGridHorizontalLine = {
          spans: [{ text: entry.name, bold: true }],
          isNameLine: true,
        };
        horizLines.push(nameLine);

        let continuationFromPageRef: number | undefined;
        let hasTailCrossRef = false;
        if (isOverlapAnchor) {
          const fromPage = primaryPageByPersonId.get(entry.id);
          continuationFromPageRef = fromPage;
          horizLines.push({
            spans: [
              {
                text: fromPage ? `上承第${fromPage}页` : '上承前页',
                bold: false,
              },
            ],
            isCrossRefLine: true,
          });
        } else {
          let bodySpans: EulerGridColumnSpan[] = [];
          if (showBiography && entry.summaryText) {
            bodySpans = mergeBiographyRunsWithBoldNames(
              entry.summaryRuns,
              entry.summaryText,
              entry.highlightNames,
            ).map((s) => ({
              ...s,
              text: s.text.split(EULER_CHILDREN_SLOT_TOKEN).join(''),
            }));
          } else if (!showBiography) {
            bodySpans = buildFallbackBodySpans(entry);
          }

          if (bodySpans.length > 0) {
            const wrappedLines = wrapSpansToHorizontalLines(
              bodySpans,
              metrics.charsPerLine,
            );
            horizLines.push(...wrappedLines);
          }

          if (
            entry.generation === endGen &&
            hasDescendantsBeyond(entry.id, endGen)
          ) {
            hasTailCrossRef = true;
            horizLines.push({
              spans: [{ text: '下接第—页', bold: false }],
              isCrossRefLine: true,
            });
            nextOverlapMap.set(entry.id, entry);
          }
        }

        const packed = packHorizontalLinesIntoCells(
          horizLines,
          cur,
          metrics.linesPerCell,
          helper,
          startCol,
          { charsPerLine: metrics.charsPerLine },
        );
        columns.push(...packed.columns);
        if (hasTailCrossRef && columns.length > 0) {
          columns[columns.length - 1]!.isCrossRefColumn = true;
        }
        cur = packed.nextCol;

        return {
          entry,
          startCol,
          endCol: Math.max(startCol + 1, cur),
          isOverlapAnchor,
          ...(continuationFromPageRef !== undefined
            ? { continuationFromPageRef }
            : {}),
          ...(avatar ? { avatar } : {}),
          columns,
        };
      }

      const nameChunks = getNameColChunks(entry);
      for (const spans of nameChunks) {
        columns.push({
          absCol: cur,
          spans,
          isNameColumn: true,
        });
        cur += 1;
      }

      let continuationFromPageRef: number | undefined;
      if (isOverlapAnchor) {
        const fromPage = primaryPageByPersonId.get(entry.id);
        continuationFromPageRef = fromPage;
        columns.push({
          absCol: cur,
          spans: [
            {
              text: fromPage ? `上承第${fromPage}页` : '上承前页',
              bold: false,
            },
          ],
          isCrossRefColumn: true,
        });
        cur += 1;
      } else {
        let bodySpans: EulerGridColumnSpan[] = [];
        if (showBiography && entry.summaryText) {
          bodySpans = mergeBiographyRunsWithBoldNames(
            entry.summaryRuns,
            entry.summaryText,
            entry.highlightNames,
          );
        } else if (!showBiography) {
          bodySpans = buildFallbackBodySpans(entry);
        }

        if (bodySpans.length > 0) {
          const split = splitSpansByChildSlotToken(bodySpans);
          const getColMeta = (absCol: number) => {
            const loc = helper.locatePage(absCol);
            const isContinuationStart =
              absCol === loc.pageStart && absCol > startCol;
            return {
              cap: isContinuationStart
                ? Math.max(2, metrics.charsPerColumn - 1)
                : metrics.charsPerColumn,
              isContinuationStart,
            };
          };
          if (split.hasSlot) {
            const hasChildrenRefs = Boolean(
              entry.childrenRefs && entry.childrenRefs.length > 0,
            );
            const beforeSpans =
              !hasChildrenRefs &&
              split.after.length === 0 &&
              split.before.length > 0
                ? split.before.map((s, idx) =>
                    idx === split.before.length - 1
                      ? { ...s, text: s.text.replace(/[，、；：,;:]+$/, '') }
                      : s,
                  )
                : split.before;
            if (beforeSpans.length > 0) {
              const wrappedBefore = wrapSpansToColumns(
                beforeSpans,
                cur,
                metrics.charsPerColumn,
                { getColMeta },
              );
              columns.push(...wrappedBefore.columns);
              cur = wrappedBefore.nextCol;
            }
            if (hasChildrenRefs) {
              const kidCols = buildEulerChildColumns(
                entry,
                cur,
                helper,
                startCol,
              );
              columns.push(...kidCols.columns);
              cur = kidCols.nextCol;
            }
            if (split.after.length > 0) {
              const wrappedAfter = wrapSpansToColumns(
                split.after,
                cur,
                metrics.charsPerColumn,
                { getColMeta },
              );
              columns.push(...wrappedAfter.columns);
              cur = wrappedAfter.nextCol;
            }
          } else {
            const wrapped = wrapSpansToColumns(
              bodySpans,
              cur,
              metrics.charsPerColumn,
              { getColMeta },
            );
            columns.push(...wrapped.columns);
            cur = wrapped.nextCol;
          }
        }

        // 若为当前五世窗末世且有更深后代，预留 1 列「下接第Y页」，待下一窗页码确立后回填
        if (
          entry.generation === endGen &&
          hasDescendantsBeyond(entry.id, endGen)
        ) {
          columns.push({
            absCol: cur,
            spans: [{ text: '下接第—页', bold: false }],
            isCrossRefColumn: true,
          });
          cur += 1;
          nextOverlapMap.set(entry.id, entry);
        }
      }

      return {
        entry,
        startCol,
        endCol: Math.max(startCol + 1, cur),
        isOverlapAnchor,
        ...(continuationFromPageRef !== undefined
          ? { continuationFromPageRef }
          : {}),
        ...(avatar ? { avatar } : {}),
        columns,
      };
    };

    const assignSubtree = (
      entry: CompiledLineageEntry,
      cursorCol: number,
      isOverlapAnchor: boolean,
    ): number => {
      const spineHead = computeSpineAtomicHead(
        entry,
        isOverlapAnchor,
        endGen,
      );
      let uStart = cursorCol;
      const loc = helper.locatePage(uStart);
      const remaining = loc.pageEnd - uStart;
      if (uStart > loc.pageStart && remaining < Math.min(spineHead, loc.cap)) {
        uStart = loc.pageEnd;
      }

      const placed = flowEntryColumns(entry, uStart, isOverlapAnchor);
      placedList.push(placed);

      let maxEnd = placed.endCol;
      if (entry.generation < endGen) {
        const kids = (childrenByParent.get(entry.id) ?? []).filter(
          (k) => k.generation <= endGen,
        );
        if (kids.length > 0) {
          let childCursor = uStart;
          kids.forEach((child, idx) => {
            if (idx > 0) childCursor += 1;
            const cEnd = assignSubtree(child, childCursor, false);
            childCursor = cEnd;
            if (cEnd > maxEnd) maxEnd = cEnd;
          });
        }
      }
      return maxEnd;
    };

    let rootCursor = 0;
    currentRoots.forEach((root, idx) => {
      if (idx > 0) rootCursor += 1;
      const rEnd = assignSubtree(
        root.entry,
        rootCursor,
        root.isOverlapAnchor,
      );
      rootCursor = rEnd;
    });

    const totalCols = Math.max(
      1,
      ...placedList.map((p) => p.endCol),
    );
    const lastPageIdx = helper.locatePage(totalCols - 1).pageIdx;
    const windowRangeTitle = formatWindowRangeTitle(
      rootAncestorName,
      baseTitle,
      startGen,
      endGen,
    );

    windowPageStartIndices.push(pages.length);

    for (let pIdx = 0; pIdx <= lastPageIdx; pIdx += 1) {
      const { pageStart, pageEnd, cap } = helper.getPageRange(pIdx);
      const pageNo = firstPageNo + pages.length;
      const tiers: EulerGridTierSlice[] = [];
      const pageEntryIds = new Set<string>();
      const pageEntries: CompiledLineageEntry[] = [];

      for (let g = startGen; g <= endGen; g += 1) {
        const fragments: EulerGridEntryFragment[] = [];
        const tierPlaced = placedList
          .filter((p) => p.entry.generation === g)
          .sort((a, b) => a.startCol - b.startCol);

        for (const p of tierPlaced) {
          const fragStart = Math.max(p.startCol, pageStart);
          const fragEnd = Math.min(p.endCol, pageEnd);
          if (fragStart >= fragEnd) continue;

          const isContinuation = fragStart > p.startCol;
          const colsOnPage: EulerGridTextColumn[] = p.columns
            .filter((c) => c.absCol >= fragStart && c.absCol < fragEnd)
            .map((c) => ({
              colOffset: c.absCol - pageStart,
              spans: c.spans.map((s) => ({ ...s })),
              ...(c.isNameColumn ? { isNameColumn: true } : {}),
              ...(c.isContinuationStart ? { isContinuationStart: true } : {}),
              ...(c.isCrossRefColumn ? { isCrossRefColumn: true } : {}),
              ...(c.childColumn ? { childColumn: { ...c.childColumn } } : {}),
              ...(c.horizontalLines
                ? {
                    horizontalLines: c.horizontalLines.map((l) => ({
                      spans: l.spans.map((s) => ({ ...s })),
                      ...(l.isNameLine ? { isNameLine: true } : {}),
                      ...(l.isCrossRefLine ? { isCrossRefLine: true } : {}),
                    })),
                  }
                : {}),
            }));

          let avatarSlot: EulerGridAvatarSlot | undefined;
          if (
            p.avatar &&
            p.avatar.absStartCol >= fragStart &&
            p.avatar.absStartCol + p.avatar.colSpan <= fragEnd
          ) {
            avatarSlot = {
              colOffset: p.avatar.absStartCol - pageStart,
              colSpan: p.avatar.colSpan,
              avatarUrl: p.avatar.avatarUrl,
              alt: p.avatar.alt,
            };
          }

          fragments.push({
            personId: p.entry.id,
            name: p.entry.name,
            generation: g,
            startCol: fragStart - pageStart,
            colSpan: fragEnd - fragStart,
            isContinuation,
            ...(p.isOverlapAnchor ? { isOverlapAnchor: true } : {}),
            ...(p.continuationFromPageRef !== undefined
              ? { continuationFromPageRef: p.continuationFromPageRef }
              : {}),
            ...(avatarSlot ? { avatar: avatarSlot } : {}),
            columns: colsOnPage,
          });

          if (!pageEntryIds.has(p.entry.id)) {
            pageEntryIds.add(p.entry.id);
            pageEntries.push(p.entry);
          }

          if (
            !p.isOverlapAnchor &&
            !isContinuation &&
            !primaryPageByPersonId.has(p.entry.id)
          ) {
            primaryPageByPersonId.set(p.entry.id, pageNo);
          }
        }

        tiers.push({
          generation: g,
          chineseLabel: formatEulerGenerationLabel(g),
          fragments,
        });
      }

      pages.push({
        entries: pageEntries,
        eulerGridPage: {
          windowIndex,
          windowPageIndex: pIdx,
          startGen,
          endGen,
          tierCount,
          showTierPlaques: helper.showTierPlaques(pIdx),
          columnsPerPage: cap,
          charsPerColumn: metrics.charsPerColumn,
          windowRangeTitle,
          continuationBadgeLabel: '续',
          direction,
          tiers,
        },
      });
    }

    // 若为后续重叠窗，回填前一窗对应末世人物的「下接第Y页」
    if (windowIndex > 0) {
      const prevWinStart = windowPageStartIndices[windowIndex - 1];
      const currWinStart = windowPageStartIndices[windowIndex];
      const currAnchorPageByPerson = new Map<string, number>();

      for (let i = currWinStart; i < pages.length; i += 1) {
        const pageNo = firstPageNo + i;
        const firstTier = pages[i].eulerGridPage.tiers[0];
        if (!firstTier) continue;
        for (const frag of firstTier.fragments) {
          if (
            frag.isOverlapAnchor &&
            !frag.isContinuation &&
            !currAnchorPageByPerson.has(frag.personId)
          ) {
            currAnchorPageByPerson.set(frag.personId, pageNo);
          }
        }
      }

      for (let i = prevWinStart; i < currWinStart; i += 1) {
        const lastTier =
          pages[i].eulerGridPage.tiers[
            pages[i].eulerGridPage.tiers.length - 1
          ];
        if (!lastTier) continue;
        for (const frag of lastTier.fragments) {
          const nextPageNo = currAnchorPageByPerson.get(frag.personId);
          if (!nextPageNo) continue;
          const tailCol = frag.columns.find(
            (c) =>
              c.isCrossRefColumn &&
              (c.spans.some((s) => s.text.startsWith('下接')) ||
                Boolean(
                  c.horizontalLines?.some(
                    (l) =>
                      l.isCrossRefLine &&
                      l.spans.some((s) => s.text.startsWith('下接')),
                  ),
                )),
          );
          if (tailCol) {
            frag.continuationToPageRef = nextPageNo;
            if (tailCol.horizontalLines) {
              tailCol.horizontalLines = tailCol.horizontalLines.map((l) =>
                l.isCrossRefLine &&
                l.spans.some((s) => s.text.startsWith('下接'))
                  ? {
                      ...l,
                      spans: [{ text: `下接第${nextPageNo}页`, bold: false }],
                    }
                  : l,
              );
              tailCol.spans = tailCol.horizontalLines.map((l, idx) => ({
                text: (idx > 0 ? '\n' : '') + l.spans.map((s) => s.text).join(''),
                bold: Boolean(l.isNameLine),
              }));
            } else {
              tailCol.spans = [{ text: `下接第${nextPageNo}页`, bold: false }];
            }
          }
        }
      }
    }

    // 准备下一重叠窗（五世一提：endGen 尚有下代子嗣者作为新窗首格锚点）
    if (endGen >= maxGen || nextOverlapMap.size === 0) {
      break;
    }

    const nextRoots = Array.from(nextOverlapMap.values()).sort(
      (a, b) =>
        (overlapOrderIndex.get(a.id) ?? 0) - (overlapOrderIndex.get(b.id) ?? 0),
    );
    currentStartGen = startGen + step;
    currentRoots = nextRoots.map((entry) => ({
      entry,
      isOverlapAnchor: true,
    }));
    windowIndex += 1;
  }

  // 全窗排毕后统一回填多子女专列页码并生成徽章/后缀文案
  for (const page of pages) {
    for (const tier of page.eulerGridPage.tiers) {
      for (const frag of tier.fragments) {
        for (const col of frag.columns) {
          const cc = col.childColumn;
          if (!cc?.pageSuffixTemplate) continue;
          const resolvedPageRef = cc.childPersonId
            ? (primaryPageByPersonId.get(cc.childPersonId) ?? cc.childPageRef)
            : cc.childPageRef;
          if (resolvedPageRef === undefined) continue;
          cc.childPageRef = resolvedPageRef;
          const parsed = formatChildPageSuffix(
            cc.pageSuffixTemplate,
            resolvedPageRef,
          );
          if (parsed?.boxedBadgeText) {
            cc.pageBadgeText = parsed.boxedBadgeText;
            delete cc.pageSuffixText;
          } else if (parsed) {
            cc.pageSuffixText = parsed.text;
            delete cc.pageBadgeText;
          }
          col.spans = [
            {
              text: [cc.groupHeader, cc.childName, parsed?.text]
                .filter(Boolean)
                .join(''),
              bold: false,
            },
          ];
        }
      }
    }
  }

  return { pages, primaryPageByPersonId };
}

/**
 * 全书页码重排后同步更新欧式五世格跨窗「上承第X页 / 下接第Y页」与多子女专列页码徽章。
 */
export function remapEulerGridPageCrossRefs(
  grid: EulerRegisterPageData,
  remapPageNo: (oldNo: number) => number,
): EulerRegisterPageData {
  return {
    ...grid,
    tiers: grid.tiers.map((tier) => ({
      ...tier,
      fragments: tier.fragments.map((frag) => {
        const nextFrom =
          frag.continuationFromPageRef !== undefined
            ? remapPageNo(frag.continuationFromPageRef)
            : undefined;
        const nextTo =
          frag.continuationToPageRef !== undefined
            ? remapPageNo(frag.continuationToPageRef)
            : undefined;
        const hasChildPageChanged = frag.columns.some(
          (col) =>
            col.childColumn?.childPageRef !== undefined &&
            remapPageNo(col.childColumn.childPageRef) !==
              col.childColumn.childPageRef,
        );
        if (
          nextFrom === frag.continuationFromPageRef &&
          nextTo === frag.continuationToPageRef &&
          !hasChildPageChanged
        ) {
          return frag;
        }
        return {
          ...frag,
          ...(nextFrom !== undefined
            ? { continuationFromPageRef: nextFrom }
            : {}),
          ...(nextTo !== undefined ? { continuationToPageRef: nextTo } : {}),
          columns: frag.columns.map((col) => {
            const cc = col.childColumn;
            if (cc?.childPageRef !== undefined) {
              const nextChildPage = remapPageNo(cc.childPageRef);
              if (nextChildPage === cc.childPageRef) return col;
              const parsed = cc.pageSuffixTemplate
                ? formatChildPageSuffix(cc.pageSuffixTemplate, nextChildPage)
                : null;
              const nextCc: EulerGridChildColumnMeta = {
                ...cc,
                childPageRef: nextChildPage,
              };
              if (cc.pageSuffixTemplate) {
                if (parsed?.boxedBadgeText) {
                  nextCc.pageBadgeText = parsed.boxedBadgeText;
                  delete nextCc.pageSuffixText;
                } else if (parsed) {
                  nextCc.pageSuffixText = parsed.text;
                  delete nextCc.pageBadgeText;
                } else {
                  delete nextCc.pageBadgeText;
                  delete nextCc.pageSuffixText;
                }
              }
              return {
                ...col,
                childColumn: nextCc,
                spans: [
                  {
                    text: [
                      nextCc.groupHeader,
                      nextCc.childName,
                      cc.pageSuffixTemplate
                        ? parsed?.text
                        : nextCc.pageSuffixText,
                    ]
                      .filter(Boolean)
                      .join(''),
                    bold: false,
                  },
                ],
              };
            }
            if (!col.isCrossRefColumn) return col;
            if (col.horizontalLines) {
              const nextLines = col.horizontalLines.map((l) => {
                if (!l.isCrossRefLine) return l;
                const lineText = l.spans.map((s) => s.text).join('');
                if (nextFrom !== undefined && lineText.startsWith('上承')) {
                  return {
                    ...l,
                    spans: [{ text: `上承第${nextFrom}页`, bold: false }],
                  };
                }
                if (nextTo !== undefined && lineText.startsWith('下接')) {
                  return {
                    ...l,
                    spans: [{ text: `下接第${nextTo}页`, bold: false }],
                  };
                }
                return l;
              });
              return {
                ...col,
                horizontalLines: nextLines,
                spans: nextLines.map((l, idx) => ({
                  text:
                    (idx > 0 ? '\n' : '') + l.spans.map((s) => s.text).join(''),
                  bold: Boolean(l.isNameLine),
                })),
              };
            }
            const joined = col.spans.map((s) => s.text).join('');
            if (nextFrom !== undefined && joined.startsWith('上承')) {
              return {
                ...col,
                spans: [{ text: `上承第${nextFrom}页`, bold: false }],
              };
            }
            if (nextTo !== undefined && joined.startsWith('下接')) {
              return {
                ...col,
                spans: [{ text: `下接第${nextTo}页`, bold: false }],
              };
            }
            return col;
          }),
        };
      }),
    })),
  };
}

/**
 * 兼容旧版已保存 `BookEdition` 快照（仅有 `lineageEntries` 无 `eulerGridPage`）：
 * 派生最小可用的纯中文五世横格结构，确保历史版本仍可安全预览与导出。
 */
export function buildFallbackEulerGridPage(
  entries: readonly {
    id: string;
    name: string;
    generation: number;
    avatarUrl?: string;
    hasRenderedBio: boolean;
    bioSpans: EulerGridColumnSpan[];
    spouseFallback: { prefix: string; names: string } | null;
  }[],
  minGen: number,
  tierCount: number,
  layout: BookLayoutConfig,
  hasPageTitle: boolean,
  direction: BookRegisterDirection = 'vertical',
): EulerRegisterPageData {
  const safeTiers = Math.min(6, Math.max(5, tierCount || 5));
  const metrics = computeEulerPageMetrics(layout, hasPageTitle, 4, direction);
  const colsPerPage = metrics.colsWithPlaque;
  const charsPerCol = metrics.charsPerColumn;
  const isHorizontal = direction === 'horizontal';
  const tiers: EulerGridTierSlice[] = [];

  for (let i = 0; i < safeTiers; i += 1) {
    const gen = minGen + i;
    const tierEntries = entries.filter((e) => e.generation === gen);
    const fragments: EulerGridEntryFragment[] = [];
    let cursor = 0;

    for (const e of tierEntries) {
      if (cursor >= colsPerPage) break;
      const startCol = cursor;
      const cols: EulerGridTextColumn[] = [];
      let avatarSlot: EulerGridAvatarSlot | undefined;

      if (e.avatarUrl && cursor + metrics.avatarColSpan < colsPerPage) {
        avatarSlot = {
          colOffset: cursor,
          colSpan: metrics.avatarColSpan,
          avatarUrl: e.avatarUrl,
          alt: e.name,
        };
        cursor += metrics.avatarColSpan;
      }

      const bodySpans: EulerGridColumnSpan[] = e.hasRenderedBio
        ? e.bioSpans
        : e.spouseFallback
          ? [
              { text: `${e.spouseFallback.prefix} `, bold: false },
              { text: e.spouseFallback.names, bold: true },
            ]
          : [];

      if (isHorizontal) {
        const sanitizedBodySpans = bodySpans.map((s) => ({
          ...s,
          text: s.text.split(EULER_CHILDREN_SLOT_TOKEN).join(''),
        }));
        const allLines: EulerGridHorizontalLine[] = [
          { spans: [{ text: e.name, bold: true }], isNameLine: true },
          ...wrapSpansToHorizontalLines(
            sanitizedBodySpans,
            metrics.charsPerLine,
          ),
        ];
        const fakeHelper: PageLayoutHelper = {
          showTierPlaques: () => true,
          pageCap: () => colsPerPage,
          getPageRange: () => ({
            pageStart: 0,
            pageEnd: colsPerPage,
            cap: colsPerPage,
          }),
          locatePage: () => ({
            pageIdx: 0,
            pageStart: 0,
            pageEnd: colsPerPage,
            cap: colsPerPage,
          }),
        };
        const packed = packHorizontalLinesIntoCells(
          allLines,
          cursor,
          metrics.linesPerCell,
          fakeHelper,
          startCol,
          { maxAbsCol: colsPerPage, charsPerLine: metrics.charsPerLine },
        );
        for (const c of packed.columns) {
          cols.push({
            colOffset: c.absCol,
            spans: c.spans,
            ...(c.horizontalLines
              ? { horizontalLines: c.horizontalLines }
              : {}),
          });
        }
        cursor = packed.nextCol;
      } else {
        const nameChunks = splitNameColumns(e.name, metrics.nameCharsPerColumn);
        for (const spans of nameChunks) {
          if (cursor >= colsPerPage) break;
          cols.push({
            colOffset: cursor,
            spans,
            isNameColumn: true,
          });
          cursor += 1;
        }

        const wrapped = wrapSpansToColumns(bodySpans, cursor, charsPerCol, {
          maxAbsCol: colsPerPage,
        });
        for (const c of wrapped.columns) {
          cols.push({ colOffset: c.absCol, spans: c.spans });
        }
        cursor = wrapped.nextCol;
      }

      if (cols.length > 0 || avatarSlot) {
        fragments.push({
          personId: e.id,
          name: e.name,
          generation: gen,
          startCol,
          colSpan: Math.max(1, cursor - startCol),
          isContinuation: false,
          ...(avatarSlot ? { avatar: avatarSlot } : {}),
          columns: cols,
        });
      }
      cursor += 1;
    }

    tiers.push({
      generation: gen,
      chineseLabel: formatEulerGenerationLabel(gen),
      fragments,
    });
  }

  return {
    windowIndex: 0,
    windowPageIndex: 0,
    startGen: minGen,
    endGen: minGen + safeTiers - 1,
    tierCount: safeTiers,
    showTierPlaques: true,
    columnsPerPage: colsPerPage,
    charsPerColumn: charsPerCol,
    windowRangeTitle: formatGenerationRangeText([
      minGen,
      minGen + safeTiers - 1,
    ]),
    continuationBadgeLabel: '续',
    direction,
    tiers,
  };
}
