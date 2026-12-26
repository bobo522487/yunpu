import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledLineageEntry } from '../types';
import { splitInlinePageRefSpans } from './bookBiographyHighlight';
import { BOOK_STYLE_PRESETS } from './bookLayoutPresets';
import { paginateLineageTableEntries } from './bookPageNumbering';
import { buildPageRenderScene } from './bookPageScene';
import { drawLineageTablePage } from './pdfLineageRenderer';
import type { WebBookDrawContext } from './recordingDrawContext';

const MODERN_LAYOUT: BookLayoutConfig = {
  ...DEFAULT_BOOK_LAYOUT,
  ...BOOK_STYLE_PRESETS.find((p) => p.id === 'modern_horizontal')!.layoutPatch,
};

function makeBook(layoutConfig: BookLayoutConfig): BookRecord {
  return {
    id: 'book-modern-1',
    bookName: '陈氏家谱',
    headerName: '陈氏家谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-12',
    sections: createEmptyBookSections(),
    layoutConfig,
    updatedAt: '2026-12-26T00:00:00Z',
  };
}

describe('modern horizontal three-column lineage table (ADR-0195)', () => {
  it('splitInlinePageRefSpans isolates P<num> and Chinese page refs without matching ordinary alphanumeric tokens', () => {
    const spans = splitInlinePageRefSpans([
      { text: '满长子 P2 ', bold: false },
      { text: '犀', bold: true },
      { text: '，子二 申 P2 孝 P12，型号CPU2000，见P五。', bold: false },
    ]);

    const pageRefs = spans.filter((s) => s.isPageRef).map((s) => s.text);
    expect(pageRefs).toEqual(['P2', 'P2', 'P12', 'P五']);
    expect(spans.some((s) => s.text.includes('CPU2000') && !s.isPageRef)).toBe(
      true,
    );
  });

  it('modern_horizontal preset defaults to modern_table with generationTitleBorderStyle=none while su_horizontal stays flow', () => {
    const modernPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'modern_horizontal',
    )!;
    const suHorizPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'su_horizontal',
    )!;

    expect(modernPreset.layoutPatch.registerStyle).toBe('modern_table');
    expect(modernPreset.layoutPatch.generationTitleBorderStyle).toBe('none');
    expect(suHorizPreset.layoutPatch.registerStyle).toBe('flow');

    const book = makeBook(MODERN_LAYOUT);
    const scene = buildPageRenderScene({
      page: {
        pageNo: 2,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏家谱',
        eyebrowTitle: '世系',
        hallName: '聚兴堂',
        title: '陈箕位下世系',
        lineageStyle: 'modern_double',
        lineageEntries: [
          {
            id: 'p1',
            name: '满',
            generation: 1,
            summaryText: '胡 满公，谥胡。\n妣 大姬\n子二 申 P2 孝 P2',
            childrenNames: ['申', '孝'],
          },
          {
            id: 'p2',
            name: '申',
            generation: 2,
            fatherName: '满',
            summaryText: '满长子 P2 犀 申公讳犀。',
            childrenNames: ['振刚'],
          },
        ],
      },
      book,
      layout: MODERN_LAYOUT,
    });

    expect(scene.body.kind).toBe('lineage_table');
    if (scene.body.kind === 'lineage_table') {
      expect(scene.body.variant).toBe('modern_horizontal_table');
      expect(scene.body.generationTitleBorderStyle).toBe('none');
      const gen1Entry = scene.body.groups[0]?.entries[0];
      expect(gen1Entry?.fatherName).toBe('');
      expect(gen1Entry?.bioSpans.some((s) => s.isPageRef && s.text === 'P2')).toBe(
        true,
      );
    }
  });

  it('paginateLineageTableEntries splits long modern_horizontal_table entries across pages', () => {
    const entries: CompiledLineageEntry[] = Array.from({ length: 18 }, (_, i) => ({
      id: `p-${i + 1}`,
      name: `名${i + 1}`,
      fatherName: i === 0 ? '' : `名${i}`,
      generation: Math.floor(i / 4) + 1,
      summaryText:
        '生平事迹详载于族谱，历任地方教职，晚年归里修谱，子孙繁衍甚众。'.repeat(2),
      childrenNames: [],
    }));
    const pages = paginateLineageTableEntries(entries, MODERN_LAYOUT, true, true);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((e) => e.id)).toEqual(entries.map((e) => e.id));
  });

  it('drawLineageTablePage renders three-column table frame, headers, generation rows, and compact P2 refs in PDF', async () => {
    const layoutWithTitle: BookLayoutConfig = {
      ...MODERN_LAYOUT,
      headerStyle: 'none',
    };
    const book = makeBook(layoutWithTitle);
    const scene = buildPageRenderScene({
      page: {
        pageNo: 2,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏家谱',
        eyebrowTitle: '世系',
        hallName: '聚兴堂',
        title: '陈箕位下世系',
        lineageStyle: 'modern_double',
        lineageEntries: [
          {
            id: 'p1',
            name: '满',
            generation: 1,
            summaryText: '胡 满公，谥胡。\n子二 申 P2 孝 P2',
            childrenNames: ['申', '孝'],
          },
          {
            id: 'p2',
            name: '申',
            generation: 2,
            fatherName: '满',
            summaryText: '满长子 P2 犀。',
            childrenNames: [],
          },
        ],
      },
      book,
      layout: layoutWithTitle,
    });

    const drawnTexts: Array<{ text: string; font: string }> = [];
    let strokeRectCount = 0;
    let currentFont = '400 12px serif';
    const mockCtx = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      textAlign: 'left',
      textBaseline: 'alphabetic',
      get font() {
        return currentFont;
      },
      set font(v: string) {
        currentFont = v;
      },
      save() {},
      restore() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      stroke() {},
      fill() {},
      fillRect() {},
      strokeRect() {
        strokeRectCount += 1;
      },
      fillText(text: string) {
        drawnTexts.push({ text, font: currentFont });
      },
      measureText(text: string) {
        return { width: text.length * 10 };
      },
    } as unknown as WebBookDrawContext;

    expect(scene.body.kind).toBe('lineage_table');
    if (scene.body.kind === 'lineage_table') {
      await drawLineageTablePage(
        mockCtx,
        { x: 40, y: 40, w: 500, h: 700 },
        scene.body,
        MODERN_LAYOUT,
        3.03,
      );
    }

    const texts = drawnTexts.map((d) => d.text);
    expect(texts).toContain('陈箕位下世系  第一世—第二世');
    expect(texts).toContain('父亲');
    expect(texts).toContain('本世');
    expect(texts).toContain('谱名');
    expect(texts).toContain('行　　传');
    expect(texts).toContain('第一世');
    expect(texts).toContain('第二世');
    expect(texts).toContain('满');
    expect(texts).toContain('申');
    expect(strokeRectCount).toBeGreaterThanOrEqual(1);

    const p2Draw = drawnTexts.find((d) => d.text === 'P2');
    expect(p2Draw).toBeDefined();
    expect(p2Draw?.font).not.toBe(
      drawnTexts.find((d) => d.text.includes('满公'))?.font,
    );
  });
});
