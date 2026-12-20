/**
 * Pure horizontal pagination measurement & anti-oscillation state machine
 * (ADR-0133 Rev 2). Zero DOM or ProseMirror dependencies so the full reflow
 * lifecycle is deterministic and testable in-process.
 */

export const MAX_REFLOWS_PER_DOC = 8;
export const LAYOUT_TOLERANCE_PX = 2;

export interface PageCountMeasurement {
  currentPageCount: number;
  pageContentAreaHeight: number;
  /** Effective visual scale factor (e.g. 1.25 under CSS zoom: 1.25). Defaults to 1. */
  visualScale?: number;
  /** Bottom viewport coordinate of the last content element in editorDom. */
  lastElementBottom: number;
  /** Bottom viewport coordinate of the last .breaker element. */
  lastBreakerBottom: number;
  /** Top viewport coordinates of all .breaker elements in DOM order. */
  breakerTops: number[];
}

export type PaginationResetReason =
  | 'docChanged'
  | 'configChanged'
  | 'mediaLoaded'
  | 'fontsReady';

export interface PaginationReflowDecision {
  action: 'noop' | 'apply';
  pageCount: number;
  locked: boolean;
}

/**
 * Computes the next stable page count from DOM measurements (ADR-0133 Rev 2).
 * Fixes two upstream `tiptap-pagination-plus` bugs:
 * 1. Divides `getBoundingClientRect()` deltas by the effective CSS `zoom`/scale
 *    so zoomed viewports (e.g. default 125%) never over-allocate pages.
 * 2. Subtracts `(breakersBelowContent - 1)` when shrinking instead of
 *    `breakersBelowContent`, because the last occupied page's own `.breaker`
 *    always sits below `lastElementBottom` (preventing 1 <-> 3 infinite loops).
 */
export function computeNextPageCount(measurement: PageCountMeasurement): number {
  const current = Math.max(1, Math.floor(measurement.currentPageCount));
  const logicalContentArea = Math.max(1, measurement.pageContentAreaHeight);
  const scale =
    measurement.visualScale &&
    Number.isFinite(measurement.visualScale) &&
    measurement.visualScale > 0
      ? measurement.visualScale
      : 1;

  const lastPageGapLogical =
    (measurement.lastElementBottom - measurement.lastBreakerBottom) / scale;

  if (lastPageGapLogical > LAYOUT_TOLERANCE_PX) {
    const addPages = Math.ceil(lastPageGapLogical / logicalContentArea);
    return current + addPages;
  }

  const breakersBelowContent = measurement.breakerTops.filter(
    (breakerTop) =>
      (breakerTop - measurement.lastElementBottom) / scale > LAYOUT_TOLERANCE_PX,
  ).length;

  // The last occupied page naturally has 1 breaker below its final element;
  // only surplus breakers beyond that represent truly empty trailing pages.
  const removableEmptyPages = Math.max(0, breakersBelowContent - 1);
  return Math.max(1, current - removableEmptyPages);
}

/**
 * Pure hysteresis & circuit-breaker guard for pagination page-count reflows
 * (ADR-0133). Prevents 60fps N <-> N+1 oscillation loops when tall flex blocks
 * (such as images near page breaks) shift across float `.breaker` spacers.
 */
export class PaginationOscillationGuard {
  private recentCounts: number[] = [];
  private reflowCount = 0;
  private locked = false;
  private targetLockCount: number | null = null;

  reset(): void {
    this.recentCounts = [];
    this.reflowCount = 0;
    this.locked = false;
    this.targetLockCount = null;
  }

  isLocked(): boolean {
    return this.locked;
  }

  /**
   * Evaluates whether a pagination-only reflow transaction should proceed given
   * the current rendered DOM page count.
   * - Monotonic growth (1 -> 2 -> 3) or shrink (3 -> 2) is always allowed.
   * - Reversal on the same document (e.g. 2 -> 3 -> 2) triggers hysteresis:
   *   allows stepping up to max(2, 3) once if currently on the lower count,
   *   then locks until the next real document edit, layout change, or media/font load.
   */
  shouldAllowReflow(currentDomPageCount: number): boolean {
    const count = Math.max(1, Math.floor(currentDomPageCount));
    if (this.locked) {
      return false;
    }

    if (this.targetLockCount !== null) {
      if (count >= this.targetLockCount) {
        this.locked = true;
        return false;
      }
      // Allow one step to reach the higher stable page count, then lock.
      this.locked = true;
      return true;
    }

    this.reflowCount += 1;
    if (this.reflowCount > MAX_REFLOWS_PER_DOC) {
      this.locked = true;
      return false;
    }

    const last = this.recentCounts[this.recentCounts.length - 1];
    if (last !== count) {
      this.recentCounts.push(count);
    }

    // Detect A -> B -> A oscillation (or any revisit of a prior count on same doc)
    if (this.recentCounts.length >= 3) {
      const len = this.recentCounts.length;
      const a = this.recentCounts[len - 3];
      const b = this.recentCounts[len - 2];
      const c = this.recentCounts[len - 1];
      if (a === c && a !== b) {
        const stableMax = Math.max(a, b);
        this.targetLockCount = stableMax;
        if (count >= stableMax) {
          this.locked = true;
          return false;
        }
        // Currently at the lower count; permit one final reflow toward stableMax.
        return true;
      }
    }

    return true;
  }
}

/**
 * Single authoritative horizontal pagination decision engine combining
 * zoom-aware page calculation with unified oscillation hysteresis and reflow budgeting.
 */
export class PaginationReflowEngine {
  private readonly guard = new PaginationOscillationGuard();

  reset(_reason?: PaginationResetReason): void {
    this.guard.reset();
  }

  isLocked(): boolean {
    return this.guard.isLocked();
  }

  evaluate(
    currentPageCount: number,
    measuredNextCount: number,
  ): PaginationReflowDecision {
    const current = Math.max(1, Math.floor(currentPageCount));
    const next = Math.max(1, Math.floor(measuredNextCount));

    if (next === current) {
      return {
        action: 'noop',
        pageCount: current,
        locked: this.guard.isLocked(),
      };
    }

    if (!this.guard.shouldAllowReflow(current)) {
      return {
        action: 'noop',
        pageCount: current,
        locked: this.guard.isLocked(),
      };
    }

    return {
      action: 'apply',
      pageCount: next,
      locked: this.guard.isLocked(),
    };
  }

  evaluateMeasurement(
    currentPageCount: number,
    measurement: PageCountMeasurement,
  ): PaginationReflowDecision {
    const nextCount = computeNextPageCount(measurement);
    return this.evaluate(currentPageCount, nextCount);
  }
}
