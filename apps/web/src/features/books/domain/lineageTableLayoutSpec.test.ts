import { describe, expect, it } from 'vitest';
import type { RegisterTypographyMetrics } from './bookTextMeasurer';
import {
  MODERN_TABLE_COL_PERCENT_STRINGS,
  MODERN_TABLE_COL_RATIOS,
  SU_VERTICAL_FLOW_BOTTOM_RESERVE_PX,
  annotatePageSpouseMerges,
  buildFallbackRegisterSpans,
  estimateFallbackRegisterLines,
  groupAtomicRegisterBlocks,
  isAtomicSpouseFollower,
  resolveModernTableGeometry,
  resolveSuVerticalFlowGeometry,
} from './lineageTableLayoutSpec';

const SAMPLE_TYPO: RegisterTypographyMetrics = {
  bodyFontFamily: 'serif',
  bodyFontPx: 16,
  bodyFontPt: 12,
  nameFontFamily: 'serif',
  nameFontPx: 16,
  headingFontFamily: 'serif',
  headingFontPx: 16,
  plaqueFontPx: 16,
  titleFontFamily: 'serif',
  titleFontPx: 24,
  lineHeight: 1.5,
};

describe('lineageTableLayoutSpec', () => {
  describe('resolveModernTableGeometry', () => {
    it('computes 12:16:72 column geometry, padding, and plaque height matching ADR-0230', () => {
      const geo = resolveModernTableGeometry(
        { x: 40, y: 60, w: 600, h: 900 },
        SAMPLE_TYPO,
        { generationTitleBorderStyle: 'style_1', hasTitle: true },
      );

      expect(MODERN_TABLE_COL_RATIOS).toEqual({ col1: 0.12, col2: 0.16, col3: 0.72 });
      expect(MODERN_TABLE_COL_PERCENT_STRINGS).toEqual({
        col1: '12%',
        col2: '16%',
        col3: '72%',
      });
      expect(geo.col1W).toBe(72);
      expect(geo.col2W).toBe(96);
      expect(geo.col3W).toBe(432);
      expect(geo.col1X).toBe(40);
      expect(geo.col2X).toBe(112);
      expect(geo.col3X).toBe(208);
      expect(geo.padX).toBe(10);
      expect(geo.padY).toBe(8);
      expect(geo.titleRowH).toBe(Math.round(24 * 1.9));
      expect(geo.pageTopReserveH).toBe(geo.titleRowH + 2);
      expect(geo.plaqueH).toBe(Math.round(16 * 1.95));
      expect(geo.genRowH).toBe(geo.plaqueH + Math.round(8 * 1.3));
      expect(geo.chartRefFont).toBe(Math.round(16 * 0.72));
    });

    it('uses compact plaque height when generationTitleBorderStyle is none and omits titleRowH when hasTitle is false', () => {
      const geo = resolveModernTableGeometry(
        { w: 600, h: 900 },
        SAMPLE_TYPO,
        { generationTitleBorderStyle: 'none', hasTitle: false },
      );

      expect(geo.titleRowH).toBe(0);
      expect(geo.pageTopReserveH).toBe(2);
      expect(geo.plaqueH).toBe(Math.round(16 * 1.55));
    });
  });

  describe('resolveSuVerticalFlowGeometry', () => {
    it('keeps 12px bottom reserve and shared colGap between pagination and PDF', () => {
      const withTitle = resolveSuVerticalFlowGeometry(
        { y: 50, w: 600, h: 900 },
        SAMPLE_TYPO,
        true,
      );
      expect(SU_VERTICAL_FLOW_BOTTOM_RESERVE_PX).toBe(12);
      expect(withTitle.titleReserveH).toBe(Math.round(24 * 1.6));
      expect(withTitle.topY).toBe(50 + withTitle.titleReserveH);
      expect(withTitle.colGap).toBe(8);
      expect(withTitle.usableColH).toBe(900 - withTitle.titleReserveH - 12);
      expect(withTitle.renderColH).toBe(900 - withTitle.titleReserveH - 12);

      const withoutTitle = resolveSuVerticalFlowGeometry(
        { y: 50, w: 600, h: 900 },
        SAMPLE_TYPO,
        false,
      );
      expect(withoutTitle.titleReserveH).toBe(0);
      expect(withoutTitle.topY).toBe(58);
      expect(withoutTitle.renderColH).toBe(900 - 8 - 12);
    });
  });

  describe('atomic spouse grouping and page merge annotation', () => {
    const entries = [
      { id: 'p1', generation: 1, isSpouseRow: false, branchHeader: null },
      { id: 's1', generation: 1, isSpouseRow: true, branchHeader: null },
      { id: 's2', generation: 1, isSpouseRow: true, branchHeader: null },
      { id: 'p2', generation: 1, isSpouseRow: false, branchHeader: null },
      { id: 's3', generation: 2, isSpouseRow: true, branchHeader: null },
      { id: 'p3', generation: 2, isSpouseRow: false, branchHeader: null },
      { id: 's4', generation: 2, isSpouseRow: true, branchHeader: '长房' },
    ];

    it('groups same-generation following spouse rows without branchHeader into atomic blocks', () => {
      expect(isAtomicSpouseFollower(entries[0]!, entries[1]!)).toBe(true);
      expect(isAtomicSpouseFollower(entries[3]!, entries[4]!)).toBe(false);
      expect(isAtomicSpouseFollower(entries[5]!, entries[6]!)).toBe(false);

      const blocks = groupAtomicRegisterBlocks(entries);
      expect(blocks.map((b) => b.map((e) => e.id))).toEqual([
        ['p1', 's1', 's2'],
        ['p2'],
        ['s3'],
        ['p3'],
        ['s4'],
      ]);
    });

    it('degrades oversized atomic blocks to single-entry blocks when exceeding maxBlockHeight', () => {
      const blocks = groupAtomicRegisterBlocks(entries.slice(0, 4), {
        maxBlockHeight: 200,
        estimateEntryHeight: () => 80,
      });
      // ['p1', 's1', 's2'] = 240 > 200 -> degraded into 3 single rows
      expect(blocks.map((b) => b.map((e) => e.id))).toEqual([
        ['p1'],
        ['s1'],
        ['s2'],
        ['p2'],
      ]);
    });

    it('annotates col1RowSpan and follower flags identically for HTML and PDF', () => {
      const annotated = annotatePageSpouseMerges([
        { id: 'p1', isSpouseRow: false },
        { id: 's1', isSpouseRow: true },
        { id: 's2', isSpouseRow: true },
        { id: 'p2', isSpouseRow: false },
      ]);

      expect(
        annotated.map((r) => ({
          id: r.entry.id,
          follower: r.isMergedSpouseFollower,
          span: r.col1RowSpan,
          nextSpouse: r.nextIsMergedSpouse,
        })),
      ).toEqual([
        { id: 'p1', follower: false, span: 3, nextSpouse: true },
        { id: 's1', follower: true, span: 1, nextSpouse: true },
        { id: 's2', follower: true, span: 1, nextSpouse: false },
        { id: 'p2', follower: false, span: 1, nextSpouse: false },
      ]);
    });
  });

  describe('fallback biography spans and line estimation', () => {
    it('builds father, spouse, and children spans with page references', () => {
      const spans = buildFallbackRegisterSpans({
        isSpouseRow: false,
        fatherName: '陈文祥',
        rank: '长子',
        fatherCompactPageNo: '12',
        spouseFallback: { prefix: '配', names: '王氏' },
        sons: [{ name: '陈甲', annotation: '字子安', compactPageNo: '15' }],
        sonsCountLabel: '子一',
        daughters: [{ name: '陈乙' }],
        daughtersCountLabel: '女一',
      });

      const joined = spans.map((s) => s.text).join('');
      expect(joined).toBe('陈文祥长子 ☞12\n配 王氏\n子一 陈甲（字子安） ☞15  女一 陈乙');
      expect(spans.filter((s) => s.isPageRef).map((s) => s.text)).toEqual([
        '☞12',
        '☞15',
      ]);
    });

    it('estimates fallback lines consistently with the 3-part structure', () => {
      const lines = estimateFallbackRegisterLines(
        {
          isSpouseRow: false,
          fatherName: '陈文祥',
          spousesText: '王氏',
          childrenRefs: [{ name: '陈甲', annotation: '长子', pageRef: '☞15' }],
        },
        20,
        (text) => text.length,
      );
      expect(lines).toBe(3);
    });
  });
});
