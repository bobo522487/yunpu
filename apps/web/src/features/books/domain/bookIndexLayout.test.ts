import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import {
  buildHorizontalIndexColumns,
  buildVerticalIndexTiers,
  computeIndexRowsPerPage,
  formatCompactIndexGenLabel,
  normalizeIndexColumnCount,
  type IndexLayoutRowInput,
} from './bookIndexLayout';
import {
  groupIndexRowsByStrokeAndPinyin,
  sortIndexRowsGlobally,
} from './chineseIndexGrouper';
import { CompiledPageBody } from '../components/CompiledPageBody';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { LineageIndexPageScene } from './bookPageScene';
import { drawLineageIndexPage } from './pdfLineageRenderer';
import type { WebBookDrawContext } from './recordingDrawContext';

describe('bookIndexLayout & global sorting (ADR-0188)', () => {
  it('sorts index rows globally by strokeCount -> pinyinInitial -> generation -> name -> pageRef', () => {
    const rows: IndexLayoutRowInput[] = [
      { name: '陈明', generation: 5, fatherName: '', pageRef: 18 },
      { name: '丁一', generation: 3, fatherName: '', pageRef: 10 },
      { name: '王二', generation: 4, fatherName: '', pageRef: 12 },
      { name: '王二', generation: 2, fatherName: '', pageRef: 8 },
      { name: 'Alice', generation: 1, fatherName: '', pageRef: 5 },
      { name: '一凡', generation: 2, fatherName: '', pageRef: 6 },
    ];

    const sorted = sortIndexRowsGlobally(rows);
    expect(sorted.map((r) => `${r.name}@${r.generation}`)).toEqual([
      '一凡@2',
      '丁一@3',
      '王二@2',
      '王二@4',
      '陈明@5',
      'Alice@1',
    ]);
  });

  it('normalizes column counts to [3, 6] and computes deterministic page capacities', () => {
    expect(normalizeIndexColumnCount(undefined)).toBe(4);
    expect(normalizeIndexColumnCount(1)).toBe(3);
    expect(normalizeIndexColumnCount(9)).toBe(6);

    expect(computeIndexRowsPerPage('horizontal', 4)).toBeGreaterThanOrEqual(60);
    expect(computeIndexRowsPerPage('vertical', 4)).toBeGreaterThanOrEqual(40);
    expect(computeIndexRowsPerPage('horizontal', 6)).toBeGreaterThan(
      computeIndexRowsPerPage('horizontal', 3),
    );
  });

  it('formats compact Chinese generation labels cleanly', () => {
    expect(formatCompactIndexGenLabel(1)).toBe('一世');
    expect(formatCompactIndexGenLabel(5)).toBe('五世');
    expect(formatCompactIndexGenLabel(10)).toBe('十世');
    expect(formatCompactIndexGenLabel(12)).toBe('十二世');
    expect(formatCompactIndexGenLabel(25)).toBe('二十五世');
    expect(formatCompactIndexGenLabel(undefined)).toBe('');
  });

  it('prevents orphaned stroke or initial headers at the bottom of horizontal columns', () => {
    const rows: IndexLayoutRowInput[] = [
      { name: '一甲', generation: 1, fatherName: '', pageRef: 1 },
      { name: '一乙', generation: 2, fatherName: '', pageRef: 2 },
      { name: '丁甲', generation: 1, fatherName: '', pageRef: 3 },
      { name: '丁乙', generation: 2, fatherName: '', pageRef: 4 },
      { name: '王甲', generation: 1, fatherName: '', pageRef: 5 },
      { name: '王乙', generation: 2, fatherName: '', pageRef: 6 },
      { name: '陈甲', generation: 1, fatherName: '', pageRef: 7 },
      { name: '陈乙', generation: 2, fatherName: '', pageRef: 8 },
    ];
    const groups = groupIndexRowsByStrokeAndPinyin(sortIndexRowsGlobally(rows));
    const columns = buildHorizontalIndexColumns(groups, 3, 'arabic');

    expect(columns).toHaveLength(3);
    for (const col of columns) {
      if (col.length > 0) {
        const last = col[col.length - 1];
        expect(last?.kind).toBe('entry');
      }
    }
    const allEntries = columns.flat().filter((item) => item.kind === 'entry');
    expect(allEntries).toHaveLength(rows.length);
  });

  it('builds tiered LTR vertical layout grouped by generation plaques in ascending generation order', () => {
    const rows: IndexLayoutRowInput[] = [
      { name: '陈三', generation: 8, fatherName: '', pageRef: 33 },
      { name: '一甲', generation: 1, fatherName: '', pageRef: 11 },
      { name: '王二', generation: 5, fatherName: '', pageRef: 22 },
      { name: '王四', generation: 5, fatherName: '', pageRef: 24 },
    ];
    const vertical = buildVerticalIndexTiers(rows, 4, 'arabic');

    expect(vertical.flow).toBe('ltr');
    expect(vertical.tierCount).toBeGreaterThanOrEqual(2);
    expect(vertical.tiers).toHaveLength(vertical.tierCount);
    const allSlots = vertical.tiers.flatMap((t) => t.slots);
    const plaqueSlots = allSlots.filter((s) => s.kind === 'generation');
    expect(plaqueSlots.map((s) => s.label)).toEqual(['一世', '五世', '八世']);
    // No stroke or pinyin initial slots in generation-grouped vertical index
    expect(allSlots.some((s) => s.kind === 'stroke' || s.kind === 'initial')).toBe(false);

    const entrySlots = allSlots.filter((s) => s.kind === 'entry');
    expect(entrySlots.map((s) => s.name)).toEqual(['一甲', '王二', '王四', '陈三']);
    expect(entrySlots[1]).toMatchObject({
      name: '王二',
      generationLabel: '五世',
      pageRef: 22,
      compactPageLabel: '22',
    });
  });

  it('renders vertical LTR generation-plaque index with dotted leaders and 页 unit, while keeping horizontal stroke/pinyin layout', () => {
    const rows: IndexLayoutRowInput[] = [
      { name: '王二', generation: 5, fatherName: '', pageRef: 22 },
      { name: '陈三', generation: 8, fatherName: '', pageRef: 33 },
    ];
    const strokeGroups = groupIndexRowsByStrokeAndPinyin(sortIndexRowsGlobally(rows));

    const verticalScene: LineageIndexPageScene = {
      kind: 'lineage_index',
      title: '检索表',
      columns: 4,
      tableDirection: 'vertical',
      isModernStrokeLayout: false,
      strokeGroups,
      classicalRows: [],
    };
    const verticalHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: verticalScene,
        pageNumberStyle: 'arabic',
        densityClass: '',
      }),
    );
    expect(verticalHtml).toContain('data-index-flow="ltr"');
    expect(verticalHtml).toContain('data-index-tiers=');
    expect(verticalHtml).toContain('data-index-plaque="五世"');
    expect(verticalHtml).toContain('data-index-plaque="八世"');
    expect(verticalHtml).toContain('data-index-leader="dotted"');
    expect(verticalHtml).toContain('data-index-page-unit="页"');
    expect(verticalHtml).toContain('王二');

    const horizontalScene: LineageIndexPageScene = {
      kind: 'lineage_index',
      title: '检索表',
      columns: 4,
      tableDirection: 'horizontal',
      isModernStrokeLayout: true,
      strokeGroups,
      classicalRows: [],
    };
    const horizontalHtml = renderToStaticMarkup(
      React.createElement(CompiledPageBody, {
        body: horizontalScene,
        pageNumberStyle: 'arabic',
        densityClass: '',
      }),
    );
    expect(horizontalHtml).toContain('data-index-column="0"');
    expect(horizontalHtml).toContain('【 W 】');
    expect(horizontalHtml).toContain('王二');
    expect(horizontalHtml).toContain('22');
  });

  it('draws vertical generation plaques LTR with double rounded border, dotted leaders, and stacked 页 unit in PDF', () => {
    const texts: Array<{ text: string; x: number; y: number }> = [];
    const dashes: number[][] = [];
    const roundRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    let curDash: number[] = [];

    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(() => {
        if (curDash.length > 0) dashes.push([...curDash]);
      }),
      stroke: vi.fn(),
      fill: vi.fn(),
      setLineDash: (dash: number[]) => {
        curDash = [...dash];
      },
      roundRect: (x: number, y: number, w: number, h: number) => {
        roundRects.push({ x, y, w, h });
      },
      rect: vi.fn(),
      fillText: (text: string, x: number, y: number) => {
        texts.push({ text, x, y });
      },
      measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
    } as unknown as WebBookDrawContext;

    const scene: LineageIndexPageScene = {
      kind: 'lineage_index',
      title: '检索表',
      columns: 4,
      tableDirection: 'vertical',
      isModernStrokeLayout: false,
      strokeGroups: [],
      classicalRows: [
        {
          key: 'r1',
          name: '聚元',
          generation: 1,
          generationLabel: '一世',
          fatherName: '',
          targetPageNo: 7,
          pageNumberLabel: '7',
          refLabel: '第7页',
          compactRefLabel: '7',
        },
        {
          key: 'r2',
          name: '裕龙',
          generation: 2,
          generationLabel: '二世',
          fatherName: '聚元',
          targetPageNo: 7,
          pageNumberLabel: '7',
          refLabel: '第7页',
          compactRefLabel: '7',
        },
      ],
    };

    drawLineageIndexPage(
      ctx,
      { x: 40, y: 40, w: 500, h: 720 },
      scene,
      { ...DEFAULT_BOOK_LAYOUT, indexTableStyle: 'vertical', pageNumberStyle: 'arabic' },
      4,
    );

    const gen1 = texts.find((t) => t.text === '一');
    const name1 = texts.find((t) => t.text === '聚');
    const gen2 = texts.find((t) => t.text === '二');
    const name2 = texts.find((t) => t.text === '裕');
    expect(gen1).toBeDefined();
    expect(name1).toBeDefined();
    expect(gen2).toBeDefined();
    expect(name2).toBeDefined();
    // LTR ordering: 一世 < 聚元 < 二世 < 裕龙
    expect(gen1!.x).toBeLessThan(name1!.x);
    expect(name1!.x).toBeLessThan(gen2!.x);
    expect(gen2!.x).toBeLessThan(name2!.x);

    // Double rounded border for 2 plaques => 4 roundRect calls
    expect(roundRects).toHaveLength(4);

    // Vertical dotted leaders
    expect(dashes.some((d) => d[0] === 1.2 && d[1] === 2.4)).toBe(true);

    // Stacked page number '7' above '页'
    const num7 = texts.find((t) => t.text === '7' && t.x === name1!.x);
    const unitYe = texts.find((t) => t.text === '页' && t.x === name1!.x);
    expect(num7).toBeDefined();
    expect(unitYe).toBeDefined();
    expect(num7!.y).toBeLessThan(unitYe!.y);
  });
});
