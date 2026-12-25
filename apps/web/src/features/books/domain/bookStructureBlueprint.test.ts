import { describe, expect, it } from 'vitest';
import type { CompiledPage } from '../types';
import {
  CANONICAL_BOOK_SLOTS,
  classifyBookFixedParts,
  computeLineageSubSegmentRanges,
} from './bookStructureBlueprint';

function makePage(
  type: CompiledPage['type'],
  pageNo: number,
  sectionCode: CompiledPage['sectionCode'] = 'body',
  sourceNodeId?: string,
): CompiledPage {
  return {
    pageNo,
    ...(sourceNodeId ? { sourceNodeId } : {}),
    type,
    sectionCode,
    headerTitle: '清河张氏宗谱',
    eyebrowTitle: '',
    hallName: '百忍堂',
    title: type,
  };
}

describe('bookStructureBlueprint (ADR-0186)', () => {
  it('defines the canonical 9-slot book order and numbering/TOC rules', () => {
    expect(CANONICAL_BOOK_SLOTS.map((s) => s.label)).toEqual([
      '封面',
      '扉页',
      '卷首',
      '目录',
      '正文',
      '索引',
      '世系',
      '附录',
      '封底',
    ]);

    const numberedIds = CANONICAL_BOOK_SLOTS.filter((s) => s.numbered).map(
      (s) => s.id,
    );
    expect(numberedIds).toEqual(['body', 'index', 'lineage', 'appendix']);

    const inTocIds = CANONICAL_BOOK_SLOTS.filter((s) => s.inToc).map(
      (s) => s.id,
    );
    expect(inTocIds).toEqual(['body', 'index', 'lineage', 'appendix']);
  });

  it('splits cover (封一/封二), title page (扉页正/反), toc, and back cover (封三/封四)', () => {
    const pages: CompiledPage[] = [
      makePage('cover', 1),
      makePage('cover_inside', 2),
      makePage('title_page', 3),
      makePage('copyright', 4),
      makePage('toc', 5),
      makePage('toc', 6),
      makePage('article', 7),
      makePage('back_cover_inside', 8),
      makePage('back_cover', 9),
    ];

    const parts = classifyBookFixedParts(pages);
    expect(parts.coverItems).toEqual([
      { key: 'cover-1', label: '封面（封一）', physicalPage: 1 },
      { key: 'cover_inside-2', label: '内页（封二）', physicalPage: 2 },
    ]);
    expect(parts.titlePageItems).toEqual([
      { key: 'title_page-3', label: '扉页（正面）', physicalPage: 3 },
      { key: 'copyright-4', label: '扉页（反面）', physicalPage: 4 },
    ]);
    expect(parts.tocInfo).toEqual({
      count: 2,
      startPhysicalPage: 5,
      endPhysicalPage: 6,
    });
    expect(parts.indexInfo).toBeNull();
    expect(parts.backCoverItems).toEqual([
      { key: 'back_cover_inside-8', label: '内页（封三）', physicalPage: 8 },
      { key: 'back_cover-9', label: '封底（封四）', physicalPage: 9 },
    ]);
  });

  it('extracts unified indexInfo and per-lineage 世系图/世系表 sub-segment ranges', () => {
    const pages: CompiledPage[] = [
      makePage('cover', 1, 'front_matter'),
      makePage('toc', 2, 'toc'),
      makePage('article', 1, 'body', 'art-1'),
      makePage('lineage_index', 2, 'lineage'),
      makePage('lineage_index', 3, 'lineage'),
      makePage('lineage_tree', 4, 'lineage', 'lin-node-1'),
      makePage('lineage_tree', 5, 'lineage', 'lin-node-1'),
      makePage('lineage_table', 6, 'lineage', 'lin-node-1'),
      makePage('lineage_table', 7, 'lineage', 'lin-node-1'),
    ];

    const parts = classifyBookFixedParts(pages);
    expect(parts.indexInfo).toEqual({
      count: 2,
      startPhysicalPage: 4,
      endPhysicalPage: 5,
      printedRange: { start: 2, end: 3 },
    });

    const subRanges = computeLineageSubSegmentRanges(pages);
    expect(subRanges['lin-node-1']).toEqual({
      tree: {
        physical: { start: 6, end: 7 },
        printed: { start: 4, end: 5 },
      },
      table: {
        physical: { start: 8, end: 9 },
        printed: { start: 6, end: 7 },
      },
    });
  });
});
