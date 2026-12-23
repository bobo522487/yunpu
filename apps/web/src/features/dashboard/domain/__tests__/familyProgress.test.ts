import { describe, expect, it } from 'vitest';
import {
  deriveFamilyProgress,
  formatFamilyProgressStats,
} from '../familyProgress';

describe('deriveFamilyProgress (ADR-0174)', () => {
  it('guides writers with 0 persons to add the first ancestor or share census QR', () => {
    const res = deriveFamilyProgress({
      personCount: 0,
      lineageCount: 0,
      articleCount: 0,
      bookCount: 0,
      canWrite: true,
    });

    expect(res.stage).toBe('empty_family');
    expect(res.completedSteps).toBe(0);
    expect(res.primaryAction.to).toBe('/projects/$projectId/lineage');
    expect(res.primaryAction.label).toContain('始祖');
    expect(res.secondaryAction?.to).toBe('/projects/$projectId/census');
  });

  it('guides writers with persons but 0 books to one-click generate their first book', () => {
    const res = deriveFamilyProgress({
      personCount: 42,
      lineageCount: 2,
      articleCount: 0,
      bookCount: 0,
      canWrite: true,
    });

    expect(res.stage).toBe('ready_for_book');
    expect(res.completedSteps).toBe(1);
    expect(res.primaryAction.to).toBe('/projects/$projectId/books');
    expect(res.primaryAction.label).toContain('一键生成第一本谱书');
    expect(res.secondaryAction?.to).toBe('/projects/$projectId/articles');
  });

  it('guides writers with books to preview/publish and surfaces pending census count', () => {
    const res = deriveFamilyProgress({
      personCount: 120,
      lineageCount: 3,
      articleCount: 5,
      bookCount: 2,
      pendingCensusCount: 4,
      canWrite: true,
    });

    expect(res.stage).toBe('ready_to_publish');
    expect(res.completedSteps).toBe(3);
    expect(res.percent).toBe(100);
    expect(res.primaryAction.to).toBe('/projects/$projectId/books');
    expect(res.secondaryAction?.to).toBe('/projects/$projectId/census');
    expect(res.secondaryAction?.label).toContain('4');
  });

  it('gives read-only viewers safe reading actions instead of editing CTAs', () => {
    const res = deriveFamilyProgress({
      personCount: 30,
      lineageCount: 1,
      articleCount: 2,
      bookCount: 1,
      canWrite: false,
    });

    expect(res.stage).toBe('viewer');
    expect(res.primaryAction.to).toBe('/projects/$projectId/books');
    expect(res.primaryAction.label).toContain('翻阅');
    expect(res.secondaryAction?.to).toBe('/projects/$projectId/lineage');
  });

  it('formats concise progress summary lines for family cards', () => {
    expect(
      formatFamilyProgressStats({
        personCount: 0,
        articleCount: 0,
        bookCount: 0,
      }),
    ).toBe('刚创建 · 待录入族人');
    expect(
      formatFamilyProgressStats({
        personCount: 68,
        articleCount: 3,
        bookCount: 1,
      }),
    ).toBe('68 位族人 · 3 篇谱文 · 1 本谱书');
  });
});
