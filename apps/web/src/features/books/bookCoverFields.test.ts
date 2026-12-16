import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { generateProofHtmlDocument } from './bookProofHtml.ts';
import { CompiledPageRenderer } from './components/CompiledPageRenderer.tsx';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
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
  return {
    id: 'ed-cover-fields',
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: layout.bindingStyle,
    lineageStyle: layout.lineageStyle,
    paperSize: layout.paperSize,
    pageCount: 1,
    memberCount: 0,
    wordCount: 0,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: layout,
    pages: [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: book.headerName,
        eyebrowTitle: book.volumeNo,
        hallName: book.hallName,
        title: book.bookName,
      },
    ],
    createdAt: '2026-12-16 10:00',
  };
}

const allHiddenLayout: BookLayoutConfig = {
  ...DEFAULT_BOOK_LAYOUT,
  showCoverHallName: false,
  showCoverVolume: false,
  showCoverEditor: false,
  showCoverCompilationDate: false,
};

describe('封面字段级显示开关（ADR-0100）', () => {
  it('默认布局下封面显示堂号、卷次、编修者与年份，两个渲染器一致', () => {
    const book = makeBook(DEFAULT_BOOK_LAYOUT);
    const edition = makeEdition(DEFAULT_BOOK_LAYOUT, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /class="cover-hall">[^<]*百忍堂 · 卷三/);
    assert.match(proofHtml, /class="cover-meta">[^<]*张氏编委会 编修 · 2026-12-16/);

    const pageHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout: DEFAULT_BOOK_LAYOUT,
        resolvedHall: book.hallName,
      }),
    );
    expect(pageHtml).toContain('百忍堂 · 卷三');
    expect(pageHtml).toContain('张氏编委会 编修');
    expect(pageHtml).toContain('2026-12-16');
    expect(pageHtml).toContain('清河张氏宗谱');
  });

  it('关闭全部开关后，两渲染器均隐藏封面字段但保留谱书名，且不产生空字段标签', () => {
    const book = makeBook(allHiddenLayout);
    const edition = makeEdition(allHiddenLayout, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    // 只校验封面专用标签：版心(page-head)仍受 showHallName/showHeaderName 控制，不属于封面字段。
    assert.doesNotMatch(proofHtml, /class="cover-hall"/);
    assert.doesNotMatch(proofHtml, /class="cover-meta"/);
    assert.match(proofHtml, /class="cover-title">清河张氏宗谱/);

    const pageHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        page: edition.pages[0]!,
        book,
        layout: allHiddenLayout,
        resolvedHall: book.hallName,
      }),
    );
    expect(pageHtml).not.toContain('百忍堂');
    expect(pageHtml).not.toContain('卷三');
    expect(pageHtml).not.toContain('编修');
    expect(pageHtml).not.toContain('2026-12-16');
    expect(pageHtml).toContain('清河张氏宗谱');
  });

  it('部分开关：只关年份时编修者仍显示且无悬空分隔符', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      showCoverCompilationDate: false,
    };
    const book = makeBook(layout);
    const edition = makeEdition(layout, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /class="cover-meta">[^<]*张氏编委会 编修(?! ·)/);
    assert.doesNotMatch(proofHtml, /class="cover-meta">[^<]*2026-12-16/);
    assert.doesNotMatch(proofHtml, /class="cover-meta">[^<]*编修 ·/);
  });

  it('选择封面步复用 liveEdition，组件内不触发第二次编译（ADR-0100/ADR-0101）', () => {
    // 组件层唯一的 compileBookEdition 调用点应在 BookWorkspace；
    // BookCoverStep 与 BookLayoutStep 都只消费传入的 edition（封面大图复用同一快照）。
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
    expect(coverSource).toMatch(/edition\.pages\s*\?\?/);
    expect(layoutSource).not.toMatch(/compileBookEdition\s*\(/);
    expect(workspaceSource).toMatch(/compileBookEdition\s*\(/);
  });

  it('历史快照缺少开关字段时按显示处理，向后兼容', () => {
    const legacyLayout = { ...DEFAULT_BOOK_LAYOUT } as BookLayoutConfig;
    delete legacyLayout.showCoverHallName;
    delete legacyLayout.showCoverVolume;
    delete legacyLayout.showCoverEditor;
    delete legacyLayout.showCoverCompilationDate;
    const book = makeBook(legacyLayout);
    const edition = makeEdition(legacyLayout, book);

    const proofHtml = generateProofHtmlDocument(book, edition, 'proof');
    assert.match(proofHtml, /class="cover-hall">[^<]*百忍堂 · 卷三/);
    assert.match(proofHtml, /class="cover-meta">[^<]*张氏编委会 编修 · 2026-12-16/);
  });
});
