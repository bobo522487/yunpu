import { articleBlocksToHtml, normalizeVerticalArticleImageHtml } from './bookArticleBlocks';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BOOK_LAYOUT,
  extractArticleWritingModeOverride,
  resolveArticleWritingDirection,
  resolveDefaultArticleDirection,
} from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageBody } from '../components/CompiledPageBody';
import { buildPageRenderScene } from './bookPageScene';
import {
  buildCharMappedVerticalTokens,
  planVerticalTokenColumns,
  resolveArticleMetrics,
  tokenizeVerticalRegisterText,
  VERTICAL_LINE_START_FORBIDDEN_CHARS,
} from './bookTextMeasurer';
import { splitArticleBlocksToFit, splitArticleHtmlToPages } from './bookArticleSplitter';
import { paginateArticlePages } from './bookTypesettingEngine';
import { drawArticlePage } from './pdfArticleRenderer';
import { RecordingDrawContext } from './recordingDrawContext';
import { compileTypesetSlice } from './typesetSliceCompiler';

const mockMeasurer = {
  setFont: () => {},
  measureWidth: (text: string) => Array.from(text).length * 14,
};

function makeBook(layoutConfig: BookLayoutConfig): BookRecord {
  return {
    id: 'book-dir-test',
    projectId: 'proj-1',
    bookName: '清河张氏家谱',
    headerName: '清河张氏',
    hallName: '敦本堂',
    volumeNo: '卷一',
    editor: '张某',
    compilationDate: '2026',
    sections: {
      preface: { code: 'preface', label: '卷首', hint: '', collapsed: false, items: [] },
      body: { code: 'body', label: '正文', hint: '', collapsed: false, items: [] },
      lineage: { code: 'lineage', label: '世系', hint: '', collapsed: false, items: [] },
      appendix: { code: 'appendix', label: '附录', hint: '', collapsed: false, items: [] },
      volumes: [],
    },
    layoutConfig,
    editions: [],
    updatedAt: '2026-12-25T00:00:00.000Z',
  };
}

describe('Article writing direction resolution (ADR-0185)', () => {
  it('handles legacy writingMode compatibility accurately', () => {
    // Legacy default 'horizontal' without explicit override -> follows layout
    expect(
      extractArticleWritingModeOverride({
        type: 'doc',
        attrs: { writingMode: 'horizontal' },
      }),
    ).toBeNull();

    // Legacy explicit 'vertical' without override -> preserved as 'vertical' override
    expect(
      extractArticleWritingModeOverride({
        type: 'doc',
        attrs: { writingMode: 'vertical' },
      }),
    ).toBe('vertical');

    // Explicit override always wins over legacy writingMode
    expect(
      extractArticleWritingModeOverride({
        type: 'doc',
        attrs: { writingMode: 'vertical', writingModeOverride: 'horizontal' },
      }),
    ).toBe('horizontal');
    expect(
      extractArticleWritingModeOverride({
        type: 'doc',
        attrs: { writingMode: 'horizontal', writingModeOverride: 'vertical' },
      }),
    ).toBe('vertical');
    expect(
      extractArticleWritingModeOverride({
        type: 'doc',
        attrs: { writingMode: 'vertical', writingModeOverride: null },
      }),
    ).toBeNull();
  });

  it('decouples articleDirection from bindingStyle === thread', () => {
    const threadHorizontal: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      headerStyle: 'style_1',
      articleDirection: 'horizontal',
    };
    const hardcoverVertical: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      headerStyle: 'style_3',
      articleDirection: 'vertical',
    };

    expect(resolveDefaultArticleDirection(threadHorizontal)).toBe('horizontal');
    expect(resolveArticleWritingDirection(threadHorizontal, null)).toBe('horizontal');
    expect(resolveArticleWritingDirection(threadHorizontal, 'vertical')).toBe('vertical');

    expect(resolveDefaultArticleDirection(hardcoverVertical)).toBe('vertical');
    expect(resolveArticleWritingDirection(hardcoverVertical, null)).toBe('vertical');
    expect(resolveArticleWritingDirection(hardcoverVertical, 'horizontal')).toBe('horizontal');
  });

  it('falls back cleanly when legacy layout snapshot omits articleDirection', () => {
    const legacyThread: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      headerStyle: 'style_1',
    };
    delete legacyThread.articleDirection;
    expect(resolveDefaultArticleDirection(legacyThread)).toBe('vertical');

    const legacyModern: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      headerStyle: 'style_3',
    };
    delete legacyModern.articleDirection;
    expect(resolveDefaultArticleDirection(legacyModern)).toBe('horizontal');
  });
});

describe('Vertical column planning, GB/T 15835 weights, and kinsoku', () => {
  it('prevents forbidden closing punctuation from starting a new vertical column', () => {
    const tokens = tokenizeVerticalRegisterText('天地玄黄宇宙洪荒，日月盈昃');
    const stepY = 20;
    // Exactly 8 full-width CJK chars fit (8 * 20 = 160); '，' would overflow to col 2
    const plan = planVerticalTokenColumns(tokens, {
      maxHeight: 160,
      stepY,
      firstColIndentUnits: 0,
    });
    expect(plan.columns.length).toBeGreaterThanOrEqual(2);
    const secondColFirst = plan.columns[1]?.items[0]?.token.text;
    expect(VERTICAL_LINE_START_FORBIDDEN_CHARS.has(secondColFirst ?? '')).toBe(false);
  });

  it('pushes down previous char when hanging tolerance is exceeded', () => {
    const tokens = tokenizeVerticalRegisterText('一二三四五。六七');
    const stepY = 20;
    // With maxHeight = 100 and indent = 0, '一二三四五' fill exactly 100;
    // '。' lands at 100..120 -> 120 > 100 + 0.55 * 20 (111), so '五。' pushes to col 2!
    const plan = planVerticalTokenColumns(tokens, {
      maxHeight: 100,
      stepY,
      firstColIndentUnits: 0,
    });
    expect(plan.columns[0].items.map((i) => i.token.text).join('')).toBe('一二三四');
    expect(plan.columns[1].items.map((i) => i.token.text).join('')).toBe('五。六七');
  });

  it('applies 2-char top indent to every column when allColsTopIndentUnits is set (blockquote)', () => {
    const tokens = tokenizeVerticalRegisterText('子曰学而时习之不亦说乎有朋自远方来');
    const plan = planVerticalTokenColumns(tokens, {
      maxHeight: 140,
      stepY: 20,
      firstColIndentUnits: 0,
      allColsTopIndentUnits: 2,
    });
    expect(plan.columns.length).toBeGreaterThanOrEqual(2);
    expect(plan.columns[0].items[0].yOffset).toBe(40);
    expect(plan.columns[1].items[0].yOffset).toBe(40);
  });

  it('derives vertical column pitch from proseTypography.lineHeight with 1.35 floor', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'hei', fontSizePt: 16 },
        h3: { fontFamily: 'hei', fontSizePt: 15 },
        lineHeight: 1.8,
      },
    };
    const m = resolveArticleMetrics(layout, 4, 'vertical');
    expect(m.isVertical).toBe(true);
    expect(m.verticalColStepX).toBeCloseTo(m.bodyFont * 1.8, 5);
    expect(m.verticalCharStepRatio).toBe(1.08);
  });

  it('splits vertical paragraphs with continuation noIndent = true and honors direction override', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      articleDirection: 'horizontal',
    };
    const longText = '先祖迁居清河以来耕读传家绵延数十世子孙繁衍遍布九州。'.repeat(6);
    const box = { x: 40, y: 40, w: 120, h: 160 };

    // Explicit vertical override produces multi-page vertical chunks with continuation noIndent
    const vertChunks = splitArticleBlocksToFit(
      mockMeasurer,
      box,
      '源流',
      '张某',
      [{ kind: 'p', text: longText }],
      false,
      layout,
      4,
      undefined,
      'vertical',
    );
    expect(vertChunks.length).toBeGreaterThan(1);
    const secondFirst = vertChunks[1]?.[0];
    expect(secondFirst?.kind === 'p' && secondFirst.noIndent).toBe(true);
  });
});

describe('Vertical PDF DisplayList recording & Web preview parity', () => {
  it('records 90deg clockwise rotation for ASCII digits and maps full-width punctuation', async () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
    };
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 14 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 440, 500, 312);
    await drawArticlePage(
      ctx,
      { x: 40, y: 40, w: 360, h: 420 },
      {
        kind: 'article',
        normalizedHtml: '<p>建于1928年（民国十七年），历时3载。</p>',
        suppressTitle: false,
        rawTitle: '族谱序',
        rawAuthor: '张公',
        visibleTitle: '族谱序',
        visibleAuthor: '张公',
        isModernCenter: false,
        writingDirection: 'vertical',
      },
      layout,
      4,
    );

    const textOps = ctx.getOps().filter((op) => op.op === 'text');
    const rotatedDigits = textOps.filter(
      (op) => op.op === 'text' && op.rotateDeg === 90 && /1928|3/.test(op.text),
    );
    expect(rotatedDigits.length).toBeGreaterThanOrEqual(2);

    const mappedPunct = textOps.some(
      (op) => op.op === 'text' && (op.text === '︵' || op.text === '︶'),
    );
    expect(mappedPunct).toBe(true);
  });

  it('draws vertical blockquote with right rule and all-column 2-char top indent', async () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
    };
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 14 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 440, 500, 312);
    await drawArticlePage(
      ctx,
      { x: 40, y: 40, w: 360, h: 160 },
      {
        kind: 'article',
        normalizedHtml: '<blockquote><p>子曰学而时习之不亦说乎有朋自远方来不亦乐乎</p></blockquote>',
        suppressTitle: false,
        rawTitle: '',
        rawAuthor: '',
        visibleTitle: '',
        visibleAuthor: '',
        isModernCenter: false,
        writingDirection: 'vertical',
      },
      layout,
      4,
    );

    const ops = ctx.getOps();
    const ruleOp = ops.find(
      (op) => op.op === 'path' && op.stroke === '#8f3a2b',
    );
    expect(ruleOp).toBeDefined();

    const textOps = ops.filter((op) => op.op === 'text');
    expect(textOps.length).toBeGreaterThan(2);
    // All columns start indented down by 2 chars from the top of the box
    const minY = Math.min(...textOps.map((op) => (op.op === 'text' ? op.y : 999)));
    const boxTopPt = 40 * (312 / 440);
    expect(minY).toBeGreaterThan(boxTopPt + 20);
  });

  it('draws a single right rule for a multi-paragraph blockquote (M2)', async () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
    };
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 14 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 440, 500, 312);
    await drawArticlePage(
      ctx,
      { x: 40, y: 40, w: 360, h: 200 },
      {
        kind: 'article',
        normalizedHtml:
          '<blockquote><p>第一段引文。</p><p>第二段引文。</p><p>第三段引文。</p></blockquote>',
        suppressTitle: false,
        rawTitle: '',
        rawAuthor: '',
        visibleTitle: '',
        visibleAuthor: '',
        isModernCenter: false,
        writingDirection: 'vertical',
      },
      layout,
      4,
    );
    const ruleOps = ctx
      .getOps()
      .filter((op) => op.op === 'path' && op.stroke === '#8f3a2b');
    expect(ruleOps).toHaveLength(1);
  });

  it('advances author and body past all wrapped columns of a long title (M1)', async () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
    };
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 14 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 440, 500, 312);
    const pxToPt = 312 / 440;
    await drawArticlePage(
      ctx,
      { x: 40, y: 40, w: 360, h: 140 },
      {
        kind: 'article',
        normalizedHtml: '<p>正文首字</p>',
        suppressTitle: false,
        rawTitle: '清河张氏第十二次重修族谱总序',
        rawAuthor: '撰稿人',
        visibleTitle: '清河张氏第十二次重修族谱总序',
        visibleAuthor: '撰稿人',
        isModernCenter: false,
        writingDirection: 'vertical',
      },
      layout,
      4,
    );
    const textOps = ctx.getOps().filter((op) => op.op === 'text');
    const titleXs = textOps
      .filter((op) => op.op === 'text' && '清河张氏第十二次重修族谱总序'.includes(op.text))
      .map((op) => (op.op === 'text' ? op.x : 0));
    const authorXs = textOps
      .filter((op) => op.op === 'text' && '撰稿人'.includes(op.text))
      .map((op) => (op.op === 'text' ? op.x : 0));
    expect(titleXs.length).toBeGreaterThan(2);
    expect(authorXs.length).toBeGreaterThan(0);
    // Author must sit strictly to the left of the leftmost wrapped title column
    expect(Math.max(...authorXs)).toBeLessThan(Math.min(...titleXs) - 8 * pxToPt);
  });

  it('preserves middle-dot spacing parity between splitter and renderer', () => {
    const tokens = buildCharMappedVerticalTokens('甲 · 乙');
    expect(tokens.map((t) => t.text)).toEqual(['甲', ' ', '·', ' ', '乙']);
  });

  it('handles vertical pageBreak, hr, listMarker, and upright image/table blocks (Q4)', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
    };
    const box = { x: 40, y: 40, w: 500, h: 420 };
    const chunks = splitArticleBlocksToFit(
      mockMeasurer,
      box,
      '',
      '',
      [
        { kind: 'p', text: '第一页列表', listMarker: '1. ' },
        { kind: 'hr' },
        { kind: 'pageBreak' },
        { kind: 'image', src: 'data:image/png;base64,', widthPct: 40 },
        { kind: 'table', rows: [{ cells: [{ text: '名', isHeader: true }] }] },
      ],
      true,
      layout,
      4,
      undefined,
      'vertical',
    );
    expect(chunks).toHaveLength(2);
    expect(chunks[0].some((b) => b.kind === 'hr')).toBe(true);
    expect(chunks[1].some((b) => b.kind === 'image')).toBe(true);
    expect(chunks[1].some((b) => b.kind === 'table')).toBe(true);
  });

  it('propagates writingDirection from compileTypesetSlice through buildPageRenderScene to CompiledPageBody', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      articleDirection: 'horizontal',
    };
    const book = makeBook(layout);
    const mockArticle: ArticleDocument = {
      id: 'art-1',
      folderId: null,
      seq: 1,
      title: '家规',
      author: '张氏',
      docType: 'rules',
      status: 'draft',
      privacy: 'clan',
      contentJson: {
        type: 'doc',
        attrs: { writingMode: 'horizontal' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '孝悌忠信。' }] }],
      },
      citations: [],
      linkedPersonIds: [],
      linkedChartIds: [],
      wordCount: 5,
      version: 1,
      updatedAt: '2026-12-25T00:00:00.000Z',
    };
    const slice = compileTypesetSlice({
      kind: 'article',
      projectId: 'proj-1',
      article: mockArticle,
      liveHtml: '<p>孝悌忠信。</p>',
      writingModeOverride: 'vertical',
      book,
    });

    const page = slice.pages[0] as CompiledPage;
    expect(page.writingDirection).toBe('vertical');

    const scene = buildPageRenderScene({
      page,
      book,
      layout,
      resolvedHall: '敦本堂',
    });
    expect(scene.body.kind).toBe('article');
    if (scene.body.kind !== 'article') return;
    expect(scene.body.writingDirection).toBe('vertical');

    const html = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: scene.body,
        pageNumberStyle: 'chinese',
        densityClass: 'text-[14px]',
        articleRenderContext: {
          layout,
          editorContentWidth: 497,
          editorContentHeight: 795,
          scale: 1,
        },
      }),
    );
    expect(html).toContain('data-article-writing-direction="vertical"');
    expect(html).toContain('writing-mode:vertical-rl');
    expect(html).toContain('text-orientation:mixed');
    expect(html).toContain('horizontal-tb');
  });

  it('coalesces pre-split continuation pages in paginateArticlePages to avoid 1-column orphan pages', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      headerStyle: 'style_1',
      articleDirection: 'vertical',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 12 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'hei', fontSizePt: 16 },
        h3: { fontFamily: 'hei', fontSizePt: 15 },
        lineHeight: 1.5,
      },
    };
    const para =
      '凡我族人当敬祖睦族耕读传家孝悌忠信礼义廉耻须臾不可忘本源流世系务必详核毋滥毋漏以昭信史。';
    const html =
      `<h1>修谱凡例</h1>` +
      Array.from({ length: 12 }, (_, idx) => `<p>第${idx + 1}条：${para}</p>`).join('');

    // Simulate bookCompiler pre-splitting at 96dpi (3.7795 px/mm)
    const preSplitChunks = splitArticleHtmlToPages(html, {
      layout,
      pageTitle: '修谱凡例',
      suppressPageTitle: true,
      pxPerMm: 3.7795,
      writingDirection: 'vertical',
    });
    expect(preSplitChunks.length).toBeGreaterThanOrEqual(2);

    const preSplitPages: CompiledPage[] = preSplitChunks.map((chunkHtml, idx) => ({
      pageNo: idx + 1,
      sourceNodeId: 'art-rules',
      type: 'article',
      sectionCode: 'body',
      headerTitle: '清河张氏',
      eyebrowTitle: '正文',
      hallName: '敦本堂',
      title: idx === 0 ? '修谱凡例' : '',
      contentHtml: chunkHtml,
      writingDirection: 'vertical',
    }));

    // Re-paginate at print-grade 7 px/mm (same as paginateCompiledPagesWithPdfMetrics)
    const repaginated = paginateArticlePages(
      mockMeasurer,
      preSplitPages,
      layout,
      Math.round(185 * 7),
      Math.round(290 * 7),
      7,
    );

    // Every emitted page must contain substantial text — zero tiny 1-column orphan pages
    expect(repaginated.length).toBe(preSplitChunks.length);
    for (const pg of repaginated) {
      const plainLen = String(pg.contentHtml || '').replace(/<[^>]+>/g, '').length;
      expect(plainLen).toBeGreaterThan(80);
    }
  });

  it('packs vertical columns without Math.ceil rounding drift or 16px height subtraction (ADR-0189)', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'hei', fontSizePt: 16 },
        h3: { fontFamily: 'hei', fontSizePt: 15 },
        lineHeight: 1.5,
      },
    };
    const m = resolveArticleMetrics(layout, 3.7795, 'vertical');
    // 20 列精确宽度：浮点列距避免因 Math.ceil 累计误差少排一列
    const targetCols = 20;
    const exactWidth = Math.floor(targetCols * m.verticalColStepX);
    const charStepY = m.bodyFont * m.verticalCharStepRatio;
    const charsPerCol = 10;
    const box = { x: 0, y: 0, w: exactWidth, h: Math.ceil(charsPerCol * charStepY) };
    // 20 列 * 10 字 = 200 字；此前 box.h - 16 与 Math.ceil 会提前断页
    const text = '甲'.repeat(targetCols * charsPerCol - 2);
    const chunks = splitArticleBlocksToFit(
      mockMeasurer,
      box,
      '',
      '',
      [{ kind: 'p', text, noIndent: true }],
      true,
      layout,
      3.7795,
      undefined,
      'vertical',
    );
    expect(chunks).toHaveLength(1);
  });

  it('renders vertical preview with zero top/bottom padding and horizontal preview with dynamic heading CSS vars (ADR-0189)', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 24 },
        h2: { fontFamily: 'kai', fontSizePt: 18 },
        h3: { fontFamily: 'fangsong', fontSizePt: 15 },
        lineHeight: 1.6,
      },
    };
    const vertHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'article',
          normalizedHtml: '<h1>卷首</h1><p>正文测试。</p>',
          suppressTitle: true,
          rawTitle: '卷首',
          rawAuthor: '',
          visibleTitle: '',
          visibleAuthor: '',
          isModernCenter: false,
          writingDirection: 'vertical',
        },
        pageNumberStyle: 'chinese',
        densityClass: 'text-[14px]',
        articleRenderContext: {
          layout,
          editorContentWidth: 497,
          editorContentHeight: 795,
          scale: 1,
        },
      }),
    );
    expect(vertHtml).toContain('padding-top:0');
    expect(vertHtml).toContain('padding-bottom:0');
    expect(vertHtml).not.toContain('padding-top:8px');
    expect(vertHtml).toContain('text-spacing-trim:normal');
    expect(vertHtml).toContain('--pv-h1-font:');
    expect(vertHtml).toContain('--pv-h2-font:');
    expect(vertHtml).toContain('--pv-h3-font:');

    const horizHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'article',
          normalizedHtml: '<h1>一</h1><h2>二</h2><h3>三</h3><p>正文</p>',
          suppressTitle: false,
          rawTitle: '谱序',
          rawAuthor: '',
          visibleTitle: '谱序',
          visibleAuthor: '',
          isModernCenter: true,
          writingDirection: 'horizontal',
        },
        pageNumberStyle: 'arabic',
        densityClass: 'text-[14px]',
        articleRenderContext: {
          layout,
          editorContentWidth: 560,
          editorContentHeight: 820,
          scale: 1,
        },
      }),
    );
    expect(horizHtml).toContain('padding-top:0');
    expect(horizHtml).toContain('--pv-h1-size:');
    expect(horizHtml).toContain('--pv-h2-size:');
    expect(horizHtml).toContain('--pv-h3-size:');
    expect(horizHtml).not.toContain('text-[29px]');
    expect(horizHtml).not.toContain('text-[21px]');
    expect(horizHtml).not.toContain('text-[20px]');
  });

  it('keeps headingFont single-sourced with headingFontFamilies.h1 and injects fallback font vars (ADR-0189)', () => {
    const legacyLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
      proseTypography: undefined,
    };
    const m = resolveArticleMetrics(legacyLayout, 4, 'vertical');
    expect(m.headingFont).toBe(m.headingFontFamilies.h1);

    const fallbackHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'article',
          normalizedHtml: '<h1>卷首</h1><p>正文</p>',
          suppressTitle: true,
          rawTitle: '卷首',
          rawAuthor: '',
          visibleTitle: '',
          visibleAuthor: '',
          isModernCenter: false,
          writingDirection: 'vertical',
        },
        pageNumberStyle: 'chinese',
        densityClass: 'text-[14px]',
      }),
    );
    expect(fallbackHtml).toContain('--pv-h1-font:inherit');
    expect(fallbackHtml).toContain('--pv-h2-font:inherit');
    expect(fallbackHtml).toContain('--pv-h3-font:inherit');
  });

  it('uses per-level headingFontFamilies for h2/h3 in PDF rendering (ADR-0189)', async () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'horizontal',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'kai', fontSizePt: 16 },
        h3: { fontFamily: 'fangsong', fontSizePt: 15 },
        lineHeight: 1.5,
      },
    };
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 14 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 440, 500, 312);
    await drawArticlePage(
      ctx,
      { x: 40, y: 40, w: 360, h: 420 },
      {
        kind: 'article',
        normalizedHtml: '<h2>二级标题</h2><h3>三级标题</h3>',
        suppressTitle: false,
        rawTitle: '',
        rawAuthor: '',
        visibleTitle: '',
        visibleAuthor: '',
        isModernCenter: false,
        writingDirection: 'horizontal',
      },
      layout,
      4,
    );
    const ops = ctx.getOps().filter((op) => op.op === 'text');
    const h2Op = ops.find((op) => op.op === 'text' && op.text.includes('二'));
    const h3Op = ops.find((op) => op.op === 'text' && op.text.includes('三'));
    expect(h2Op && h2Op.op === 'text' ? h2Op.fontRole : '').toBe('kai');
    // typographyRegistry 将隐藏字体 fangsong 静默映射为 song，仍区别于 h1 (hei) 与 h2 (kai)
    expect(h3Op && h3Op.op === 'text' ? h3Op.fontRole : '').toBe('song');
  });

  it('respects block.lineHeight on vertical headings when splitting pages', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      articleDirection: 'vertical',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'hei', fontSizePt: 16 },
        h3: { fontFamily: 'hei', fontSizePt: 15 },
        lineHeight: 1.5,
      },
    };
    const m = resolveArticleMetrics(layout, 3.7795, 'vertical');
    const trailingGap = Math.ceil(m.titleFont * 0.65);
    const pStepX = m.bodyFont * 1.5;
    // 宽度恰好容纳 lineHeight=1.5 标题 + 尾距 + 1 列正文，不足以容纳 lineHeight=2 标题与首段同页
    const box = {
      x: 0,
      y: 0,
      w: Math.ceil(m.titleFont * 1.5 + trailingGap + pStepX),
      h: 400,
    };
    const normalChunks = splitArticleBlocksToFit(
      mockMeasurer,
      box,
      '凡例',
      '',
      [
        { kind: 'h1', text: '凡例', lineHeight: 1.5 },
        { kind: 'p', text: '一', noIndent: true },
      ],
      true,
      layout,
      3.7795,
      undefined,
      'vertical',
    );
    const wideChunks = splitArticleBlocksToFit(
      mockMeasurer,
      box,
      '凡例',
      '',
      [
        { kind: 'h1', text: '凡例', lineHeight: 2 },
        { kind: 'p', text: '一', noIndent: true },
      ],
      true,
      layout,
      3.7795,
      undefined,
      'vertical',
    );
    expect(normalChunks).toHaveLength(1);
    expect(wideChunks.length).toBeGreaterThan(1);
  });


  it('normalizes bare <img> and <figure> widths with --puwen-fig-w-pct (10%-90%, default 70%) for vertical preview parity', () => {
    const bareImgHtml =
      '<p>前文叙述。</p><p><img src="/api/v1/projects/p1/article-assets/a.jpg" width="42%" style="width: 42%;" data-width-pct="42" /></p><p>后文接续。</p>';
    const normalized = normalizeVerticalArticleImageHtml(bareImgHtml);
    expect(normalized).toContain(
      '<figure class="puwen-figure" data-width-pct="42" style="--puwen-fig-w-pct: 42">',
    );
    expect(normalized).toContain('<p>前文叙述。</p>');
    expect(normalized).toContain('<p>后文接续。</p>');

    // Oversized 100% figure is clamped to 90%, unset width defaults to 70%
    const existingFigs =
      '<figure class="puwen-figure" data-width-pct="100"><img src="/a.png" style="width: 100%" /></figure>' +
      '<figure class="puwen-figure"><img src="/b.png" /></figure>';
    const normalizedFigs = normalizeVerticalArticleImageHtml(existingFigs);
    expect(normalizedFigs).toContain('--puwen-fig-w-pct: 90');
    expect(normalizedFigs).toContain('--puwen-fig-w-pct: 70');

    // Horizontal mode is untouched in bookPageScene; vertical mode normalizes images
    const verticalHtml = articleBlocksToHtml([
      {
        kind: 'image',
        src: '/api/v1/projects/p1/article-assets/c.jpg',
        widthPct: 45,
        caption: '旧宅',
      },
    ]);
    expect(verticalHtml).toContain('style="--puwen-fig-w-pct: 45"');
  });
});
