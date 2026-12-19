import { describe, expect, it } from 'vitest';
import {
  computeNextPageCount,
  PaginationOscillationGuard,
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
