import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { CompiledPageRenderer } from '../components/CompiledPageRenderer';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';
import { resolvePageChromeGeometry } from './banxinChromeModel';
import { switchFamilyPresetInstant } from './bookLayoutPresets';
import { paginateLineageTableEntries } from './bookPageNumbering';
import {
  clampCustomPageMarginsMm,
  formatCustomPageMarginsSummary,
  resolveDefaultPageEdgeMarginsMm,
  resolveMirroredCustomPageEdgeMarginsMm,
  resolvePageEdgeMarginsMm,
} from './bookTypesettingSpec';
import { RecordingDrawContext } from './recordingDrawContext';

const BASE_LAYOUT: BookLayoutConfig = {
  bindingStyle: 'thread',
  lineageStyle: 'euler',
  paperSize: 'thread_185x290',
  borderStyle: 'double',
  fontFamily: 'song',
  density: 'standard',
  fishtailStyle: 'black',
  showHallName: true,
  showHeaderName: true,
  pageNumberStyle: 'chinese',
  startPageNo: 1,
  headerStyle: 'style_1',
  openDirection: 'right',
};

const MODERN_LEFT_OPEN_LAYOUT: BookLayoutConfig = {
  ...BASE_LAYOUT,
  bindingStyle: 'hardcover',
  lineageStyle: 'modern_double',
  paperSize: 'd16_210x285',
  headerStyle: 'style_3',
  openDirection: 'left',
};

const BASE_BOOK = {
  id: 'book-1',
  projectId: 'proj-1',
  bookName: '测试宗谱',
  headerName: '测试宗谱',
  volumeNo: '卷一',
  volumeTitle: '世系卷',
  editionRound: '初修',
  coverYear: '2026',
  compilationDate: '2026年',
  editor: '编委会',
  responsibleEditor: '主编',
  editorialBoard: '',
  publisher: '测试堂',
  summary: '',
  status: 'draft',
  updatedAt: '2026-12-31T00:00:00.000Z',
  layoutConfig: BASE_LAYOUT,
} as unknown as BookRecord;

describe('customPageMargins mirrored physical reflow (ADR-0231)', () => {
  it('clamps 4-edge margins to 0~60 mm with 1 decimal and protects min 40x60 mm content area', () => {
    const clamped = clampCustomPageMarginsMm(
      { topMm: -5, bottomMm: 72.34, leftMm: 12.66, rightMm: 100 },
      { widthMm: 185, heightMm: 290 },
    );
    expect(clamped).toEqual({
      topMm: 0,
      bottomMm: 60,
      leftMm: 12.7,
      rightMm: 60,
    });

    const tight = clampCustomPageMarginsMm(
      { topMm: 60, bottomMm: 60, leftMm: 60, rightMm: 60 },
      { widthMm: 100, heightMm: 140 },
    );
    expect(100 - tight.leftMm - tight.rightMm).toBeGreaterThanOrEqual(40);
    expect(140 - tight.topMm - tight.bottomMm).toBeGreaterThanOrEqual(60);
    expect(
      formatCustomPageMarginsSummary({
        topMm: 20,
        bottomMm: 22.5,
        leftMm: 28,
        rightMm: 14,
      }),
    ).toBe('20/22.5/28/14 mm');
  });

  it('uses odd page as baseline and automatically mirrors left/right on even pages for both open directions', () => {
    const customMargins = { topMm: 20, bottomMm: 24, leftMm: 30, rightMm: 12 };
    const paperMm = { widthMm: 210, heightMm: 285 };

    // Left-open (modern book): odd page = right side (banxinSide='right'), even page = left side (banxinSide='left')
    expect(
      resolveMirroredCustomPageEdgeMarginsMm({
        customMargins,
        paperMm,
        openDirection: 'left',
        banxinSide: 'right',
      }),
    ).toEqual({ topMm: 20, bottomMm: 24, leftMm: 30, rightMm: 12 });
    expect(
      resolveMirroredCustomPageEdgeMarginsMm({
        customMargins,
        paperMm,
        openDirection: 'left',
        banxinSide: 'left',
      }),
    ).toEqual({ topMm: 20, bottomMm: 24, leftMm: 12, rightMm: 30 });

    // Right-open (ancient thread book): odd page = left side (banxinSide='left'), even page = right side (banxinSide='right')
    expect(
      resolveMirroredCustomPageEdgeMarginsMm({
        customMargins,
        paperMm,
        openDirection: 'right',
        banxinSide: 'left',
      }),
    ).toEqual({ topMm: 20, bottomMm: 24, leftMm: 30, rightMm: 12 });
    expect(
      resolveMirroredCustomPageEdgeMarginsMm({
        customMargins,
        paperMm,
        openDirection: 'right',
        banxinSide: 'right',
      }),
    ).toEqual({ topMm: 20, bottomMm: 24, leftMm: 12, rightMm: 30 });

    // resolvePageEdgeMarginsMm applies custom margins while resolveDefaultPageEdgeMarginsMm preserves defaults
    const layoutWithCustom: BookLayoutConfig = {
      ...MODERN_LEFT_OPEN_LAYOUT,
      customPageMargins: customMargins,
    };
    expect(resolvePageEdgeMarginsMm(layoutWithCustom, 'right')).toEqual({
      topMm: 20,
      bottomMm: 24,
      leftMm: 30,
      rightMm: 12,
    });
    expect(resolvePageEdgeMarginsMm(layoutWithCustom, 'left')).toEqual({
      topMm: 20,
      bottomMm: 24,
      leftMm: 12,
      rightMm: 30,
    });
    expect(resolveDefaultPageEdgeMarginsMm(layoutWithCustom, 'right')).toEqual({
      topMm: 22,
      bottomMm: 22,
      leftMm: 26,
      rightMm: 18,
    });
  });

  it('deducts custom margins then header/chrome into contentBox without distorting the perpendicular axis', () => {
    const pxPerMm = 4;
    const widthPx = 210 * pxPerMm;
    const heightPx = 285 * pxPerMm;

    const baseGeom = resolvePageChromeGeometry({
      layout: {
        ...MODERN_LEFT_OPEN_LAYOUT,
        customPageMargins: { topMm: 20, bottomMm: 20, leftMm: 30, rightMm: 14 },
      },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'right',
    });

    // Increasing only topMm shrinks contentBox.h without changing contentBox.w
    const tallerTopGeom = resolvePageChromeGeometry({
      layout: {
        ...MODERN_LEFT_OPEN_LAYOUT,
        customPageMargins: { topMm: 40, bottomMm: 20, leftMm: 30, rightMm: 14 },
      },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'right',
    });
    expect(tallerTopGeom.contentBox.w).toBe(baseGeom.contentBox.w);
    expect(tallerTopGeom.contentBox.h).toBeLessThan(baseGeom.contentBox.h);
    expect(baseGeom.contentBox.h - tallerTopGeom.contentBox.h).toBe(
      20 * pxPerMm,
    );

    // Even page mirrors left/right margin while keeping exact same contentBox dimensions
    const evenGeom = resolvePageChromeGeometry({
      layout: {
        ...MODERN_LEFT_OPEN_LAYOUT,
        customPageMargins: { topMm: 20, bottomMm: 20, leftMm: 30, rightMm: 14 },
      },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'left',
    });
    expect(evenGeom.contentBox.w).toBe(baseGeom.contentBox.w);
    expect(evenGeom.contentBox.h).toBe(baseGeom.contentBox.h);
    expect(evenGeom.marginLeftPx).toBe(14 * pxPerMm);
    expect(evenGeom.marginRightPx).toBe(30 * pxPerMm);
  });

  it('reflows pagination dynamically when custom margins tighten or widen', () => {
    const entries: Parameters<typeof paginateLineageTableEntries>[0] = Array.from(
      { length: 30 },
      (_, i) => ({
        id: `m-${i}`,
        generation: 1 + Math.floor(i / 10),
        name: `测试族人${i + 1}`,
        fatherName: '测试父',
        summaryText: '生于某年，勤俭持家，育有二子一女，德行兼备，乡里称贤。',
        childrenNames: [],
      }),
    );

    const narrowMarginPages = paginateLineageTableEntries(
      entries,
      {
        ...MODERN_LEFT_OPEN_LAYOUT,
        customPageMargins: { topMm: 10, bottomMm: 10, leftMm: 12, rightMm: 12 },
      },
      true,
    );
    const wideMarginPages = paginateLineageTableEntries(
      entries,
      {
        ...MODERN_LEFT_OPEN_LAYOUT,
        customPageMargins: { topMm: 50, bottomMm: 50, leftMm: 40, rightMm: 40 },
      },
      true,
    );

    expect(narrowMarginPages.length).toBeLessThan(wideMarginPages.length);
  });

  it('preserves customPageMargins as a shared global setting when switching style presets', () => {
    const family = {
      ...DEFAULT_FAMILY_LAYOUT,
      customPageMargins: { topMm: 18, bottomMm: 20, leftMm: 14, rightMm: 14 },
    };
    const switched = switchFamilyPresetInstant(family, 'modern_horizontal');
    expect(switched.customPageMargins).toEqual({
      topMm: 18,
      bottomMm: 20,
      leftMm: 14,
      rightMm: 14,
    });
  });

  it('renders mirrored physical padding without CSS scale on interior pages and skips cover/blank_spacer', () => {
    const layoutWithCustom: BookLayoutConfig = {
      ...MODERN_LEFT_OPEN_LAYOUT,
      customPageMargins: { topMm: 15, bottomMm: 18, leftMm: 28, rightMm: 12 },
    };

    const interiorPage: CompiledPage = {
      pageNo: 1,
      type: 'article',
      title: '凡例',
      sectionCode: 'body',
      headerTitle: '凡例',
      eyebrowTitle: '凡例',
      hallName: '测试堂',
      contentHtml: '<p>正文内容</p>',
    };

    // Odd page (right side in left-open book): left=28, right=12
    const oddHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: interiorPage,
        book: BASE_BOOK,
        layout: layoutWithCustom,
        banxinSide: 'right',
      }),
    );
    expect(oddHtml).toContain('data-page-margins="15/12/18/28"');
    expect(oddHtml).toContain('data-custom-page-margins="15/12/18/28"');
    expect(oddHtml).toContain('padding-left:75px;padding-right:32px');
    expect(oddHtml).not.toContain('data-custom-margin-stage');
    expect(oddHtml).not.toContain('data-margin-scale');

    // Even page (left side in left-open book): mirrored left=12, right=28
    const evenHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: { ...interiorPage, pageNo: 2 },
        book: BASE_BOOK,
        layout: layoutWithCustom,
        banxinSide: 'left',
      }),
    );
    expect(evenHtml).toContain('data-page-margins="15/28/18/12"');
    expect(evenHtml).toContain('data-custom-page-margins="15/28/18/12"');
    expect(evenHtml).toContain('padding-left:32px;padding-right:75px');

    const blankPage: CompiledPage = {
      pageNo: 2,
      type: 'blank_spacer',
      title: '空白页',
      sectionCode: 'body',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '',
    };
    const blankHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: blankPage,
        book: BASE_BOOK,
        layout: layoutWithCustom,
      }),
    );
    expect(blankHtml).not.toContain('data-custom-page-margins');

    const coverPage: CompiledPage = {
      pageNo: 0,
      type: 'cover',
      title: '封面',
      sectionCode: 'cover',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '测试堂',
    };
    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: coverPage,
        book: BASE_BOOK,
        layout: layoutWithCustom,
      }),
    );
    expect(coverHtml).not.toContain('data-custom-page-margins');
  });

  it('scales vector rect, path, and text coordinates/sizes in RecordingDrawContext', () => {
    const mockMeasureCtx = {
      font: '12px sans-serif',
      measureText: (t: string) => ({ width: t.length * 10 }),
    } as unknown as CanvasRenderingContext2D;

    const ctx = new RecordingDrawContext(mockMeasureCtx, 200, 300, 200);
    ctx.save();
    ctx.translate(10, 20);
    ctx.scale(1.5, 1.5);
    ctx.fillStyle = '#000000';
    ctx.fillRect(10, 10, 20, 30);
    ctx.font = '400 10px sans-serif';
    ctx.fillText('测', 10, 10);
    ctx.restore();

    const ops = ctx.getOps();
    const rectOp = ops.find((op) => op.op === 'rect');
    const textOp = ops.find((op) => op.op === 'text');
    expect(rectOp).toMatchObject({
      op: 'rect',
      x: 25,
      y: 35,
      w: 30,
      h: 45,
    });
    expect(textOp).toMatchObject({
      op: 'text',
      x: 25,
      y: 35,
      fontSizePt: 15,
    });
  });
});
