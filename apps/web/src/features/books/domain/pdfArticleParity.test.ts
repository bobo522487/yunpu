import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { articleBlocksToHtml, htmlToArticleBlocks } from './bookArticleBlocks';
import { drawPageChrome } from './pdfChromeRenderer';
import { computePageContentBox } from './bookTypesettingSpec';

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

  it('suppresses raw image filename data-caption while keeping explicit figcaption and block styles around images (ADR-0133)', () => {
    const html = [
      '<img src="/api/v1/projects/p1/article-assets/IMG_20260101.jpg" data-asset-id="IMG_20260101.jpg" alt="IMG_20260101.jpg" data-caption="IMG_20260101.jpg" width="60%" />',
      '<figure class="puwen-figure" data-width-pct="70"><img src="/api/v1/projects/p1/article-assets/hall.png" alt="hall.png" /><figcaption>祖祠全景</figcaption></figure>',
      '<p style="line-height: 180%; font-size: 24px">前文<img src="/api/v1/projects/p1/article-assets/x.png" width="50%" />后文</p>',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks[0]).toMatchObject({ kind: 'image', widthPct: 60 });
    expect((blocks[0] as { caption?: string }).caption).toBeUndefined();

    expect(blocks[1]).toMatchObject({
      kind: 'image',
      widthPct: 70,
      caption: '祖祠全景',
    });

    expect(blocks[2]).toMatchObject({
      kind: 'p',
      text: '前文',
      lineHeight: 1.8,
      fontSizePx: 24,
    });
    expect(blocks[4]).toMatchObject({
      kind: 'p',
      text: '后文',
      lineHeight: 1.8,
      fontSizePx: 24,
    });
  });
});
