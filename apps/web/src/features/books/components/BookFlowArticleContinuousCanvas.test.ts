// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ArticleLayoutOverrideSchema,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
} from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import { compileBookEdition } from '../bookCompiler';
import {
  hasActiveArticleLayoutOverride,
  normalizeArticleLayoutOverride,
  resolveArticleEffectiveLayout,
} from '../domain/bookArticleLayoutOverride';
import { applyBookCatalogCommand } from '../domain/bookCatalogCommands';
import { resolveDensityToken } from '../domain/bookTypesettingSpec';
import {
  getFocusedPageRoleLabel,
  resolveFocusedCanvasPages,
  shouldMountFlowPage,
} from '../domain/bookFocusedCanvas';
import type { ArticleLayoutOverride, BookRecord } from '../types';

function makeBookWithArticle(
  override?: ArticleLayoutOverride,
  enabledFixedPages: BookRecord['sections']['enabledFixedPages'] = ['cover'],
): BookRecord {
  const base = createEmptyBookSections({ enabledFixedPages });
  return {
    id: 'book-flow-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈氏修谱委员会',
    compilationDate: '2026年',
    sections: {
      ...base,
      body: {
        ...base.body,
        items: [
          {
            id: 'art-node-1',
            nodeType: 'article',
            sourceArticleId: 'art-1',
            sourceTitle: '先祖事略长篇',
            displayTitle: '先祖事略长篇',
            inToc: true,
            ...(override ? { layoutOverride: override } : {}),
          },
        ],
      },
    },
    publishingMeta: {},
    startPageNo: 1,
    layoutConfig: {
      ...DEFAULT_FAMILY_LAYOUT,
      publishingMeta: {},
    },
    updatedAt: '2026-12-27T00:00:00Z',
  };
}

function makeLongArticleDoc(): ArticleDocument {
  const para =
    '陈氏先祖自明季迁居黔北桐梓毛台，耕读传家，世代相承，历数百年而枝繁叶茂。凡族中子弟，宜知本源之所自，守祖训而睦宗亲，勤勉向学以光大前绪。';
  const content = Array.from({ length: 32 }, (_, idx) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: `第${idx + 1}段：${para}${para}` }],
  }));
  return {
    id: 'art-1',
    projectId: 'p1',
    title: '先祖事略长篇',
    author: '陈氏编委会',
    status: 'approved',
    wordCount: 4200,
    contentJson: { type: 'doc', content },
    updatedAt: '2026-12-27T00:00:00Z',
  } as unknown as ArticleDocument;
}

describe('ADR-0205 多页流式谱文低代码编排与篇内连续画布', () => {
  it('validates ArticleLayoutOverrideSchema bounds and normalizes deltas cleanly', () => {
    expect(
      ArticleLayoutOverrideSchema.safeParse({
        startOnOddPage: true,
        endWithEvenPage: true,
        fontSizeDeltaPt: -0.5,
        lineHeightDelta: 0.1,
      }).success,
    ).toBe(true);

    expect(
      ArticleLayoutOverrideSchema.safeParse({ fontSizeDeltaPt: 3 }).success,
    ).toBe(false);
    expect(
      ArticleLayoutOverrideSchema.safeParse({ lineHeightDelta: -0.5 }).success,
    ).toBe(false);

    expect(
      normalizeArticleLayoutOverride({
        startOnOddPage: false,
        endWithEvenPage: false,
        fontSizeDeltaPt: 0,
        lineHeightDelta: 0,
      }),
    ).toBeUndefined();

    expect(
      normalizeArticleLayoutOverride({
        fontSizeDeltaPt: 1.3,
        lineHeightDelta: -0.17,
      }),
    ).toEqual({
      fontSizeDeltaPt: 1.5,
      lineHeightDelta: -0.15,
    });

    expect(hasActiveArticleLayoutOverride(null)).toBe(false);
    expect(
      hasActiveArticleLayoutOverride({ fontSizeDeltaPt: -0.5 }),
    ).toBe(true);
  });

  it('merges per-article fontSizeDeltaPt and lineHeightDelta into effective BookLayoutConfig', () => {
    const base = { ...DEFAULT_FAMILY_LAYOUT };
    expect(resolveArticleEffectiveLayout(base, undefined)).toBe(base);

    const density = resolveDensityToken(base.density);
    const basePt = base.proseTypography?.body?.fontSizePt ?? density.bodyPt;
    const baseLh = base.proseTypography?.lineHeight ?? density.lineHeightRatio;
    const eff = resolveArticleEffectiveLayout(base, {
      fontSizeDeltaPt: -1,
      lineHeightDelta: -0.1,
    });
    expect(eff).not.toBe(base);
    expect(eff.proseTypography?.body?.fontSizePt).toBeCloseTo(basePt - 1, 1);
    expect(eff.proseTypography?.lineHeight).toBeCloseTo(baseLh - 0.1, 2);
  });

  it('persists and resets article layoutOverride via dispatchCatalogCommand (update_article_ref)', () => {
    const book = makeBookWithArticle();
    const updated = applyBookCatalogCommand(book.sections, {
      type: 'update_article_ref',
      nodeId: 'art-node-1',
      updates: {
        layoutOverride: {
          startOnOddPage: true,
          fontSizeDeltaPt: -0.5,
        },
      },
    });
    expect(updated.changed).toBe(true);
    const bodyItem = updated.sections.body.items[0];
    expect(bodyItem?.nodeType === 'article' && bodyItem.layoutOverride).toEqual({
      startOnOddPage: true,
      fontSizeDeltaPt: -0.5,
    });

    const reset = applyBookCatalogCommand(updated.sections, {
      type: 'update_article_ref',
      nodeId: 'art-node-1',
      updates: { layoutOverride: null },
    });
    const resetItem = reset.sections.body.items[0];
    expect(
      resetItem?.nodeType === 'article' ? resetItem.layoutOverride : 'bad',
    ).toBeUndefined();
  });

  it('compiles multi-page flow article with startOnOddPage, endWithEvenPage, globalPageNumbers and role labels', () => {
    const book = makeBookWithArticle(
      {
        startOnOddPage: true,
        endWithEvenPage: true,
        fontSizeDeltaPt: -0.5,
      },
      ['cover'],
    );
    const edition = compileBookEdition({
      projectId: 'p1',
      book,
      articlesByKey: { 'p1::art-1': makeLongArticleDoc() },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });

    const slice = resolveFocusedCanvasPages(
      edition.pages,
      { kind: 'article', nodeId: 'art-node-1', articleId: 'art-1' },
      book,
    );
    expect(slice.isFlowSection).toBe(true);
    expect(slice.pages.length).toBeGreaterThan(1);
    expect(slice.globalPageNumbers.length).toBe(slice.pages.length);
    // 篇首奇数页起排：起首页全书页码应为奇数
    expect(slice.globalPageNumbers[0]! % 2).toBe(1);
    // 保留单篇微调快照供 Web/PDF 双端同源渲染
    expect(slice.pages[0]?.articleLayoutOverride).toEqual({
      startOnOddPage: true,
      endWithEvenPage: true,
      fontSizeDeltaPt: -0.5,
    });

    // 起首页 / 续页角色标签
    expect(
      getFocusedPageRoleLabel(slice.pages[0]!, 0, slice.pages.length, true),
    ).toBe('起首页');
    expect(
      getFocusedPageRoleLabel(slice.pages[1]!, 1, slice.pages.length, true),
    ).toBe('续页');

    // 定页（封面）维持 isFlowSection = false
    const coverSlice = resolveFocusedCanvasPages(
      edition.pages,
      { kind: 'front_matter', pageKey: 'cover' },
      book,
    );
    expect(coverSlice.isFlowSection).toBe(false);
  });

  it('enforces ±2 viewport windowing helper for 50+ page flow articles', () => {
    expect(shouldMountFlowPage(0, 0, 2)).toBe(true);
    expect(shouldMountFlowPage(2, 0, 2)).toBe(true);
    expect(shouldMountFlowPage(3, 0, 2)).toBe(false);
    expect(shouldMountFlowPage(24, 25, 2)).toBe(true);
    expect(shouldMountFlowPage(27, 25, 2)).toBe(true);
    expect(shouldMountFlowPage(28, 25, 2)).toBe(false);
    expect(shouldMountFlowPage(22, 25, 2)).toBe(false);
  });

  it('wires continuous flow stream, mode switch, per-article override controls, and role-scoped components with >=12px text', () => {
    const stageSrc = readFileSync(
      resolve(__dirname, './BookFocusedCanvasStage.tsx'),
      'utf-8',
    );
    const streamSrc = readFileSync(
      resolve(__dirname, './BookFocusedFlowStream.tsx'),
      'utf-8',
    );
    const paneSrc = readFileSync(
      resolve(__dirname, './BookContextualEditPane.tsx'),
      'utf-8',
    );
    const compListSrc = readFileSync(
      resolve(__dirname, './BookPageComponentList.tsx'),
      'utf-8',
    );

    expect(stageSrc).toContain('BookFocusedFlowStream');
    expect(stageSrc).not.toContain('book-focused-canvas-bar');
    expect(stageSrc).toContain('const useContinuousFlow = isMultiPageFlow;');
    expect(streamSrc).toContain('shouldMountFlowPage');
    expect(streamSrc).toContain('getFocusedPageRoleLabel');
    expect(streamSrc).toContain('flow-page-ruler-');
    expect(streamSrc).toContain('flow-page-skeleton-');
    // ADR-0208: 谱文页面属性统一收口至页面/布局/样式三段式结构
    expect(paneSrc).toContain('BookPageCommonPropertySections');
    expect(paneSrc).toContain('book-article-start-odd-switch');
    expect(paneSrc).toContain('book-article-end-even-switch');
    expect(paneSrc).toContain('book-article-override-reset-btn');
    // ADR-0206: 无画布可点击组件的流式谱文自动隐藏下半区组件清单，100% 高度留给页面设置
    expect(compListSrc).toContain('listClickableCanvasSpecsForTarget');

    // W13: no 10px/11px text in new flow canvas components
    expect(stageSrc).not.toMatch(/text-\[(?:10|11)px\]/);
    expect(streamSrc).not.toMatch(/text-\[(?:10|11)px\]/);
  });
});
