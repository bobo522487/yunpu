import { describe, expect, it } from 'vitest';
import type { BookRecord } from '@/features/books/types';
import { pickLatestBook } from '../components/familyCoverPreview';

describe('FamilyHomePage', () => {
  it('pickLatestBook 仅返回最新一本谱书，空列表时返回 null', () => {
    expect(pickLatestBook([])).toBeNull();
    const older = {
      id: 'book-old',
      bookName: '旧谱',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    } as BookRecord;
    const newest = {
      id: 'book-new',
      bookName: '新谱',
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    } as BookRecord;
    expect(pickLatestBook([older, newest])?.id).toBe('book-new');
  });
});
