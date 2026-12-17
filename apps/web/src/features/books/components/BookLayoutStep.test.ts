import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import type { BookRecord } from '../types';
import { BookLayoutStep } from './BookLayoutStep';
import { generatePersonBiography } from '../../lineage/domain/personBiographyGenerator';
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { PersonDto } from '../../lineage/api';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import {
  BOOK_TEMPLATE_SAMPLES,
  getTemplateSamplesForStyle,
} from '../domain/bookTemplateSamples';

function makeBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-1',
    projectId: 'proj-1',
    folderId: null,
    seq: 1,
    bookName: '毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈主编',
    compilationDate: '2026年',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    createdAt: '2026-12-17T00:00:00Z',
    updatedAt: '2026-12-17T00:00:00Z',
    ...overrides,
  };
}

describe('BookLayoutStep (ADR-0109 / ADR-0110)', () => {
  it('renders 3 canonical presets, 6 setting sections, and static template sample viewer without live compilation', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutStep, {
        book: makeBook(),
        onLayoutPatch: vi.fn(),
        onUpdateHeaderName: vi.fn(),
      }),
    );

    expect(html).toContain('欧式');
    expect(html).toContain('苏式');
    expect(html).toContain('现代式');
    expect(html).toContain('通用');
    expect(html).toContain('目录');
    expect(html).toContain('页眉');
    expect(html).toContain('检索表');
    expect(html).toContain('谱系图');
    expect(html).toContain('谱系表');
    expect(html).toContain('装订方式');
    expect(html).toContain('正度16开');
    expect(html).toContain('大度16开');

    // Static template sample image (ADR-0110)
    expect(html).toContain('data-testid="book-template-sample-panel"');
    expect(html).toContain('/images/book-samples/euler-01.png');
    expect(html).toContain('1/6');
    expect(html).toContain('版式静态参考样张');

    expect(html).not.toContain('实时样页预览');
    expect(html).not.toContain('印刷校样');
    expect(html).not.toContain('导出 PDF');
    expect(html).not.toContain('我的收藏');
    expect(html).not.toContain('世系');
  });

  it('maps template sample images for euler (6), su (1), and modern_double (1)', () => {
    expect(BOOK_TEMPLATE_SAMPLES.euler).toHaveLength(6);
    expect(getTemplateSamplesForStyle('su')[0]?.src).toBe(
      '/images/book-samples/su-01.svg',
    );
    expect(getTemplateSamplesForStyle('modern_double')[0]?.src).toBe(
      '/images/book-samples/modern-01.svg',
    );
  });
});

describe('bookLayoutPresets & biography formatting (ADR-0109)', () => {
  it('provides distinct defaults for euler, su, and modern_double presets', () => {
    expect(BOOK_STYLE_PRESETS.map((p) => p.id)).toEqual([
      'euler',
      'su',
      'modern_double',
    ]);
    const modern = resolveBookLayoutOptions({
      ...DEFAULT_BOOK_LAYOUT,
      ...BOOK_STYLE_PRESETS[2].layoutPatch,
    });
    expect(modern.openDirection).toBe('left');
    expect(modern.tocStyle).toBe('horizontal');
    expect(modern.indexTableColumns).toBe(3);
    expect(modern.photoDisplayMode).toBe('standalone');
  });

  it('applies birthDateFormat, deathDateFormat, and punctuation rules in generatePersonBiography', () => {
    const p1 = {
      id: 'p-1',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈文祥',
      sex: 'male',
      surname: '陈',
      birthYear: 1900,
      deathYear: 1970,
      isLiving: false,
      relationTitle: null,
      biography: null,
      avatarKey: null,
      avatarAssetId: null,
      extras: {},
      events: [],
      attributes: [],
      version: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    } as unknown as PersonDto;
    const graphIndex = buildLineageGraphIndex({ persons: [p1], relations: [] });

    const bio1 = generatePersonBiography(p1, [p1], graphIndex, {
      clanSurname: '陈',
      format: {
        birthDateFormat: 'date_born',
        deathDateFormat: 'zu_date',
        biographyPunctuation: 'punctuation_no_period',
      },
    });
    expect(bio1).toContain('1900年生');
    expect(bio1).toContain('卒1970年');
    expect(bio1.endsWith('。')).toBe(false);

    const bioSpace = generatePersonBiography(p1, [p1], graphIndex, {
      clanSurname: '陈',
      format: {
        birthDateFormat: 'born_date',
        deathDateFormat: 'date_died',
        biographyPunctuation: 'space',
      },
    });
    expect(bioSpace).toContain('生1900年');
    expect(bioSpace).toContain('1970年殁');
    expect(bioSpace).not.toContain('。');
  });
});
