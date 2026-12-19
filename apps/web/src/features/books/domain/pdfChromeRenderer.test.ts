import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookRecord, CompiledPage } from '../types';
import { drawPageChrome } from './pdfChromeRenderer';
import { computePageContentBox } from './bookTypesettingSpec';

function createMockCtx() {
  const fillTexts: Array<{ text: string; x: number; y: number }> = [];
  const strokeRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const pathOps: string[] = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    fillRect: vi.fn(),
    strokeRect: vi.fn((x: number, y: number, w: number, h: number) => {
      strokeRects.push({ x, y, w, h });
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTexts.push({ text, x, y });
    }),
    beginPath: vi.fn(() => pathOps.push('beginPath')),
    moveTo: vi.fn((x: number, y: number) => pathOps.push(`moveTo:${Math.round(x)},${Math.round(y)}`)),
    lineTo: vi.fn((x: number, y: number) => pathOps.push(`lineTo:${Math.round(x)},${Math.round(y)}`)),
    closePath: vi.fn(() => pathOps.push('closePath')),
    fill: vi.fn(() => pathOps.push('fill')),
    stroke: vi.fn(() => pathOps.push('stroke')),
    save: vi.fn(),
    restore: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillTexts, strokeRects, pathOps };
}

const BOOK: BookRecord = {
  id: 'book-1',
  projectId: 'proj-1',
  bookName: '杨氏宗谱',
  headerName: '杨氏宗谱',
  hallName: '百望堂',
  volumeNo: '卷一',
} as BookRecord;

const PAGE: CompiledPage = {
  pageNo: 101,
  type: 'article',
  sectionCode: 'body',
  headerTitle: '杨氏宗谱',
  hallName: '百望堂',
  eyebrowTitle: '世系表',
  title: '梅子冲传承图',
  banxinTitle: '梅子冲传承图',
};

describe('drawPageChrome (ADR-0132)', () => {
  it('draws no header, footer, page number, or border for none header style', () => {
    const { ctx, fillTexts, strokeRects } = createMockCtx();
    const pxPerMm = 4;
    const w = 210 * pxPerMm;
    const h = 297 * pxPerMm;
    const box = drawPageChrome(
      ctx,
      w,
      h,
      PAGE,
      BOOK,
      {
        ...DEFAULT_BOOK_LAYOUT,
        bindingStyle: 'thread',
        headerStyle: 'none',
        borderStyle: 'none',
      },
      '百望堂',
      '#ffffff',
      pxPerMm,
      'left',
    );

    expect(fillTexts).toHaveLength(0);
    expect(strokeRects).toHaveLength(0);
    // Borderless safe margins (22/22/26/18mm) with rail on left => left=18mm, right=26mm
    expect(box.x).toBe(18 * pxPerMm);
    expect(box.y).toBe(22 * pxPerMm);
    expect(box.w).toBe(w - (18 + 26) * pxPerMm);
    expect(box.h).toBe(h - (22 + 22) * pxPerMm);
    expect(
      computePageContentBox(
        w,
        h,
        {
          ...DEFAULT_BOOK_LAYOUT,
          bindingStyle: 'thread',
          headerStyle: 'none',
          borderStyle: 'none',
        },
        pxPerMm,
        'left',
      ),
    ).toEqual(box);
  });

  it('draws only outer border with inset padding when none header style has border enabled', () => {
    const { ctx, fillTexts, strokeRects } = createMockCtx();
    const pxPerMm = 4;
    const w = 210 * pxPerMm;
    const h = 297 * pxPerMm;
    const box = drawPageChrome(
      ctx,
      w,
      h,
      PAGE,
      BOOK,
      {
        ...DEFAULT_BOOK_LAYOUT,
        bindingStyle: 'thread',
        headerStyle: 'none',
        borderStyle: 'single',
      },
      '百望堂',
      '#ffffff',
      pxPerMm,
      'left',
    );

    expect(fillTexts).toHaveLength(0);
    expect(strokeRects).toHaveLength(1);
    expect(box.x).toBe(18 * pxPerMm + 16);
    expect(box.y).toBe(22 * pxPerMm + 16);
    expect(
      computePageContentBox(
        w,
        h,
        {
          ...DEFAULT_BOOK_LAYOUT,
          bindingStyle: 'thread',
          headerStyle: 'none',
          borderStyle: 'single',
        },
        pxPerMm,
        'left',
      ),
    ).toEqual(box);
  });

  it('draws classical_3 slanted black bars, book title, hall name, and page code', () => {
    const { ctx, fillTexts, pathOps } = createMockCtx();
    const pxPerMm = 4;
    const w = 210 * pxPerMm;
    const h = 297 * pxPerMm;
    const box = drawPageChrome(
      ctx,
      w,
      h,
      PAGE,
      BOOK,
      {
        ...DEFAULT_BOOK_LAYOUT,
        bindingStyle: 'thread',
        headerStyle: 'classical_3',
        borderStyle: 'double',
        pageNumberStyle: 'chinese',
      },
      '百望堂',
      '#ffffff',
      pxPerMm,
      'right',
    );

    const renderedText = fillTexts.map((t) => t.text).join('');
    expect(renderedText).toContain('杨');
    expect(renderedText).toContain('百');
    expect(renderedText).toContain('堂');
    expect(renderedText).toContain('一〇一');
    expect(renderedText).not.toContain('页');
    // At least two slanted black bar filled polygons
    expect(pathOps.filter((op) => op === 'closePath').length).toBeGreaterThanOrEqual(2);
    expect(pathOps.filter((op) => op === 'fill').length).toBeGreaterThanOrEqual(2);
    expect(box.w).toBeGreaterThan(200);
    expect(box.h).toBeGreaterThan(400);
  });
});
