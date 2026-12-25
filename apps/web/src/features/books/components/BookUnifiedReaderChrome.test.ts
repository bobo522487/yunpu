import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import { buildOptimisticBookLayoutConfig } from '../queries';
import { BookFlipReaderSpreadView } from './BookFlipReaderSpreadView';
import { BookUnifiedReaderTopBar } from './BookUnifiedReaderTopBar';

describe('BookUnifiedReader theme-adaptive chrome & new-tab contract', () => {
  it('uses semantic light/dark top bar with no back button or hardcoded dark chrome', () => {
    const topBarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderTopBar.tsx'),
      'utf8',
    );
    expect(topBarSrc).toContain('h-14');
    expect(topBarSrc).toContain('bg-card/95');
    expect(topBarSrc).toContain('text-foreground');
    expect(topBarSrc).not.toContain('bg-[#3c3c3c]');
    expect(topBarSrc).toContain('unified-reader-spec-bar');
    expect(topBarSrc).toContain('specSummary.dimensionsMm');
    expect(topBarSrc).not.toContain('unified-reader-back');
    expect(topBarSrc).not.toContain('返回上一页');
    expect(topBarSrc).not.toContain('ArrowLeft');
  });

  it('uses semantic theme tokens in sidebar and stage with no hardcoded dark hex backgrounds', () => {
    const sidebarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderSidebar.tsx'),
      'utf8',
    );
    const stageSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderStage.tsx'),
      'utf8',
    );
    expect(sidebarSrc).toContain('bg-card');
    expect(sidebarSrc).toContain('text-foreground');
    expect(sidebarSrc).not.toContain('bg-[#28292a]');
    expect(sidebarSrc).not.toContain('unified-reader-spec-bar');
    expect(sidebarSrc).not.toContain('套用谱书版式');
    expect(stageSrc).toContain('bg-[var(--lineage-canvas-bg)]');
    expect(stageSrc).not.toContain('bg-[#282828]');
  });

  it('opens edition preview in a new browser tab', () => {
    const editionsSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookEditionsStep.tsx'),
      'utf8',
    );
    expect(editionsSrc).toContain("'_blank', 'noopener,noreferrer'");
  });

  it('drops permanent 3D perspective & transition layers when idle and enables them only while flipping', () => {
    const baseProps = {
      basePageWidth: 560,
      basePageHeight: 760,
      scale: 0.86,
      pages: [
        {
          pageNo: 1,
          type: 'cover' as const,
          sectionCode: 'cover' as const,
          headerTitle: '桐梓陈氏',
          eyebrowTitle: '',
          hallName: '聚兴堂',
          title: '桐梓毛台陈氏家谱',
          frontMatter: { style: 'cinnabar_gold' as const },
        },
      ],
      book: {
        id: 'book-ghost-guard',
        bookName: '桐梓毛台陈氏家谱',
        headerName: '桐梓陈氏',
        hallName: '聚兴堂',
        volumeNo: '卷一',
        editor: '',
        compilationDate: '2026-10',
        sections: createEmptyBookSections(),
        layoutConfig: {
          ...DEFAULT_BOOK_LAYOUT,
          bindingStyle: 'hardcover' as const,
          openDirection: 'left' as const,
          paperSize: 'd16_210x285' as const,
        },
        updatedAt: '',
      },
      layout: {
        ...DEFAULT_BOOK_LAYOUT,
        bindingStyle: 'hardcover' as const,
        openDirection: 'left' as const,
        paperSize: 'd16_210x285' as const,
      },
      resolvedHall: '聚兴堂',
      openDirection: 'left' as const,
      slots: { singleIndex: 0 },
      canGoLeft: false,
      canGoRight: false,
      leftDelta: -1 as const,
      rightDelta: 1 as const,
      onGoSide: () => {},
      onJumpToPageIndex: () => {},
    };

    const idleHtml = renderToStaticMarkup(
      React.createElement(BookFlipReaderSpreadView, {
        ...baseProps,
        flipTransformStyle: {},
        isFlipping: false,
      }),
    );
    const idleSpreadTag =
      idleHtml.match(/<div[^>]*data-testid="flip-reader-spread"[^>]*>/)?.[0] ??
      '';
    expect(idleSpreadTag).toBeTruthy();
    expect(idleSpreadTag).not.toContain('perspective(');
    expect(idleSpreadTag).not.toContain('rotateY(');
    expect(idleSpreadTag).not.toContain('transition-[transform,opacity]');
    expect(idleHtml).toContain('data-front-matter-style="modern"');
    const coverHtml =
      idleHtml.match(/<div[^>]*data-front-matter-type="cover"[\s\S]*/)?.[0] ??
      '';
    expect(coverHtml).toBeTruthy();
    expect(coverHtml.split('<button')[0]).not.toContain('<svg');

    const flippingHtml = renderToStaticMarkup(
      React.createElement(BookFlipReaderSpreadView, {
        ...baseProps,
        flipTransformStyle: {
          transform: 'perspective(1800px) rotateY(-4deg) scale(0.992)',
          opacity: 0.9,
        },
        isFlipping: true,
      }),
    );
    const flippingSpreadTag =
      flippingHtml.match(
        /<div[^>]*data-testid="flip-reader-spread"[^>]*>/,
      )?.[0] ?? '';
    expect(flippingSpreadTag).toContain('perspective(1800px)');
    expect(flippingSpreadTag).toContain('rotateY(-4deg)');
    expect(flippingSpreadTag).toContain('transition-[transform,opacity]');
  });

  it('hoists layoutOverride synchronously into optimistic layoutConfig and preserves it on partial meta patches', () => {
    const threadBase = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread' as const,
      openDirection: 'right' as const,
      paperSize: 'thread_185x290' as const,
      publishingMeta: { coverYear: '2026年' },
    };

    const afterSwitchToHardcover = buildOptimisticBookLayoutConfig(threadBase, {
      publishingMeta: {
        coverYear: '2026年',
        layoutOverride: {
          bindingStyle: 'hardcover',
          openDirection: 'left',
          paperSize: 'd16_210x285',
        },
      },
    });
    expect(afterSwitchToHardcover.bindingStyle).toBe('hardcover');
    expect(afterSwitchToHardcover.openDirection).toBe('left');
    expect(afterSwitchToHardcover.paperSize).toBe('d16_210x285');

    const afterPartialMetaEdit = buildOptimisticBookLayoutConfig(
      afterSwitchToHardcover,
      {
        publishingMeta: { coverSubtitle: '六修' },
      },
    );
    expect(afterPartialMetaEdit.bindingStyle).toBe('hardcover');
    expect(afterPartialMetaEdit.paperSize).toBe('d16_210x285');
    expect(afterPartialMetaEdit.publishingMeta?.layoutOverride).toEqual({
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
    });

    const afterTopLevelOverride = buildOptimisticBookLayoutConfig(
      afterSwitchToHardcover,
      { paperSize: 'k16_185x260' },
    );
    expect(afterTopLevelOverride.paperSize).toBe('k16_185x260');

    const afterReplaceClear = buildOptimisticBookLayoutConfig(
      afterSwitchToHardcover,
      {
        publishingMeta: { coverYear: '2026年' },
        replacePublishingMeta: true,
      },
    );
    expect(afterReplaceClear.publishingMeta?.layoutOverride).toBeUndefined();
  });

  it('exposes single/double spread toggle right after fit-mode and fullscreen toggle in top bar without duplicate overflow items', () => {
    const topBarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderTopBar.tsx'),
      'utf8',
    );
    const fitIdx = topBarSrc.indexOf("fitMode === 'page' ? '适合页宽' : '适合整页'");
    const spreadIdx = topBarSrc.indexOf('unified-reader-spread-toggle');
    const rotateIdx = topBarSrc.indexOf('title="逆时针旋转"');
    expect(fitIdx).toBeGreaterThan(-1);
    expect(spreadIdx).toBeGreaterThan(fitIdx);
    expect(rotateIdx).toBeGreaterThan(spreadIdx);

    const moreMenuSection = topBarSrc.slice(
      topBarSrc.indexOf('data-testid="unified-reader-more-menu"'),
    );
    expect(moreMenuSection).toContain('校对水印');
    expect(moreMenuSection).toContain('文档属性');
    expect(moreMenuSection).not.toContain('双页视图');
    expect(moreMenuSection).not.toContain('演示 / 全屏模式');

    const baseTopBarProps = {
      title: '桐梓毛台陈氏宗谱',
      specSummary: {
        bindingLabel: '线装',
        styleLabel: '欧式',
        dimensionsCm: '18.5×29cm',
        dimensionsMm: '185×290mm',
        compactSummary: '线装 欧式 · 185×290mm',
        paperLabel: '线装开本',
      },
      sidebarOpen: false,
      onToggleSidebar: () => {},
      currentPageNumber: 1,
      totalPages: 12,
      onJumpToPageNumber: () => {},
      zoomPct: 100,
      minZoom: 50,
      maxZoom: 200,
      onZoomIn: () => {},
      onZoomOut: () => {},
      onSetZoomPct: () => {},
      fitMode: 'page' as const,
      onToggleFitMode: () => {},
      spreadMode: true,
      onToggleSpreadMode: () => {},
      onRotateCcw: () => {},
      onOpenSearch: () => {},
      downloadingPdf: false,
      downloadProgress: null,
      onDownloadPdf: () => {},
      printingPdf: false,
      onPrintPdf: () => {},
      isFullscreen: false,
      onToggleFullscreen: () => {},
      showProofWatermark: false,
      onToggleProofWatermark: () => {},
      onOpenProperties: () => {},
    };

    const spreadHtml = renderToStaticMarkup(
      React.createElement(BookUnifiedReaderTopBar, baseTopBarProps),
    );
    expect(spreadHtml).toContain('data-testid="unified-reader-spread-toggle"');
    expect(spreadHtml).toContain('aria-label="单页视图"');
    expect(spreadHtml).toContain('data-testid="unified-reader-fullscreen-btn"');
    expect(spreadHtml).toContain('aria-label="全屏预览"');

    const singleFullscreenHtml = renderToStaticMarkup(
      React.createElement(BookUnifiedReaderTopBar, {
        ...baseTopBarProps,
        spreadMode: false,
        isFullscreen: true,
      }),
    );
    expect(singleFullscreenHtml).toContain('aria-label="双页视图"');
    expect(singleFullscreenHtml).toContain('aria-label="退出全屏"');

    // ADR-0190: 分屏精简顶栏隐藏重复标题、版式规格文字与侧边栏开关，保留收起按钮
    const compactHtml = renderToStaticMarkup(
      React.createElement(BookUnifiedReaderTopBar, {
        ...baseTopBarProps,
        compactWorkbench: true,
        spreadMode: false,
        onCollapsePreview: () => {},
      }),
    );
    expect(compactHtml).not.toContain('unified-reader-menu-toggle');
    expect(compactHtml).not.toContain('unified-reader-spec-bar');
    expect(compactHtml).not.toContain('unified-reader-search-btn');
    expect(compactHtml).toContain('data-testid="unified-reader-spread-toggle"');
    expect(compactHtml).toContain('data-testid="unified-reader-fullscreen-btn"');
    expect(compactHtml).toContain('data-testid="book-preview-collapse-btn"');
    expect(compactHtml).toContain('aria-label="收起预览"');
  });
});
