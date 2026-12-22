import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { resolveArticleSheetSpec } from '../domain/articleBookLayout';
import {
  computeNextPageCount,
  PaginationOscillationGuard,
  resolvePageFloatGutterInsets,
} from './StablePaginationPlus';

describe('computeNextPageCount (ADR-0133 Rev 2)', () => {
  it('divides getBoundingClientRect deltas by CSS zoom scale (1.25x) so pages are not over-allocated', () => {
    // Unscaled content area is 940px. Content overflows by 760px logical.
    // Under zoom=1.25, getBoundingClientRect reports 760 * 1.25 = 950px.
    // Upstream PaginationPlus computed Math.ceil(950 / 940) = 2 (jumping 1 -> 3).
    // Zoom-aware computation divides by 1.25 -> 760 / 940 -> adds exactly 1 page (1 -> 2).
    const next = computeNextPageCount({
      currentPageCount: 1,
      pageContentAreaHeight: 940,
      visualScale: 1.25,
      lastElementBottom: 1950,
      lastBreakerBottom: 1000,
      breakerTops: [960],
    });
    expect(next).toBe(2);
  });

  it('shrinks by (breakersBelowContent - 1) instead of deleting the last occupied page', () => {
    // 3 pages exist, content ends on page 2 (above breaker #2 and breaker #3).
    // 2 breakers are below content, but breaker #2 belongs to occupied page 2!
    // Must shrink from 3 -> 2 (NOT 3 -> 1, which caused the 1 <-> 3 infinite loop).
    const next = computeNextPageCount({
      currentPageCount: 3,
      pageContentAreaHeight: 940,
      visualScale: 1,
      lastElementBottom: 1500,
      lastBreakerBottom: 3100,
      breakerTops: [980, 2028, 3076],
    });
    expect(next).toBe(2);
  });

  it('shrinks from 3 pages to 1 page when pages 2 and 3 are both completely empty', () => {
    const next = computeNextPageCount({
      currentPageCount: 3,
      pageContentAreaHeight: 940,
      visualScale: 1.25,
      lastElementBottom: 600,
      lastBreakerBottom: 3875,
      breakerTops: [1225, 2535, 3845],
    });
    expect(next).toBe(1);
  });

  it('ignores sub-pixel zoom rounding overshoot within 2px logical tolerance', () => {
    const next = computeNextPageCount({
      currentPageCount: 2,
      pageContentAreaHeight: 940,
      visualScale: 1.25,
      lastElementBottom: 2002, // 1.6px logical overshoot
      lastBreakerBottom: 2000,
      breakerTops: [980, 1960],
    });
    expect(next).toBe(2);
  });

  it('keeps current page count stable when content fits on the final page', () => {
    const next = computeNextPageCount({
      currentPageCount: 2,
      pageContentAreaHeight: 940,
      visualScale: 0.75,
      lastElementBottom: 1200,
      lastBreakerBottom: 1550,
      breakerTops: [735, 1521],
    });
    expect(next).toBe(2);
  });
});

describe('PaginationOscillationGuard (ADR-0133)', () => {
  it('allows monotonic page count growth and shrink without locking', () => {
    const guard = new PaginationOscillationGuard();
    expect(guard.shouldAllowReflow(1)).toBe(true);
    expect(guard.shouldAllowReflow(2)).toBe(true);
    expect(guard.shouldAllowReflow(3)).toBe(true);
    expect(guard.isLocked()).toBe(false);

    guard.reset();
    expect(guard.shouldAllowReflow(4)).toBe(true);
    expect(guard.shouldAllowReflow(3)).toBe(true);
    expect(guard.shouldAllowReflow(2)).toBe(true);
    expect(guard.isLocked()).toBe(false);
  });

  it('detects N -> N+1 -> N oscillation, steps once to max(N, N+1), and locks', () => {
    const guard = new PaginationOscillationGuard();
    expect(guard.shouldAllowReflow(2)).toBe(true);
    expect(guard.shouldAllowReflow(3)).toBe(true);
    // Reversal back to 2: permits one final step toward stable max (3)
    expect(guard.shouldAllowReflow(2)).toBe(true);
    // Once back at 3 (or any further reflow), locks and blocks further dispatches
    expect(guard.shouldAllowReflow(3)).toBe(false);
    expect(guard.isLocked()).toBe(true);
    expect(guard.shouldAllowReflow(2)).toBe(false);
  });

  it('locks immediately if oscillation revisits the higher count (3 -> 2 -> 3)', () => {
    const guard = new PaginationOscillationGuard();
    expect(guard.shouldAllowReflow(3)).toBe(true);
    expect(guard.shouldAllowReflow(2)).toBe(true);
    // Revisit at higher count 3: already at stable max, lock immediately
    expect(guard.shouldAllowReflow(3)).toBe(false);
    expect(guard.isLocked()).toBe(true);
  });

  it('locks after exceeding per-document reflow budget and unlocks on reset()', () => {
    const guard = new PaginationOscillationGuard();
    for (let i = 0; i < 8; i += 1) {
      expect(guard.shouldAllowReflow(2)).toBe(true);
    }
    expect(guard.shouldAllowReflow(2)).toBe(false);
    expect(guard.isLocked()).toBe(true);

    guard.reset();
    expect(guard.isLocked()).toBe(false);
    expect(guard.shouldAllowReflow(2)).toBe(true);
  });
});

describe('resolvePageFloatGutterInsets (ADR-0134 Rev 3)', () => {
  it('alternates left/right float gutter widths across odd and even pages for hardcover and thread bindings', () => {
    const hardcover = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    });
    // Hardcover odd page (index 0, 2): Banxin on left -> extra gutter on right (spine side)
    expect(resolvePageFloatGutterInsets(0, hardcover)).toEqual({
      leftPx: 0,
      rightPx: hardcover.oddExtraMarginRight,
    });
    expect(hardcover.oddExtraMarginRight).toBeGreaterThan(0);
    // Hardcover even page (index 1, 3): Banxin on right -> extra gutter on left (spine side)
    expect(resolvePageFloatGutterInsets(1, hardcover)).toEqual({
      leftPx: hardcover.evenExtraMarginLeft,
      rightPx: 0,
    });
    expect(resolvePageFloatGutterInsets(2, hardcover)).toEqual(
      resolvePageFloatGutterInsets(0, hardcover),
    );

    const thread = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      headerStyle: 'style_1',
    });
    // Thread odd page (index 0): Banxin on right -> extra gutter on left (spine side = 68px)
    expect(resolvePageFloatGutterInsets(0, thread)).toEqual({
      leftPx: 68,
      rightPx: 0,
    });
    // Thread even page (index 1): Banxin on left -> extra gutter on right (spine side = 68px)
    expect(resolvePageFloatGutterInsets(1, thread)).toEqual({
      leftPx: 0,
      rightPx: 68,
    });
  });
});
