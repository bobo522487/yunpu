import { describe, expect, it } from 'vitest';
import {
  BookLayoutConfigSchema,
  BookLayoutOverrideSchema,
  BookPublishingMetaSchema,
  clearBookFrontMatterOverrides,
  composeBookLayoutConfig,
  computeBookEditionFingerprint,
  CreateProjectSchema,
  DEFAULT_FAMILY_LAYOUT,
  extractBookPublishingPayload,
  extractFamilyLayoutConfig,
  hasBookFrontMatterOverride,
  isBookEditionOutdated,
  isEditionLayoutStale,
} from '@yunpu/shared';

describe('family layout & front-matter config composition (ADR-0154 & ADR-0155)', () => {
  it('preserves family-level front-matter settings while stripping per-book volume fields', () => {
    const extracted = extractFamilyLayoutConfig({
      ...DEFAULT_FAMILY_LAYOUT,
      paperSize: 'k16_185x260',
      startPageNo: 15,
      showCoverHallName: false,
      pageTemplates: { cover: 'indigo_gold', title: 'song_landscape' },
      frontMatterFieldStyles: {
        coverTitle: { fontFamily: 'qijic', fontSize: 42 },
      },
      frontMatterDefaults: {
        publisher: '颍川堂编委会',
        responsibleEditor: '陈明',
      },
      publishingMeta: { junwang: '颍川郡' },
    });
    expect(extracted.paperSize).toBe('k16_185x260');
    expect('startPageNo' in extracted).toBe(false);
    expect('publishingMeta' in extracted).toBe(false);
    expect(extracted.showCoverHallName).toBe(false);
    expect(extracted.pageTemplates).toEqual({
      cover: 'indigo_gold',
      title: 'song_landscape',
    });
    expect(extracted.frontMatterFieldStyles).toEqual({
      coverTitle: { fontFamily: 'qijic', fontSize: 42 },
    });
    expect(extracted.frontMatterDefaults).toEqual({
      publisher: '颍川堂编委会',
      responsibleEditor: '陈明',
    });
  });

  it('extracts per-book publishingMeta and startPageNo from explicit or legacy layoutConfig payloads', () => {
    const explicit = extractBookPublishingPayload({
      publishingMeta: { junwang: '颍川郡', showCoverEditor: false },
      startPageNo: 9,
    });
    expect(explicit.publishingMeta).toEqual({
      junwang: '颍川郡',
      showCoverEditor: false,
    });
    expect(explicit.startPageNo).toBe(9);

    const legacy = extractBookPublishingPayload({
      layoutConfig: {
        ...DEFAULT_FAMILY_LAYOUT,
        startPageNo: 21,
        showCoverHallName: false,
        publishingMeta: { coverSubtitle: '续修本' },
      },
    });
    expect(legacy.startPageNo).toBe(21);
    expect(legacy.publishingMeta).toEqual({
      coverSubtitle: '续修本',
      showCoverHallName: false,
    });
  });

  it('composes runtime BookLayoutConfig with family SSOT for cover/title visuals and public copyright defaults', () => {
    const composed = composeBookLayoutConfig(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'su',
        showCoverHallName: false,
        pageTemplates: { cover: 'cinnabar_gold', title: 'palace_dragon' },
        frontMatterFieldStyles: {
          coverTitle: { fontFamily: 'song', fontSize: 38 },
        },
        frontMatterDefaults: {
          publisher: '太原堂编委会',
          summary: '家族珍藏，妥善保管',
        },
      },
      {
        junwang: '太原郡',
        archiveCode: 'TY-2026-01',
        showCoverCompilationDate: false,
      },
      7,
    );
    expect(composed.paperSize).toBe('d16_210x285');
    expect(composed.lineageStyle).toBe('su');
    expect(composed.startPageNo).toBe(7);
    expect(composed.showCoverHallName).toBe(false);
    expect(composed.showCoverCompilationDate).toBe(false);
    expect(composed.publishingMeta?.junwang).toBe('太原郡');
    expect(composed.publishingMeta?.archiveCode).toBe('TY-2026-01');
    expect(composed.publishingMeta?.publisher).toBe('太原堂编委会');
    expect(composed.publishingMeta?.summary).toBe('家族珍藏，妥善保管');
    expect(composed.publishingMeta?.pageTemplates).toEqual({
      cover: 'cinnabar_gold',
      title: 'palace_dragon',
    });
    expect(composed.publishingMeta?.fieldStyles).toEqual({
      coverTitle: { fontFamily: 'song', fontSize: 38 },
    });
  });

  it('detects stale historical edition layout snapshots accurately without false positives from per-book fields', () => {
    const snapshot = composeBookLayoutConfig(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
      },
      { junwang: '颍川郡' },
      5,
    );
    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
      }),
    ).toBe(false);

    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'k16_185x260',
        lineageStyle: 'euler',
      }),
    ).toBe(true);

    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
        pageTemplates: { cover: 'indigo_gold' },
      }),
    ).toBe(true);

    // 规范键深比较：对象键顺序不同与显式 undefined 不应误判为过期
    expect(
      isEditionLayoutStale(
        {
          ...DEFAULT_FAMILY_LAYOUT,
          lineageStyle: 'euler',
          paperSize: 'd16_210x285',
          borderStyle: 'double',
          publishingMeta: {
            pageTemplates: { title: 'song_landscape', cover: 'indigo_gold' },
          },
        },
        {
          ...DEFAULT_FAMILY_LAYOUT,
          paperSize: 'd16_210x285',
          lineageStyle: 'euler',
          pageTemplates: { cover: 'indigo_gold', title: 'song_landscape' },
          frontMatterFieldStyles: undefined,
        },
      ),
    ).toBe(false);

    // 家族默认起始页码与卷号属于不对等字段，不应导致已发布快照误报为过期
    expect(
      isEditionLayoutStale(snapshot, {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        lineageStyle: 'euler',
        defaultStartPageNo: 1,
        defaultVolumeNo: '卷一',
      }),
    ).toBe(false);
  });

  it('computes deterministic content fingerprints and detects real edits without false positives', () => {
    const layoutA = composeBookLayoutConfig(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        paperSize: 'd16_210x285',
        defaultStartPageNo: 3,
      },
      {
        summary: '清河堂谱',
        volumeTitle: '卷一',
        layoutOverride: { lineageStyle: 'su' },
      },
      3,
    );
    const pagesA = [{ pageNo: 1, type: 'article', title: '序', contentHtml: '<p>甲</p>' }];
    const hashA = computeBookEditionFingerprint({ layoutSnapshot: layoutA, pages: pagesA });
    const hashReordered = computeBookEditionFingerprint({
      layoutSnapshot: { ...layoutA, startPageNo: 3, showHallName: true },
      pages: [{ contentHtml: '<p>甲</p>', title: '序', type: 'article', pageNo: 1 }],
    });
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashReordered);

    // 刚发布完（即使带单册覆写与家族 defaultStartPageNo）绝不误报
    expect(
      isBookEditionOutdated({
        publishedEdition: { contentHash: hashA, pageCount: 1, layoutSnapshot: layoutA },
        liveContentHash: hashA,
        livePageCount: 1,
        currentBookLayout: layoutA,
      }),
    ).toBe(false);

    // 页数未变但文字改了一个字，必须准确识别为有更新
    const pagesEdited = [{ pageNo: 1, type: 'article', title: '序', contentHtml: '<p>乙</p>' }];
    const hashEdited = computeBookEditionFingerprint({ layoutSnapshot: layoutA, pages: pagesEdited });
    expect(hashEdited).not.toBe(hashA);
    expect(
      isBookEditionOutdated({
        publishedEdition: { contentHash: hashA, pageCount: 1, layoutSnapshot: layoutA },
        liveContentHash: hashEdited,
        livePageCount: 1,
        currentBookLayout: layoutA,
      }),
    ).toBe(true);

    // 历史旧版无 contentHash 时降级比对页数与本册实际生效版式（不误报单册覆写）
    expect(
      isBookEditionOutdated({
        publishedEdition: { contentHash: null, pageCount: 1, layoutSnapshot: layoutA },
        liveContentHash: hashEdited,
        livePageCount: 1,
        currentBookLayout: layoutA,
      }),
    ).toBe(false);
    expect(
      isBookEditionOutdated({
        publishedEdition: { contentHash: null, pageCount: 1, layoutSnapshot: layoutA },
        liveContentHash: hashEdited,
        livePageCount: 2,
        currentBookLayout: layoutA,
      }),
    ).toBe(true);
  });

  it('accepts optional initialLayoutConfig in CreateProjectSchema (ADR-0155)', () => {
    const minimal = CreateProjectSchema.parse({ name: '清河张氏' });
    expect(minimal.initialLayoutConfig).toBeUndefined();

    const withPreset = CreateProjectSchema.parse({
      name: '清河张氏',
      initialLayoutConfig: {
        lineageStyle: 'su',
        pageTemplates: { cover: 'ochre_ivory', title: 'modern' },
      },
    });
    expect(withPreset.initialLayoutConfig?.lineageStyle).toBe('su');
    expect(withPreset.initialLayoutConfig?.pageTemplates).toEqual({
      cover: 'ochre_ivory',
      title: 'modern',
    });
  });

  it('supports per-book layoutOverride and front-matter visual overrides with one-click reset (ADR-0171)', () => {
    const familyLayout = {
      ...DEFAULT_FAMILY_LAYOUT,
      lineageStyle: 'euler' as const,
      bindingStyle: 'thread' as const,
      paperSize: 'thread_185x290' as const,
      coverPattern: 'pattern_2' as const,
      pageTemplates: { cover: 'pine_gold' as const, title: 'palace_dragon' as const },
      showBackCoverSeal: false,
    };

    // 选择现代谱例覆写时，保留家族封面视觉底色与暗纹
    const withPresetOverride = composeBookLayoutConfig(
      familyLayout,
      {
        volumeTitle: '普及本',
        printSheets: '12',
        printRun: '500',
        archiveCode: 'TZ-001',
        layoutOverride: {
          lineageStyle: 'modern_double',
          bindingStyle: 'hardcover',
          openDirection: 'left',
          paperSize: 'd16_210x285',
        },
      },
      3,
    );
    expect(withPresetOverride.lineageStyle).toBe('modern_double');
    expect(withPresetOverride.bindingStyle).toBe('hardcover');
    expect(withPresetOverride.openDirection).toBe('left');
    expect(withPresetOverride.paperSize).toBe('d16_210x285');
    expect(withPresetOverride.coverPattern).toBe('pattern_2');
    expect(withPresetOverride.publishingMeta?.pageTemplates).toEqual({
      cover: 'pine_gold',
      title: 'palace_dragon',
    });
    expect(hasBookFrontMatterOverride(withPresetOverride.publishingMeta && {
      volumeTitle: '普及本',
      printSheets: '12',
      layoutOverride: { lineageStyle: 'modern_double' },
    })).toBe(false);

    // 单册封面视觉覆写优先于家族默认，且按页浅合并保留家族扉页模板
    const bookMetaWithVisualOverride = {
      volumeTitle: '普及本',
      archiveCode: 'TZ-001',
      printSheets: '12',
      printRun: '500',
      pageTemplates: { cover: 'indigo_gold' as const },
      showBackCoverSeal: true,
    };
    expect(hasBookFrontMatterOverride(bookMetaWithVisualOverride)).toBe(true);
    const overridden = composeBookLayoutConfig(
      familyLayout,
      bookMetaWithVisualOverride,
      1,
    );
    expect(overridden.publishingMeta?.pageTemplates).toEqual({
      cover: 'indigo_gold',
      title: 'palace_dragon',
    });
    expect(overridden.showBackCoverSeal).toBe(true);

    // 一键恢复跟随家族默认：清除视觉覆写键，保留单册事实字段
    const cleared = clearBookFrontMatterOverrides(bookMetaWithVisualOverride);
    expect(hasBookFrontMatterOverride(cleared)).toBe(false);
    expect(cleared.volumeTitle).toBe('普及本');
    expect(cleared.archiveCode).toBe('TZ-001');
    expect(cleared.printSheets).toBe('12');
    expect(cleared.printRun).toBe('500');
    const restored = composeBookLayoutConfig(familyLayout, cleared, 1);
    expect(restored.publishingMeta?.pageTemplates).toEqual({
      cover: 'pine_gold',
      title: 'palace_dragon',
    });
    expect(restored.showBackCoverSeal).toBe(false);
  });

  it('preserves articleDirection in BookLayoutOverrideSchema and overrides family vertical default', () => {
    const familyLayout = {
      ...DEFAULT_FAMILY_LAYOUT,
      articleDirection: 'vertical' as const,
    };
    const parsedOverride = BookLayoutOverrideSchema.parse({
      articleDirection: 'horizontal',
    });
    expect(parsedOverride.articleDirection).toBe('horizontal');

    const composed = composeBookLayoutConfig(
      familyLayout,
      { layoutOverride: parsedOverride },
      1,
    );
    expect(composed.articleDirection).toBe('horizontal');
  });

  it('keeps BookLayoutOverrideSchema in sync with every non-front-matter key of BookLayoutConfigSchema', () => {
    const overrideKeys = new Set(Object.keys(BookLayoutOverrideSchema.shape));
    const metaKeys = new Set(Object.keys(BookPublishingMetaSchema.shape));
    const missingKeys = Object.keys(BookLayoutConfigSchema.shape).filter(
      (key) =>
        !overrideKeys.has(key) &&
        !metaKeys.has(key) &&
        key !== 'publishingMeta' &&
        key !== 'startPageNo',
    );
    expect(missingKeys).toEqual([]);
  });
});
