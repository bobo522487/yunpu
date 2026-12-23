import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('../../../hooks/useActiveProject', () => ({
  useActiveProject: () => ({
    projectId: 'p1',
    project: {
      id: 'p1',
      name: '桐梓毛台陈氏',
      hallName: '聚兴堂',
      junwang: '颍川郡',
    },
    canWrite: true,
  }),
}));

vi.mock('../../dashboard/queries', () => ({
  useFamilyLayoutConfigQuery: () => ({
    data: {
      version: 1,
      layoutConfig: {
        ...DEFAULT_FAMILY_LAYOUT,
        lineageStyle: 'euler',
        defaultVolumeNo: '卷一',
        frontMatterDefaults: {
          bookName: '桐梓毛台陈氏宗谱',
          volumeTitle: '总谱',
          editor: '陈氏编委会',
        },
      },
    },
  }),
  invalidateVisibleProjects: vi.fn(),
  syncVisibleProjectLatestBookCover: vi.fn(),
}));

vi.mock('../queries', () => ({
  useBooksQuery: () => ({ data: [] }),
  useBookActions: () => ({
    createBook: vi.fn(async () => 'new-book-id'),
  }),
}));

import { BookCreatePage } from './BookCreatePage';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('BookCreatePage（独立新建谱书页 · ADR-0171）', () => {
  it('渲染双栏新建谱书页：谱书信息、渐进披露折叠区、4 张谱例卡片与实时封面预览', () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(BookCreatePage),
      ),
    );
    expect(html).toContain('data-testid="book-create-page"');
    expect(html).toContain('新建谱书');
    expect(html).toContain('谱书信息');
    expect(html).toContain('选择谱例');
    expect(html).toContain('data-testid="book-create-more-toggle"');
    expect(html).toContain('更多卷册信息');
    // 默认收起低频卷册字段
    expect(html).not.toContain('data-testid="book-create-more-panel"');
    // 4 张谱例卡片：跟随家族默认 + 欧式 + 苏式 + 现代书籍
    expect(html).toContain('data-testid="book-create-preset-family_default"');
    expect(html).toContain('data-testid="book-create-preset-euler"');
    expect(html).toContain('data-testid="book-create-preset-su"');
    expect(html).toContain('data-testid="book-create-preset-modern_double"');
    expect(html).toContain('跟随家族默认');
    expect(html).toContain('封面预览');
    // 严格遵守 GLOSSARY.md 术语规范
    expect(html).not.toContain('世系');
    expect(html).not.toContain('简介');
    expect(html).not.toContain('族员');
    expect(html).not.toContain('colophon');
  });

  it('静态守卫：不触发第二次全书编译，且符合响应式字号与触控基线', () => {
    const src = readFileSync(resolve(__dirname, './BookCreatePage.tsx'), 'utf-8');
    expect(src).not.toMatch(/compileBookEdition\s*\(/);
    expect(src).toMatch(/buildFrontMatterPages\s*\(/);
    expect(src).not.toMatch(/text-\[(?:10|11)px\]/);
    expect(src).toContain('yp-touch-target');
  });
});
