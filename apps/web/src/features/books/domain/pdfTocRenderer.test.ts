import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { CompiledPageBody } from '../components/CompiledPageBody';
import type { BookLayoutConfig } from '../types';
import { computePageContentBox } from './banxinChromeModel';
import {
  computeTocPageCapacity,
  formatVerticalTocPageNo,
  mapVerticalPunctuation,
  resolvePaperDimensionsMm,
} from './bookTypesettingEngine';
import { drawTocPage } from './pdfTocRenderer';
import type { WebBookDrawContext } from './recordingDrawContext';

function createRecordingTocCtx() {
  const texts: Array<{ text: string; x: number; y: number; rotated?: boolean }> = [];
  const lineDashes: number[][] = [];
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  let curDash: number[] = [];
  let lastMove = { x: 0, y: 0 };
  let rotated = false;
  let tx = 0;
  let ty = 0;
  const stack: Array<{ rotated: boolean; tx: number; ty: number }> = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: vi.fn(() => {
      stack.push({ rotated, tx, ty });
    }),
    restore: vi.fn(() => {
      const prev = stack.pop();
      if (prev) {
        rotated = prev.rotated;
        tx = prev.tx;
        ty = prev.ty;
      }
    }),
    translate: (x: number, y: number) => {
      tx = x;
      ty = y;
    },
    rotate: (angle: number) => {
      if (Math.abs(angle - Math.PI / 2) < 0.01) rotated = true;
    },
    setLineDash: (dash: number[]) => {
      curDash = [...dash];
    },
    beginPath: vi.fn(),
    moveTo: (x: number, y: number) => {
      lastMove = { x, y };
    },
    lineTo: (x: number, y: number) => {
      lines.push({ x1: lastMove.x, y1: lastMove.y, x2: x, y2: y });
      if (curDash.length > 0) lineDashes.push([...curDash]);
      lastMove = { x, y };
    },
    stroke: vi.fn(),
    fillText: (text: string, x: number, y: number) => {
      texts.push({ text, x: rotated ? tx : x, y: rotated ? ty : y, rotated });
    },
    measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
  } as unknown as WebBookDrawContext;

  return { ctx, texts, lineDashes, lines };
}

const EULER_LAYOUT: BookLayoutConfig = {
  ...DEFAULT_BOOK_LAYOUT,
  lineageStyle: 'euler',
  bindingStyle: 'thread',
  paperSize: 'thread_185x290',
  openDirection: 'right',
  tocStyle: 'vertical',
  headerStyle: 'style_1',
  pageNumberStyle: 'chinese',
};

describe('vertical TOC reference style parity (Web DOM + PDF + capacity)', () => {
  it('formats standard Chinese or Arabic TOC page numbers without 第/页 across vertical & horizontal', () => {
    expect(formatVerticalTocPageNo(1, 'chinese')).toBe('一');
    expect(formatVerticalTocPageNo(9, 'chinese')).toBe('九');
    expect(formatVerticalTocPageNo(10, 'chinese')).toBe('十');
    expect(formatVerticalTocPageNo(11, 'chinese')).toBe('十一');
    expect(formatVerticalTocPageNo(16, 'chinese')).toBe('十六');
    expect(formatVerticalTocPageNo(22, 'chinese')).toBe('二十二');
    expect(formatVerticalTocPageNo(16, 'arabic')).toBe('16');
  });

  it('maps fullwidth/halfwidth brackets, dashes, and ellipses to vertical forms while tightening · spacing', () => {
    expect(mapVerticalPunctuation('家族大事记（编年体）')).toBe('家族大事记︵编年体︶');
    expect(mapVerticalPunctuation('陈国世系 · 世系表')).toBe('陈国世系·世系表');
    expect(mapVerticalPunctuation('《族谱》【上卷】—续…(补)')).toBe('︽族谱︾︻上卷︼︱续︙︵补︶');
  });

  it('draws heading on the right without divider, entries strictly right-to-left, top-aligned, dotted leaders, and zero clipping', () => {
    const cap = computeTocPageCapacity(EULER_LAYOUT, 'vertical');
    expect(cap.firstPage).toBeGreaterThanOrEqual(8);
    expect(cap.firstPage).toBeLessThanOrEqual(12);
    expect(cap.continuationPage).toBeGreaterThanOrEqual(cap.firstPage);

    const pxPerMm = 4;
    const { widthMm, heightMm } = resolvePaperDimensionsMm(EULER_LAYOUT.paperSize);
    const box = computePageContentBox(
      Math.round(widthMm * pxPerMm),
      Math.round(heightMm * pxPerMm),
      EULER_LAYOUT,
      pxPerMm,
      'right',
    );
    const entries = Array.from({ length: cap.firstPage }, (_, idx) => ({
      key: `e-${idx}`,
      title: `篇目${idx + 1}`,
      sectionLabel: '正文',
      level: idx === 0 ? 1 : 2,
      pageNo: idx + 1,
      pageNumberLabel: `第${idx + 1}页`,
      verticalPageLabel: formatVerticalTocPageNo(idx + 1, 'chinese'),
      showSectionPrefix: false,
    }));

    const rec = createRecordingTocCtx();
    drawTocPage(
      rec.ctx,
      box,
      {
        kind: 'toc',
        heading: '全卷目录',
        isModernStyle: false,
        direction: 'vertical',
        entries,
      },
      EULER_LAYOUT,
      pxPerMm,
    );

    const headingChars = rec.texts.filter((t) => t.text === '全' || t.text === '录');
    const titleStartChars = rec.texts.filter((t) => t.text === '篇');
    expect(titleStartChars).toHaveLength(cap.firstPage);
    // 标题位于最右侧，且所有条目从右向左严格递减
    expect(headingChars[0]!.x).toBeGreaterThan(titleStartChars[0]!.x);
    for (let i = 1; i < titleStartChars.length; i++) {
      expect(titleStartChars[i]!.x).toBeLessThan(titleStartChars[i - 1]!.x);
      // 所有条目顶部齐平
      expect(titleStartChars[i]!.y).toBe(titleStartChars[0]!.y);
    }
    // 无标题竖分隔线（全部竖线均为细密点线导引）
    expect(rec.lines.every((l) => l.x1 === l.x2)).toBe(true);
    expect(rec.lineDashes.length).toBe(rec.lines.length);
    expect(rec.lineDashes[0]).toEqual([1.5, 2.5]);
    // 全部文字在 box 底部以内
    expect(rec.texts.every((t) => t.y <= box.y + box.h + 1)).toBe(true);
  });

  it('bottom-aligns vertical Chinese page numbers (一 vs 十六) with tens stacked above ones', () => {
    const pxPerMm = 4;
    const { widthMm, heightMm } = resolvePaperDimensionsMm(EULER_LAYOUT.paperSize);
    const box = computePageContentBox(
      Math.round(widthMm * pxPerMm),
      Math.round(heightMm * pxPerMm),
      EULER_LAYOUT,
      pxPerMm,
      'right',
    );
    const rec = createRecordingTocCtx();
    drawTocPage(
      rec.ctx,
      box,
      {
        kind: 'toc',
        heading: '目录',
        isModernStyle: false,
        direction: 'vertical',
        entries: [
          {
            key: 'e-1',
            title: '姓氏源流',
            sectionLabel: '正文',
            level: 2,
            pageNo: 1,
            pageNumberLabel: '一',
            verticalPageLabel: '一',
            showSectionPrefix: false,
          },
          {
            key: 'e-16',
            title: '领谱字号',
            sectionLabel: '正文',
            level: 2,
            pageNo: 16,
            pageNumberLabel: '十六',
            verticalPageLabel: '十六',
            showSectionPrefix: false,
          },
        ],
      },
      EULER_LAYOUT,
      pxPerMm,
    );

    const col1Ones = rec.texts.find((t) => t.text === '一' && t.x > box.x + box.w * 0.5)!;
    const col16Six = rec.texts.find((t) => t.text === '六')!;
    const col16Ten = rec.texts.find((t) => t.text === '十' && t.x === col16Six.x)!;
    // 个位「一」与「六」底端齐平，十位「十」叠在「六」上方
    expect(col16Six.y).toBe(col1Ones.y);
    expect(col16Ten.y).toBeLessThan(col16Six.y);
    expect(col16Six.y).toBeLessThanOrEqual(box.y + box.h);
  });

  it('rotates Arabic page numbers 90° clockwise in vertical TOC (GB/T 15835 §13)', () => {
    const pxPerMm = 4;
    const { widthMm, heightMm } = resolvePaperDimensionsMm(EULER_LAYOUT.paperSize);
    const box = computePageContentBox(
      Math.round(widthMm * pxPerMm),
      Math.round(heightMm * pxPerMm),
      { ...EULER_LAYOUT, pageNumberStyle: 'arabic' },
      pxPerMm,
      'right',
    );
    const rec = createRecordingTocCtx();
    drawTocPage(
      rec.ctx,
      box,
      {
        kind: 'toc',
        heading: '目录',
        isModernStyle: false,
        direction: 'vertical',
        entries: [
          {
            key: 'e-16',
            title: '领谱字号',
            sectionLabel: '正文',
            level: 2,
            pageNo: 16,
            pageNumberLabel: '16',
            verticalPageLabel: '16',
            showSectionPrefix: false,
          },
        ],
      },
      { ...EULER_LAYOUT, pageNumberStyle: 'arabic' },
      pxPerMm,
    );
    expect(rec.texts.some((t) => t.text === '16' && t.rotated)).toBe(true);

    const webArabicToc = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'toc',
          heading: '目录',
          isModernStyle: false,
          direction: 'vertical',
          entries: [
            {
              key: 'e-16',
              title: '领谱字号',
              sectionLabel: '正文',
              level: 2,
              pageNo: 16,
              pageNumberLabel: '16',
              verticalPageLabel: '16',
              showSectionPrefix: false,
            },
          ],
        },
        pageNumberStyle: 'arabic',
        densityClass: '',
      }),
    );
    expect(webArabicToc).toContain('flex-row-reverse');
    expect(webArabicToc).toContain('text-orientation:mixed');
    expect(webArabicToc).toContain('>16<');

    const rtlIndexHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'lineage_index',
          title: '检索表',
          tableDirection: 'vertical',
          columns: 3,
          isModernStrokeLayout: false,
          strokeGroups: [],
          classicalRows: [
            {
              key: 'r1',
              name: '张三',
              generation: 1,
              generationLabel: '一世',
              fatherName: '',
              targetPageNo: 1,
              pageNumberLabel: '1',
              refLabel: '第1页',
              compactRefLabel: '1',
            },
            {
              key: 'r2',
              name: '李四',
              generation: 1,
              generationLabel: '一世',
              fatherName: '',
              targetPageNo: 2,
              pageNumberLabel: '2',
              refLabel: '第2页',
              compactRefLabel: '2',
            },
          ],
        },
        pageNumberStyle: 'arabic',
        densityClass: '',
      }),
    );
    expect(rtlIndexHtml).toContain('data-index-flow="ltr"');
    expect(rtlIndexHtml).toContain('data-index-plaque="一世"');
    expect(rtlIndexHtml).toContain('data-index-leader="dotted"');
    expect(rtlIndexHtml).toContain('data-index-page-unit="页"');
  });

  it('renders right-to-left vertical TOC in Web DOM with mixed orientation, jump buttons, and zero scrollbars', () => {
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'toc',
          heading: '全卷目录',
          isModernStyle: false,
          direction: 'vertical',
          entries: [
            {
              key: 'vol-1',
              title: '姓氏源流',
              sectionLabel: '正文',
              level: 1,
              pageNo: 1,
              pageNumberLabel: '一',
              verticalPageLabel: '一',
              showSectionPrefix: false,
            },
            {
              key: 'art-16',
              title: '家族大事记（编年体）',
              sectionLabel: '正文',
              level: 2,
              pageNo: 16,
              pageNumberLabel: '十六',
              verticalPageLabel: '十六',
              showSectionPrefix: false,
            },
          ],
        },
        pageNumberStyle: 'chinese',
        densityClass: '',
        onJumpToPage: () => undefined,
      }),
    );

    expect(html).toContain('data-toc-direction="vertical"');
    expect(html).toContain('flex-row-reverse');
    expect(html).toContain('text-orientation:mixed');
    expect(html).not.toContain('text-orientation:upright');
    expect(html).not.toContain('pt-[1.6em]');
    expect(html).toContain('︵编年体︶');
    expect(html).toContain('>十六<');
    expect(html).not.toContain('第十六页');
    expect(html).toContain('<button');

    const horizontalHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: {
          kind: 'toc',
          heading: '目录',
          isModernStyle: false,
          direction: 'horizontal',
          entries: [
            {
              key: 'vol-body',
              title: '正文',
              sectionLabel: '正文',
              level: 1,
              pageNo: 1,
              pageNumberLabel: '一',
              verticalPageLabel: '一',
              showSectionPrefix: true,
            },
          ],
        },
        pageNumberStyle: 'chinese',
        densityClass: '',
      }),
    );
    expect(horizontalHtml).toContain('>正文<');
    expect(horizontalHtml).not.toContain('[正文]');
    expect(horizontalHtml).toContain('>一<');
    expect(horizontalHtml).not.toContain('第一页');
    expect(html).toContain('border-dotted');
    expect(html).not.toContain('overflow-x-auto');
    expect(html).not.toContain('overflow-y-auto');
  });
});

describe('TOC format settings parity (ADR-0216: showPageNumbers, leaderStyle, 3-level indent)', () => {
  it('hides page numbers and skips leader lines in both Web DOM and PDF when tocShowPageNumbers is false or leaderStyle is none', () => {
    const pxPerMm = 4;
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      tocStyle: 'horizontal',
      tocShowPageNumbers: false,
      tocLeaderStyle: 'none',
    };
    const { widthMm, heightMm } = resolvePaperDimensionsMm(layout.paperSize);
    const box = computePageContentBox(
      Math.round(widthMm * pxPerMm),
      Math.round(heightMm * pxPerMm),
      layout,
      pxPerMm,
      'left',
    );
    const entries = [
      {
        key: 'l1',
        title: '卷一',
        sectionLabel: '正文',
        level: 1,
        indentMm: 0,
        pageNo: 1,
        pageNumberLabel: '1',
        verticalPageLabel: '1',
        showSectionPrefix: false,
      },
      {
        key: 'l3',
        title: '迁徙考',
        sectionLabel: '正文',
        level: 3,
        indentMm: 12.7,
        pageNo: 8,
        pageNumberLabel: '8',
        verticalPageLabel: '8',
        showSectionPrefix: false,
      },
    ];
    const format = {
      showPageNumbers: false,
      leaderStyle: 'none' as const,
      levels: {
        1: { visible: true, indentMm: 0 },
        2: { visible: true, indentMm: 6.3 },
        3: { visible: true, indentMm: 12.7 },
      },
    };
    const body = {
      kind: 'toc' as const,
      heading: '目录',
      isModernStyle: true,
      direction: 'horizontal' as const,
      entries,
      format,
    };

    const { ctx, texts, lines } = createRecordingTocCtx();
    drawTocPage(ctx, box, body, layout, pxPerMm);
    expect(texts.some((t) => t.text === '8')).toBe(false);
    expect(lines).toHaveLength(0);
    const l1Text = texts.find((t) => t.text.includes('卷一'));
    const l3Text = texts.find((t) => t.text.includes('迁徙考'));
    expect(l1Text).toBeDefined();
    expect(l3Text).toBeDefined();
    expect(l3Text!.x).toBeGreaterThan(l1Text!.x + 30);

    const html = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body,
        pageNumberStyle: 'arabic',
        densityClass: '',
      }),
    );
    expect(html).toContain('padding-left:12.7mm');
    expect(html).not.toContain('border-bottom');
  });
});
