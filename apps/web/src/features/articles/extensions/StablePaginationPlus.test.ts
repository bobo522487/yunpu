import { describe, expect, it } from 'vitest';
import { PaginationOscillationGuard } from './StablePaginationPlus';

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
