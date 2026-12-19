import { Plugin, PluginKey } from '@tiptap/pm/state';
import { PaginationPlus } from 'tiptap-pagination-plus';

export const PAGINATION_COUNT_META_KEY = 'PAGE_COUNT_META_KEY';
export const PAGINATION_SYNC_META_KEY = 'paginationSync';
export const PAGINATION_RESET_META_KEY = 'paginationReset';

const MAX_REFLOWS_PER_DOC = 8;

/**
 * Pure hysteresis & circuit-breaker guard for PaginationPlus page-count reflows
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
   *   then locks until the next real document edit or layout change.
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

const oscillationGuardKey = new PluginKey('stablePaginationOscillationGuard');

/**
 * Wraps `tiptap-pagination-plus` with an oscillation circuit-breaker plugin
 * while preserving the exact extension name (`PaginationPlus`) and all commands.
 */
export const StablePaginationPlus = PaginationPlus.extend({
  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? [];
    const guard = new PaginationOscillationGuard();
    const editor = this.editor;

    const guardPlugin = new Plugin({
      key: oscillationGuardKey,
      filterTransaction(tr) {
        if (tr.docChanged || tr.getMeta(PAGINATION_RESET_META_KEY)) {
          guard.reset();
          return true;
        }
        const isPaginationReflow =
          tr.getMeta(PAGINATION_COUNT_META_KEY) !== undefined ||
          tr.getMeta(PAGINATION_SYNC_META_KEY) !== undefined;
        if (!isPaginationReflow) {
          return true;
        }
        if (editor.isDestroyed) {
          return false;
        }
        const domCount = Math.max(
          1,
          editor.view.dom.querySelectorAll('.rm-page-break').length,
        );
        return guard.shouldAllowReflow(domCount);
      },
    });

    return [guardPlugin, ...parentPlugins];
  },
});
