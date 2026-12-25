import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BOOK_LAYOUT,
  resolveBookProseTypography,
} from '@yunpu/shared';
import type { LineageIndexPageScene, LineageTreePageScene } from './bookPageScene';
import { drawLineageIndexPage } from './pdfLineageRenderer';
import { drawLineageTreePage } from './pdfLineageTreeRenderer';
import type { WebBookDrawContext } from './recordingDrawContext';

function createRecordingCtx() {
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    roundRect: vi.fn((x: number, y: number, w: number, h: number) => {
      rects.push({ x, y, w, h });
    }),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      rects.push({ x, y, w, h });
    }),
    strokeRect: vi.fn((x: number, y: number, w: number, h: number) => {
      rects.push({ x, y, w, h });
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      texts.push({ text, x, y });
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
  } as unknown as WebBookDrawContext;
  return { ctx, texts, rects };
}

const BOX = { x: 40, y: 60, w: 600, h: 800 };
const PX_PER_MM = 4;

describe('PDF lineage heading omission and top-space reclamation (ADR-0114 Rev 2026-12-24)', () => {
  it('omits lineage_index title and reclaims top startY when title is empty', () => {
    const baseScene: LineageIndexPageScene = {
      kind: 'lineage_index',
      title: '族丁检索表',
      isModernStrokeLayout: true,
      columns: 4,
      tableDirection: 'horizontal',
      strokeGroups: [
        {
          strokeCount: 7,
          strokeLabel: '七画',
          initialGroups: [
            {
              initial: 'C',
              rows: [{ name: '陈箕', generation: 1, fatherName: '—', pageRef: 8 }],
            },
          ],
        },
      ],
      classicalRows: [],
    };

    const withTitle = createRecordingCtx();
    drawLineageIndexPage(withTitle.ctx, BOX, baseScene, DEFAULT_BOOK_LAYOUT, PX_PER_MM);
    const withoutTitle = createRecordingCtx();
    drawLineageIndexPage(
      withoutTitle.ctx,
      BOX,
      { ...baseScene, title: '' },
      DEFAULT_BOOK_LAYOUT,
      PX_PER_MM,
    );

    expect(withTitle.texts.some((t) => t.text === '族丁检索表')).toBe(true);
    expect(withoutTitle.texts.some((t) => t.text === '族丁检索表')).toBe(false);
    const firstWithTitle = withTitle.texts.find((t) => t.text === '七画');
    const firstWithoutTitle = withoutTitle.texts.find((t) => t.text === '七画');
    expect(firstWithoutTitle!.y).toBeLessThan(firstWithTitle!.y);
  });

  it('omits vertical and horizontal lineage_tree titles and reclaims top startY when title is empty', () => {
    for (const direction of ['horizontal', 'vertical'] as const) {
      const baseScene: LineageTreePageScene = {
        kind: 'lineage_tree',
        title: '陈国世系 · 吊线图',
        direction,
        variant: 'style_1',
        chartGeometry:
          direction === 'horizontal' ? 'modern_horizontal' : 'euler_grid',
        eulerChartMode: 'split',
        generationsPerPage: 5,
        showSpouse: false,
        typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
        persons: [
          { id: 'p1', name: '箕', sex: 'male', generation: 1, fatherId: null },
          { id: 'p2', name: '完', sex: 'male', generation: 2, fatherId: 'p1' },
        ],
      };

      const withTitle = createRecordingCtx();
      drawLineageTreePage(withTitle.ctx, BOX, baseScene, DEFAULT_BOOK_LAYOUT, PX_PER_MM);
      const withoutTitle = createRecordingCtx();
      drawLineageTreePage(
        withoutTitle.ctx,
        BOX,
        { ...baseScene, title: '' },
        DEFAULT_BOOK_LAYOUT,
        PX_PER_MM,
      );

      expect(withTitle.texts.some((t) => t.text === '陈国世系 · 吊线图')).toBe(true);
      expect(withoutTitle.texts.some((t) => t.text === '陈国世系 · 吊线图')).toBe(false);
      const rootWithTitle = withTitle.texts.find((t) => t.text === '箕');
      const rootWithoutTitle = withoutTitle.texts.find((t) => t.text === '箕');
      expect(rootWithTitle).toBeDefined();
      expect(rootWithoutTitle).toBeDefined();
      expect(rootWithoutTitle!.y).toBeLessThan(rootWithTitle!.y);
    }
  });
});
