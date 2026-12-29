import { describe, expect, it } from 'vitest';
import type { ArticleDocument } from '../../articles/types';
import { shouldUseInlineArticleEditor } from './BookFocusedCanvasStage';

const sampleArticle: ArticleDocument = {
  id: 'art-1',
  projectId: 'proj-1',
  folderId: null,
  seq: 1,
  docType: 'preface',
  title: '陈氏源流序',
  subtitle: '',
  author: '陈氏编委会',
  status: 'draft',
  contentJson: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }],
  },
  wordCount: 2,
  citations: [],
  privacy: 'clan',
  linkedPersonIds: [],
  linkedChartIds: [],
  version: 1,
  updatedAt: '2026-12-29T00:00:00Z',
};

describe('shouldUseInlineArticleEditor (ADR-0219)', () => {
  it('activates inline paginated editor when writable, in design mode, and an article is focused', () => {
    expect(
      shouldUseInlineArticleEditor({
        canWrite: true,
        designMode: true,
        focusedArticle: sampleArticle,
      }),
    ).toBe(true);
  });

  it('falls back to read-only compiled view when user lacks write permission', () => {
    expect(
      shouldUseInlineArticleEditor({
        canWrite: false,
        designMode: true,
        focusedArticle: sampleArticle,
      }),
    ).toBe(false);
  });

  it('falls back to compiled view when launch preview is open (designMode=false)', () => {
    expect(
      shouldUseInlineArticleEditor({
        canWrite: true,
        designMode: false,
        focusedArticle: sampleArticle,
      }),
    ).toBe(false);
  });

  it('returns false when no article is focused (cover, toc, lineage, etc.)', () => {
    expect(
      shouldUseInlineArticleEditor({
        canWrite: true,
        designMode: true,
        focusedArticle: null,
      }),
    ).toBe(false);
  });
});
