import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookEdition, BookRecord } from '../types';
import { BookCoverStep } from './BookCoverStep';

function makeBook(): BookRecord {
  return {
    id: 'book-cover-step-1',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张氏编委会',
    compilationDate: '2026-12-16',
    sections: createEmptyBookSections(),
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '清河郡',
        ancestorLine: '张挥公支系',
        editionNo: 3,
        summary: '清河张氏源远流长，谨以此谱传世。',
      },
    },
    updatedAt: '2026-12-16T00:00:00Z',
  };
}

function makeEdition(book: BookRecord): BookEdition {
  return {
    id: 'ed-cover-step-1',
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: 'thread',
    lineageStyle: 'euler',
    paperSize: 'thread_185x290',
    pageCount: 2,
    memberCount: 0,
    wordCount: 0,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: book.layoutConfig,
    pages: [],
    createdAt: '2026-12-16 10:00',
  };
}

function render(book: BookRecord = makeBook()) {
  return renderToStaticMarkup(
    React.createElement(BookCoverStep, {
      book,
      edition: makeEdition(book),
      resolvedHall: book.hallName || '',
      bookSeq: 1,
      onUpdateBookMeta: vi.fn(),
      onLayoutPatch: vi.fn(),
      onPrintPdf: vi.fn(),
      onNextStep: vi.fn(),
    }),
  );
}

describe('BookCoverStep（封面与扉页 · 成对配置工作台 · ADR-0102）', () => {
  it('渲染双 Tab、封面与封底字段表单、成对模板卡片及实时双页预览', () => {
    const html = render();
    expect(html).toContain('封面与扉页');
    expect(html).toContain('封面 · 封底');
    expect(html).toContain('扉页 · 版权');
    expect(html).toContain('在书中显示封面与封底');
    expect(html).toContain('清河张氏宗谱');
    expect(html).toContain('郡望');
    expect(html).toContain('堂号');
    expect(html).toContain('支系题');
    expect(html).toContain('修次');
    expect(html).toContain('卷号');
    expect(html).toContain('内容提要');
    expect(html).toContain('存档编号');
    expect(html).toContain('传统');
    expect(html).toContain('现代');
  });

  it('严格遵循 GLOSSARY.md 术语规范，不出现禁用词', () => {
    const html = render();
    expect(html).not.toContain('世系');
    expect(html).not.toContain('简介');
    expect(html).not.toContain('族员');
  });

  it('提供下一步导航与导出 PDF 操作', () => {
    const html = render();
    expect(html).toContain('下一步：目录编排');
    expect(html).toContain('导出 PDF');
  });
});
