import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import {
  BookStyleWorkbench,
  type BookWorkbenchSource,
  type FamilyWorkbenchSource,
} from './BookStyleWorkbench';
import {
  resolveContextSectionBreadcrumb,
  resolvePreviewPageForContextSection,
} from './bookStyleWorkbenchModel';

const noopUpload = vi.fn().mockResolvedValue('https://cdn.example/img.png');

describe('BookStyleWorkbench (deep module interface with in-memory adapters)', () => {
  it('renders family scope 3-pane contextual workbench with 6-slot outline, sliced form, and live preview stage', () => {
    const source: FamilyWorkbenchSource = {
      scope: 'family',
      entityKey: 'p1',
      projectId: 'p1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      junwang: '清河郡',
      initialLayout: { ...DEFAULT_FAMILY_LAYOUT },
      persist: vi.fn().mockResolvedValue(true),
    };

    const coverHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        uploadAsset: noopUpload,
        initialSection: 'cover',
        headerBadge: '默认版式',
      }),
    );

    expect(coverHtml).not.toContain('data-testid="family-settings-mode-switcher"');
    expect(coverHtml).toContain('data-testid="family-settings-outline"');
    expect(coverHtml).toContain('data-testid="family-global-settings-btn"');
    expect(coverHtml).toContain('data-testid="family-outline-item-cover"');
    expect(coverHtml).toContain('data-testid="family-outline-item-cover_inside"');
    expect(coverHtml).toContain('data-testid="family-outline-item-title_page"');
    expect(coverHtml).toContain('data-testid="family-outline-item-copyright"');
    expect(coverHtml).not.toContain('data-testid="family-outline-item-toc"');
    expect(coverHtml).toContain('data-testid="family-outline-item-index"');
    expect(coverHtml).toContain('data-testid="family-outline-item-lineage_tree"');
    expect(coverHtml).toContain('data-testid="family-outline-item-lineage_table"');
    expect(coverHtml).toContain('data-testid="family-outline-item-back_cover_inside"');
    expect(coverHtml).toContain('data-testid="family-outline-item-back_cover"');
    expect(coverHtml).toContain('data-testid="family-settings-section-cover"');
    expect(coverHtml).toContain('data-testid="unified-preview-stage"');
    expect(coverHtml).toContain('data-testid="book-preview-resize-handle"');
    expect(coverHtml).not.toContain('book-settings-reset-family-defaults-btn');

    const titlePageHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        uploadAsset: noopUpload,
        initialSection: 'title_page',
      }),
    );
    expect(titlePageHtml).toContain('family-fm-showTitlePageBookName');
    expect(titlePageHtml).toContain('family-fm-showTitlePageHallName');

    const globalHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        uploadAsset: noopUpload,
        initialSection: 'global',
      }),
    );
    expect(globalHtml).toContain('data-testid="family-settings-section-global"');
    expect(globalHtml).toContain('谱书信息');
    expect(globalHtml).toContain('现代横排');
    expect(globalHtml).toContain('欧式竖排');
    expect(globalHtml).toContain('欧式横排');
    expect(globalHtml).toContain('苏式竖排');
    expect(globalHtml).toContain('苏式横排');
    expect(globalHtml).not.toContain('book-global-archive-code');
  });

  it('renders book scope embedded contextSection slice with full front-matter controls and no layout panel or reset button (ADR-0194)', () => {
    const baseSource: BookWorkbenchSource = {
      scope: 'book',
      entityKey: 'b1',
      projectId: 'p1',
      bookId: 'b1',
      familyName: '清河张氏',
      hallName: '百忍堂',
      familyLayout: { ...DEFAULT_FAMILY_LAYOUT },
      initialDraft: {
        bookName: '清河张氏宗谱',
        volumeNo: '卷一',
        editor: '编委会',
        compilationDate: '2026年',
        startPageNo: 1,
        publishingMeta: {},
      },
      persist: vi.fn().mockResolvedValue(true),
    };

    const titleHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source: baseSource,
        canEdit: true,
        uploadAsset: noopUpload,
        contextSection: 'title_page',
      }),
    );
    expect(titleHtml).toContain(
      'data-testid="book-settings-section-title_page"',
    );
    expect(titleHtml).toContain('book-fm-showTitlePageBookName');
    expect(titleHtml).toContain('book-fm-showTitlePageHallName');
    expect(titleHtml).toContain('title-tpl-');
    expect(titleHtml).not.toContain(
      'book-settings-reset-family-defaults-btn',
    );
    expect(titleHtml).not.toContain('data-testid="unified-preview-stage"');

    const globalHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source: baseSource,
        canEdit: true,
        uploadAsset: noopUpload,
        contextSection: 'global',
      }),
    );
    expect(globalHtml).not.toContain(
      'data-testid="book-settings-reset-family-defaults-btn"',
    );
    expect(globalHtml).toContain('book-global-archive-code');
    expect(globalHtml).toContain('book-global-start-page-no');
    expect(globalHtml).not.toContain('data-testid="book-layout-minimal-settings"');
  });

  it('maps contextual sections to breadcrumbs and sample preview pages deterministically', () => {
    expect(resolveContextSectionBreadcrumb('global', 'family')).toEqual({
      section: '家族设置',
      title: '全局参数',
    });
    expect(resolveContextSectionBreadcrumb('index', 'family')).toEqual({
      section: '索引',
      title: '检索表样式',
    });
    const samplePages = [
      { type: 'cover' },
      { type: 'cover_inside' },
      { type: 'title_page' },
      { type: 'copyright' },
      { type: 'toc' },
      { type: 'lineage_index' },
      { type: 'lineage_tree' },
      { type: 'lineage_table' },
      { type: 'back_cover_inside' },
      { type: 'back_cover' },
    ];
    expect(resolvePreviewPageForContextSection(samplePages, 'cover')).toBe(1);
    expect(resolvePreviewPageForContextSection(samplePages, 'title_page')).toBe(3);
    expect(resolvePreviewPageForContextSection(samplePages, 'index')).toBe(6);
    expect(resolvePreviewPageForContextSection(samplePages, 'lineage_tree')).toBe(7);
    expect(resolvePreviewPageForContextSection(samplePages, 'lineage_table')).toBe(8);
    expect(resolvePreviewPageForContextSection(samplePages, 'back_cover')).toBe(10);
  });

});

describe('BookStyleWorkbench (ADR-0217: 3-pane book-editor layout, 全局 consolidation & cover switches)', () => {
  it('places preview stage before right inspector pane and renders cover visibility switches instead of duplicate inputs', () => {
    const source: FamilyWorkbenchSource = {
      scope: 'family',
      entityKey: 'p-adr0217',
      projectId: 'p-adr0217',
      familyName: '清河张氏',
      hallName: '百忍堂',
      junwang: '清河郡',
      initialLayout: { ...DEFAULT_FAMILY_LAYOUT },
      persist: vi.fn().mockResolvedValue(true),
    };
    const coverHtml = renderToStaticMarkup(
      React.createElement(BookStyleWorkbench, {
        source,
        canEdit: true,
        controlledFamilyFocus: 'cover',
        uploadAsset: noopUpload,
      }),
    );
    expect(coverHtml.indexOf('data-testid="unified-preview-stage"')).toBeLessThan(
      coverHtml.indexOf('data-testid="family-settings-contextual-edit-pane"'),
    );
    expect(coverHtml).toContain('family-fm-showCoverBookName');
    expect(coverHtml).toContain('family-fm-showCoverVolumeNo');
    expect(coverHtml).toContain('family-fm-showCoverVolumeTitle');
    expect(coverHtml).toContain('family-fm-showCoverCompilationDate');
    expect(coverHtml).toContain('family-fm-showCoverEditionRound');
    expect(coverHtml).not.toContain('family-fm-book-name');
  });
});
