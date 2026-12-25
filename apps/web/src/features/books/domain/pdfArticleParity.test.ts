import { computePageContentBox } from './banxinChromeModel';
import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { articleBlocksToHtml, htmlToArticleBlocks } from './bookArticleBlocks';
import { drawPageChrome } from './pdfChromeRenderer';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CompiledPageRenderer } from '../components/CompiledPageRenderer';
import { resolveArticleSheetSpec } from '../../articles/domain/articleBookLayout';
import {
  EDITOR_CSS_PX_PER_MM,
  editorCssPxToCanvasPx,
} from './bookTypesettingSpec';
import {
  resolveBlockFontSizePx,
  resolveRunFontSpec,
  splitArticleBlocksToFit,
} from './bookArticleSplitter';
import { createDeterministicTextMeasurer } from './bookTextMeasurer';
import { drawArticlePage } from './pdfArticleRenderer';

interface RecordedCanvasOp {
  op: string;
  args: unknown[];
  fillStyle?: string;
  strokeStyle?: string;
  font?: string;
}

function createMockCanvasContext() {
  const ops: RecordedCanvasOp[] = [];
  const state = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
  };

  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = v;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: CanvasTextAlign) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: CanvasTextBaseline) {
      state.textBaseline = v;
    },
    save: () => ops.push({ op: 'save', args: [] }),
    restore: () => ops.push({ op: 'restore', args: [] }),
    beginPath: () => ops.push({ op: 'beginPath', args: [] }),
    closePath: () => ops.push({ op: 'closePath', args: [] }),
    moveTo: (...args: unknown[]) => ops.push({ op: 'moveTo', args }),
    lineTo: (...args: unknown[]) => ops.push({ op: 'lineTo', args }),
    rect: (...args: unknown[]) => ops.push({ op: 'rect', args }),
    clip: () => ops.push({ op: 'clip', args: [] }),
    fill: () => ops.push({ op: 'fill', args: [], fillStyle: state.fillStyle }),
    stroke: () =>
      ops.push({ op: 'stroke', args: [], strokeStyle: state.strokeStyle }),
    fillRect: (...args: unknown[]) =>
      ops.push({ op: 'fillRect', args, fillStyle: state.fillStyle }),
    strokeRect: (...args: unknown[]) =>
      ops.push({ op: 'strokeRect', args, strokeStyle: state.strokeStyle }),
    fillText: (...args: unknown[]) =>
      ops.push({
        op: 'fillText',
        args,
        fillStyle: state.fillStyle,
        font: state.font,
      }),
    measureText: (text: string) => ({ width: Array.from(text).length * 12 }),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, ops };
}

const SAMPLE_BOOK: BookRecord = {
  id: 'book-1',
  projectId: 'proj-1',
  bookName: '陈氏宗谱',
  headerName: '陈氏宗谱',
  volumeNo: '卷一',
  hallName: '颍川堂',
} as BookRecord;

const SAMPLE_PAGE: CompiledPage = {
  pageNo: 1,
  type: 'article',
  sectionCode: 'body',
  headerTitle: '陈氏宗谱',
  eyebrowTitle: '卷一',
  hallName: '颍川堂',
  title: '重修谱序',
  banxinTitle: '重修谱序',
  html: '<p>正文</p>',
};

const BASE_LAYOUT: BookLayoutConfig = {
  bindingStyle: 'hardcover',
  paperSize: 'd16_210x285',
  lineageStyle: 'modern_double',
  fontFamily: 'song',
  density: 'standard',
  pageNumberStyle: 'chinese',
  borderStyle: 'double',
  fishtailStyle: 'black',
  headerStyle: 'style_1',
  showHeaderName: true,
  showHallName: true,
  openDirection: 'left',
};

describe('PDF chrome & article parity (ADR-0131)', () => {
  it('draws style_1 fishtail-notched header/hall boxes and compact pageCode in banxinSongFont', () => {
    const { ctx, ops } = createMockCanvasContext();
    drawPageChrome(
      ctx,
      1260,
      1710,
      SAMPLE_PAGE,
      SAMPLE_BOOK,
      { ...BASE_LAYOUT, headerStyle: 'style_1', fishtailStyle: 'black' },
      '颍川堂',
      '#ffffff',
      6,
      'left',
    );

    // Top and bottom black fishtail boxes + white hexagonal polygon fills
    const darkFills = ops.filter(
      (o) => o.op === 'fillRect' && o.fillStyle === '#111827',
    );
    const whitePolyFills = ops.filter(
      (o) => o.op === 'fill' && o.fillStyle === '#ffffff',
    );
    expect(darkFills.length).toBeGreaterThanOrEqual(2);
    expect(whitePolyFills.length).toBeGreaterThanOrEqual(2);

    // Middle rail renders compact Chinese banxin pageCode ("〇〇一"), not "第一页"
    const drawnChars = ops
      .filter((o) => o.op === 'fillText')
      .map((o) => String(o.args[0]))
      .join('');
    expect(drawnChars).toContain('〇');
    expect(drawnChars).not.toContain('页');
  });

  it('draws style_3 with neutral top divider and honors outer borderStyle matching computePageContentBox', () => {
    const layout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      headerStyle: 'style_3',
      borderStyle: 'double',
    };
    const { ctx, ops } = createMockCanvasContext();
    const box = drawPageChrome(
      ctx,
      1260,
      1710,
      SAMPLE_PAGE,
      SAMPLE_BOOK,
      layout,
      '颍川堂',
      '#ffffff',
      6,
    );
    const expectedBox = computePageContentBox(1260, 1710, layout, 6);
    expect(box).toEqual(expectedBox);

    // No legacy crimson #8b1e1e header rule
    expect(ops.some((o) => o.strokeStyle === '#8b1e1e')).toBe(false);
    // Double outer border rendered
    const borderRects = ops.filter((o) => o.op === 'strokeRect');
    expect(borderRects.length).toBe(2);
  });

  it('preserves flex-start/flex-end image align, spacers, strikethrough, highlight, annotations, and list/table runs', () => {
    const html = [
      '<p>前段</p>',
      '<p><br></p>',
      '<p>含<s>删除线</s>、<mark>荧光底色</mark>与<span data-annotation-mode="footnote" class="puwen-footnote">小注</span></p>',
      '<ul><li><strong>粗体</strong>列表项</li></ul>',
      '<table><tbody><tr><td><span style="color: #8b1e1e">红字</span>单元格</td></tr></tbody></table>',
      '<img src="/api/v1/projects/p1/article-assets/a.png" width="60%" alignment="flex-start" />',
      '<img src="/api/v1/projects/p1/article-assets/b.png" width="40%" style="justify-content: flex-end" />',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks[1]).toEqual({ kind: 'spacer' });

    const richP = blocks[2];
    expect(richP.kind).toBe('p');
    if (richP.kind === 'p') {
      expect(richP.runs?.some((r) => r.strike && r.text === '删除线')).toBe(true);
      expect(
        richP.runs?.some((r) => r.backgroundColor && r.text === '荧光底色'),
      ).toBe(true);
      expect(
        richP.runs?.some((r) => r.isAnnotation && r.text === '小注'),
      ).toBe(true);
    }

    const listP = blocks[3];
    expect(listP.kind).toBe('p');
    if (listP.kind === 'p') {
      expect(listP.runs?.some((r) => r.bold && r.text === '粗体')).toBe(true);
    }

    const tableBlock = blocks[4];
    expect(tableBlock.kind).toBe('table');
    if (tableBlock.kind === 'table') {
      expect(
        tableBlock.rows[0].cells[0].runs?.some(
          (r) => r.color === '#8b1e1e' && r.text === '红字',
        ),
      ).toBe(true);
    }

    const imgA = blocks[5];
    const imgB = blocks[6];
    expect(imgA).toMatchObject({ kind: 'image', widthPct: 60, align: 'left' });
    expect(imgB).toMatchObject({ kind: 'image', widthPct: 40, align: 'right' });

    // Round-trip HTML preserves spacer and inline marks
    const serialized = articleBlocksToHtml(blocks);
    expect(serialized).toContain('data-spacer="1"');
    expect(serialized).toContain('<s>删除线</s>');
    expect(serialized).toContain('background-color:');
    expect(serialized).toContain('data-annotation-mode="footnote"');
    expect(serialized).toContain('data-align="left"');
    expect(serialized).toContain('data-align="right"');
  });

  it('suppresses hidden image data-caption (including extensionless titles like "图片2") while keeping explicit figcaption (ADR-0133)', () => {
    const html = [
      '<img src="/api/v1/projects/p1/article-assets/IMG_20260101.jpg" data-asset-id="IMG_20260101.jpg" alt="IMG_20260101.jpg" data-caption="IMG_20260101.jpg" width="60%" />',
      '<img src="/api/v1/projects/p1/article-assets/174123_abc.png" data-asset-id="174123_abc.png" alt="图片2" data-caption="图片2" width="60%" />',
      '<figure class="puwen-figure" data-width-pct="70"><img src="/api/v1/projects/p1/article-assets/hall.png" alt="hall.png" /><figcaption>祖祠全景</figcaption></figure>',
      '<p style="line-height: 180%; font-size: 24px">前文<img src="/api/v1/projects/p1/article-assets/x.png" width="50%" />后文</p>',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks[0]).toMatchObject({ kind: 'image', widthPct: 60 });
    expect((blocks[0] as { caption?: string }).caption).toBeUndefined();

    expect(blocks[1]).toMatchObject({ kind: 'image', widthPct: 60 });
    expect((blocks[1] as { caption?: string }).caption).toBeUndefined();
    const previewHtmlForBareImg = articleBlocksToHtml([blocks[1]]);
    expect(previewHtmlForBareImg).not.toContain('<figcaption>');

    expect(blocks[2]).toMatchObject({
      kind: 'image',
      widthPct: 70,
      caption: '祖祠全景',
    });

    expect(blocks[3]).toMatchObject({
      kind: 'p',
      text: '前文',
      lineHeight: 1.8,
      fontSizePx: 24,
    });
    expect(blocks[5]).toMatchObject({
      kind: 'p',
      text: '后文',
      lineHeight: 1.8,
      fontSizePx: 24,
    });
  });

  it('preserves justify alignment, explicit text-indent, block color, and list markers across round-trip (ADR-0134)', () => {
    const html = [
      '<p style="text-align: justify; text-indent: 2em; color: #3b2f2f">敬宗收族，木本水源。</p>',
      '<p style="text-indent: 0">无缩进段落</p>',
      '<ol><li>第一条家训</li><li>第二条家训</li></ol>',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks[0]).toMatchObject({
      kind: 'p',
      align: 'justify',
      indentEm: 2,
      color: '#3b2f2f',
    });
    expect(blocks[1]).toMatchObject({
      kind: 'p',
      noIndent: true,
    });
    expect(blocks[2]).toMatchObject({
      kind: 'p',
      listMarker: '1.',
      listDepth: 0,
      noIndent: true,
    });

    const roundTrip = htmlToArticleBlocks(articleBlocksToHtml(blocks));
    expect(roundTrip[0]).toMatchObject({
      align: 'justify',
      indentEm: 2,
      color: '#3b2f2f',
    });
    expect(roundTrip[2]).toMatchObject({
      listMarker: '1.',
      listDepth: 0,
    });
  });

  it('uses preloaded real image aspect ratios and preserves vertical split styles (ADR-0134)', () => {
    const layout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      paperSize: 'd16_210x285',
      headerStyle: 'style_3',
    };
    const pxPerMm = 5.5;
    const w = Math.round(210 * pxPerMm);
    const h = Math.round(297 * pxPerMm);
    const box = computePageContentBox(w, h, layout, pxPerMm);
    const measurer = createDeterministicTextMeasurer();
    const imgUrl = '/api/v1/projects/p1/article-assets/tall.png';
    const blocks = htmlToArticleBlocks(
      `<p>前导段落第一段。</p><p>前导段落第二段。</p><img src="${imgUrl}" width="80%" /><p>紧随图片后的正文段落第一段。</p><p>紧随图片后的正文段落第二段。</p><p>紧随图片后的正文段落第三段。</p>`,
    );

    // Tall portrait photo (aspect ratio 0.45) forces following text onto page 2
    const portraitPages = splitArticleBlocksToFit(
      measurer,
      box,
      '',
      '',
      blocks,
      true,
      layout,
      pxPerMm,
      { [imgUrl]: 0.45 },
    );
    // Wide panoramic photo (aspect ratio 3.0) keeps everything on page 1
    const panoramicPages = splitArticleBlocksToFit(
      measurer,
      box,
      '',
      '',
      blocks,
      true,
      layout,
      pxPerMm,
      { [imgUrl]: 3.0 },
    );

    expect(portraitPages.length).toBeGreaterThan(panoramicPages.length);
    expect(panoramicPages.length).toBe(1);

    // GB/T CSS px maps to exact physical pt (四号=14pt, 二号=22pt) independent of paper width (ADR-0134 Rev 2)
    const bodyA4Px = editorCssPxToCanvasPx(19, 5.5);
    const body185Px = editorCssPxToCanvasPx(19, 5.5);
    const h1A4Px = editorCssPxToCanvasPx(29, 5.5);
    const h1185Px = editorCssPxToCanvasPx(29, 5.5);
    expect(bodyA4Px).toBe(body185Px);
    expect(h1A4Px).toBe(h1185Px);
    // 14pt @ 5.5px/mm = 27.16px -> 27px; 22pt @ 5.5px/mm = 42.69px -> 43px
    expect(bodyA4Px).toBe(27);
    expect(h1A4Px).toBe(43);
  });

  it('renders justified lines, blockquote archival tint, and list markers cleanly on Canvas (ADR-0134)', async () => {
    const { ctx, ops } = createMockCanvasContext();
    const layout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      headerStyle: 'style_3',
    };
    const box = computePageContentBox(1260, 1710, layout, 6);
    await drawArticlePage(
      ctx,
      box,
      {
        kind: 'article',
        normalizedHtml:
          '<blockquote><p>引用家训内容</p></blockquote><ul><li>列表项正文</li></ul><p style="text-align: justify">一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十</p>',
        suppressTitle: true,
        rawTitle: '',
        rawAuthor: '',
        visibleTitle: '',
        visibleAuthor: '',
        isModernCenter: false,
        writingDirection: 'horizontal',
      },
      layout,
      6,
    );

    // Blockquote draws warm tint + vermilion accent bar
    expect(
      ops.some(
        (o) => o.op === 'fillRect' && o.fillStyle === 'rgba(155, 138, 114, 0.08)',
      ),
    ).toBe(true);
    expect(
      ops.some((o) => o.op === 'fillRect' && o.fillStyle === '#8f3a2b'),
    ).toBe(true);
    // List marker drawn separately in hanging gutter
    expect(
      ops.some((o) => o.op === 'fillText' && o.args[0] === '•'),
    ).toBe(true);
  });

  it('renders H1 (二号 22pt) and body (四号 14pt) identically across all paper sizes and densities (ADR-0134 Rev 2)', async () => {
    const pxPerMm = 5.5;
    const toPt = (px: number) => ((px / pxPerMm) * 72) / 25.4;
    const paperSizes: Array<BookLayoutConfig['paperSize']> = [
      'd16_210x285',
      'thread_185x290',
      'k16_185x260',
    ];
    const densities: Array<BookLayoutConfig['density']> = [
      'compact',
      'standard',
      'loose',
    ];

    for (const paperSize of paperSizes) {
      for (const density of densities) {
        const layout: BookLayoutConfig = {
          ...BASE_LAYOUT,
          paperSize,
          density,
          headerStyle: 'style_1',
        };
        const { ctx, ops } = createMockCanvasContext();
        const box = computePageContentBox(1155, 1634, layout, pxPerMm);
        await drawArticlePage(
          ctx,
          box,
          {
            kind: 'article',
            normalizedHtml:
              '<h1>重修族谱序</h1><p>正文四号内容</p><h1><span style="font-size: 29px">显式二号标题</span></h1><p><span style="font-size: 19px">显式四号正文</span></p>',
            suppressTitle: true,
            rawTitle: '重修族谱序',
            rawAuthor: '',
            visibleTitle: '',
            visibleAuthor: '',
            isModernCenter: false,
            writingDirection: 'horizontal',
          },
          layout,
          pxPerMm,
        );

        const fontPxFor = (needle: string) => {
          const hit = ops.find(
            (o) => o.op === 'fillText' && String(o.args[0]).includes(needle),
          );
          const m = hit?.font?.match(/(\d+(?:\.\d+)?)px/);
          return m ? Number(m[1]) : 0;
        };

        expect(Math.abs(toPt(fontPxFor('重修')) - 22)).toBeLessThan(0.5);
        expect(Math.abs(toPt(fontPxFor('正文四号')) - 14)).toBeLessThan(0.5);
        expect(Math.abs(toPt(fontPxFor('显式二号')) - 22)).toBeLessThan(0.5);
        expect(Math.abs(toPt(fontPxFor('显式四号')) - 14)).toBeLessThan(0.5);
      }
    }
  });

  it('resolves shared block font size and run font spec identically across splitter and PDF painter', () => {
    const pxPerMm = 5.5;
    const defaultFontPx = 20;
    const blockPx = resolveBlockFontSizePx(
      {
        runs: [
          { text: '正文', fontSizePx: 19 },
          { text: '强调', fontSizePx: 29, bold: true },
        ],
      },
      defaultFontPx,
      pxPerMm,
    );
    expect(blockPx).toBe(editorCssPxToCanvasPx(29, pxPerMm));

    const annotationRun = resolveRunFontSpec(
      { text: '注', isAnnotation: true, italic: true },
      defaultFontPx,
      'Songti SC, serif',
      false,
      pxPerMm,
    );
    expect(annotationRun.fontPx).toBe(16);
    expect(annotationRun.fontCss).toBe('italic 400 16px Songti SC, serif');

    const explicitRun = resolveRunFontSpec(
      { text: '大字', fontSizePx: 29, bold: true, fontFamily: 'SimHei' },
      defaultFontPx,
      'Songti SC, serif',
      false,
      pxPerMm,
    );
    expect(explicitRun.fontPx).toBe(editorCssPxToCanvasPx(29, pxPerMm));
    expect(explicitRun.fontCss).toBe(`700 ${explicitRun.fontPx}px SimHei`);
  });

  it('keeps every horizontal line-box strictly inside maxY so bottom lines are never clipped', () => {
    const pxPerMm = EDITOR_CSS_PX_PER_MM;
    const bodyFont = 19;
    const bodyLineH = Math.round(bodyFont * 1.5); // 29px
    const startOffset = Math.round(pxPerMm * 2); // 8px
    // Craft a box tall enough for 3 full line-boxes (8 + 3*29 = 95px) plus
    // 22px leftover (> bodyFont=19px, < bodyLineH=29px). Previously, the
    // splitter checked `cursorY + pFont <= maxY` and squeezed a 4th line whose
    // bottom overflowed maxY by 7px.
    const box = { x: 0, y: 0, w: 220, h: startOffset + bodyLineH * 3 + 22 };
    const text = '桐梓毛台陈氏宗谱凡例正文条款测试文字'.repeat(5);
    const chunks = splitArticleBlocksToFit(
      createDeterministicTextMeasurer(),
      box,
      '',
      '',
      [{ kind: 'p', text }],
      true,
      BASE_LAYOUT,
      pxPerMm,
    );
    expect(chunks.length).toBeGreaterThan(1);
    const firstChunk = chunks[0][0];
    expect(firstChunk.kind).toBe('p');
    // At w=220, bodyFont=19 (~19.38px/CJK char), first line fits ~9 chars
    // (with 2em indent) and subsequent lines ~11 chars => 3 lines <= 33 chars.
    if (firstChunk.kind === 'p') {
      expect(Array.from(firstChunk.text).length).toBeLessThanOrEqual(34);
    }
  });

  it('renders article preview in CompiledPageRenderer using exact physical px margins and 96dpi scaled editor canvas', () => {
    const layout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      paperSize: 'd16_210x285',
      bindingStyle: 'hardcover',
      lineageStyle: 'modern_double',
      headerStyle: 'style_1',
      density: 'standard',
    };
    const editorSpec = resolveArticleSheetSpec(layout);
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: {
          ...SAMPLE_PAGE,
          contentHtml: '<h1>凡例</h1><p>第一条正文内容。</p>',
        },
        book: SAMPLE_BOOK,
        layout,
        resolvedHall: '颍川堂',
        banxinSide: 'left',
      }),
    );

    // Physical px margins (30mm top = 80px, 25mm bottom = 67px at 560/210 px/mm)
    // instead of CSS % padding-top/bottom which CSS resolves against width.
    expect(html).toContain('padding-top:80px');
    expect(html).toContain('padding-bottom:67px');
    // 96dpi article physical preview wrapper matches Puwen editor content width & 1.5 line-height
    expect(html).toContain('data-article-physical-preview="true"');
    expect(html).toContain(`width:${editorSpec.chromeGeometry.contentBox.w}px`);
    expect(html).toContain('font-size:19px');
    expect(html).toContain('line-height:1.5');
  });
});
