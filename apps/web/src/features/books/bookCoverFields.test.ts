import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { generateProofHtmlDocument } from './bookProofHtml.ts';
import { CompiledPageRenderer } from './components/CompiledPageRenderer.tsx';
import { buildFrontMatterPages } from './domain/bookFrontMatter.ts';
import type { BookEdition, BookLayoutConfig, BookRecord } from './types.ts';

function makeBook(layout: BookLayoutConfig): BookRecord {
  return {
    id: 'book-cover-fields',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷三',
    editor: '张氏编委会',
    compilationDate: '2026-12-16',
    sections: createEmptyBookSections(),
    layoutConfig: layout,
    updatedAt: '2026-12-16T00:00:00Z',
  };
}

function makeEdition(layout: BookLayoutConfig, book: BookRecord): BookEdition {
  const fm = buildFrontMatterPages(book);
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

describe('四页前置/后置页字段级显示与跨端同源（ADR-0102）', () => {
  it('默认布局下封面显示堂号、卷号与谱书名，编修者与日期归属扉页与版权页', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '清河郡',
        ancestorLine: '张挥公支系',
        editionNo: 3,
        summary: '清河张氏源远流长，本谱详载历代先祖世次与房派流变。',
        archiveCode: 'YP-2026-001',
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    expect(edition.pages.map((p) => p.type)).toEqual([
      'cover',
      'title_page',
      'copyright',
      'back_cover',
    ]);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /fm-eyebrow[^>]*>清河郡·百忍堂/);
    assert.match(proofHtml, /fm-title[^>]*>清河张氏宗谱/);
    assert.match(proofHtml, /fm-volume[^>]*>卷三/);
    assert.match(proofHtml, /fm-archive[^>]*>YP-2026-001/);

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(coverHtml).toContain('清河郡·百忍堂');
    expect(coverHtml).toContain('清河张氏宗谱');
    expect(coverHtml).toContain('卷三');
    expect(coverHtml).not.toContain('张氏编委会');

    const titleHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[1]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(titleHtml).toContain('张挥公支系');
    expect(titleHtml).toContain('2026年12月16日');

    const copyrightHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[2]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(copyrightHtml).toContain('版 权 牌 记');
    expect(copyrightHtml).toContain('张氏编委会');
    expect(copyrightHtml).toContain('三修');
    expect(copyrightHtml).toContain('YP-2026-001');

    const backHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[3]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(backHtml).toContain('清河张氏源远流长');
    expect(backHtml).toContain('YP-2026-001');
  });

  it('通过 hiddenFields 隐藏封面字段后，两个渲染器均不输出被隐藏字段，但保留谱书名', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '清河郡',
        hiddenFields: ['cover.junwang', 'cover.hall', 'cover.volume'],
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /fm-title[^>]*>清河张氏宗谱/);

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout,
        resolvedHall: book.hallName,
      }),
    );
    expect(coverHtml).toContain('清河张氏宗谱');
    expect(coverHtml).not.toContain('清河郡');
    expect(coverHtml).not.toContain('百忍堂');
    expect(coverHtml).not.toContain('卷三');
  });

  it('兼容旧版 showCoverHallName/showCoverVolume 布尔开关（无 hiddenFields 时生效）', () => {
    const legacyLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      showCoverHallName: false,
      showCoverVolume: false,
    };
    const book = makeBook(legacyLayout);
    const edition = makeEdition(legacyLayout, book);

    const coverHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout: legacyLayout,
        resolvedHall: book.hallName,
      }),
    );
    expect(coverHtml).toContain('清河张氏宗谱');
    expect(coverHtml).not.toContain('百忍堂');
    expect(coverHtml).not.toContain('卷三');
  });

  it('现代版式（modern）可独立于古籍传统版式渲染封面与扉页', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        pageTemplates: { cover: 'modern', title: 'modern' },
      },
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /fm-page fm-modern/);
    assert.match(proofHtml, /fm-title[^>]*>清河张氏宗谱/);
  });

  it('BookCoverStep 使用纯函数 buildFrontMatterPages 预览，组件内不触发第二次全书编译（ADR-0102）', () => {
    const coverStepPath = fileURLToPath(
      new URL('./components/BookCoverStep.tsx', import.meta.url),
    );
    const layoutStepPath = fileURLToPath(
      new URL('./components/BookLayoutStep.tsx', import.meta.url),
    );
    const workspacePath = fileURLToPath(
      new URL('./components/BookWorkspace.tsx', import.meta.url),
    );
    const coverSource = readFileSync(coverStepPath, 'utf8');
    const layoutSource = readFileSync(layoutStepPath, 'utf8');
    const workspaceSource = readFileSync(workspacePath, 'utf8');

    expect(coverSource).not.toMatch(/compileBookEdition\s*\(/);
    expect(coverSource).toMatch(/buildFrontMatterPages\s*\(/);
    expect(layoutSource).not.toMatch(/compileBookEdition\s*\(/);
    expect(workspaceSource).toMatch(/compileBookEdition\s*\(/);
  });
});
