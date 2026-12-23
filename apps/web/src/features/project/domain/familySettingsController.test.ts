import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import {
  computeBookSpreadStageMetrics,
  computeSpreadDirectionSteps,
} from '../../books/components/ScaledBookSpreadFrame';
import { BOOK_STYLE_PRESETS } from '../../books/domain/bookLayoutPresets';
import {
  applyBookStylePreset,
  applyPageBgImage,
  applyPageBgMode,
  clampSplitPercent,
  formatDefaultBookFormatLabel,
  resolveLayoutSectionInteractSpread,
  resolveTopTabChangeSpread,
} from './familySettingsController';

describe('familySettingsController & spread stage metrics (Candidate 08)', () => {
  it('maps canonical BOOK_PAPER_SIZES to accurate format labels', () => {
    expect(formatDefaultBookFormatLabel('thread_185x290')).toBe(
      '线装（185×290mm）',
    );
    expect(formatDefaultBookFormatLabel('d16_210x285')).toBe(
      '大16开（210×285mm）',
    );
    expect(formatDefaultBookFormatLabel('unknown')).toBe('16开');
    expect(formatDefaultBookFormatLabel('k16_185x260')).toBe(
      '小16开（185×260mm）',
    );
  });

  it('updates page background mode/image per page without clobbering siblings', () => {
    const withCover = applyPageBgImage(
      DEFAULT_FAMILY_LAYOUT,
      'cover',
      'https://example.com/cover.png',
    );
    const withTitleMode = applyPageBgMode(withCover, 'title_page', 'custom');
    expect(withTitleMode.frontMatterDefaults?.customPageImages).toEqual({
      cover: 'https://example.com/cover.png',
    });
    expect(withTitleMode.frontMatterDefaults?.customPageBgModes).toEqual({
      cover: 'custom',
      title_page: 'custom',
    });

    const clearedCover = applyPageBgImage(withTitleMode, 'cover', undefined);
    expect(clearedCover.frontMatterDefaults?.customPageImages).toEqual({});
    expect(clearedCover.frontMatterDefaults?.customPageBgModes?.title_page).toBe(
      'custom',
    );
  });

  it('preserves custom custody summary when switching presets', () => {
    const modernPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'modern_double',
    )!;
    const withDefault = applyBookStylePreset(
      DEFAULT_FAMILY_LAYOUT,
      modernPreset,
      '内部资料·妥善珍藏',
    );
    expect(withDefault.frontMatterDefaults?.summary).toBe('内部资料·妥善珍藏');
    expect(withDefault.showBackCoverCustodyNote).toBe(true);

    const customSummaryState = {
      ...DEFAULT_FAMILY_LAYOUT,
      frontMatterDefaults: { summary: '宗祠秘藏·严禁外传' },
    };
    const preserved = applyBookStylePreset(
      customSummaryState,
      modernPreset,
      '内部资料·妥善珍藏',
    );
    expect(preserved.frontMatterDefaults?.summary).toBe('宗祠秘藏·严禁外传');
  });

  it('clamps split percent and resolves tab/section spreads consistently', () => {
    expect(clampSplitPercent(10)).toBe(30);
    expect(clampSplitPercent(95)).toBe(70);
    expect(clampSplitPercent(Number.NaN)).toBe(50);

    expect(resolveTopTabChangeSpread('front_matter', 'lineage_tree')).toBe(
      'cover',
    );
    expect(resolveTopTabChangeSpread('layout', 'cover')).toBe('lineage_tree');
    expect(resolveTopTabChangeSpread('layout', 'lineage_table')).toBe(
      'lineage_table',
    );
    expect(resolveLayoutSectionInteractSpread('general', 'cover')).toBe(
      'copyright_toc',
    );
    expect(resolveLayoutSectionInteractSpread('biography', 'cover')).toBe(
      'lineage_table',
    );
  });

  it('computes shared spread direction steps and fit scale metrics', () => {
    expect(computeSpreadDirectionSteps('right')).toEqual({
      leftDelta: 1,
      rightDelta: -1,
    });
    expect(computeSpreadDirectionSteps('left')).toEqual({
      leftDelta: -1,
      rightDelta: 1,
    });
    const metrics = computeBookSpreadStageMetrics({
      stageWidth: 800,
      stageHeight: 600,
      basePageWidth: 400,
      paperWidthMm: 210,
      paperHeightMm: 285,
      padding: 24,
      maxScale: 0.92,
    });
    expect(metrics.basePageH).toBe(543);
    expect(metrics.fitScale).toBeGreaterThan(0.8);
    expect(metrics.fitScale).toBeLessThanOrEqual(0.92);
  });
});
