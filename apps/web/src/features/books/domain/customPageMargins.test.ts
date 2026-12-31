import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { CompiledPageRenderer } from '../components/CompiledPageRenderer';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { switchFamilyPresetInstant } from './bookLayoutPresets';
import {
  clampCustomPageMarginsMm,
  formatCustomMarginScaleLabel,
  resolveBookCustomPageMarginTransform,
  resolveCustomPageMarginTransform,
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

describe('customPageMargins uniform scaling', () => {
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

    // Extreme narrow paper still preserves >= 40 mm content width
    const tight = clampCustomPageMarginsMm(
      { topMm: 60, bottomMm: 60, leftMm: 60, rightMm: 60 },
      { widthMm: 100, heightMm: 140 },
    );
    expect(100 - tight.leftMm - tight.rightMm).toBeGreaterThanOrEqual(40);
    expect(140 - tight.topMm - tight.bottomMm).toBeGreaterThanOrEqual(60);
  });

  it('computes uniform aspect-preserving scale and centers leftover slack without distortion', () => {
    const paperMm = { widthMm: 185, heightMm: 290 };
    // Default thread: top=30, bottom=38, left=0, right=30 => default frame 155x222
    const defaultEdgeMm = { topMm: 30, bottomMm: 38, leftMm: 0, rightMm: 30 };

    // Narrower margins enlarge content frame uniformly
    const zoomIn = resolveCustomPageMarginTransform({
      paperMm,
      defaultEdgeMm,
      customMargins: { topMm: 15, bottomMm: 15, leftMm: 10, rightMm: 10 },
    });
    expect(zoomIn).not.toBeNull();
    // availW = 165 (165/155 = 1.0645), availH = 260 (260/222 = 1.1712) => limited by width
    expect(zoomIn!.scale).toBeCloseTo(165 / 155, 5);
    expect(zoomIn!.targetRectMm.xMm).toBeCloseTo(10, 4);
    expect(zoomIn!.targetRectMm.wMm).toBeCloseTo(165, 4);
    // Vertical leftover centered inside [15, 275]
    const expectedScaledH = 222 * (165 / 155);
    expect(zoomIn!.targetRectMm.yMm).toBeCloseTo(
      15 + (260 - expectedScaledH) / 2,
      4,
    );
    // Verify corner transform maps (defLeft, defTop) -> (targetX, targetY)
    expect(
      zoomIn!.translateXMm + defaultEdgeMm.leftMm * zoomIn!.scale,
    ).toBeCloseTo(zoomIn!.targetRectMm.xMm, 5);
    expect(
      zoomIn!.translateYMm + defaultEdgeMm.topMm * zoomIn!.scale,
    ).toBeCloseTo(zoomIn!.targetRectMm.yMm, 5);
    expect(formatCustomMarginScaleLabel(zoomIn!.scaleDeltaPercent)).toBe(
      '放大 6.5%',
    );

    // Wider margins shrink content frame uniformly
    const zoomOut = resolveCustomPageMarginTransform({
      paperMm,
      defaultEdgeMm,
      customMargins: { topMm: 50, bottomMm: 50, leftMm: 30, rightMm: 30 },
    });
    expect(zoomOut!.scale).toBeLessThan(1);
    expect(formatCustomMarginScaleLabel(zoomOut!.scaleDeltaPercent)).toMatch(
      /^缩小 \d+\.\d%$/,
    );

    expect(
      resolveCustomPageMarginTransform({
        paperMm,
        defaultEdgeMm,
        customMargins: undefined,
      }),
    ).toBeNull();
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

  it('applies CSS scale transform on interior pages in CompiledPageRenderer and skips cover/blank_spacer', () => {
    const layoutWithCustom: BookLayoutConfig = {
      ...BASE_LAYOUT,
      customPageMargins: { topMm: 15, bottomMm: 15, leftMm: 10, rightMm: 10 },
    };
    const expectedTransform =
      resolveBookCustomPageMarginTransform(layoutWithCustom);
    expect(expectedTransform).not.toBeNull();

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
    const interiorHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: interiorPage,
        book: BASE_BOOK,
        layout: layoutWithCustom,
      }),
    );
    expect(interiorHtml).toContain('data-custom-page-margins="15/10/15/10"');
    expect(interiorHtml).toContain('data-custom-margin-stage="true"');
    expect(interiorHtml).toContain(
      `scale(${expectedTransform!.scale.toFixed(6)})`,
    );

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
    expect(blankHtml).not.toContain('data-custom-margin-stage');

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
    expect(coverHtml).not.toContain('data-custom-margin-stage');
  });

  it('scales vector rect, path, and text coordinates/sizes in RecordingDrawContext', () => {
    const mockMeasureCtx = {
      font: '12px sans-serif',
      measureText: (t: string) => ({ width: t.length * 10 }),
    } as unknown as CanvasRenderingContext2D;

    // 1 px = 1 pt for clean arithmetic (widthPx === widthPt)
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
