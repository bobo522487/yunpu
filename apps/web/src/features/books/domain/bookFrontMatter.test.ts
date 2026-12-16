import {
  BookPublishingMetaSchema,
  CompiledPageSchema,
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import type { BookRecord } from '../types';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from './bookFrontMatter';

function makeBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏宗谱',
    hallName: '',
    volumeNo: '',
    editor: '',
    compilationDate: '',
    updatedAt: '2026-12-16T00:00:00Z',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    ...overrides,
  };
}

describe('BookPublishingMetaSchema & CompiledPageSchema (ADR-0102)', () => {
  it('accepts new front matter fields, visibility toggles and paired templates', () => {
    expect(BookPublishingMetaSchema.parse({})).toEqual({});
    expect(
      BookPublishingMetaSchema.parse({
        showCoverPage: false,
        ancestorLine: '箕公支脉',
        editionNo: 3,
        summary: '本谱收录毛台陈氏各房支脉。',
        responsibleEditor: '陈某某',
        hiddenFields: ['cover.hall', 'back.summary'],
        pageTemplates: { cover: 'modern', title: 'traditional' },
      }),
    ).toMatchObject({
      showCoverPage: false,
      editionNo: 3,
      pageTemplates: { cover: 'modern', title: 'traditional' },
    });

    expect(() =>
      BookPublishingMetaSchema.parse({
        pageTemplates: { cover: 'invalid_style' },
      }),
    ).toThrow();

    for (const type of ['cover', 'title_page', 'copyright', 'back_cover'] as const) {
      expect(
        CompiledPageSchema.parse({
          pageNo: 1,
          type,
          sectionCode: type,
          headerTitle: '测试',
          eyebrowTitle: '',
          hallName: '',
        }).type,
      ).toBe(type);
    }
  });
});

describe('buildFrontMatterPages', () => {
  it('builds minimal book with zero fake defaults or dashes', () => {
    const res = buildFrontMatterPages(makeBook());
    const [cover, back] = res.coverSpread;
    const [title, copyright] = res.titleSpread;

    expect(cover.pageTemplate).toBe('traditional');
    expect(back.pageTemplate).toBe('traditional');
    expect(title.pageTemplate).toBe('traditional');
    expect(copyright.pageTemplate).toBe('traditional');

    expect(cover.frontMatter?.title).toBe('桐梓毛台陈氏宗谱');
    expect(cover.frontMatter?.eyebrow).toBeUndefined();
    expect(cover.frontMatter?.subtitle).toBeUndefined();
    expect(cover.frontMatter?.volumeNo).toBeUndefined();

    expect(back.frontMatter?.custodyNote).toBe(FRONT_MATTER_CUSTODY_NOTE);
    expect(back.frontMatter?.summary).toBeUndefined();
    expect(back.frontMatter?.archiveCode).toBeUndefined();

    expect(copyright.frontMatter?.footerNote).toBe(FRONT_MATTER_COPYRIGHT_FOOTER);

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('宗亲堂');
    expect(serialized).not.toContain('家族正谱');
    expect(serialized).not.toContain('家族编委会');
    expect(serialized).not.toContain('—');
    expect(serialized).not.toContain('制作单位');
    expect(serialized).not.toContain('电话');
    expect(serialized).not.toContain('网址');
    expect(serialized).not.toContain('地址');
  });

  it('pairs templates by group independently', () => {
    const coverModern = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { pageTemplates: { cover: 'modern' } },
        },
      }),
    );
    expect(coverModern.coverSpread[0].pageTemplate).toBe('modern');
    expect(coverModern.coverSpread[1].pageTemplate).toBe('modern');
    expect(coverModern.titleSpread[0].pageTemplate).toBe('traditional');
    expect(coverModern.titleSpread[1].pageTemplate).toBe('traditional');

    const titleModern = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { pageTemplates: { title: 'modern' } },
        },
      }),
    );
    expect(titleModern.coverSpread[0].pageTemplate).toBe('traditional');
    expect(titleModern.coverSpread[1].pageTemplate).toBe('traditional');
    expect(titleModern.titleSpread[0].pageTemplate).toBe('modern');
    expect(titleModern.titleSpread[1].pageTemplate).toBe('modern');
  });

  it('derives eyebrow, subtitle, visibility switches, and deduplicates equal dates', () => {
    const res = buildFrontMatterPages(
      makeBook({
        hallName: '聚兴堂',
        volumeNo: '卷一',
        editor: '陈主编',
        compilationDate: '2026-12-16',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            junwang: '颍川郡',
            ancestorLine: '箕公世系',
            editionNo: 3,
            publisher: '毛台陈氏宗谱编纂委员会',
            responsibleEditor: '陈责编',
            issueDate: '2026-12-16',
            archiveCode: 'YP-2026-001',
            hiddenFields: ['cover.hall'],
          },
        },
      }),
    );

    // cover.hall hidden -> eyebrow shows junwang only, while title page still shows both
    expect(res.coverSpread[0].frontMatter?.eyebrow).toBe('颍川郡');
    expect(res.coverSpread[0].frontMatter?.subtitle).toBe('箕公世系 · 丙午三修');
    expect(res.coverSpread[0].frontMatter?.volumeNo).toBe('卷一');
    expect(res.titleSpread[0].frontMatter?.eyebrow).toBe('颍川郡·聚兴堂');

    const rows = res.titleSpread[1].frontMatter?.copyrightRows ?? [];
    expect(rows.find((r) => r.key === 'editor')?.value).toBe('陈主编');
    expect(rows.find((r) => r.key === 'responsibleEditor')?.value).toBe('陈责编');
    expect(rows.find((r) => r.key === 'compilationDate')?.value).toBe(
      '2026年12月16日 · 丙午年',
    );
    // issueDate equals compilationDate -> omitted
    expect(rows.find((r) => r.key === 'issueDate')).toBeUndefined();
  });

  it('skips cover/back_cover when showCoverPage is false and title/copyright when showTitlePage is false', () => {
    const noCover = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { showCoverPage: false },
        },
      }),
    );
    expect(noCover.frontPages.map((p) => p.type)).toEqual([
      'title_page',
      'copyright',
    ]);
    expect(noCover.backPages).toEqual([]);

    const noTitle = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { showTitlePage: false },
        },
      }),
    );
    expect(noTitle.frontPages.map((p) => p.type)).toEqual(['cover']);
    expect(noTitle.backPages.map((p) => p.type)).toEqual(['back_cover']);
  });
});
