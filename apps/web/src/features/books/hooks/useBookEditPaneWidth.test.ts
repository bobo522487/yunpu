import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BOOK_CHECKLIST_WIDTH,
  MAX_BOOK_CHECKLIST_WIDTH,
  MIN_BOOK_CHECKLIST_WIDTH,
} from './useBookChecklistWidth';
import {
  DEFAULT_ARTICLE_EDIT_WIDTH,
  DEFAULT_SETTINGS_EDIT_WIDTH,
  resolveBookSplitPreviewOpen,
  WIDE_SPLIT_BREAKPOINT_PX,
} from './useBookEditPaneWidth';

describe('Book split workspace sizing and default preview state (ADR-0190)', () => {
  it('tightens default checklist rail width to 260px within 220-380px bounds', () => {
    expect(DEFAULT_BOOK_CHECKLIST_WIDTH).toBe(260);
    expect(MIN_BOOK_CHECKLIST_WIDTH).toBe(220);
    expect(MAX_BOOK_CHECKLIST_WIDTH).toBe(380);
    expect(DEFAULT_SETTINGS_EDIT_WIDTH).toBe(400);
    expect(DEFAULT_ARTICLE_EDIT_WIDTH).toBe(580);
    expect(WIDE_SPLIT_BREAKPOINT_PX).toBe(1600);
  });

  it('keeps preview open by default for non-article targets regardless of viewport width', () => {
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: false,
        isWideViewport: false,
        articleOverride: null,
        settingsOpen: true,
      }),
    ).toBe(true);
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: false,
        isWideViewport: true,
        articleOverride: null,
        settingsOpen: false,
      }),
    ).toBe(false);
  });

  it('defaults article preview to open on wide screens (>=1600px) and collapsed on narrower screens unless overridden', () => {
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: true,
        isWideViewport: true,
        articleOverride: null,
        settingsOpen: true,
      }),
    ).toBe(true);
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: true,
        isWideViewport: false,
        articleOverride: null,
        settingsOpen: true,
      }),
    ).toBe(false);
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: true,
        isWideViewport: false,
        articleOverride: true,
        settingsOpen: true,
      }),
    ).toBe(true);
    expect(
      resolveBookSplitPreviewOpen({
        isArticle: true,
        isWideViewport: true,
        articleOverride: false,
        settingsOpen: true,
      }),
    ).toBe(false);
  });
});
