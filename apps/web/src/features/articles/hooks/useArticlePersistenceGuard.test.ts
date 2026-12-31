import { describe, expect, it } from 'vitest';
import { shouldBlockArticleUnload } from './useArticlePersistenceGuard';

describe('shouldBlockArticleUnload', () => {
  it('returns false when clean and saved', () => {
    expect(
      shouldBlockArticleUnload({
        saveError: null,
        hasPendingEdit: false,
        hasFailedSave: false,
      }),
    ).toBe(false);
  });

  it('returns true when saveError, pending edit, or failed save exists', () => {
    expect(
      shouldBlockArticleUnload({
        saveError: 'Network error',
        hasPendingEdit: false,
        hasFailedSave: false,
      }),
    ).toBe(true);

    expect(
      shouldBlockArticleUnload({
        saveError: null,
        hasPendingEdit: true,
        hasFailedSave: false,
      }),
    ).toBe(true);

    expect(
      shouldBlockArticleUnload({
        saveError: null,
        hasPendingEdit: false,
        hasFailedSave: true,
      }),
    ).toBe(true);
  });
});
