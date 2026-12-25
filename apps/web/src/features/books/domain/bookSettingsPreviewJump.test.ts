import { describe, expect, it } from 'vitest';
import {
  isPreviewOnCoverOrBackMatter,
  resolveTargetPreviewPageForSettingsFocus,
} from './bookSettingsPreviewJump';
import {
  parseBookWorkspaceSearch,
  resolveBookWorkspacePanel,
} from './bookWorkspaceStep';

const SAMPLE_PAGES = [
  { type: 'cover' },
  { type: 'cover_inside' },
  { type: 'title_page' },
  { type: 'copyright' },
  { type: 'toc' },
  { type: 'article' },
  { type: 'lineage_index' },
  { type: 'lineage_tree' },
  { type: 'lineage_table' },
  { type: 'back_cover_inside' },
  { type: 'back_cover' },
] as const;

describe('bookSettingsPreviewJump', () => {
  it('maps cover/front-matter/layout/back-matter focuses to exact 1-based physical pages', () => {
    expect(resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'cover')).toBe(1);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'cover_inside_title'),
    ).toBe(3);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'toc'),
    ).toBe(5);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'copyright_toc'),
    ).toBe(4);
    expect(resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'prose')).toBe(6);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'lineage_index'),
    ).toBe(7);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'lineage_tree'),
    ).toBe(8);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'lineage_table'),
    ).toBe(9);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'back_cover_inside'),
    ).toBe(10);
    expect(
      resolveTargetPreviewPageForSettingsFocus(SAMPLE_PAGES, 'back_cover'),
    ).toBe(11);
  });

  it('falls back gracefully when lineage pages are absent', () => {
    const coverAndArticleOnly = [
      { type: 'cover' },
      { type: 'article' },
      { type: 'back_cover' },
    ] as const;
    expect(
      resolveTargetPreviewPageForSettingsFocus(coverAndArticleOnly, 'lineage_tree'),
    ).toBe(2);
    expect(
      resolveTargetPreviewPageForSettingsFocus([], 'cover'),
    ).toBeNull();
  });

  it('detects whether active preview pages are on cover/back matter', () => {
    expect(isPreviewOnCoverOrBackMatter(SAMPLE_PAGES, [1])).toBe(true);
    expect(isPreviewOnCoverOrBackMatter(SAMPLE_PAGES, [2, 3])).toBe(true);
    expect(isPreviewOnCoverOrBackMatter(SAMPLE_PAGES, [10, 11])).toBe(true);
    expect(isPreviewOnCoverOrBackMatter(SAMPLE_PAGES, [6, 7])).toBe(false);
  });
});

describe('bookWorkspaceStep panel parsing', () => {
  it('defaults panel to content and parses valid cover/content/layout panels', () => {
    expect(resolveBookWorkspacePanel(undefined)).toBe('content');
    expect(resolveBookWorkspacePanel('invalid')).toBe('content');
    expect(resolveBookWorkspacePanel('cover')).toBe('cover');
    expect(resolveBookWorkspacePanel('layout')).toBe('layout');

    expect(
      parseBookWorkspaceSearch({ book: 'b1', panel: 'layout' }),
    ).toEqual({ book: 'b1', panel: 'layout' });
    expect(
      parseBookWorkspaceSearch({ book: 'b1', panel: 'unknown' }),
    ).toEqual({ book: 'b1' });
  });
});
