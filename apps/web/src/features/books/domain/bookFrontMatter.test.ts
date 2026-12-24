import {
  BookPublishingMetaSchema,
  BookQrCodeResponseSchema,
  clearBookFrontMatterOverrides,
  CompiledPageSchema,
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  extractFamilyLayoutConfig,
} from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import type { BookRecord } from '../types';
import { sanitizeQrImageDataUrl } from './bookCover';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './bookMiniProgramQr';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
  FRONT_MATTER_RECEIPT_NO_BLANK,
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

describe('BookPublishingMetaSchema & CompiledPageSchema (ADR-0103)', () => {
  it('accepts coverSubtitle, fieldStyles, 5 front matter styles and QR code response', () => {
    expect(BookPublishingMetaSchema.parse({})).toEqual({});
    expect(
      BookPublishingMetaSchema.parse({
        showCoverPage: false,
        coverSubtitle: '箕公支系 · 丙午三修',
        responsibleEditor: '陈兴恕',
        pageTemplates: { cover: 'pine_gold', title: 'traditional' },
        fieldStyles: {
          'cover.title': { fontFamily: 'qijic', fontSize: 34, letterSpacing: 6 },
        },
      }),
    ).toMatchObject({
      showCoverPage: false,
      coverSubtitle: '箕公支系 · 丙午三修',
      pageTemplates: { cover: 'pine_gold', title: 'traditional' },
      fieldStyles: {
        'cover.title': { fontFamily: 'qijic', fontSize: 34, letterSpacing: 6 },
      },
    });

    for (const coverStyle of ['pine_gold', 'indigo_gold', 'ochre_ivory', 'cinnabar_gold', 'traditional', 'modern'] as const) {
      expect(
        BookPublishingMetaSchema.parse({
          pageTemplates: { cover: coverStyle },
        }).pageTemplates?.cover,
      ).toBe(coverStyle);
    }

    expect(() =>
      BookPublishingMetaSchema.parse({
        pageTemplates: { cover: 'invalid_style' },
      }),
    ).toThrow();

    expect(() =>
      BookPublishingMetaSchema.parse({
        fieldStyles: {
          'cover.title': { fontFamily: 'unknown_font' },
        },
      }),
    ).toThrow();

    expect(
      BookQrCodeResponseSchema.parse({
        code: 'book1',
        qrUrl: 'https://example.com/book/book-1',
        mode: 'fallback',
      }).mode,
    ).toBe('fallback');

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

describe('buildFrontMatterPages (ADR-0103)', () => {
  it('defaults cover to cinnabar_gold and title to palace_dragon with zero fake defaults', () => {
    const res = buildFrontMatterPages(makeBook());
    const [cover, back] = res.coverSpread;
    const [title, copyright] = res.titleSpread;

    expect(cover.pageTemplate).toBe('cinnabar_gold');
    expect(back.pageTemplate).toBe('cinnabar_gold');
    expect(title.pageTemplate).toBe('palace_dragon');
    expect(copyright.pageTemplate).toBe('palace_dragon');

    expect(cover.frontMatter?.title).toBe('桐梓毛台陈氏宗谱');
    expect(cover.frontMatter?.eyebrow).toBeUndefined();
    expect(cover.frontMatter?.subtitle).toBeUndefined();
    expect(cover.frontMatter?.volumeNo).toBeUndefined();
    expect(cover.frontMatter?.sealText).toBe('宗谱珍藏');

    // 传统线装封底默认留白（ADR-0161）；现代精装默认输出「内部资料 · 妥善珍藏」
    expect(back.frontMatter?.custodyNote).toBeUndefined();
    expect(back.frontMatter?.summary).toBeUndefined();
    expect(back.frontMatter?.archiveCode).toBeUndefined();

    expect(copyright.frontMatter?.footerNote).toBe(FRONT_MATTER_COPYRIGHT_FOOTER);

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('宗亲堂');
    expect(serialized).not.toContain('家族正谱');
    expect(serialized).not.toContain('家族编委会');
    expect(serialized).not.toContain('—');
  });

  it('maps legacy traditional cover style to cinnabar_gold and preserves legacy modern/traditional snapshots', () => {
    const legacyCover = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { pageTemplates: { cover: 'traditional' } },
        },
      }),
    );
    expect(legacyCover.coverStyle).toBe('cinnabar_gold');
    expect(legacyCover.coverSpread[0].pageTemplate).toBe('cinnabar_gold');

    const coverModern = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          lineageStyle: 'modern_double',
          publishingMeta: { pageTemplates: { cover: 'modern' } },
        },
      }),
    );
    expect(coverModern.coverSpread[0].pageTemplate).toBe('modern');
    expect(coverModern.coverSpread[1].pageTemplate).toBe('modern');
    expect(coverModern.coverSpread[1].frontMatter?.custodyNote).toBe(
      FRONT_MATTER_CUSTODY_NOTE,
    );
    expect(coverModern.titleSpread[0].pageTemplate).toBe('palace_dragon');
    expect(coverModern.titleSpread[1].pageTemplate).toBe('palace_dragon');

    const titleModern = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            pageTemplates: { cover: 'indigo_gold', title: 'modern' },
          },
        },
      }),
    );
    expect(titleModern.coverSpread[0].pageTemplate).toBe('indigo_gold');
    expect(titleModern.coverSpread[1].pageTemplate).toBe('indigo_gold');
    expect(titleModern.titleSpread[0].pageTemplate).toBe('modern');
    expect(titleModern.titleSpread[1].pageTemplate).toBe('modern');
  });

  it('enforces empty-input-hides rule (clearing hallName stays hidden even when resolvedHall is passed)', () => {
    const clearedHall = buildFrontMatterPages(
      makeBook({ hallName: '' }),
      { resolvedHall: '聚兴堂' },
    );
    expect(clearedHall.coverSpread[0].frontMatter?.hallName).toBeUndefined();
    expect(clearedHall.coverSpread[0].frontMatter?.sealText).toBe('宗谱珍藏');

    const inheritedHall = buildFrontMatterPages(
      makeBook({ hallName: undefined as unknown as string }),
      { resolvedHall: '聚兴堂' },
    );
    expect(inheritedHall.coverSpread[0].frontMatter?.hallName).toBe('聚兴堂');
    expect(inheritedHall.coverSpread[0].frontMatter?.sealText).toBe('聚兴堂印');
  });

  it('populates coverSubtitle, Chinese year-month, copyright rows, fieldStyles, and QR code', () => {
    const res = buildFrontMatterPages(
      makeBook({
        hallName: '聚兴堂',
        volumeNo: '卷一',
        editor: '陈氏编委会',
        compilationDate: '2026-10',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            junwang: '颍川郡',
            coverSubtitle: '箕公支系 · 丙午三修',
            responsibleEditor: '陈兴恕',
            fieldStyles: {
              'cover.title': { fontFamily: 'qijic', fontSize: 36, letterSpacing: 4 },
            },
          },
        },
      }),
      {
        qrImageDataUrl: 'data:image/png;base64,ZmFrZQ==',
        qrUrl: 'https://yunpu.example/book/book-1',
      },
    );

    expect(res.coverSpread[0].frontMatter?.eyebrow).toBe('颍川郡·聚兴堂');
    expect(res.coverSpread[0].frontMatter?.subtitle).toBe('二零二六年十月');
    expect(res.coverSpread[0].frontMatter?.volumeNo).toBe('卷一');
    expect(res.coverSpread[0].frontMatter?.sealText).toBe('聚兴堂印');
    expect(res.coverSpread[0].frontMatter?.fieldStyles?.['cover.title']).toEqual({
      fontFamily: 'qijic',
      fontSize: 36,
      letterSpacing: 4,
    });

    expect(res.titleSpread[0].frontMatter?.compilationDate).toBe('2026-10');

    const copyright = res.titleSpread[1].frontMatter;
    expect(copyright?.qrImageDataUrl).toBe('data:image/png;base64,ZmFrZQ==');
    expect(copyright?.qrUrl).toBe('https://yunpu.example/book/book-1');
    const rows = copyright?.copyrightRows ?? [];
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['编者', '陈氏编委会'],
    ]);
  });

  it('defaults copyright qrImageDataUrl to the built-in static miniprogram sun-code', () => {
    const res = buildFrontMatterPages(makeBook());
    const copyright = res.titleSpread[1].frontMatter;
    expect(copyright?.qrImageDataUrl).toBe(BOOK_MINIPROGRAM_QR_DATA_URL);
    expect(sanitizeQrImageDataUrl(copyright?.qrImageDataUrl)).toBe(
      BOOK_MINIPROGRAM_QR_DATA_URL,
    );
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
    expect(noTitle.frontPages.map((p) => p.type)).toEqual([
      'cover',
      'cover_inside',
    ]);
    expect(noTitle.backPages.map((p) => p.type)).toEqual([
      'back_cover_inside',
      'back_cover',
    ]);
  });

  it('respects all 4 cover visibility switches (hallName, volume, editor, compilationDate)', () => {
    const base = makeBook({
      hallName: '百忍堂',
      volumeNo: '卷一',
      editor: '清河张氏编委会',
      compilationDate: '2026-12',
    });

    const allOn = buildFrontMatterPages(base);
    expect(allOn.coverSpread[0].frontMatter?.hallName).toBe('百忍堂');
    expect(allOn.coverSpread[0].frontMatter?.volumeNo).toBe('卷一');
    expect(allOn.coverSpread[0].frontMatter?.editor).toBe('清河张氏编委会');
    expect(allOn.coverSpread[0].frontMatter?.compilationDate).toBe('二零二六年十二月');

    const allOff = buildFrontMatterPages(
      makeBook({
        hallName: '百忍堂',
        volumeNo: '卷一',
        editor: '清河张氏编委会',
        compilationDate: '2026-12',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showCoverHallName: false,
          showCoverVolume: false,
          showCoverEditor: false,
          showCoverCompilationDate: false,
        },
      }),
    );
    expect(allOff.coverSpread[0].frontMatter?.hallName).toBeUndefined();
    expect(allOff.coverSpread[0].frontMatter?.volumeNo).toBeUndefined();
    expect(allOff.coverSpread[0].frontMatter?.editor).toBeUndefined();
    expect(allOff.coverSpread[0].frontMatter?.compilationDate).toBeUndefined();
    expect(allOff.coverSpread[0].frontMatter?.sealText).toBe('宗谱珍藏');
  });

  it('keeps thread-bound back cover blank by default, defaults modern back cover to custody note, and honors explicit summary (ADR-0161)', () => {
    const threadDefault = buildFrontMatterPages(makeBook());
    expect(threadDefault.coverSpread[1].frontMatter?.custodyNote).toBeUndefined();

    const modernDefault = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          lineageStyle: 'modern_double',
          publishingMeta: { pageTemplates: { cover: 'indigo_gold' } },
        },
      }),
    );
    expect(modernDefault.coverSpread[1].frontMatter?.custodyNote).toBe(
      FRONT_MATTER_CUSTODY_NOTE,
    );

    const threadManualCustody = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          lineageStyle: 'euler',
          showBackCoverCustodyNote: true,
        },
      }),
    );
    expect(threadManualCustody.coverSpread[1].frontMatter?.custodyNote).toBe(
      FRONT_MATTER_CUSTODY_NOTE,
    );

    const backSealOff = buildFrontMatterPages(
      makeBook({
        hallName: '聚兴堂',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverSeal: false,
        },
      }),
    );
    expect(backSealOff.coverSpread[1].frontMatter?.sealText).toBeUndefined();

    const backSealOnWithHall = buildFrontMatterPages(
      makeBook({
        hallName: '聚兴堂',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverSeal: true,
        },
      }),
    );
    expect(backSealOnWithHall.coverSpread[1].frontMatter?.sealText).toBe('聚兴堂印');

    const backSealOnNoHall = buildFrontMatterPages(
      makeBook({
        hallName: '',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverSeal: true,
        },
      }),
    );
    expect(backSealOnNoHall.coverSpread[1].frontMatter?.sealText).toBeUndefined();

    const patternAndJunwang = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          coverPattern: 'pattern_1',
          showCoverJunwang: false,
          publishingMeta: { junwang: '颍川郡' },
        },
      }),
    );
    expect(patternAndJunwang.coverSpread[0].frontMatter?.coverPattern).toBe('pattern_1');
    expect(patternAndJunwang.coverSpread[1].frontMatter?.coverPattern).toBe('pattern_1');
    expect(patternAndJunwang.coverSpread[0].frontMatter?.junwang).toBeUndefined();

    const custom = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { summary: '传家宝典 · 永世珍藏' },
        },
      }),
    );
    expect(custom.coverSpread[1].frontMatter?.custodyNote).toBe('传家宝典 · 永世珍藏');

    const cleared = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            pageTemplates: { cover: 'modern' },
            summary: '',
          },
        },
      }),
    );
    expect(cleared.coverSpread[1].frontMatter?.custodyNote).toBeUndefined();
  });

  it('treats archiveCode as a direct single text field on copyright page (ADR-0167)', () => {
    const withCode = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            receiptNoMode: 'hidden',
            archiveCode: '天字第捌号',
          },
        },
      }),
    );
    expect(withCode.titleSpread[0].frontMatter?.receiptNo).toBe('天字第捌号');
    expect(withCode.titleSpread[1].frontMatter?.receiptNo).toBe('天字第捌号');
    expect(withCode.titleSpread[1].frontMatter?.copyrightRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'receiptNo',
          label: '领谱字号',
          value: '天字第捌号',
        }),
      ]),
    );

    const legacyBlank = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            receiptNoMode: 'blank',
          },
        },
      }),
    );
    expect(legacyBlank.titleSpread[1].frontMatter?.receiptNo).toBe(FRONT_MATTER_RECEIPT_NO_BLANK);

    const emptyCode = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            archiveCode: '',
          },
        },
      }),
    );
    expect(emptyCode.titleSpread[0].frontMatter?.receiptNo).toBeUndefined();
    expect(emptyCode.titleSpread[1].frontMatter?.receiptNo).toBeUndefined();
    expect(
      emptyCode.titleSpread[1].frontMatter?.copyrightRows?.some((r) => r.key === 'receiptNo'),
    ).toBe(false);
  });

  it('exposes insideSpread and honors showCopyrightQr false (ADR-0167)', () => {
    const res = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            showCopyrightQr: false,
            customPageBgModes: {
              cover_inside: 'custom',
              back_cover_inside: 'custom',
            },
            customPageImages: {
              cover_inside: 'https://cdn.example/inside-front.png',
              back_cover_inside: 'https://cdn.example/inside-back.png',
            },
          },
        },
      }),
    );
    expect(res.insideSpread).toHaveLength(2);
    expect(res.insideSpread[0].frontMatter?.backgroundImageUrl).toBe('https://cdn.example/inside-front.png');
    expect(res.insideSpread[1].frontMatter?.backgroundImageUrl).toBe('https://cdn.example/inside-back.png');
    expect(res.titleSpread[1].frontMatter?.qrImageDataUrl).toBeUndefined();
  });

  it('combines cover volumeNo with volumeTitle and hides back-cover custody note when switch is false even if summary exists', () => {
    const res = buildFrontMatterPages(
      makeBook({
        volumeNo: '卷一',
        compilationDate: '',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverCustodyNote: false,
          publishingMeta: {
            volumeTitle: '总谱',
            summary: '内部资料·妥善珍藏',
          },
        },
      }),
    );
    expect(res.coverSpread[0].frontMatter?.volumeNo).toBe('卷一·总谱');
    expect(res.titleSpread[0].frontMatter?.compilationDate).toBeUndefined();
    expect(res.coverSpread[1].frontMatter?.custodyNote).toBeUndefined();
  });

  it('decouples coverYear from title-page compilationDate and honors back-cover junwang/hallName switches (ADR-0170)', () => {
    const res = buildFrontMatterPages(
      makeBook({
        hallName: '百忍堂',
        compilationDate: '公元二零二六年仲春',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverJunwang: true,
          showBackCoverHallName: true,
          publishingMeta: {
            junwang: '清河郡',
            editionRound: '五修',
            coverYear: '丙午年',
          },
        },
      }),
    );
    expect(res.coverSpread[0].frontMatter?.compilationDate).toBe('丙午年');
    expect(res.coverSpread[0].frontMatter?.subtitle).toBe('丙午年·五修');
    expect(res.titleSpread[0].frontMatter?.compilationDate).toBe('公元二零二六年仲春');
    expect(res.coverSpread[1].frontMatter?.eyebrow).toBe('清河郡 · 百忍堂');

    const hallOnly = buildFrontMatterPages(
      makeBook({
        hallName: '百忍堂',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showBackCoverJunwang: false,
          showBackCoverHallName: true,
          publishingMeta: {
            junwang: '清河郡',
            coverYear: '',
          },
        },
      }),
    );
    expect(hallOnly.coverSpread[0].frontMatter?.compilationDate).toBeUndefined();
    expect(hallOnly.coverSpread[1].frontMatter?.eyebrow).toBe('百忍堂');
  });

  it('derives title-page and copyright field fontFamily from proseTypography while letting explicit fieldStyles win (ADR-0164 Rev 2026-12-24)', () => {
    const derived = buildFrontMatterPages(
      makeBook({
        hallName: '百忍堂',
        volumeNo: '卷一',
        compilationDate: '二零二六年',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          proseTypography: {
            h1: { fontFamily: 'hei', fontSizePt: 22 },
            h2: { fontFamily: 'kai', fontSizePt: 16 },
            h3: { fontFamily: 'song', fontSizePt: 15 },
            body: { fontFamily: 'kinghwa', fontSizePt: 14 },
          },
          publishingMeta: {
            junwang: '清河郡',
            volumeTitle: '总谱',
            coverSubtitle: '丙午五修',
          },
        },
      }),
    );
    const titleStyles = derived.titleSpread[0].frontMatter?.fieldStyles;
    expect(titleStyles?.['title.title']).toEqual({ fontFamily: 'hei' });
    expect(titleStyles?.['title.junwang']).toEqual({ fontFamily: 'kai' });
    expect(titleStyles?.['title.hall']).toEqual({ fontFamily: 'kai' });
    expect(titleStyles?.['title.volume']).toEqual({ fontFamily: 'kai' });
    expect(titleStyles?.['title.subtitle']).toEqual({ fontFamily: 'song' });
    expect(titleStyles?.['title.compilationDate']).toEqual({ fontFamily: 'kinghwa' });
    expect(titleStyles?.['title.editor']).toEqual({ fontFamily: 'kinghwa' });
    expect(titleStyles?.['title.responsibleEditor']).toEqual({ fontFamily: 'kinghwa' });
    expect(titleStyles?.['title.archiveCode']).toEqual({ fontFamily: 'kinghwa' });
    expect(derived.titleSpread[1].frontMatter?.fieldStyles?.['title.title']).toEqual({
      fontFamily: 'hei',
    });

    const overridden = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          proseTypography: {
            h1: { fontFamily: 'hei', fontSizePt: 22 },
          },
          publishingMeta: {
            fieldStyles: {
              'title.title': { fontFamily: 'mashanzheng', fontSize: 48, letterSpacing: 8 },
            },
          },
        },
      }),
    );
    expect(overridden.titleSpread[0].frontMatter?.fieldStyles?.['title.title']).toEqual({
      fontFamily: 'mashanzheng',
      fontSize: 48,
      letterSpacing: 8,
    });

    const partialOverride = buildFrontMatterPages(
      makeBook({
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          proseTypography: {
            h1: { fontFamily: 'hei', fontSizePt: 22 },
          },
          publishingMeta: {
            fieldStyles: {
              'title.title': { fontSize: 40 },
            },
          },
        },
      }),
    );
    expect(partialOverride.titleSpread[0].frontMatter?.fieldStyles?.['title.title']).toEqual({
      fontFamily: 'hei',
      fontSize: 40,
    });
  });

  it('honors publishingMeta showTitlePage* flags directly under DEFAULT_BOOK_LAYOUT and through composeBookLayoutConfig', () => {
    const directMetaOnly = buildFrontMatterPages(
      makeBook({
        bookName: '清河张氏族谱',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { showTitlePageBookName: false },
        },
      }),
    );
    expect(directMetaOnly.titleSpread[0].frontMatter?.title).toBeUndefined();

    const familyExtracted = extractFamilyLayoutConfig({
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: { showTitlePageHallName: false },
    });
    expect(familyExtracted.showTitlePageHallName).toBe(false);

    const composed = composeBookLayoutConfig(familyExtracted, {
      showTitlePageHallName: true,
      showTitlePageVolumeNo: false,
    });
    expect(composed.showTitlePageHallName).toBe(true);
    expect(composed.showTitlePageVolumeNo).toBe(false);

    const cleared = clearBookFrontMatterOverrides({
      volumeTitle: '总谱',
      showTitlePageBookName: false,
      showTitlePageVolumeTitle: false,
      showTitlePageVolumeNo: false,
      showTitlePageJunwang: false,
      showTitlePageHallName: false,
    });
    expect(cleared).toEqual({ volumeTitle: '总谱' });
  });

  it('honors all 5 title-page visibility switches (谱名/卷名/卷号/郡望/堂号) without hiding copyright title', () => {
    const allOn = buildFrontMatterPages(
      makeBook({
        bookName: '清河张氏族谱',
        hallName: '百忍堂',
        volumeNo: '卷一',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: {
            junwang: '清河郡',
            volumeTitle: '总谱',
          },
        },
      }),
    );
    expect(allOn.titleSpread[0].frontMatter?.title).toBe('清河张氏族谱');
    expect(allOn.titleSpread[0].frontMatter?.volumeNo).toBe('卷一·总谱');
    expect(allOn.titleSpread[0].frontMatter?.junwang).toBe('清河郡');
    expect(allOn.titleSpread[0].frontMatter?.hallName).toBe('百忍堂');

    const volumeTitleOnly = buildFrontMatterPages(
      makeBook({
        bookName: '清河张氏族谱',
        hallName: '百忍堂',
        volumeNo: '卷一',
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          showTitlePageBookName: false,
          showTitlePageVolumeTitle: true,
          showTitlePageVolumeNo: false,
          showTitlePageJunwang: false,
          showTitlePageHallName: false,
          publishingMeta: {
            junwang: '清河郡',
            volumeTitle: '总谱',
          },
        },
      }),
    );
    const titleFm = volumeTitleOnly.titleSpread[0].frontMatter;
    expect(titleFm?.title).toBeUndefined();
    expect(titleFm?.volumeNo).toBe('总谱');
    expect(titleFm?.volumeTitle).toBe('总谱');
    expect(titleFm?.junwang).toBeUndefined();
    expect(titleFm?.hallName).toBeUndefined();
    expect(titleFm?.eyebrow).toBeUndefined();
    // 版权页书名不受扉页正面「谱名」开关影响
    expect(volumeTitleOnly.titleSpread[1].frontMatter?.title).toBe('清河张氏族谱');
  });
});
