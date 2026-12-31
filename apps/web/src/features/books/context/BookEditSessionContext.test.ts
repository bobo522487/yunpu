import { describe, expect, it } from 'vitest';
import {
  bumpBookRevision,
  getBookRevision,
} from './BookEditSessionContext';

describe('BookEditSessionContext revision helpers', () => {
  it('increments revision strictly per bookId without affecting other books', () => {
    let revisions: Record<string, number> = {};
    expect(getBookRevision(revisions, 'book-a')).toBe(0);
    expect(getBookRevision(revisions, 'book-b')).toBe(0);

    revisions = bumpBookRevision(revisions, 'book-a');
    expect(getBookRevision(revisions, 'book-a')).toBe(1);
    expect(getBookRevision(revisions, 'book-b')).toBe(0);

    revisions = bumpBookRevision(revisions, 'book-a');
    revisions = bumpBookRevision(revisions, 'book-b');
    expect(getBookRevision(revisions, 'book-a')).toBe(2);
    expect(getBookRevision(revisions, 'book-b')).toBe(1);
  });

  it('ignores empty or nullish bookId safely', () => {
    const initial = { 'book-a': 3 };
    expect(bumpBookRevision(initial, '')).toBe(initial);
    expect(getBookRevision(initial, null)).toBe(0);
    expect(getBookRevision(initial, undefined)).toBe(0);
  });
});
