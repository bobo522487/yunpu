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
import {
  patchFamilyPresetOptionInstant,
  resolveBookStylePresetId,
  switchFamilyPresetInstant,
} from './bookLayoutPresets';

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

  it('uses family layout for inner style while allowing per-book front-matter visual overrides (ADR-0194)', () => {
    const familyLayout = {
      ...DEFAULT_FAMILY_LAYOUT,
      lineageStyle: 'euler' as const,
      bindingStyle: 'thread' as const,
      paperSize: 'thread_185x290' as const,
      coverPattern: 'pattern_2' as const,
      pageTemplates: { cover: 'pine_gold' as const, title: 'palace_dragon' as const },
      showBackCoverSeal: false,
    };

    // 单册遗留 layoutOverride 不再覆盖家族内页体例；单册 6 项封面/扉页/封底视觉键与事实文案独立生效
    const composed = composeBookLayoutConfig(
      familyLayout,
      {
        volumeTitle: '普及本',
        printSheets: '12',
        printRun: '500',
        archiveCode: 'TZ-001',
        coverPattern: 'pattern_3' as const,
        pageTemplates: { cover: 'indigo_gold' as const },
        showBackCoverSeal: true,
        layoutOverride: {
          lineageStyle: 'modern_double',
          bindingStyle: 'hardcover',
          openDirection: 'left',
          paperSize: 'd16_210x285',
        },
      },
      3,
    );
    expect(composed.lineageStyle).toBe('euler');
    expect(composed.bindingStyle).toBe('thread');
    expect(composed.paperSize).toBe('thread_185x290');
    expect(composed.coverPattern).toBe('pattern_3');
    expect(composed.publishingMeta?.pageTemplates).toEqual({
      cover: 'indigo_gold',
      title: 'palace_dragon',
    });
    expect(composed.publishingMeta?.volumeTitle).toBe('普及本');
    expect(composed.publishingMeta?.archiveCode).toBe('TZ-001');
    expect(composed.publishingMeta?.layoutOverride).toBeUndefined();
    expect(composed.showBackCoverSeal).toBe(true);
    expect(composed.startPageNo).toBe(3);

    // ADR-0194：封一/扉页/封底 6 项视觉键归还单册独立维护；layoutOverride 仍被忽略
    const againstBlankFamily = composeBookLayoutConfig(
      DEFAULT_FAMILY_LAYOUT,
      {
        volumeTitle: '普及本',
        pageTemplates: { cover: 'indigo_gold' as const },
        fieldStyles: { bookName: { fontSize: 28 } },
        customPageBgModes: { cover: 'custom' as const },
        customPageImages: { cover: 'https://cdn.example/legacy.png' },
        coverPattern: 'pattern_2' as const,
        coverTitleSlipStyle: 'gold' as const,
        layoutOverride: { lineageStyle: 'modern_double' },
      },
      1,
    );
    expect(againstBlankFamily.publishingMeta?.pageTemplates).toEqual({
      cover: 'indigo_gold',
    });
    expect(againstBlankFamily.publishingMeta?.fieldStyles).toEqual({
      bookName: { fontSize: 28 },
    });
    expect(againstBlankFamily.publishingMeta?.customPageBgModes).toEqual({
      cover: 'custom',
    });
    expect(againstBlankFamily.publishingMeta?.customPageImages).toEqual({
      cover: 'https://cdn.example/legacy.png',
    });
    expect(againstBlankFamily.coverPattern).toBe('pattern_2');
    expect(againstBlankFamily.coverTitleSlipStyle).toBe('gold');
    expect(againstBlankFamily.publishingMeta?.layoutOverride).toBeUndefined();
    expect(againstBlankFamily.lineageStyle).toBe('euler');
    expect(againstBlankFamily.publishingMeta?.volumeTitle).toBe('普及本');

    // 清理辅助函数仍兼容单册事实字段保留
    const cleared = clearBookFrontMatterOverrides({
      volumeTitle: '普及本',
      archiveCode: 'TZ-001',
      printSheets: '12',
      printRun: '500',
      pageTemplates: { cover: 'indigo_gold' as const },
      showBackCoverSeal: true,
    });
    expect(hasBookFrontMatterOverride(cleared)).toBe(false);
    expect(cleared.volumeTitle).toBe('普及本');
    expect(cleared.archiveCode).toBe('TZ-001');
  });

  it('keeps family articleDirection as runtime source even if legacy layoutOverride carries articleDirection (ADR-0193)', () => {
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
    expect(composed.articleDirection).toBe('vertical');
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

  it('snapshots and restores per-preset profiles independently while preserving shared generation settings (ADR-0194)', () => {
    const base = {
      ...DEFAULT_FAMILY_LAYOUT,
      lineageStyle: 'euler' as const,
      bindingStyle: 'thread' as const,
      openDirection: 'right' as const,
      registerDirection: 'vertical' as const,
      registerStyle: 'euler_grid' as const,
      scriptConversion: 'traditional' as const,
      showHallName: false,
      showTreeSpouse: true,
      indexTableColumns: 5 as const,
      proseTypography: {
        body: { fontFamily: 'song' as const, fontSizePt: 12 },
        h1: { fontFamily: 'hei' as const, fontSizePt: 22 },
        h2: { fontFamily: 'hei' as const, fontSizePt: 16 },
        h3: { fontFamily: 'hei' as const, fontSizePt: 15 },
        lineHeight: 1.75,
      },
    };

    // Customize euler_vertical
    const customizedEuler = patchFamilyPresetOptionInstant(
      base,
      'euler_vertical',
      {
        borderStyle: 'ornate',
        lineageTreeGenerations: 6,
        eulerChartMode: 'inline_brief',
        pageNumberStyle: 'arabic',
      },
    );
    expect(resolveBookStylePresetId(customizedEuler)).toBe('euler_vertical');
    expect(customizedEuler.borderStyle).toBe('ornate');
    expect(customizedEuler.lineageTreeGenerations).toBe(6);
    expect(customizedEuler.eulerChartMode).toBe('inline_brief');

    // Switch to su_horizontal & customize it
    const switchedToSu = switchFamilyPresetInstant(
      customizedEuler,
      'su_horizontal',
    );
    expect(resolveBookStylePresetId(switchedToSu)).toBe('su_horizontal');
    expect(switchedToSu.borderStyle).toBe('double');
    expect(switchedToSu.openDirection).toBe('left');
    // Shared generation settings MUST be preserved across preset switches
    expect(switchedToSu.scriptConversion).toBe('traditional');
    expect(switchedToSu.showHallName).toBe(false);
    expect(switchedToSu.showTreeSpouse).toBe(true);
    expect(switchedToSu.indexTableColumns).toBe(5);
    expect(switchedToSu.proseTypography?.body?.fontSizePt).toBe(12);

    const customizedSu = patchFamilyPresetOptionInstant(
      switchedToSu,
      'su_horizontal',
      {
        bindingStyle: 'thread',
        borderStyle: 'single',
        registerStyle: 'euler_grid',
      },
    );
    expect(customizedSu.paperSize).toBe('thread_185x290');
    expect(customizedSu.eulerChartMode).toBe('split');

    // Switch back to euler_vertical: previous customizations must restore intact
    const backToEuler = switchFamilyPresetInstant(customizedSu, 'euler_vertical');
    expect(resolveBookStylePresetId(backToEuler)).toBe('euler_vertical');
    expect(backToEuler.borderStyle).toBe('ornate');
    expect(backToEuler.lineageTreeGenerations).toBe(6);
    expect(backToEuler.eulerChartMode).toBe('inline_brief');
    expect(backToEuler.pageNumberStyle).toBe('arabic');
    expect(backToEuler.scriptConversion).toBe('traditional');
    // su_horizontal bucket remains saved
    expect(backToEuler.presetProfiles?.su_horizontal?.borderStyle).toBe('single');
    expect(backToEuler.presetProfiles?.su_horizontal?.bindingStyle).toBe('thread');
  });

  it('defaults lineageTreeStyle from each preset while honoring and persisting manual direction overrides per preset', () => {
    const euler = switchFamilyPresetInstant(DEFAULT_FAMILY_LAYOUT, 'euler_vertical');
    expect(euler.lineageTreeStyle).toBe('vertical');
    expect(euler.lineageTreeVariant).toBe('euler');

    // Manual override: vertical (euler) -> horizontal must downgrade euler -> style_1 while keeping euler_vertical preset active
    const eulerHorizTree = patchFamilyPresetOptionInstant(
      euler,
      'euler_vertical',
      { lineageTreeStyle: 'horizontal' },
    );
    expect(resolveBookStylePresetId(eulerHorizTree)).toBe('euler_vertical');
    expect(eulerHorizTree.lineageTreeStyle).toBe('horizontal');
    expect(eulerHorizTree.lineageTreeVariant).toBe('style_1');
    expect(eulerHorizTree.presetProfiles?.euler_vertical?.lineageTreeStyle).toBe(
      'horizontal',
    );

    // Switch to modern_horizontal: gets modern's default horizontal direction
    const modern = switchFamilyPresetInstant(eulerHorizTree, 'modern_horizontal');
    expect(modern.lineageTreeStyle).toBe('horizontal');
    const modernStyle3Vert = patchFamilyPresetOptionInstant(
      patchFamilyPresetOptionInstant(modern, 'modern_horizontal', {
        lineageTreeVariant: 'style_3',
      }),
      'modern_horizontal',
      { lineageTreeStyle: 'vertical' },
    );
    // Horizontal -> vertical keeps style_3 rather than clobbering user's chosen variant
    expect(modernStyle3Vert.lineageTreeStyle).toBe('vertical');
    expect(modernStyle3Vert.lineageTreeVariant).toBe('style_3');
    expect(resolveBookStylePresetId(modernStyle3Vert)).toBe('modern_horizontal');

    // Switch back to euler_vertical: restores user's manual horizontal override
    const backToEuler = switchFamilyPresetInstant(
      modernStyle3Vert,
      'euler_vertical',
    );
    expect(backToEuler.lineageTreeStyle).toBe('horizontal');
    expect(backToEuler.lineageTreeVariant).toBe('style_1');
    expect(
      backToEuler.presetProfiles?.modern_horizontal?.lineageTreeStyle,
    ).toBe('vertical');
  });
});
