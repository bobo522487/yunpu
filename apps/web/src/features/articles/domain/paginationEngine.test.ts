import { describe, expect, it } from 'vitest';
import {
  computeNextPageCount,
  MAX_REFLOWS_PER_DOC,
  PaginationReflowEngine,
} from './paginationEngine';

describe('PaginationReflowEngine', () => {
  it('returns noop without consuming reflow budget when measured count matches current count', () => {
    const engine = new PaginationReflowEngine();

    for (let i = 0; i < MAX_REFLOWS_PER_DOC + 4; i += 1) {
      expect(engine.evaluate(2, 2)).toEqual({
        action: 'noop',
        pageCount: 2,
        locked: false,
      });
    }

    // Budget is still intact for a real page expansion.
    expect(engine.evaluate(2, 3)).toEqual({
      action: 'apply',
      pageCount: 3,
      locked: false,
    });
  });

  it('converges on A -> B -> A oscillation to max(A, B) and unlocks on mediaLoaded / fontsReady / docChanged', () => {
    const engine = new PaginationReflowEngine();

    // 2 -> 3 -> 2 oscillation
    expect(engine.evaluate(2, 3)).toEqual({
      action: 'apply',
      pageCount: 3,
      locked: false,
    });
    expect(engine.evaluate(3, 2)).toEqual({
      action: 'apply',
      pageCount: 2,
      locked: false,
    });
    // Back at 2 wanting to go to 3: allow one final step to stable max (3)
    expect(engine.evaluate(2, 3)).toEqual({
      action: 'apply',
      pageCount: 3,
      locked: false,
    });
    // Now at 3 wanting to drop back to 2: lock and hold at 3
    expect(engine.evaluate(3, 2)).toEqual({
      action: 'noop',
      pageCount: 3,
      locked: true,
    });
    expect(engine.isLocked()).toBe(true);

    // Media load re-arms the engine for a legitimate post-image reflow
    engine.reset('mediaLoaded');
    expect(engine.isLocked()).toBe(false);
    expect(engine.evaluate(3, 4)).toEqual({
      action: 'apply',
      pageCount: 4,
      locked: false,
    });

    // Fonts ready and docChanged also unlock after exhaustion
    engine.reset('fontsReady');
    expect(engine.isLocked()).toBe(false);
    engine.reset('docChanged');
    expect(engine.isLocked()).toBe(false);
  });

  it('enforces a single unified per-document reflow budget', () => {
    const engine = new PaginationReflowEngine();
    for (let i = 1; i <= MAX_REFLOWS_PER_DOC; i += 1) {
      expect(engine.evaluate(i, i + 1)).toEqual({
        action: 'apply',
        pageCount: i + 1,
        locked: false,
      });
    }

    expect(engine.evaluate(MAX_REFLOWS_PER_DOC + 1, MAX_REFLOWS_PER_DOC + 2)).toEqual({
      action: 'noop',
      pageCount: MAX_REFLOWS_PER_DOC + 1,
      locked: true,
    });

    engine.reset('configChanged');
    expect(engine.evaluate(MAX_REFLOWS_PER_DOC + 1, MAX_REFLOWS_PER_DOC + 2)).toEqual({
      action: 'apply',
      pageCount: MAX_REFLOWS_PER_DOC + 2,
      locked: false,
    });
  });

  it('combines zoom-aware DOM measurement with reflow decision via evaluateMeasurement', () => {
    const engine = new PaginationReflowEngine();
    const decision = engine.evaluateMeasurement(1, {
      currentPageCount: 1,
      pageContentAreaHeight: 940,
      visualScale: 1.25,
      lastElementBottom: 1950,
      lastBreakerBottom: 1000,
      breakerTops: [960],
    });

    expect(decision).toEqual({
      action: 'apply',
      pageCount: 2,
      locked: false,
    });
    expect(
      computeNextPageCount({
        currentPageCount: 2,
        pageContentAreaHeight: 940,
        visualScale: 1.25,
        lastElementBottom: 1950,
        lastBreakerBottom: 2000,
        breakerTops: [960, 1980],
      }),
    ).toBe(2);
  });
});
