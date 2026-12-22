/**
 * Numerical regression auditors enforcing the ADR-0152 print-quality gates:
 * 1. Whole-book banxin / outer frame / odd-even mirror alignment error <= 0.5 mm
 * 2. Multi-column & lineage table rail / baseline alignment error <= 0.5 mm
 * 3. Four-sided 3 mm bleed exactness on MediaBox / BleedBox / TrimBox
 */

import type { BanxinRailSide } from "./paperSpec.ts";
import {
  DEFAULT_PRINT_BLEED_MM,
  type PrintPageBoxSpec,
  ptToMm,
} from "./printSpec.ts";

/** Hard print-factory acceptance ceiling (ADR-0152). */
export const DEFAULT_MAX_ALIGNMENT_ERROR_MM = 0.5;

/** Engineering precision target for vector pt layout (ADR-0152). */
export const TARGET_VECTOR_ALIGNMENT_ERROR_MM = 0.05;

export interface RectMm {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageBoxSnapshotMm {
  pageNo: number;
  side: BanxinRailSide;
  trimWidthMm: number;
  trimHeightMm: number;
  frameRectMm: RectMm;
  innerRectMm: RectMm;
  railRectMm: RectMm | null;
  contentBoxMm: RectMm;
}

export interface AlignmentCheckMetric {
  name: string;
  deltaMm: number;
  limitMm: number;
  passed: boolean;
  detail: string;
}

export interface AlignmentAuditReport {
  passed: boolean;
  maxDeltaMm: number;
  limitMm: number;
  metrics: AlignmentCheckMetric[];
  failures: AlignmentCheckMetric[];
}

export function pxRectToMm(
  rect: { x: number; y: number; w: number; h: number },
  pxPerMm: number,
): RectMm {
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    throw new RangeError(`pxPerMm must be positive, got ${pxPerMm}`);
  }
  return {
    x: rect.x / pxPerMm,
    y: rect.y / pxPerMm,
    w: rect.w / pxPerMm,
    h: rect.h / pxPerMm,
  };
}

function buildReport(
  metrics: AlignmentCheckMetric[],
  limitMm: number,
): AlignmentAuditReport {
  const failures = metrics.filter((m) => !m.passed);
  const maxDeltaMm = metrics.reduce(
    (max, item) => Math.max(max, item.deltaMm),
    0,
  );
  return {
    passed: failures.length === 0,
    maxDeltaMm: Number(maxDeltaMm.toFixed(4)),
    limitMm,
    metrics,
    failures,
  };
}

function createMetric(
  name: string,
  actualA: number,
  actualB: number,
  limitMm: number,
  detail: string,
): AlignmentCheckMetric {
  const rawDeltaMm = Math.abs(actualA - actualB);
  const deltaMm = Number(rawDeltaMm.toFixed(4));
  return {
    name,
    deltaMm,
    limitMm,
    passed: rawDeltaMm <= limitMm,
    detail,
  };
}

/**
 * Layer 1 Auditor: Verifies whole-book banxin, outer frame, inner frame,
 * content box, and odd/even mirror symmetry across a facing spread.
 */
export function auditSpreadBanxinAlignment(
  leftPage: PageBoxSnapshotMm,
  rightPage: PageBoxSnapshotMm,
  options?: {
    maxErrorMm?: number;
    isTongziCenter?: boolean;
  },
): AlignmentAuditReport {
  const limitMm = options?.maxErrorMm ?? DEFAULT_MAX_ALIGNMENT_ERROR_MM;
  const metrics: AlignmentCheckMetric[] = [];

  const leftFrameRightGap =
    leftPage.trimWidthMm - (leftPage.frameRectMm.x + leftPage.frameRectMm.w);
  const rightFrameRightGap =
    rightPage.trimWidthMm - (rightPage.frameRectMm.x + rightPage.frameRectMm.w);

  metrics.push(
    createMetric(
      "frame_top_alignment",
      leftPage.frameRectMm.y,
      rightPage.frameRectMm.y,
      limitMm,
      `left.y=${leftPage.frameRectMm.y.toFixed(3)}mm vs right.y=${rightPage.frameRectMm.y.toFixed(3)}mm`,
    ),
    createMetric(
      "frame_bottom_alignment",
      leftPage.frameRectMm.y + leftPage.frameRectMm.h,
      rightPage.frameRectMm.y + rightPage.frameRectMm.h,
      limitMm,
      `left.bottom vs right.bottom`,
    ),
    createMetric(
      "frame_width_parity",
      leftPage.frameRectMm.w,
      rightPage.frameRectMm.w,
      limitMm,
      `left.w=${leftPage.frameRectMm.w.toFixed(3)}mm vs right.w=${rightPage.frameRectMm.w.toFixed(3)}mm`,
    ),
    createMetric(
      "frame_height_parity",
      leftPage.frameRectMm.h,
      rightPage.frameRectMm.h,
      limitMm,
      `left.h=${leftPage.frameRectMm.h.toFixed(3)}mm vs right.h=${rightPage.frameRectMm.h.toFixed(3)}mm`,
    ),
    createMetric(
      "frame_outer_margin_mirror",
      leftPage.frameRectMm.x,
      rightFrameRightGap,
      limitMm,
      `left.outer=${leftPage.frameRectMm.x.toFixed(3)}mm vs right.outer=${rightFrameRightGap.toFixed(3)}mm`,
    ),
    createMetric(
      "frame_spine_margin_mirror",
      leftFrameRightGap,
      rightPage.frameRectMm.x,
      limitMm,
      `left.spine=${leftFrameRightGap.toFixed(3)}mm vs right.spine=${rightPage.frameRectMm.x.toFixed(3)}mm`,
    ),
    createMetric(
      "inner_top_alignment",
      leftPage.innerRectMm.y,
      rightPage.innerRectMm.y,
      limitMm,
      `left.inner.y=${leftPage.innerRectMm.y.toFixed(3)}mm vs right.inner.y=${rightPage.innerRectMm.y.toFixed(3)}mm`,
    ),
    createMetric(
      "inner_width_parity",
      leftPage.innerRectMm.w,
      rightPage.innerRectMm.w,
      limitMm,
      `left.inner.w=${leftPage.innerRectMm.w.toFixed(3)}mm vs right.inner.w=${rightPage.innerRectMm.w.toFixed(3)}mm`,
    ),
    createMetric(
      "inner_height_parity",
      leftPage.innerRectMm.h,
      rightPage.innerRectMm.h,
      limitMm,
      `left.inner.h=${leftPage.innerRectMm.h.toFixed(3)}mm vs right.inner.h=${rightPage.innerRectMm.h.toFixed(3)}mm`,
    ),
    createMetric(
      "content_top_alignment",
      leftPage.contentBoxMm.y,
      rightPage.contentBoxMm.y,
      limitMm,
      `left.content.y=${leftPage.contentBoxMm.y.toFixed(3)}mm vs right.content.y=${rightPage.contentBoxMm.y.toFixed(3)}mm`,
    ),
    createMetric(
      "content_width_parity",
      leftPage.contentBoxMm.w,
      rightPage.contentBoxMm.w,
      limitMm,
      `left.content.w=${leftPage.contentBoxMm.w.toFixed(3)}mm vs right.content.w=${rightPage.contentBoxMm.w.toFixed(3)}mm`,
    ),
    createMetric(
      "content_height_parity",
      leftPage.contentBoxMm.h,
      rightPage.contentBoxMm.h,
      limitMm,
      `left.content.h=${leftPage.contentBoxMm.h.toFixed(3)}mm vs right.content.h=${rightPage.contentBoxMm.h.toFixed(3)}mm`,
    ),
  );

  if (leftPage.railRectMm && rightPage.railRectMm) {
    const lr = leftPage.railRectMm;
    const rr = rightPage.railRectMm;
    const rightRailMirroredX = rightPage.trimWidthMm - (rr.x + rr.w);

    metrics.push(
      createMetric(
        "rail_top_alignment",
        lr.y,
        rr.y,
        limitMm,
        `left.rail.y=${lr.y.toFixed(3)}mm vs right.rail.y=${rr.y.toFixed(3)}mm`,
      ),
      createMetric(
        "rail_height_parity",
        lr.h,
        rr.h,
        limitMm,
        `left.rail.h=${lr.h.toFixed(3)}mm vs right.rail.h=${rr.h.toFixed(3)}mm`,
      ),
      createMetric(
        "rail_width_parity",
        lr.w,
        rr.w,
        limitMm,
        `left.rail.w=${lr.w.toFixed(3)}mm vs right.rail.w=${rr.w.toFixed(3)}mm`,
      ),
      createMetric(
        "rail_mirror_symmetry",
        lr.x,
        rightRailMirroredX,
        limitMm,
        `left.rail.x=${lr.x.toFixed(3)}mm vs mirrored right.rail=${rightRailMirroredX.toFixed(3)}mm`,
      ),
    );

    if (options?.isTongziCenter) {
      // For tongzi_center, the half-banxin rail sits flush toward the inner spine
      // (right side of left page, left side of right page).
      const leftRailToSpine = leftPage.trimWidthMm - (lr.x + lr.w);
      const rightRailToSpine = rr.x;
      metrics.push(
        createMetric(
          "tongzi_center_spine_seam",
          leftRailToSpine,
          rightRailToSpine,
          limitMm,
          `leftRailToSpine=${leftRailToSpine.toFixed(3)}mm vs rightRailToSpine=${rightRailToSpine.toFixed(3)}mm`,
        ),
      );
    }
  }

  return buildReport(metrics, limitMm);
}

export interface ColumnBandMm {
  columnIndex: number;
  xMm: number;
  widthMm: number;
  topBaselineMm: number;
  bottomBaselineMm: number;
}

/**
 * Layer 2 Auditor: Verifies multi-column prose and lineage table (欧式/苏式/现代)
 * column rail positions, inter-column gaps, and top/bottom baseline alignment
 * within <= 0.5 mm.
 */
export function auditColumnBaselineAlignment(
  columns: ColumnBandMm[],
  options?: {
    maxErrorMm?: number;
    expectedColumnGapMm?: number;
    enforceEqualWidths?: boolean;
  },
): AlignmentAuditReport {
  const limitMm = options?.maxErrorMm ?? DEFAULT_MAX_ALIGNMENT_ERROR_MM;
  if (columns.length < 2) {
    return buildReport([], limitMm);
  }

  const sorted = [...columns].sort((a, b) => a.xMm - b.xMm);
  const ref = sorted[0];
  const metrics: AlignmentCheckMetric[] = [];
  const gaps: number[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const col = sorted[i];
    const prev = sorted[i - 1];
    metrics.push(
      createMetric(
        `col_${col.columnIndex}_top_baseline`,
        ref.topBaselineMm,
        col.topBaselineMm,
        limitMm,
        `col ${col.columnIndex} topBaseline=${col.topBaselineMm.toFixed(3)}mm vs ref=${ref.topBaselineMm.toFixed(3)}mm`,
      ),
      createMetric(
        `col_${col.columnIndex}_bottom_baseline`,
        ref.bottomBaselineMm,
        col.bottomBaselineMm,
        limitMm,
        `col ${col.columnIndex} bottomBaseline=${col.bottomBaselineMm.toFixed(3)}mm vs ref=${ref.bottomBaselineMm.toFixed(3)}mm`,
      ),
    );
    if (options?.enforceEqualWidths !== false) {
      metrics.push(
        createMetric(
          `col_${col.columnIndex}_width_parity`,
          ref.widthMm,
          col.widthMm,
          limitMm,
          `col ${col.columnIndex} width=${col.widthMm.toFixed(3)}mm vs ref=${ref.widthMm.toFixed(3)}mm`,
        ),
      );
    }
    const gapMm = col.xMm - (prev.xMm + prev.widthMm);
    gaps.push(gapMm);
    if (gapMm < -0.001) {
      metrics.push({
        name: `col_${prev.columnIndex}_${col.columnIndex}_no_overlap`,
        deltaMm: Number(Math.abs(gapMm).toFixed(4)),
        limitMm: 0,
        passed: false,
        detail: `Columns ${prev.columnIndex} and ${col.columnIndex} overlap by ${Math.abs(gapMm).toFixed(3)}mm`,
      });
    }
  }

  const targetGap = options?.expectedColumnGapMm ?? gaps[0];
  for (let i = 0; i < gaps.length; i++) {
    metrics.push(
      createMetric(
        `col_gap_${i}_uniformity`,
        gaps[i],
        targetGap,
        limitMm,
        `gap[${i}]=${gaps[i].toFixed(3)}mm vs target=${targetGap.toFixed(3)}mm`,
      ),
    );
  }

  return buildReport(metrics, limitMm);
}

/**
 * Verifies that `BleedBox` extends beyond `TrimBox` by `expectedBleedMm`
 * (default 3.00 mm) on all 4 sides within `maxErrorMm` (default 0.05 mm).
 */
export function auditPrintBoxBleed(
  spec: PrintPageBoxSpec,
  expectedBleedMm = DEFAULT_PRINT_BLEED_MM,
  maxErrorMm = TARGET_VECTOR_ALIGNMENT_ERROR_MM,
): AlignmentAuditReport {
  const [bL, bB, bR, bT] = spec.bleedBoxPt;
  const [tL, tB, tR, tT] = spec.trimBoxPt;

  const leftBleedMm = ptToMm(tL - bL);
  const bottomBleedMm = ptToMm(tB - bB);
  const rightBleedMm = ptToMm(bR - tR);
  const topBleedMm = ptToMm(bT - tT);
  const trimW = ptToMm(tR - tL);
  const trimH = ptToMm(tT - tB);

  const metrics: AlignmentCheckMetric[] = [
    createMetric(
      "bleed_left_mm",
      leftBleedMm,
      expectedBleedMm,
      maxErrorMm,
      `leftBleed=${leftBleedMm.toFixed(4)}mm`,
    ),
    createMetric(
      "bleed_right_mm",
      rightBleedMm,
      expectedBleedMm,
      maxErrorMm,
      `rightBleed=${rightBleedMm.toFixed(4)}mm`,
    ),
    createMetric(
      "bleed_top_mm",
      topBleedMm,
      expectedBleedMm,
      maxErrorMm,
      `topBleed=${topBleedMm.toFixed(4)}mm`,
    ),
    createMetric(
      "bleed_bottom_mm",
      bottomBleedMm,
      expectedBleedMm,
      maxErrorMm,
      `bottomBleed=${bottomBleedMm.toFixed(4)}mm`,
    ),
    createMetric(
      "trim_width_mm",
      trimW,
      spec.trimWidthMm,
      maxErrorMm,
      `trimW=${trimW.toFixed(4)}mm`,
    ),
    createMetric(
      "trim_height_mm",
      trimH,
      spec.trimHeightMm,
      maxErrorMm,
      `trimH=${trimH.toFixed(4)}mm`,
    ),
  ];

  return buildReport(metrics, maxErrorMm);
}
