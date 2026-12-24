import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BOOK_DISPLAY_LIST_VERSION,
  validateBookDisplayList,
} from '@yunpu/book-engine';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { CompiledPageRenderer } from '../components/CompiledPageRenderer';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { resolveFrontMatterScene } from './frontMatterScene';
import { renderFrontMatterPageToCanvas } from './pdfFrontMatterRenderer';
import {
  RecordingDrawContext,
  type WebBookDrawContext,
} from './recordingDrawContext';

function makeBook(
  layoutOverrides?: Partial<BookLayoutConfig>,
  bookOverrides?: Partial<BookRecord>,
): BookRecord {
  const layoutConfig: BookLayoutConfig = {
    ...DEFAULT_BOOK_LAYOUT,
    ...layoutOverrides,
  };
  return {
    id: 'book-fm-parity',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张明德',
    compilationDate: '2026年12月',
    sections: createEmptyBookSections(),
    layoutConfig,
    updatedAt: '2026-12-23T00:00:00Z',
    ...bookOverrides,
  };
}

interface RecordedCanvas {
  ctx: WebBookDrawContext;
  texts: Array<{ text: string; fillStyle: string }>;
  images: string[];
  strokes: string[];
  loadedUrls: string[];
  loadImage: (url: string) => Promise<HTMLImageElement | null>;
}

function createRecordedCanvas(): RecordedCanvas {
  const texts: Array<{ text: string; fillStyle: string }> = [];
  const images: string[] = [];
  const strokes: string[] = [];
  const loadedUrls: string[] = [];
  const state = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '400 14px serif',
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
  };
  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = String(v);
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = String(v);
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = String(v);
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: string) {
      state.textBaseline = v;
    },
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    fill: () => {},
    stroke: () => {
      strokes.push(state.strokeStyle);
    },
    fillRect: () => {},
    strokeRect: () => {
      strokes.push(state.strokeStyle);
    },
    createRadialGradient: () => ({ addColorStop: () => {} }),
    measureText: (t: string) => ({ width: Array.from(t).length * 12 }),
    fillText: (text: string) => {
      texts.push({ text, fillStyle: state.fillStyle });
    },
    drawImage: (img: unknown) => {
      const src = (img as { src?: string })?.src;
      if (src) images.push(src);
    },
  } as unknown as WebBookDrawContext;

  const loadImage = async (url: string) => {
    loadedUrls.push(url);
    return {
      src: url,
      naturalWidth: 1000,
      naturalHeight: 1400,
      width: 1000,
      height: 1400,
    } as unknown as HTMLImageElement;
  };

  return { ctx, texts, images, strokes, loadedUrls, loadImage };
}

describe('FrontMatterScene DOM vs Canvas PDF parity', () => {
  it('renders custom background images across all 6 front-matter pages in both DOM and PDF', async () => {
    const book = makeBook();
    const types: Array<
      | 'cover'
      | 'cover_inside'
      | 'title_page'
      | 'copyright'
      | 'back_cover_inside'
      | 'back_cover'
    > = [
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'back_cover_inside',
      'back_cover',
    ];

    for (const type of types) {
      const bgUrl = `https://cdn.example.com/bg-${type}.jpg`;
      const page: CompiledPage = {
        pageNo: 1,
        type,
        sectionCode: type,
        headerTitle: '',
        eyebrowTitle: '',
        hallName: '百忍堂',
        frontMatter: {
          style: type === 'title_page' || type === 'copyright' ? 'modern' : 'pine_gold',
          backgroundImageUrl: bgUrl,
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(CompiledPageRenderer, {
          page,
          book,
          layout: book.layoutConfig,
        }),
      );
      expect(html, `${type} DOM should render custom bg`).toContain(bgUrl);

      const scene = resolveFrontMatterScene({ page, book });
      const rec = createRecordedCanvas();
      await renderFrontMatterPageToCanvas(rec.ctx, 560, 800, scene, {
        mode: 'print',
        loadImage: rec.loadImage,
      });
      expect(rec.images, `${type} PDF should draw custom bg`).toContain(bgUrl);
    }
  });

  it('keeps blank_spacer strictly solid white without image loading in DOM', () => {
    const book = makeBook();
    const page: CompiledPage = {
      pageNo: 10,
      type: 'blank_spacer',
      sectionCode: 'blank_spacer',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '',
      frontMatter: {
        style: 'modern',
        backgroundImageUrl: 'https://cdn.example.com/should-not-render.jpg',
      },
    };
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page,
        book,
        layout: book.layoutConfig,
      }),
    );
    expect(html).not.toContain('should-not-render.jpg');
    expect(html).toContain('data-blank-liner-type="blank_spacer"');
  });

  it('renders identical copyrightRows and respects showCopyrightQr=false in DOM and PDF', async () => {
    const book = makeBook({
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        showCopyrightQr: false,
        issueDate: '2026年12月',
        bookFormat: '大度16开',
        printSheets: '18印张',
        printRun: '300册',
        archiveCode: '天字第一号',
      },
    });
    const page: CompiledPage = {
      pageNo: 4,
      type: 'copyright',
      sectionCode: 'copyright',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '百忍堂',
    };
    const scene = resolveFrontMatterScene({ page, book });
    expect(scene.kind).toBe('copyright');
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page,
        book,
        layout: book.layoutConfig,
      }),
    );
    const rec = createRecordedCanvas();
    await renderFrontMatterPageToCanvas(rec.ctx, 560, 800, scene, {
      loadImage: rec.loadImage,
    });

    const pdfJoined = rec.texts.map((t) => t.text).join('\n');
    if (scene.kind === 'copyright') {
      for (const row of scene.copyrightRows) {
        expect(html).toContain(`${row.label}：${row.value}`);
        expect(pdfJoined).toContain(`${row.label}：`);
        expect(pdfJoined).toContain(row.value);
      }
    }
    expect(pdfJoined).not.toContain('堂\u3000\u3000号');
    expect(pdfJoined).not.toContain('责任编辑');
    expect(pdfJoined).not.toContain('典藏说明');
    expect(rec.loadedUrls).toEqual([]);
  });

  it('renders title_page receiptNo in both classical and modern PDF layouts', async () => {
    for (const titleStyle of ['song_landscape', 'modern'] as const) {
      const book = makeBook({
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          pageTemplates: { cover: 'indigo_gold', title: titleStyle },
          archiveCode: '乙未第陆号',
        },
      });
      const page: CompiledPage = {
        pageNo: 3,
        type: 'title_page',
        sectionCode: 'title_page',
        headerTitle: '',
        eyebrowTitle: '',
        hallName: '百忍堂',
      };
      const scene = resolveFrontMatterScene({ page, book });
      const rec = createRecordedCanvas();
      await renderFrontMatterPageToCanvas(rec.ctx, 560, 800, scene, {
        loadImage: rec.loadImage,
      });
      const pdfJoined = rec.texts.map((t) => t.text).join('');
      expect(pdfJoined, `${titleStyle} title_page should draw receiptNo`).toContain(
        '领谱字号：乙未第陆号',
      );
    }
  });

  it('applies resolved modernPalette ink/border colors on dark modern covers in both DOM and PDF', async () => {
    const book = makeBook({
      bindingStyle: 'hardcover',
      lineageStyle: 'modern_double',
      coverTitleSlipStyle: 'gold',
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        pageTemplates: { cover: 'indigo_gold', title: 'modern' },
        coverTitleSlipStyle: 'gold',
      },
    });
    const page: CompiledPage = {
      pageNo: 1,
      type: 'cover',
      sectionCode: 'cover',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '百忍堂',
      frontMatter: {
        style: 'indigo_gold',
        title: '清河张氏宗谱',
        volumeNo: '卷一',
        coverTitleSlipStyle: 'gold',
      },
    };
    const scene = resolveFrontMatterScene({ page, book });
    expect(scene.kind).toBe('cover');
    if (scene.kind === 'cover') {
      expect(scene.modernPalette.ink).toBe('#F4DA6B');
    }

    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page,
        book,
        layout: book.layoutConfig,
      }),
    );
    expect(html).toContain('#F4DA6B');

    const rec = createRecordedCanvas();
    await renderFrontMatterPageToCanvas(rec.ctx, 560, 800, scene, {
      loadImage: rec.loadImage,
    });
    expect(rec.texts.some((t) => t.fillStyle === '#F4DA6B')).toBe(true);
    expect(rec.strokes).toContain('rgba(244,218,107,0.78)');
  });

  it('records pattern_3 (cloud motif) cover through real RecordingDrawContext with valid cubic Bezier ops', async () => {
    const book = makeBook({
      coverPattern: 'pattern_3',
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        coverPattern: 'pattern_3',
        pageTemplates: { cover: 'indigo_gold', title: 'song_landscape' },
      },
    });
    const page: CompiledPage = {
      pageNo: 1,
      type: 'cover',
      sectionCode: 'cover',
      headerTitle: '',
      eyebrowTitle: '',
      hallName: '百忍堂',
      frontMatter: {
        style: 'indigo_gold',
        title: '清河张氏宗谱',
        coverPattern: 'pattern_3',
      },
    };
    const scene = resolveFrontMatterScene({ page, book });
    const recorder = new RecordingDrawContext(
      {
        font: '12px serif',
        measureText: (t: string) =>
          ({ width: Array.from(t).length * 12 }) as TextMetrics,
      },
      560,
      800,
      524.41,
      true,
    );

    await renderFrontMatterPageToCanvas(recorder, 560, 800, scene, {
      mode: 'print',
      loadImage: async () => null,
    });

    const ops = recorder.getOps();
    const hasCubicBezier = ops.some(
      (op) => op.op === 'path' && op.cmds.some((cmd) => cmd.t === 'C'),
    );
    expect(hasCubicBezier).toBe(true);

    const validated = validateBookDisplayList({
      version: BOOK_DISPLAY_LIST_VERSION,
      trimWidthMm: 185,
      trimHeightMm: 290,
      pages: [{ pageNo: 1, kind: 'cover', ops }],
    });
    expect(validated.ok).toBe(true);
  });
});
