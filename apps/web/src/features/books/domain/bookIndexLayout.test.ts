import { describe, expect, it } from 'vitest';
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
import type { LineageIndexPageScene } from './bookPageScene';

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

  it('builds traditional tiered RTL vertical layout with stroke headers and entries', () => {
    const rows: IndexLayoutRowInput[] = [
      { name: '一甲', generation: 1, fatherName: '', pageRef: 11 },
      { name: '王二', generation: 5, fatherName: '', pageRef: 22 },
      { name: '陈三', generation: 8, fatherName: '', pageRef: 33 },
    ];
    const groups = groupIndexRowsByStrokeAndPinyin(sortIndexRowsGlobally(rows));
    const vertical = buildVerticalIndexTiers(groups, 4, 'chinese');

    expect(vertical.tierCount).toBeGreaterThanOrEqual(2);
    expect(vertical.tiers).toHaveLength(vertical.tierCount);
    const entrySlots = vertical.tiers
      .flatMap((t) => t.slots)
      .filter((s) => s.kind === 'entry');
    expect(entrySlots).toHaveLength(3);
    expect(entrySlots[1]).toMatchObject({
      name: '王二',
      generationLabel: '五世',
      pageRef: 22,
    });
  });

  it('renders both horizontal and vertical tiered RTL index pages with generation tags and page jump markers', () => {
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
        pageNumberStyle: 'chinese',
        densityClass: '',
      }),
    );
    expect(verticalHtml).toContain('data-index-flow="rtl"');
    expect(verticalHtml).toContain('data-index-tiers=');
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
});
