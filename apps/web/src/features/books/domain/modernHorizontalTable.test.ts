import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledLineageEntry } from '../types';
import { splitInlinePageRefSpans } from './bookBiographyHighlight';
import { BOOK_STYLE_PRESETS } from './bookLayoutPresets';
import {
  paginateLineageTableEntries,
  remapLineageEntryCrossRefs,
} from './bookPageNumbering';
import { resolveBookPortraitUrl } from './bookLineagePages';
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
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-12',
    sections: createEmptyBookSections(),
    layoutConfig,
    updatedAt: '2026-12-26T00:00:00Z',
  };
}

describe('modern horizontal three-column lineage table v2 (ADR-0195)', () => {
  it('splitInlinePageRefSpans isolates both ☞<num> and P<num> refs without matching ordinary alphanumeric tokens', () => {
    const spans = splitInlinePageRefSpans([
      { text: '生子二 聚元☞8 裕龙☞8，旧版 P2 ', bold: false },
      { text: '犀', bold: true },
      { text: '，型号CPU2000，见☞十二、P五。', bold: false },
    ]);

    const pageRefs = spans.filter((s) => s.isPageRef).map((s) => s.text);
    expect(pageRefs).toEqual(['☞8', '☞8', 'P2', '☞十二', 'P五']);
    expect(spans.some((s) => s.text.includes('CPU2000') && !s.isPageRef)).toBe(
      true,
    );
  });

  it('remapLineageEntryCrossRefs remaps chartPageRef alongside fatherPageRef and childrenRefs', () => {
    const entry: CompiledLineageEntry = {
      id: 'p2',
      name: '聚元',
      generation: 2,
      fatherName: '始祖',
      fatherPageRef: 5,
      chartPageRef: 7,
      summaryText: '生平简介。',
      childrenNames: ['裕谷'],
      childrenRefs: [{ id: 'p3', name: '裕谷', sex: 'male', pageRef: 8 }],
    };
    const remapped = remapLineageEntryCrossRefs(entry, (n) => n + 2);
    expect(remapped.fatherPageRef).toBe(7);
    expect(remapped.chartPageRef).toBe(9);
    expect(remapped.childrenRefs?.[0]?.pageRef).toBe(10);
  });

  it('modern_horizontal preset defaults to modern_table with generationTitleBorderStyle=style_1 while su_horizontal stays flow', () => {
    const modernPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'modern_horizontal',
    )!;
    const suHorizPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'su_horizontal',
    )!;

    expect(modernPreset.layoutPatch.registerStyle).toBe('modern_table');
    expect(modernPreset.layoutPatch.generationTitleBorderStyle).toBe('style_1');
    expect(suHorizPreset.layoutPatch.registerStyle).toBe('flow');

    const book = makeBook(MODERN_LAYOUT);
    const scene = buildPageRenderScene({
      page: {
        pageNo: 8,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '世系',
        hallName: '聚兴堂',
        title: '陈济派下',
        lineageStyle: 'modern_double',
        lineageEntries: [
          {
            id: 'p1',
            name: '聚元',
            generation: 1,
            identityLabel: '始祖',
            chartPageRef: 7,
            avatarUrl: 'https://example.com/p1.jpg',
            summaryText: '字怀德，号山人，生平简介。',
            childrenNames: ['裕龙'],
          },
          {
            id: 'p1::spouse::s1',
            name: '招氏',
            generation: 1,
            isSpouseRow: true,
            identityLabel: '配',
            summaryText: '生子二 聚元☞8 裕龙☞8。',
            childrenNames: ['聚元', '裕龙'],
          },
          {
            id: 'p2',
            name: '裕龙',
            generation: 2,
            fatherName: '聚元',
            rank: '次子',
            chartPageRef: 7,
            summaryText: '',
            childrenNames: [],
          },
        ],
      },
      book,
      layout: MODERN_LAYOUT,
    });

    expect(scene.body.kind).toBe('lineage_table');
    if (scene.body.kind === 'lineage_table') {
      expect(scene.body.variant).toBe('modern_horizontal_table');
      expect(scene.body.generationTitleBorderStyle).toBe('style_1');
      const founder = scene.body.groups[0]?.entries[0];
      const spouse = scene.body.groups[0]?.entries[1];
      const son = scene.body.groups[1]?.entries[0];
      expect(founder?.identityLabel).toBe('始祖');
      expect(founder?.chartCompactPageNo).toBe('7');
      expect(founder?.isSpouseRow).toBe(false);
      expect(spouse?.isSpouseRow).toBe(true);
      expect(spouse?.identityLabel).toBe('配');
      expect(spouse?.name).toBe('招氏');
      expect(spouse?.bioSpans.some((s) => s.isPageRef && s.text === '☞8')).toBe(
        true,
      );
      expect(son?.fatherName).toBe('聚元');
      expect(son?.rank).toBe('次子');
      expect(son?.chartCompactPageNo).toBe('7');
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

  it('drawLineageTablePage renders headerless crisp black table, 一世/二世 plaques, ↖7 chart refs, independent spouse rows, and ☞8 inline refs in PDF', async () => {
    const layoutWithTitle: BookLayoutConfig = {
      ...MODERN_LAYOUT,
      headerStyle: 'none',
    };
    const book = makeBook(layoutWithTitle);
    const scene = buildPageRenderScene({
      page: {
        pageNo: 8,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '世系',
        hallName: '聚兴堂',
        title: '陈济派下世系',
        lineageStyle: 'modern_double',
        lineageEntries: [
          {
            id: 'p1',
            name: '聚元',
            generation: 1,
            identityLabel: '始祖',
            chartPageRef: 7,
            summaryText: '字怀德，号山人，生平简介。',
            childrenNames: ['裕龙'],
          },
          {
            id: 'p1::spouse::s1',
            name: '招氏',
            generation: 1,
            isSpouseRow: true,
            identityLabel: '配',
            summaryText: '生子二 聚元☞8 裕龙☞8。',
            childrenNames: ['聚元', '裕龙'],
          },
          {
            id: 'p2',
            name: '裕龙',
            generation: 2,
            fatherName: '聚元',
            rank: '次子',
            chartPageRef: 7,
            summaryText: '',
            childrenNames: [],
          },
        ],
      },
      book,
      layout: layoutWithTitle,
    });

    const drawnTexts: Array<{ text: string; font: string }> = [];
    const hLineStarts: Array<{ x1: number; x2: number; y: number }> = [];
    let lastMoveX = 0;
    let lastMoveY = 0;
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
      moveTo(x: number, y: number) {
        lastMoveX = x;
        lastMoveY = y;
      },
      lineTo(x: number, y: number) {
        if (Math.abs(y - lastMoveY) < 0.01) {
          hLineStarts.push({ x1: lastMoveX, x2: x, y });
        }
      },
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
    expect(texts).toContain('陈济派下世系  第一世—第二世');
    // Headerless: no 父亲 / 本世 / 谱名 / 行传 header row
    expect(texts).not.toContain('父亲');
    expect(texts).not.toContain('本世');
    expect(texts).not.toContain('行　　传');
    // Concise plaques + identity/rank + chart back-ref + spouse row
    expect(texts).toContain('一世');
    expect(texts).toContain('二世');
    expect(texts).toContain('始祖');
    expect(texts).toContain('配');
    expect(texts).toContain('招氏');
    expect(texts).toContain('次子');
    expect(texts).toContain('↖7');
    expect(strokeRectCount).toBeGreaterThanOrEqual(1);

    const refDraw = drawnTexts.find((d) => d.text === '☞8');
    expect(refDraw).toBeDefined();
    expect(refDraw?.font).not.toBe(
      drawnTexts.find((d) => d.text.includes('字怀德'))?.font,
    );
    // 夫妻不分栏：夫与配偶之间存在从 col2X (40 + 500*0.12 = 100) 起画的内部分隔线，跳过第 1 列
    expect(hLineStarts.some((l) => l.x1 === 100 && l.x2 === 540)).toBe(true);
  });

  it('resolveBookPortraitUrl resolves bare avatarKey to project media URL and preserves absolute URLs', () => {
    expect(
      resolveBookPortraitUrl('proj-1', { avatarKey: 'portrait 1.webp' }),
    ).toBe('/api/v1/projects/proj-1/media/portrait%201.webp');
    expect(
      resolveBookPortraitUrl('proj-1', {
        avatarKey: 'https://cdn.example.com/a.jpg',
      }),
    ).toBe('https://cdn.example.com/a.jpg');
    expect(
      resolveBookPortraitUrl('proj-1', {
        avatarKey: '/api/v1/projects/proj-1/media/existing.png',
      }),
    ).toBe('/api/v1/projects/proj-1/media/existing.png');
    expect(resolveBookPortraitUrl('proj-1', { avatarKey: null })).toBeUndefined();
  });

  it('fills modern_horizontal_table pages tightly and keeps principal+spouse rows atomic across page breaks (ADR-0230)', () => {
    // 10 pairs (20 rows) of short entries: calibrated 0.96 budget packs at least 12 rows on page 1
    const pairedEntries: CompiledLineageEntry[] = [];
    for (let i = 1; i <= 10; i++) {
      pairedEntries.push({
        id: `m-${i}`,
        name: `族人${i}`,
        fatherName: i === 1 ? '' : `族人${i - 1}`,
        rank: i === 1 ? undefined : '长子',
        generation: 1,
        summaryText: '生于清嘉庆年间，勤勉持家，乐善好施。',
        childrenNames: [],
      });
      pairedEntries.push({
        id: `m-${i}-spouse-1`,
        name: `张氏${i}`,
        generation: 1,
        isSpouseRow: true,
        identityLabel: '配',
        summaryText: '贤淑勤俭，相夫教子。',
        childrenNames: [],
      });
    }
    const pages = paginateLineageTableEntries(
      pairedEntries,
      MODERN_LAYOUT,
      true,
      false,
    );
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages[0].length).toBeGreaterThanOrEqual(12);
    // Every page must never start with an orphaned spouse row
    for (const page of pages) {
      expect(page[0]?.isSpouseRow).not.toBe(true);
    }
    expect(pages.flat().map((e) => e.id)).toEqual(pairedEntries.map((e) => e.id));
  });
});
