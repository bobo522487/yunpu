import type { BiographyTextSpan } from './bookBiographyHighlight';
import type { RegisterTypographyMetrics } from './bookTextMeasurer';

/**
 * 现代横排无表头三列世系表的列宽比例（ADR-0195 v3 / ADR-0230）。
 * 分页器、HTML 预览与 PDF 渲染器共用此单一真相源。
 */
export const MODERN_TABLE_COL_RATIOS = {
  col1: 0.12,
  col2: 0.16,
  col3: 0.72,
} as const;

export const MODERN_TABLE_COL_PERCENT_STRINGS = {
  col1: '12%',
  col2: '16%',
  col3: '72%',
} as const;

/** 苏式无横格流式右起竖排底部留白（px，ADR-0182 / ADR-0230）。 */
export const SU_VERTICAL_FLOW_BOTTOM_RESERVE_PX = 12;

export interface LayoutContentBox {
  x?: number;
  y?: number;
  w: number;
  h: number;
}

export interface ModernTableGeometry {
  col1W: number;
  col2W: number;
  col3W: number;
  col1X: number;
  col2X: number;
  col3X: number;
  padX: number;
  padY: number;
  refFont: number;
  chartRefFont: number;
  lineStepPx: number;
  titleRowH: number;
  pageTopReserveH: number;
  branchRowH: number;
  plaqueW: number;
  plaqueH: number;
  genRowH: number;
  bodyAvailW: number;
  portraitW: number;
  portraitH: number;
  avatarGap: number;
  minNameContentH: number;
  nameLineH: number;
  spouseRoleLineH: number;
  chartRefLineH: number;
  bioBottomPad: number;
}

export interface ResolveModernTableGeometryOptions {
  generationTitleBorderStyle?: string | null;
  hasTitle?: boolean;
}

/**
 * 计算现代横排三列世系表的全套几何度量（分页估算与 PDF 绘制同源）。
 */
export function resolveModernTableGeometry(
  box: LayoutContentBox,
  regTypo: RegisterTypographyMetrics,
  options: ResolveModernTableGeometryOptions = {},
): ModernTableGeometry {
  const { generationTitleBorderStyle = 'style_1', hasTitle = true } = options;
  const titleFont = regTypo.titleFontPx;
  const headFont = regTypo.headingFontPx;
  const nameFont = regTypo.nameFontPx;
  const bodyFont = regTypo.bodyFontPx;

  const refFont = Math.max(7, Math.round(bodyFont * 0.78));
  const chartRefFont = Math.max(7, Math.round(nameFont * 0.72));
  const lineStepPx = Math.round(bodyFont * regTypo.lineHeight);
  const padX = Math.max(6, Math.round(bodyFont * 0.65));
  const padY = Math.max(6, Math.round(bodyFont * 0.5));

  const col1W = Math.round(box.w * MODERN_TABLE_COL_RATIOS.col1);
  const col2W = Math.round(box.w * MODERN_TABLE_COL_RATIOS.col2);
  const col3W = box.w - col1W - col2W;
  const originX = box.x ?? 0;
  const col1X = originX;
  const col2X = originX + col1W;
  const col3X = originX + col1W + col2W;

  const titleRowH = hasTitle ? Math.round(titleFont * 1.9) : 0;
  const pageTopReserveH = titleRowH + 2;
  const branchRowH = Math.round(headFont * 1.85);

  const plaqueStyleId = generationTitleBorderStyle ?? 'style_1';
  const plaqueW = Math.min(
    Math.round(box.w * 0.24),
    Math.round(headFont * 7.5),
  );
  const plaqueH =
    plaqueStyleId === 'none'
      ? Math.round(headFont * 1.55)
      : Math.round(headFont * 1.95);
  const genRowH = plaqueH + Math.round(padY * 1.3);

  const bodyAvailW = Math.max(bodyFont * 10, col3W - padX * 2);
  const portraitW = Math.max(
    24,
    Math.min(Math.round(col2W * 0.8), Math.round(bodyFont * 5.2)),
  );
  const portraitH = Math.round((portraitW * 4) / 3);
  const avatarGap = Math.round(bodyFont * 0.45);

  return {
    col1W,
    col2W,
    col3W,
    col1X,
    col2X,
    col3X,
    padX,
    padY,
    refFont,
    chartRefFont,
    lineStepPx,
    titleRowH,
    pageTopReserveH,
    branchRowH,
    plaqueW,
    plaqueH,
    genRowH,
    bodyAvailW,
    portraitW,
    portraitH,
    avatarGap,
    minNameContentH: Math.round(nameFont * 2.35),
    nameLineH: Math.round(nameFont * 1.35),
    spouseRoleLineH: Math.round(bodyFont * 1.25),
    chartRefLineH: Math.round(chartRefFont * 1.3),
    bioBottomPad: Math.round(bodyFont * 0.25),
  };
}

export interface SuVerticalFlowGeometry {
  titleReserveH: number;
  topY: number;
  colGap: number;
  usableW: number;
  usableColH: number;
  renderColH: number;
  charsPerCol: number;
  plaqueColW: number;
  badgeW: number;
}

/**
 * 计算苏式无横格流式右起竖排世系表的共享几何度量（分页估算与 PDF 绘制同源）。
 */
export function resolveSuVerticalFlowGeometry(
  box: LayoutContentBox,
  regTypo: RegisterTypographyMetrics,
  hasTitle: boolean,
): SuVerticalFlowGeometry {
  const titleFont = regTypo.titleFontPx;
  const nameFont = regTypo.nameFontPx;
  const bodyFont = regTypo.bodyFontPx;
  const originY = box.y ?? 0;

  const titleReserveH = hasTitle ? Math.round(titleFont * 1.6) : 0;
  const topY = hasTitle ? originY + titleReserveH : originY + 8;
  const colGap = Math.max(2, Math.round(bodyFont * (regTypo.lineHeight - 1)));
  const usableW = Math.max(120, Math.floor(box.w * 0.95));
  const usableColH = Math.max(
    100,
    box.h - titleReserveH - SU_VERTICAL_FLOW_BOTTOM_RESERVE_PX,
  );
  const renderColH = Math.max(
    40,
    originY + box.h - topY - SU_VERTICAL_FLOW_BOTTOM_RESERVE_PX,
  );
  const charsPerCol = Math.max(1, Math.floor(usableColH / (bodyFont * 1.08)));
  const plaqueColW = Math.round((nameFont + colGap) * 1.65);
  const badgeW = Math.round(nameFont * 1.45);

  return {
    titleReserveH,
    topY,
    colGap,
    usableW,
    usableColH,
    renderColH,
    charsPerCol,
    plaqueColW,
    badgeW,
  };
}

export interface AtomicSpouseMergeCandidate {
  isSpouseRow?: boolean;
  generation?: number;
  branchHeader?: string | null;
}

/**
 * 判定 candidate 是否应与同世主脉族人 head 合并为不可拆分的夫妻行块（ADR-0195 v3 / ADR-0230）。
 */
export function isAtomicSpouseFollower(
  head: AtomicSpouseMergeCandidate,
  candidate: AtomicSpouseMergeCandidate,
): boolean {
  if (head.isSpouseRow) return false;
  if (!candidate.isSpouseRow) return false;
  if (
    head.generation !== undefined &&
    candidate.generation !== undefined &&
    candidate.generation !== head.generation
  ) {
    return false;
  }
  if (candidate.branchHeader) return false;
  return true;
}

export interface GroupAtomicRegisterBlocksOptions<T> {
  /** 单块允许占用的最大高度；若超过且块内含多条记录，降级为逐行拆分以避免死循环或过度留白。 */
  maxBlockHeight?: number;
  estimateEntryHeight?: (entry: T) => number;
}

/**
 * 将世系表条目按「主脉族人 + 紧随同世配偶行」分组为原子块，供分页器整体切页。
 */
export function groupAtomicRegisterBlocks<T extends AtomicSpouseMergeCandidate>(
  entries: readonly T[],
  options: GroupAtomicRegisterBlocksOptions<T> = {},
): T[][] {
  const { maxBlockHeight, estimateEntryHeight } = options;
  const blocks: T[][] = [];
  let idx = 0;

  while (idx < entries.length) {
    const head = entries[idx]!;
    const block: T[] = [head];
    idx += 1;

    while (idx < entries.length && isAtomicSpouseFollower(head, entries[idx]!)) {
      block.push(entries[idx]!);
      idx += 1;
    }

    if (
      block.length > 1 &&
      maxBlockHeight !== undefined &&
      estimateEntryHeight !== undefined
    ) {
      const blockTotalH = block.reduce(
        (sum, item) => sum + estimateEntryHeight(item),
        0,
      );
      if (blockTotalH > maxBlockHeight) {
        for (const item of block) blocks.push([item]);
        continue;
      }
    }

    blocks.push(block);
  }

  return blocks;
}

export interface AnnotatedSpouseMergeRow<T> {
  entry: T;
  index: number;
  isMergedSpouseFollower: boolean;
  col1RowSpan: number;
  nextIsMergedSpouse: boolean;
}

/**
 * 为单页同世分组内的条目计算第 1 列（父名/排行）的夫妻跨行合并元数据，
 * 供 HTML `rowSpan` 与 PDF 竖线/底线绘制共享同一判定逻辑。
 */
export function annotatePageSpouseMerges<T extends { isSpouseRow?: boolean }>(
  groupEntries: readonly T[],
): AnnotatedSpouseMergeRow<T>[] {
  return groupEntries.map((entry, index) => {
    const isMergedSpouseFollower = Boolean(entry.isSpouseRow && index > 0);
    const nextEntry = groupEntries[index + 1];
    const nextIsMergedSpouse = Boolean(nextEntry?.isSpouseRow);

    let col1RowSpan = 1;
    if (!isMergedSpouseFollower) {
      let nextIdx = index + 1;
      while (
        nextIdx < groupEntries.length &&
        groupEntries[nextIdx]?.isSpouseRow
      ) {
        col1RowSpan += 1;
        nextIdx += 1;
      }
    }

    return {
      entry,
      index,
      isMergedSpouseFollower,
      col1RowSpan,
      nextIsMergedSpouse,
    };
  });
}

export interface FallbackRegisterChildRef {
  name: string;
  annotation?: string | null;
  compactPageNo?: string | null;
}

export interface FallbackRegisterSpanInput {
  isSpouseRow?: boolean;
  fatherName?: string | null;
  rank?: string | null;
  fatherCompactPageNo?: string | null;
  spouseFallback?: {
    prefix: string;
    names: string;
  } | null;
  sons: readonly FallbackRegisterChildRef[];
  sonsCountLabel: string;
  daughters: readonly FallbackRegisterChildRef[];
  daughtersCountLabel: string;
}

/**
 * 当族人未录入自由行传时，生成结构化回退传记富文本片段（父名排行、配偶、子女及跨页引注）。
 */
export function buildFallbackRegisterSpans(
  entry: FallbackRegisterSpanInput,
): BiographyTextSpan[] {
  const spans: BiographyTextSpan[] = [];
  const pushLineBreak = () => {
    if (spans.length > 0) spans.push({ text: '\n', bold: false });
  };

  if (!entry.isSpouseRow && entry.fatherName) {
    spans.push({ text: entry.fatherName, bold: true });
    spans.push({ text: entry.rank ? entry.rank : '之子', bold: false });
    if (entry.fatherCompactPageNo) {
      spans.push({ text: ' ', bold: false });
      spans.push({
        text: `☞${entry.fatherCompactPageNo}`,
        bold: false,
        isPageRef: true,
      });
    }
  }

  if (!entry.isSpouseRow && entry.spouseFallback) {
    pushLineBreak();
    spans.push({ text: `${entry.spouseFallback.prefix} `, bold: false });
    spans.push({ text: entry.spouseFallback.names, bold: true });
  }

  if (entry.sons.length > 0 || entry.daughters.length > 0) {
    pushLineBreak();
    const groups = [
      entry.sons.length > 0
        ? { label: entry.sonsCountLabel, list: entry.sons }
        : null,
      entry.daughters.length > 0
        ? { label: entry.daughtersCountLabel, list: entry.daughters }
        : null,
    ].filter(
      (g): g is { label: string; list: readonly FallbackRegisterChildRef[] } =>
        g !== null,
    );

    groups.forEach((g, gIdx) => {
      if (gIdx > 0) spans.push({ text: '  ', bold: false });
      spans.push({ text: `${g.label} `, bold: false });
      g.list.forEach((c, cIdx) => {
        if (cIdx > 0) spans.push({ text: ' ', bold: false });
        spans.push({ text: c.name, bold: true });
        if (c.annotation) {
          spans.push({ text: `（${c.annotation}）`, bold: false });
        }
        if (c.compactPageNo) {
          spans.push({ text: ' ', bold: false });
          spans.push({
            text: `☞${c.compactPageNo}`,
            bold: false,
            isPageRef: true,
          });
        }
      });
    });
  }

  return spans;
}

export interface FallbackRegisterLineEstimateInput {
  isSpouseRow?: boolean;
  fatherName?: string | null;
  spousesText?: string | null;
  childrenRefs?: readonly {
    name: string;
    annotation?: string | null;
    pageRef?: string | number | null;
  }[];
}

/**
 * 估算回退传记在给定每行字数下的折行数，与 buildFallbackRegisterSpans 的三段结构严格对应。
 */
export function estimateFallbackRegisterLines(
  entry: FallbackRegisterLineEstimateInput,
  charsPerLine: number,
  estimateWeightedChars: (text: string) => number,
): number {
  let fallbackLines = 0;
  if (!entry.isSpouseRow && entry.fatherName) {
    fallbackLines += 1;
  }
  if (!entry.isSpouseRow && entry.spousesText) {
    fallbackLines += 1;
  }
  if (entry.childrenRefs && entry.childrenRefs.length > 0) {
    const childrenText = `子一 ${entry.childrenRefs
      .map(
        (c) =>
          `${c.name}${c.annotation ? `（${c.annotation}）` : ''}${c.pageRef ? ` ${c.pageRef}` : ''}`,
      )
      .join(' ')}`;
    fallbackLines += Math.max(
      1,
      Math.ceil(estimateWeightedChars(childrenText) / charsPerLine),
    );
  }
  return Math.max(1, fallbackLines);
}
