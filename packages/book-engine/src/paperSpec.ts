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
