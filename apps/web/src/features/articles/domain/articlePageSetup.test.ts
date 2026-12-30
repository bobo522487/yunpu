import { describe, expect, it } from 'vitest';
import {
  ARTICLE_PAGE_SETUP_DEFAULT_KEY,
  DEFAULT_ARTICLE_PAGE_SETUP,
  extractArticlePageSetup,
  loadDefaultArticlePageSetup,
  resolveEffectiveArticlePageSetup,
  resolvePagelessBackgroundPresetId,
  resolvePaperDimensionsForSetup,
  buildArticlePrintPageCss,
  resolveStandaloneArticleSheetSpec,
  sanitizeArticlePageSetup,
  saveDefaultArticlePageSetup,
} from './articlePageSetup';
import { LEGACY_FULL_WIDTH_KEY, PAGELESS_BG_KEY, PAGELESS_WIDTH_KEY } from './pagelessPrefs';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('articlePageSetup', () => {
  it('sanitizes invalid values and clamps margins to 0..80mm', () => {
    const clean = sanitizeArticlePageSetup({
      mode: 'invalid',
      orientation: 'landscape',
      paperSize: 'unknown',
      pageColor: 'not-a-color',
      marginsMm: { top: -5, bottom: 120, left: 18.44, right: 'abc' },
      pagelessBackgroundColor: '#fbf8f1',
      pagelessWidth: 'wide',
    });

    expect(clean.mode).toBe(DEFAULT_ARTICLE_PAGE_SETUP.mode);
    expect(clean.orientation).toBe('landscape');
    expect(clean.paperSize).toBe('a4');
    expect(clean.pageColor).toBe('#FFFFFF');
    expect(clean.marginsMm).toEqual({
      top: 0,
      bottom: 80,
      left: 18.4,
      right: 25,
    });
    expect(clean.pagelessBackgroundColor).toBe('#FBF8F1');
    expect(clean.pagelessWidth).toBe('wide');
  });

  it('extracts per-article pageSetup and prioritizes article > localStorage default > system default', () => {
    const storage = createMemoryStorage();
    saveDefaultArticlePageSetup(storage, {
      ...DEFAULT_ARTICLE_PAGE_SETUP,
      mode: 'pages',
      paperSize: 'b5',
      pagelessWidth: 'wide',
    });

    expect(extractArticlePageSetup({ type: 'doc', content: [] })).toBeNull();

    const fromDefault = resolveEffectiveArticlePageSetup(
      { type: 'doc', content: [] },
      storage,
    );
    expect(fromDefault.mode).toBe('pages');
    expect(fromDefault.paperSize).toBe('b5');

    const fromArticle = resolveEffectiveArticlePageSetup(
      {
        type: 'doc',
        attrs: {
          pageSetup: {
            mode: 'pageless',
            paperSize: 'k16_185x260',
            pagelessBackgroundColor: '#E6F0EA',
          },
        },
        content: [],
      },
      storage,
    );
    expect(fromArticle.mode).toBe('pageless');
    expect(fromArticle.paperSize).toBe('k16_185x260');
    expect(fromArticle.pagelessBackgroundColor).toBe('#E6F0EA');
    expect(resolvePagelessBackgroundPresetId(fromArticle.pagelessBackgroundColor)).toBe(
      'custom',
    );
  });

  it('migrates legacy pageless prefs when new default key is absent', () => {
    const storage = createMemoryStorage({
      [PAGELESS_BG_KEY]: 'rice',
      [PAGELESS_WIDTH_KEY]: 'wide',
      [LEGACY_FULL_WIDTH_KEY]: '0',
    });

    const loaded = loadDefaultArticlePageSetup(storage);
    expect(loaded.pagelessBackgroundColor).toBe('#FBF8F1');
    expect(loaded.pagelessWidth).toBe('wide');

    saveDefaultArticlePageSetup(storage, loaded);
    expect(storage.getItem(ARTICLE_PAGE_SETUP_DEFAULT_KEY)).toBeTruthy();
  });

  it('swaps width/height for landscape orientation and removes Banxin rail in standalone spec', () => {
    const portraitDims = resolvePaperDimensionsForSetup({
      paperSize: 'a4',
      orientation: 'portrait',
    });
    const landscapeDims = resolvePaperDimensionsForSetup({
      paperSize: 'a4',
      orientation: 'landscape',
    });
    expect(portraitDims).toEqual({ widthMm: 210, heightMm: 297 });
    expect(landscapeDims).toEqual({ widthMm: 297, heightMm: 210 });

    const spec = resolveStandaloneArticleSheetSpec({
      ...DEFAULT_ARTICLE_PAGE_SETUP,
      mode: 'pages',
      paperSize: 'a4',
      orientation: 'landscape',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
    });

    expect(spec.pageWidth).toBeGreaterThan(spec.pageHeight);
    expect(spec.railWidthPx).toBe(0);
    expect(spec.headerStyle).toBe('none');
    expect(spec.borderStyle).toBe('none');
    expect(spec.oddExtraMarginLeft).toBe(0);
    expect(spec.evenExtraMarginRight).toBe(0);
    expect(spec.marginLeft).toBeGreaterThan(spec.marginRight);
  });

  it('builds dynamic @media print @page CSS strictly from article pageSetup (ADR-0223 Q5)', () => {
    const portraitCss = buildArticlePrintPageCss({
      paperSize: 'a4',
      orientation: 'portrait',
      marginsMm: { top: 25, right: 20, bottom: 25, left: 30 },
    });
    expect(portraitCss).toContain('@media print');
    expect(portraitCss).toContain('size: 210mm 297mm;');
    expect(portraitCss).toContain('margin: 25mm 20mm 25mm 30mm;');

    const landscapeCss = buildArticlePrintPageCss({
      paperSize: 'b5',
      orientation: 'landscape',
      marginsMm: { top: 12, right: 15, bottom: 18, left: 22 },
    });
    expect(landscapeCss).toContain('size: 250mm 176mm;');
    expect(landscapeCss).toContain('margin: 12mm 15mm 18mm 22mm;');
  });
});
