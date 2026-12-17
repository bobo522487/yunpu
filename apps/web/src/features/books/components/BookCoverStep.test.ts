import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookEdition, BookRecord } from '../types';
import { BookCoverStep } from './BookCoverStep';

function makeBook(): BookRecord {
  return {
    id: 'book-cover-step-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-10',
    sections: createEmptyBookSections(),
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...DEFAULT_BOOK_LAYOUT.publishingMeta,
        junwang: '颍川郡',
        coverSubtitle: '箕公支系 · 丙午三修',
        responsibleEditor: '陈兴恕',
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

describe('BookCoverStep（封面与扉页 · 精简五项 + 字段级排版 + 四套模板 · ADR-0103）', () => {
  it('渲染双 Tab、精简 5 项封面表单、无字段级复选框、每项字体触发器及 4 套封面模板', () => {
    const html = render();
    expect(html).toContain('封面 · 封底');
    expect(html).toContain('扉页 · 版权');

    // 已去掉组级复选框与大段说明性文案，标签改为 封面 / 封底
    expect(html).not.toContain('在书中显示封面与封底');
    expect(html).not.toContain('输入框留空自动隐藏');
    expect(html).not.toContain('封面（封一）');
    expect(html).not.toContain('封底（封四）');
    expect(html).toContain('>封面<');
    expect(html).toContain('>封底<');
    const checkboxMatches = html.match(/type="checkbox"/g) ?? [];
    expect(checkboxMatches.length).toBe(0);

    // 精简 5 项：标题、副标题、郡望、堂号、卷号
    expect(html).toContain('桐梓毛台陈氏宗谱');
    expect(html).toContain('标题');
    expect(html).toContain('副标题');
    expect(html).toContain('郡望');
    expect(html).toContain('堂号');
    expect(html).toContain('卷号');

    // 5 套封面模板（含朱红鎏金），且卡片不再展示副标题说明文字
    expect(html).toContain('墨绿松烟');
    expect(html).toContain('藏青绀蓝');
    expect(html).toContain('御黄洒金');
    expect(html).toContain('朱红鎏金');
    expect(html).toContain('现代素雅');
    expect(html).not.toContain('四眼线装');
    expect(html).not.toContain('素纸细线');
    expect(html).toContain('齐伋复刻体 一号');
    expect(html).toContain('齐伋复刻体 五号');
  });

  it('严格遵循 GLOSSARY.md 术语规范，不出现禁用词', () => {
    const html = render();
    expect(html).not.toContain('世系');
    expect(html).not.toContain('简介');
    expect(html).not.toContain('族员');
    expect(html).not.toContain('colophon');
  });

  it('提供下一步导航与导出 PDF 操作', () => {
    const html = render();
    expect(html).toContain('下一步：目录编排');
    expect(html).toContain('导出 PDF');
  });
});
