import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_LAYOUT,
  createEmptyBookSections,
} from '@yunpu/shared';
import { compileBookEdition } from '../bookCompiler';
import {
  COVER_BG_PRESETS,
  encodeCoverBgPresetToken,
  getCoverBgPresetDataUri,
  isCoverBgPresetToken,
  parseCoverBgPresetId,
  resolveCoverBgImageUrl,
} from '../domain/bookCoverBgPresets';
import {
  resolveFixedPageKeyFromTarget,
  resolveFocusedCanvasPages,
} from '../domain/bookFocusedCanvas';
import { listClickableCanvasSpecsForTarget } from './BookPageComponentList';
import type { BookRecord } from '../types';

function makeTestBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-adr-0206',
    projectId: 'proj-1',
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026年',
    seq: 1,
    layoutConfig: {
      ...DEFAULT_FAMILY_LAYOUT,
      publishingMeta: {},
    },
    sections: createEmptyBookSections(),
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    ...overrides,
  } as BookRecord;
}

describe('ADR-0206: 右侧互斥属性面板、上下分栏组件清单、装帧预设底图与导航修复', () => {
  it('Bug 2 修复：封二（cover_inside）与封三（back_cover_inside）正确聚焦到各自内衬页，不再错链至封四', () => {
    const book = makeTestBook();
    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });
    const pages = edition.pages ?? [];

    const coverInsideSlice = resolveFocusedCanvasPages(
      pages,
      { kind: 'front_matter', pageKey: 'cover_inside' },
      book,
    );
    expect(coverInsideSlice.pages.map((p) => p.type)).toEqual([
      'cover',
      'cover_inside',
    ]);
    expect(coverInsideSlice.defaultSubIndex).toBe(1);
    expect(coverInsideSlice.pages[coverInsideSlice.defaultSubIndex]?.type).toBe(
      'cover_inside',
    );
    expect(coverInsideSlice.label).toBe('封二内衬');

    const backCoverInsideSlice = resolveFocusedCanvasPages(
      pages,
      { kind: 'front_matter', pageKey: 'back_cover_inside' },
      book,
    );
    expect(backCoverInsideSlice.pages.map((p) => p.type)).toEqual([
      'back_cover_inside',
      'back_cover',
    ]);
    expect(backCoverInsideSlice.defaultSubIndex).toBe(0);
    expect(
      backCoverInsideSlice.pages[backCoverInsideSlice.defaultSubIndex]?.type,
    ).toBe('back_cover_inside');
    expect(backCoverInsideSlice.label).toBe('封三内衬');

    expect(
      resolveFixedPageKeyFromTarget({
        kind: 'front_matter',
        pageKey: 'cover_inside',
      }),
    ).toBe('cover');
    expect(
      resolveFixedPageKeyFromTarget({
        kind: 'front_matter',
        pageKey: 'back_cover_inside',
      }),
    ).toBe('back_cover');
  });

  it('内置 6 套矢量预设底图正确编解码，并在编译谱书时解析为同源 SVG Data URI', () => {
    expect(COVER_BG_PRESETS).toHaveLength(6);

    for (const preset of COVER_BG_PRESETS) {
      const token = encodeCoverBgPresetToken(preset.id);
      expect(token).toBe(`preset:${preset.id}`);
      expect(isCoverBgPresetToken(token)).toBe(true);
      expect(parseCoverBgPresetId(token)).toBe(preset.id);

      const uri = getCoverBgPresetDataUri(preset.id);
      expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
      expect(resolveCoverBgImageUrl(token)).toBe(uri);
    }

    expect(isCoverBgPresetToken('https://cdn.example.com/bg.png')).toBe(false);
    expect(resolveCoverBgImageUrl('https://cdn.example.com/bg.png')).toBe(
      'https://cdn.example.com/bg.png',
    );
    expect(resolveCoverBgImageUrl('')).toBeUndefined();

    const bookWithPreset = makeTestBook({
      layoutConfig: {
        ...DEFAULT_FAMILY_LAYOUT,
        publishingMeta: {
          customPageBgModes: { cover: 'custom', cover_inside: 'custom' },
          customPageImages: {
            cover: 'preset:indigo_cloth',
            cover_inside: 'preset:xuan_gold',
          },
        },
      },
    });

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book: bookWithPreset,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });

    const coverPage = (edition.pages ?? []).find((p) => p.type === 'cover');
    const coverInsidePage = (edition.pages ?? []).find(
      (p) => p.type === 'cover_inside',
    );
    expect(coverPage?.frontMatter?.backgroundImageUrl).toBe(
      getCoverBgPresetDataUri('indigo_cloth'),
    );
    expect(coverInsidePage?.frontMatter?.backgroundImageUrl).toBe(
      getCoverBgPresetDataUri('xuan_gold'),
    );
  });

  it('组件清单仅在有画布可点击组件的页面返回非空列表，无组件页面自动隐藏', () => {
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'cover',
      }).map((s) => s.id),
    ).toContain('cover.title');
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'title_page',
      }).map((s) => s.id),
    ).toContain('title.title');
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'copyright',
      }).map((s) => s.id),
    ).toContain('copyright.editor');
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'back_cover',
      }).map((s) => s.id),
    ).toContain('back.seal');

    // 无画布可点击组件的页面返回空数组，驱动下半区自动隐藏
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'cover_inside',
      }),
    ).toEqual([]);
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'front_matter',
        pageKey: 'back_cover_inside',
      }),
    ).toEqual([]);
    expect(
      listClickableCanvasSpecsForTarget({
        kind: 'article',
        nodeId: 'n1',
        articleId: 'a1',
      }),
    ).toEqual([]);
    expect(listClickableCanvasSpecsForTarget({ kind: 'toc' })).toEqual([]);
    expect(listClickableCanvasSpecsForTarget({ kind: 'index' })).toEqual([]);
  });

});
