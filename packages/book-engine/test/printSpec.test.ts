import { describe, expect, it } from 'vitest';
import {
  auditColumnBaselineAlignment,
  auditPrintBoxBleed,
  auditSpreadBanxinAlignment,
  CANONICAL_PAPER_SIZES_MM,
  DEFAULT_MAX_ALIGNMENT_ERROR_MM,
  DEFAULT_PRINT_BLEED_MM,
  formatPdfCmykFill,
  formatPdfCmykStroke,
  isBlackChannelOnly,
  isPureBlackK100,
  mmToPt,
  mmToPtExact,
  PRINT_CMYK_PALETTE,
  PRINT_OUTPUT_INTENT,
  ptToMm,
  resolvePaperDimensionsMm,
  resolvePrintPageBoxes,
  TARGET_VECTOR_ALIGNMENT_ERROR_MM,
  type PageBoxSnapshotMm,
} from '../src/index.ts';

describe('@yunpu/book-engine printSpec & CMYK invariants (ADR-0152)', () => {
  it('enforces strict K100 single-black on inkBlack and zero CMY leakage on neutral rules', () => {
    expect(isPureBlackK100(PRINT_CMYK_PALETTE.inkBlack)).toBe(true);
    expect(formatPdfCmykFill(PRINT_CMYK_PALETTE.inkBlack)).toBe('0 0 0 1 k');
    expect(formatPdfCmykStroke(PRINT_CMYK_PALETTE.inkBlack)).toBe('0 0 0 1 K');

    expect(isBlackChannelOnly(PRINT_CMYK_PALETTE.mutedRule)).toBe(true);
    expect(isBlackChannelOnly(PRINT_CMYK_PALETTE.subtleTint)).toBe(true);
    expect(isBlackChannelOnly(PRINT_CMYK_PALETTE.paperWhite)).toBe(true);

    // Vermilion seal & ochre accent use fixed ADR-0152 CMYK recipes
    expect(PRINT_CMYK_PALETTE.vermilionSeal).toEqual([0, 88, 85, 15]);
    expect(formatPdfCmykFill(PRINT_CMYK_PALETTE.vermilionSeal)).toBe(
      '0 0.88 0.85 0.15 k',
    );
    expect(PRINT_CMYK_PALETTE.ochreAccent).toEqual([18, 48, 52, 8]);
    expect(PRINT_OUTPUT_INTENT.standard).toBe('PDF/X-4');
    expect(PRINT_OUTPUT_INTENT.outputConditionIdentifier).toBe('JC200103');
    expect(PRINT_OUTPUT_INTENT.targetImageDpi).toBe(300);
  });

  it('computes exact 3 mm four-sided bleed boxes for all 3 canonical paper sizes (crop marks off & on)', () => {
    const sizes = Object.keys(CANONICAL_PAPER_SIZES_MM) as Array<
      keyof typeof CANONICAL_PAPER_SIZES_MM
    >;

    for (const size of sizes) {
      const { widthMm, heightMm } = resolvePaperDimensionsMm(size);

      // Default: crop marks OFF -> MediaBox === BleedBox
      const noMarks = resolvePrintPageBoxes({
        trimWidthMm: widthMm,
        trimHeightMm: heightMm,
      });
      expect(noMarks.bleedMm).toBe(DEFAULT_PRINT_BLEED_MM);
      expect(noMarks.includeCropMarks).toBe(false);
      expect(noMarks.cropMarksPt).toHaveLength(0);
      expect(noMarks.mediaBoxPt).toEqual(noMarks.bleedBoxPt);
      expect(ptToMm(noMarks.trimOriginPt.x)).toBeCloseTo(3, 4);
      expect(ptToMm(noMarks.trimOriginPt.y)).toBeCloseTo(3, 4);

      const noMarksAudit = auditPrintBoxBleed(
        noMarks,
        3,
        TARGET_VECTOR_ALIGNMENT_ERROR_MM,
      );
      expect(noMarksAudit.passed).toBe(true);
      expect(noMarksAudit.maxDeltaMm).toBeLessThanOrEqual(0.01);

      // Optional: crop marks ON -> MediaBox expands around BleedBox + 8 corner segments outside bleed
      const withMarks = resolvePrintPageBoxes({
        trimWidthMm: widthMm,
        trimHeightMm: heightMm,
        includeCropMarks: true,
      });
      expect(withMarks.includeCropMarks).toBe(true);
      expect(withMarks.cropMarksPt).toHaveLength(8);
      expect(withMarks.mediaWidthPt).toBeGreaterThan(withMarks.bleedBoxPt[2]);
      expect(ptToMm(withMarks.trimOriginPt.x)).toBeCloseTo(9, 4); // 6mm mark margin + 3mm bleed
      expect(ptToMm(withMarks.trimOriginPt.y)).toBeCloseTo(9, 4);

      const [bL, bB, bR, bT] = withMarks.bleedBoxPt;
      for (const seg of withMarks.cropMarksPt) {
        expect(seg.strokeWidthPt).toBe(0.25);
        const isHorizontal = seg.y1 === seg.y2;
        const isVertical = seg.x1 === seg.x2;
        expect(isHorizontal || isVertical).toBe(true);
        // Segment stays inside MediaBox
        expect(Math.min(seg.x1, seg.x2)).toBeGreaterThanOrEqual(0);
        expect(Math.max(seg.x1, seg.x2)).toBeLessThanOrEqual(withMarks.mediaWidthPt);
        expect(Math.min(seg.y1, seg.y2)).toBeGreaterThanOrEqual(0);
        expect(Math.max(seg.y1, seg.y2)).toBeLessThanOrEqual(withMarks.mediaHeightPt);
        // Segment lies completely outside BleedBox (and therefore outside TrimBox)
        const outsideBleedX = Math.max(seg.x1, seg.x2) < bL || Math.min(seg.x1, seg.x2) > bR;
        const outsideBleedY = Math.max(seg.y1, seg.y2) < bB || Math.min(seg.y1, seg.y2) > bT;
        expect(outsideBleedX || outsideBleedY).toBe(true);
      }

      const withMarksAudit = auditPrintBoxBleed(
        withMarks,
        3,
        TARGET_VECTOR_ALIGNMENT_ERROR_MM,
      );
      expect(withMarksAudit.passed).toBe(true);
      expect(withMarksAudit.maxDeltaMm).toBeLessThanOrEqual(0.01);
    }
  });

  it('round-trips mmToPtExact and ptToMm without drift', () => {
    expect(mmToPt(3)).toBe(8.5);
    expect(ptToMm(mmToPtExact(185))).toBeCloseTo(185, 6);
    expect(ptToMm(mmToPtExact(290))).toBeCloseTo(290, 6);
  });
});

describe('@yunpu/book-engine alignmentAudit guards (<= 0.5 mm)', () => {
  const baseLeft: PageBoxSnapshotMm = {
    pageNo: 2,
    side: 'left',
    trimWidthMm: 185,
    trimHeightMm: 290,
    frameRectMm: { x: 0, y: 30, w: 155, h: 222 },
    innerRectMm: { x: 1.8, y: 31.8, w: 151.4, h: 218.4 },
    railRectMm: { x: 1.8, y: 31.8, w: 11.84, h: 218.4 },
    contentBoxMm: { x: 17.71, y: 35.87, w: 131.42, h: 210.26 },
  };

  const mirroredRight: PageBoxSnapshotMm = {
    pageNo: 3,
    side: 'right',
    trimWidthMm: 185,
    trimHeightMm: 290,
    frameRectMm: { x: 30, y: 30, w: 155, h: 222 },
    innerRectMm: { x: 31.8, y: 31.8, w: 151.4, h: 218.4 },
    railRectMm: { x: 171.36, y: 31.8, w: 11.84, h: 218.4 },
    contentBoxMm: { x: 35.87, y: 35.87, w: 131.42, h: 210.26 },
  };

  it('passes an exact mirrored spread with 0.00 mm error', () => {
    const report = auditSpreadBanxinAlignment(baseLeft, mirroredRight);
    expect(report.passed).toBe(true);
    expect(report.maxDeltaMm).toBe(0);
    expect(report.limitMm).toBe(DEFAULT_MAX_ALIGNMENT_ERROR_MM);
  });

  it('fails when banxin frame top drifts by more than 0.5 mm', () => {
    const driftedRight: PageBoxSnapshotMm = {
      ...mirroredRight,
      frameRectMm: { ...mirroredRight.frameRectMm, y: 30.8 },
    };
    const report = auditSpreadBanxinAlignment(baseLeft, driftedRight);
    expect(report.passed).toBe(false);
    expect(report.failures.some((f) => f.name === 'frame_top_alignment')).toBe(
      true,
    );
    expect(report.maxDeltaMm).toBeGreaterThan(0.5);
  });

  it('audits multi-column / lineage table rail & baseline alignment and catches > 0.5 mm drift', () => {
    const aligned = auditColumnBaselineAlignment([
      { columnIndex: 0, xMm: 20, widthMm: 35, topBaselineMm: 40, bottomBaselineMm: 245 },
      { columnIndex: 1, xMm: 59, widthMm: 35, topBaselineMm: 40.02, bottomBaselineMm: 244.98 },
      { columnIndex: 2, xMm: 98, widthMm: 35, topBaselineMm: 39.99, bottomBaselineMm: 245.01 },
    ]);
    expect(aligned.passed).toBe(true);
    expect(aligned.maxDeltaMm).toBeLessThanOrEqual(0.05);

    const drifted = auditColumnBaselineAlignment([
      { columnIndex: 0, xMm: 20, widthMm: 35, topBaselineMm: 40, bottomBaselineMm: 245 },
      { columnIndex: 1, xMm: 59, widthMm: 35, topBaselineMm: 40.75, bottomBaselineMm: 245 },
      { columnIndex: 2, xMm: 98.9, widthMm: 35, topBaselineMm: 40, bottomBaselineMm: 245 },
    ]);
    expect(drifted.passed).toBe(false);
    expect(drifted.failures.some((f) => f.name === 'col_1_top_baseline')).toBe(
      true,
    );
    expect(drifted.failures.some((f) => f.name === 'col_gap_1_uniformity')).toBe(
      true,
    );
  });
});
