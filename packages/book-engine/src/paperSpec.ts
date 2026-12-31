/**
 * Shared physical paper dimensions, binding margins, and mirror rules
 * for Yunpu book typesetting (ADR-0127, ADR-0152).
 *
 * Pure TypeScript with zero browser/DOM dependencies so Web preview
 * (Proof PDF) and backend vector engine (Print-Ready PDF) share one
 * single source of truth.
 */

export type CanonicalPaperSize =
  | "thread_185x290"
  | "d16_210x285"
  | "k16_185x260";

export type BanxinRailSide = "left" | "right";
export type BookOpenDirection = "left" | "right";

export interface PaperDimensionsMm {
  widthMm: number;
  heightMm: number;
}

export interface PageMarginsMm {
  topMm: number;
  bottomMm: number;
  spineMm: number;
  foreEdgeMm: number;
}

export interface PageEdgeMarginsMm {
  topMm: number;
  bottomMm: number;
  leftMm: number;
  rightMm: number;
}

export const CANONICAL_PAPER_SIZES_MM: Readonly<
  Record<CanonicalPaperSize, PaperDimensionsMm>
> = {
  thread_185x290: { widthMm: 185, heightMm: 290 },
  d16_210x285: { widthMm: 210, heightMm: 285 },
  k16_185x260: { widthMm: 185, heightMm: 260 },
};

/**
 * Exact physical paper dimensions in millimeters (ADR-0127).
 * Covers the 3 canonical genealogy book sizes:
 * thread_185x290 (标准线装), d16_210x285 (大度16开), and k16_185x260 (正度16开).
 */
export function resolvePaperDimensionsMm(
  paperSize: string | undefined,
): PaperDimensionsMm {
  if (paperSize === "d16_210x285") {
    return { ...CANONICAL_PAPER_SIZES_MM.d16_210x285 };
  }
  if (paperSize === "thread_185x290") {
    return { ...CANONICAL_PAPER_SIZES_MM.thread_185x290 };
  }
  return { ...CANONICAL_PAPER_SIZES_MM.k16_185x260 };
}

/** 仿古线装默认物理页边距（ADR-0127）：185×290mm 下正文区 155×222mm */
export const DEFAULT_THREAD_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 30,
  bottomMm: 38,
  spineMm: 30,
  foreEdgeMm: 0,
};

/** 硬壳精装默认物理页边距（ADR-0127）：210×285mm 下采用 25mm 安全地脚，正文区 180×230mm */
export const DEFAULT_HARDCOVER_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 30,
  bottomMm: 25,
  spineMm: 30,
  foreEdgeMm: 0,
};

/** 现代单线无框页眉（style_3 / none）专用安全边距：避免无框正文紧贴 0mm 外书口 */
export const DEFAULT_BORDERLESS_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 22,
  bottomMm: 22,
  spineMm: 26,
  foreEdgeMm: 18,
};

export function clampPageMarginsMm(margins: PageMarginsMm): PageMarginsMm {
  return {
    topMm: Math.max(0, Math.min(80, margins.topMm)),
    bottomMm: Math.max(0, Math.min(80, margins.bottomMm)),
    spineMm: Math.max(0, Math.min(80, margins.spineMm)),
    foreEdgeMm: Math.max(0, Math.min(80, margins.foreEdgeMm)),
  };
}

export function resolveCanonicalPageMarginsMm(params: {
  pageMarginsMm?: PageMarginsMm;
  headerStyle: string;
  bindingStyle?: string;
}): PageMarginsMm {
  if (params.pageMarginsMm) {
    return clampPageMarginsMm(params.pageMarginsMm);
  }
  if (params.headerStyle === "style_3" || params.headerStyle === "none") {
    return { ...DEFAULT_BORDERLESS_PAGE_MARGINS_MM };
  }
  return params.bindingStyle === "thread"
    ? { ...DEFAULT_THREAD_PAGE_MARGINS_MM }
    : { ...DEFAULT_HARDCOVER_PAGE_MARGINS_MM };
}

/**
 * 将装订语义页边距（天头/地脚/书脊/页眉侧）按左右页镜像解析为具体四边毫米值（ADR-0127）。
 * 筒子页-居中（tongzi_center）将 0mm 贴边放在中缝内侧，确保双页摊开时半版心无缝拼合。
 */
export function resolveMirroredPageEdgeMarginsMm(params: {
  margins: PageMarginsMm;
  headerStyle: string;
  openDirection: BookOpenDirection;
  banxinSide?: BanxinRailSide;
}): PageEdgeMarginsMm {
  const outerSide: BanxinRailSide =
    params.banxinSide ?? (params.openDirection === "left" ? "right" : "left");
  const railSide: BanxinRailSide =
    params.headerStyle === "tongzi_center"
      ? outerSide === "left"
        ? "right"
        : "left"
      : outerSide;
  const railOnLeft = railSide === "left";
  return {
    topMm: params.margins.topMm,
    bottomMm: params.margins.bottomMm,
    leftMm: railOnLeft ? params.margins.foreEdgeMm : params.margins.spineMm,
    rightMm: railOnLeft ? params.margins.spineMm : params.margins.foreEdgeMm,
  };
}

/** Standard CSS 96dpi pixel density (96px / 25.4mm ≈ 3.7795 px/mm). */
export const EDITOR_CSS_PX_PER_MM = 96 / 25.4;

export function ptToPx(pt: number, pxPerMm: number): number {
  return Math.round(((pt * 25.4) / 72) * pxPerMm);
}

/** Proportional inner inset (1.8mm) between outer frame and classic banxin rail. */
export function resolveClassicInnerInsetPx(pxPerMm: number): number {
  return Math.max(4, Math.round(pxPerMm * 1.8));
}

/** Proportional inner padding (4mm) when headerStyle is 'none' with a border. */
export function resolveNoneBorderPadPx(pxPerMm: number): number {
  return Math.max(8, Math.round(pxPerMm * 4));
}

export interface CustomPageMarginsMm {
  topMm: number;
  bottomMm: number;
  leftMm: number;
  rightMm: number;
}

export interface CustomPageMarginRectMm {
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
}

export interface CustomPageMarginTransform {
  margins: CustomPageMarginsMm;
  scale: number;
  /** Signed percent delta relative to 100% (e.g. +11.4 or -5.2 or 0). */
  scaleDeltaPercent: number;
  defaultRectMm: CustomPageMarginRectMm;
  targetRectMm: CustomPageMarginRectMm;
  /** Translation to apply in page-space (mm) before scaling around origin (0, 0). */
  translateXMm: number;
  translateYMm: number;
}

export const CUSTOM_PAGE_MARGIN_MIN_MM = 0;
export const CUSTOM_PAGE_MARGIN_MAX_MM = 60;
export const CUSTOM_PAGE_MARGIN_MIN_CONTENT_W_MM = 40;
export const CUSTOM_PAGE_MARGIN_MIN_CONTENT_H_MM = 60;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampSingleCustomMargin(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return round1(
    Math.max(
      CUSTOM_PAGE_MARGIN_MIN_MM,
      Math.min(CUSTOM_PAGE_MARGIN_MAX_MM, value),
    ),
  );
}

/**
 * Clamp user-supplied 4-edge custom page margins (天头/地脚/左边/右边) into the safe
 * printable range for the active paper size, keeping at least 40×60 mm of content area.
 */
export function clampCustomPageMarginsMm(
  margins: CustomPageMarginsMm,
  paperMm: PaperDimensionsMm,
): CustomPageMarginsMm {
  let topMm = clampSingleCustomMargin(margins.topMm);
  let bottomMm = clampSingleCustomMargin(margins.bottomMm);
  let leftMm = clampSingleCustomMargin(margins.leftMm);
  let rightMm = clampSingleCustomMargin(margins.rightMm);

  const maxHorizontalSum = Math.max(
    0,
    paperMm.widthMm - CUSTOM_PAGE_MARGIN_MIN_CONTENT_W_MM,
  );
  if (leftMm + rightMm > maxHorizontalSum && leftMm + rightMm > 0) {
    const ratio = maxHorizontalSum / (leftMm + rightMm);
    leftMm = round1(leftMm * ratio);
    rightMm = round1(Math.max(0, maxHorizontalSum - leftMm));
  }

  const maxVerticalSum = Math.max(
    0,
    paperMm.heightMm - CUSTOM_PAGE_MARGIN_MIN_CONTENT_H_MM,
  );
  if (topMm + bottomMm > maxVerticalSum && topMm + bottomMm > 0) {
    const ratio = maxVerticalSum / (topMm + bottomMm);
    topMm = round1(topMm * ratio);
    bottomMm = round1(Math.max(0, maxVerticalSum - topMm));
  }

  return { topMm, bottomMm, leftMm, rightMm };
}

/**
 * Resolve physical 4-edge custom page margins (天头/地脚/左边/右边) with
 * odd-page baseline and automatic even-page horizontal mirroring (ADR-0231).
 *
 * - Odd page (left-open: `banxinSide === 'right'`; right-open: `banxinSide === 'left'`):
 *   uses `{ leftMm, rightMm }` verbatim.
 * - Even page (the opposite side of the spread):
 *   automatically mirrors `{ leftMm: rightMm, rightMm: leftMm }` so double-sided
 *   binding keeps the inner spine margin symmetric across facing pages.
 */
export function resolveMirroredCustomPageEdgeMarginsMm(params: {
  customMargins: CustomPageMarginsMm;
  paperMm: PaperDimensionsMm;
  openDirection: BookOpenDirection;
  banxinSide?: BanxinRailSide;
}): PageEdgeMarginsMm {
  const clamped = clampCustomPageMarginsMm(
    params.customMargins,
    params.paperMm,
  );
  const oddPageSide: BanxinRailSide =
    params.openDirection === "left" ? "right" : "left";
  const isEvenPage =
    params.banxinSide !== undefined && params.banxinSide !== oddPageSide;
  return {
    topMm: clamped.topMm,
    bottomMm: clamped.bottomMm,
    leftMm: isEvenPage ? clamped.rightMm : clamped.leftMm,
    rightMm: isEvenPage ? clamped.leftMm : clamped.rightMm,
  };
}

/**
 * Format compact 4-edge custom margin summary for inspector display (e.g. `20/20/26/14 mm`).
 */
export function formatCustomPageMarginsSummary(
  margins: CustomPageMarginsMm,
): string {
  const fmt = (mm: number) => {
    const rounded = Math.round(mm * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };
  return `${fmt(margins.topMm)}/${fmt(margins.bottomMm)}/${fmt(margins.leftMm)}/${fmt(margins.rightMm)} mm`;
}

/**
 * Resolve uniform aspect-preserving content-frame scaling & translation for
 * global custom page margins (天头/地脚/左边/右边).
 *
 * Pagination and layout keep using `defaultEdgeMm` so page breaks never shift;
 * renderers (Web preview & PDF export) apply `translate(tx, ty) scale(scale)`
 * around origin (0, 0) so the entire content frame fits inside the custom margins
 * with zero distortion and leftover slack centered on the non-limiting axis.
 */
export function resolveCustomPageMarginTransform(params: {
  paperMm: PaperDimensionsMm;
  defaultEdgeMm: PageEdgeMarginsMm;
  customMargins?: CustomPageMarginsMm | null;
}): CustomPageMarginTransform | null {
  if (!params.customMargins) return null;
  const { paperMm, defaultEdgeMm } = params;
  const margins = clampCustomPageMarginsMm(params.customMargins, paperMm);

  const defaultW = Math.max(
    1,
    paperMm.widthMm - defaultEdgeMm.leftMm - defaultEdgeMm.rightMm,
  );
  const defaultH = Math.max(
    1,
    paperMm.heightMm - defaultEdgeMm.topMm - defaultEdgeMm.bottomMm,
  );
  const availW = Math.max(
    1,
    paperMm.widthMm - margins.leftMm - margins.rightMm,
  );
  const availH = Math.max(
    1,
    paperMm.heightMm - margins.topMm - margins.bottomMm,
  );

  const scale = Math.min(availW / defaultW, availH / defaultH);
  const scaledW = defaultW * scale;
  const scaledH = defaultH * scale;

  const targetXMm = margins.leftMm + (availW - scaledW) / 2;
  const targetYMm = margins.topMm + (availH - scaledH) / 2;

  const translateXMm = targetXMm - defaultEdgeMm.leftMm * scale;
  const translateYMm = targetYMm - defaultEdgeMm.topMm * scale;
  const rawDelta = Math.round((scale - 1) * 1000) / 10;
  const scaleDeltaPercent = Object.is(rawDelta, -0) ? 0 : rawDelta;

  return {
    margins,
    scale,
    scaleDeltaPercent,
    defaultRectMm: {
      xMm: defaultEdgeMm.leftMm,
      yMm: defaultEdgeMm.topMm,
      wMm: defaultW,
      hMm: defaultH,
    },
    targetRectMm: {
      xMm: targetXMm,
      yMm: targetYMm,
      wMm: scaledW,
      hMm: scaledH,
    },
    translateXMm,
    translateYMm,
  };
}

export function formatCustomMarginScaleLabel(
  scaleDeltaPercent: number,
): string {
  if (scaleDeltaPercent < 0) {
    return `缩小 ${Math.abs(scaleDeltaPercent).toFixed(1)}%`;
  }
  return `放大 ${scaleDeltaPercent.toFixed(1)}%`;
}
