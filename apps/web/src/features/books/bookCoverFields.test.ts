import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { CompiledPageRenderer } from './components/CompiledPageRenderer.tsx';
import { buildFrontMatterPages } from './domain/bookFrontMatter.ts';
import { resolveFrontMatterScene } from './domain/frontMatterScene.ts';
import type { BookEdition, BookLayoutConfig, BookRecord } from './types.ts';

function makeBook(
  layout: BookLayoutConfig,
  overrides?: Partial<BookRecord>,
): BookRecord {
  return {
    id: 'book-cover-fields',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-10',
    sections: createEmptyBookSections(),
    layoutConfig: layout,
    updatedAt: '2026-12-16T00:00:00Z',
    ...overrides,
  };
}

function makeEdition(
  layout: BookLayoutConfig,
  book: BookRecord,
  qrImageDataUrl?: string,
): BookEdition {
  const fm = buildFrontMatterPages(book, { qrImageDataUrl });
  const pages = [...fm.frontPages, ...fm.backPages].map((p, idx) => ({
    ...p,
    pageNo: idx + 1,
  }));

  return {
    id: 'ed-cover-fields',
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: layout.bindingStyle,
    lineageStyle: layout.lineageStyle,
    paperSize: layout.paperSize,
    pageCount: pages.length,
    memberCount: 0,
    wordCount: 0,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: layout,
    pages,
    createdAt: '2026-12-16 10:00',
  };
}

describe('四页前置/后置页同源渲染与印刷导出（ADR-0103）', () => {
  it('默认朱红鎏金线装封面 + 宫廷双龙扉页/版权页（含 QIJIC 字体、朱红篆印、双龙纹与小程序码）', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '颍川郡',
        coverSubtitle: '箕公支系 · 丙午三修',
        responsibleEditor: '陈兴恕',
        fieldStyles: {
          'cover.title': { fontFamily: 'qijic', fontSize: 34, letterSpacing: 6 },
        },
      },
    };
    const qrDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    const book = makeBook(layout);
    const edition = makeEdition(layout, book, qrDataUrl);

    expect(edition.pages.map((p) => p.type)).toEqual([
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'back_cover_inside',
      'back_cover',
    ]);

    const coverScene = resolveFrontMatterScene({
      page: edition.pages[0]!,
      book,
      resolvedHall: book.hallName,
    });
    expect(coverScene).toMatchObject({
      kind: 'cover',
      palette: { clothBg: '#8C221C', slipBg: '#FDFBF7' },
      junwang: '颍川郡',
      hallName: '聚兴堂',
      title: '桐梓毛台陈氏宗谱',
      subtitle: '二零二六年十月',
      volumeNo: '卷一',
    });

    const titleScene = resolveFrontMatterScene({
      page: edition.pages[2]!,
      book,
      resolvedHall: book.hallName,
    });
    expect(titleScene).toMatchObject({
      kind: 'title_page',
      title: '桐梓毛台陈氏宗谱',
      subtitle: '箕公支系 · 丙午三修',
      compilationDate: '2026-10',
    });

    const copyrightScene = resolveFrontMatterScene({
      page: edition.pages[3]!,
      book,
      resolvedHall: book.hallName,
      qrImageDataUrl: qrDataUrl,
    });
    expect(copyrightScene).toMatchObject({
      kind: 'copyright',
      title: '桐梓毛台陈氏宗谱',
      editor: '陈氏编委会',
      responsibleEditor: '陈兴恕',
      qrSrc: qrDataUrl,
    });

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(coverHtml).toContain('桐梓毛台陈氏宗谱');
    expect(coverHtml).toContain('颍川郡');
    expect(coverHtml).toContain('聚兴堂');
    expect(coverHtml).toContain('二零二六年十月');
    expect(coverHtml).toContain('卷一');
    expect(coverHtml).toContain('QIJIC');

    const titleHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[2]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(titleHtml).toContain('桐梓毛台陈氏宗谱');
    expect(titleHtml).toContain('箕公支系 · 丙午三修');
    expect(titleHtml).toContain('2026-10');

    const copyrightHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[3]!,
        book,
        layout,
        resolvedHall: book.hallName,
        qrImageDataUrl: qrDataUrl,
      }),
    );
    expect(copyrightHtml).toContain('桐梓毛台陈氏宗谱');
    expect(copyrightHtml).toContain('陈氏编委会');
    expect(copyrightHtml).toContain('扫码阅谱');
    expect(copyrightHtml).toContain(qrDataUrl);

    const backHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[5]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    // 线装封底为纯素净对称布面
    expect(backHtml).toContain('#8C221C');
    expect(backHtml).not.toContain('陈氏编委会');
  });

  it('输入框留空自动隐藏，两个渲染器均不输出空字段', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '',
        coverSubtitle: '',
        responsibleEditor: '',
      },
    };
    const book = makeBook(layout, {
      hallName: '',
      volumeNo: '',
      editor: '',
      compilationDate: '',
    });
    const edition = makeEdition(layout, book);

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: '聚兴堂',
      }),
    );
    expect(coverHtml).toContain('桐梓毛台陈氏宗谱');
    expect(coverHtml).not.toContain('颍川郡');
    expect(coverHtml).not.toContain('聚兴堂');
    expect(coverHtml).not.toContain('卷一');
  });

  it('现代版式（modern）可独立于线装传统版式渲染封面与扉页', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        pageTemplates: { cover: 'modern', title: 'modern' },
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const coverScene = resolveFrontMatterScene({
      page: edition.pages[0]!,
      book,
      resolvedHall: book.hallName,
    });
    const titleScene = resolveFrontMatterScene({
      page: edition.pages[2]!,
      book,
      resolvedHall: book.hallName,
    });
    expect(coverScene).toMatchObject({
      kind: 'cover',
      coverStyle: 'modern',
      isThreadBound: true,
    });
    expect(titleScene).toMatchObject({
      kind: 'title_page',
      titleStyle: 'modern',
      title: '桐梓毛台陈氏宗谱',
    });

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(coverHtml).toContain('data-front-matter-style="modern"');
    expect(coverHtml).toContain('桐梓毛台陈氏宗谱');
  });

  it('BookStyleWorkbench 使用纯函数 buildFrontMatterPages 预览，组件内不触发第二次全书编译', () => {
    const coverStepPath = fileURLToPath(
      new URL('./workbench/BookStyleWorkbench.tsx', import.meta.url),
    );
    const layoutStepPath = fileURLToPath(
      new URL('./components/BookLayoutStep.tsx', import.meta.url),
    );
    const workspacePath = fileURLToPath(
      new URL('./components/BookWorkspace.tsx', import.meta.url),
    );
    const liveCompileHookPath = fileURLToPath(
      new URL('./hooks/useBookWorkspaceLiveCompile.ts', import.meta.url),
    );
    const coverSource = readFileSync(coverStepPath, 'utf8');
    const layoutSource = readFileSync(layoutStepPath, 'utf8');
    const workspaceSource = readFileSync(workspacePath, 'utf8');
    const liveCompileHookSource = readFileSync(liveCompileHookPath, 'utf8');

    expect(coverSource).not.toMatch(/compileBookEdition\s*\(/);
    expect(coverSource).toMatch(/buildFrontMatterPages\s*\(/);
    expect(layoutSource).not.toMatch(/compileBookEdition\s*\(/);
    expect(workspaceSource).toMatch(/useBookWorkspaceLiveCompile\s*\(/);
    expect(liveCompileHookSource).toMatch(/compileBookEdition\s*\(/);
  });

  it('线装封面郡望与堂号竖排在同一纵列（非 flex-col）且双源注入齐伋复刻体字体', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '颍川郡',
        pageTemplates: { cover: 'pine_gold', title: 'traditional' },
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );

    // vertical-rl 下必须用 flex-row 才能让郡望·堂号自上而下排成同一竖列，禁止 flex-col
    const eyebrowTag = coverHtml.match(/<div[^>]*data-field="cover\.eyebrow"[^>]*>/)?.[0] ?? '';
    expect(eyebrowTag).toContain('flex-row');
    expect(eyebrowTag).toContain('whitespace-nowrap');
    expect(eyebrowTag).not.toContain('flex-col');
    expect(coverHtml).toContain('ZhaohuaMinA');
  });

  it('支持宋韵远山与宫廷双龙扉页模板，且版权页书名继承 title.title 字体设置', () => {
    for (const [style, expectedImg, expectedBg] of [
      ['song_landscape', '/images/front-matter/title-song-landscape.jpg', '#FFFFFF'],
      ['palace_dragon', '/images/front-matter/title-palace-dragon.jpg', '#FFFFFF'],
    ] as const) {
      const layout: BookLayoutConfig = {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          junwang: '颍川郡',
          pageTemplates: { cover: 'pine_gold', title: style },
          fieldStyles: {
            'title.title': { fontFamily: 'mashanzheng', fontSize: 48, letterSpacing: 8 },
          },
        },
      };
      const book = makeBook(layout);
      const edition = makeEdition(layout, book);

      const titleHtml = renderToStaticMarkup(
        React.createElement(CompiledPageRenderer, {
          page: edition.pages[2]!,
          book,
          layout,
          resolvedHall: book.hallName,
        }),
      );
      expect(titleHtml).toContain(`data-front-matter-style="${style}"`);
      expect(titleHtml).toContain(expectedImg);

      const copyrightHtml = renderToStaticMarkup(
        React.createElement(CompiledPageRenderer, {
          page: edition.pages[3]!,
          book,
          layout,
          resolvedHall: book.hallName,
        }),
      );
      expect(copyrightHtml).toContain(`data-front-matter-style="${style}"`);
      expect(copyrightHtml).toContain('Ma Shan Zheng');
      expect(copyrightHtml).toContain(expectedBg);

      const copyrightScene = resolveFrontMatterScene({
        page: edition.pages[3]!,
        book,
        resolvedHall: book.hallName,
      });
      expect(copyrightScene).toMatchObject({
        kind: 'copyright',
        titleStyle: style,
        visual: {
          insetFrame: style === 'palace_dragon',
          copyrightPaperBg: expectedBg,
          bgImageUrl: expectedImg,
        },
        titleFontFamily: 'mashanzheng',
        titleFontWeight: 600,
      });
    }
  });

  it('CompiledPageRenderer 支持 allPages 回退目录推导，且现代目录与续页标题语义与场景 IR 一致', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'modern_double',
      headerStyle: 'style_3',
    };
    const book = makeBook(layout);
    const tocPage = {
      pageNo: 1,
      type: 'toc' as const,
      sectionCode: 'toc' as const,
      headerTitle: book.headerName,
      eyebrowTitle: '目录',
      hallName: book.hallName,
      title: '谱书总目',
      tocEntries: [],
    };
    const articlePage = {
      pageNo: 2,
      type: 'article' as const,
      sectionCode: 'body' as const,
      headerTitle: book.headerName,
      eyebrowTitle: '正文',
      hallName: book.hallName,
      title: '重修谱序',
      sourceNodeId: 'art-1',
    };
    const allPages = [tocPage, articlePage];

    const tocHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: tocPage,
        book,
        layout,
        allPages,
        resolvedHall: book.hallName,
      }),
    );
    expect(tocHtml).toContain('目录');
    expect((tocHtml.match(/目录/g) ?? []).length).toBe(1);
    expect(tocHtml).not.toContain('谱书总目');
    expect(tocHtml).toContain('重修谱序');

    const continuationHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: {
          ...tocPage,
          pageNo: 2,
          title: '',
          tocEntries: [
            { title: '家规十则', sectionLabel: '正文', pageNo: 5, level: 2 },
          ],
        },
        book,
        layout,
        allPages,
        resolvedHall: book.hallName,
      }),
    );
    expect(continuationHtml).not.toContain('<h2');
    expect(continuationHtml).toContain('家规十则');
  });

  it('renders title.archiveCode and copyright rows with derived proseTypography.body font stack in DOM', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      proseTypography: {
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        body: { fontFamily: 'kai', fontSizePt: 14 },
      },
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        archiveCode: 'YP-2026-001',
        pageTemplates: { cover: 'pine_gold', title: 'traditional' },
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const titleHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[2]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(titleHtml).toContain('data-field="title.archiveCode"');
    expect(titleHtml).toContain('LXGW WenKai GB');

    const copyrightHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[3]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(copyrightHtml).toContain('Noto Sans SC');
    expect(copyrightHtml).toContain('LXGW WenKai GB');
  });
});
