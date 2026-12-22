import { describe, expect, it } from 'vitest';
import {
  composeBookLayoutConfig,
  CreateProjectSchema,
  DEFAULT_FAMILY_LAYOUT,
  extractBookPublishingPayload,
  extractFamilyLayoutConfig,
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
});
