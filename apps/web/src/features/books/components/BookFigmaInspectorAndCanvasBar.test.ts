import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { resolveFieldTypography } from '../domain/bookCover';
import { BookCanvasFloatingBar } from './BookCanvasFloatingBar';
import {
  BookPageCommonPropertySections,
  CANVAS_PAGE_PRESET_OPTIONS,
} from './BookPageCommonPropertySections';
import {
  ComponentAppearanceSection,
  ComponentBoxGeometrySection,
  ComponentTextStyleSection,
} from './BookComponentCommonPropertySections';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf-8');

describe('ADR-0211 Minimal Canvas Floating Bar & Design-Mode Zero Page-Turn', () => {
  it('renders only zoom (- / % / +) and fullscreen controls in BookCanvasFloatingBar', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookCanvasFloatingBar, {
        readerState: {
          currentPageNumber: 1,
          totalPages: 12,
          zoomPct: 120,
          fitMode: 'page',
          spreadMode: false,
          showProofWatermark: false,
          isFullscreen: false,
          sidebarOpen: true,
        },
        onZoomOut: () => {},
        onToggleFitMode: () => {},
        onZoomIn: () => {},
        onToggleFullscreen: () => {},
      }),
    );

    expect(html).toContain('data-testid="book-canvas-floating-bar"');
    expect(html).toContain('data-testid="book-canvas-zoom-out-btn"');
    expect(html).toContain('data-testid="book-canvas-zoom-pct-btn"');
    expect(html).toContain('120%');
    expect(html).toContain('data-testid="book-canvas-zoom-in-btn"');
    expect(html).toContain('data-testid="book-canvas-fullscreen-btn"');
    expect(html).not.toContain('book-topbar-page-input');
    expect(html).not.toContain('单页');
    expect(html).not.toContain('双页');
    expect(html).not.toContain('水印');
    expect(html).not.toContain('搜索');
  });

  it('guards page-turn arrows and outer edge hotspots behind !designMode in BookFlipReaderSpreadView', () => {
    const spreadSrc = read('./BookFlipReaderSpreadView.tsx');
    expect(spreadSrc).toContain('{!designMode && (');
    expect(spreadSrc).toContain('flip-reader-left-arrow');
    expect(spreadSrc).toContain('flip-reader-right-arrow');
  });
});

describe('ADR-0211 Simplified Page Properties (Thumbnail Presets + Background Pill)', () => {
  it('renders 2-column thumbnail preset cards and Figma-style background color pill', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookPageCommonPropertySections, {
        pageId: 'cover',
        disabled: false,
        presetOptions: CANVAS_PAGE_PRESET_OPTIONS,
        presetValue: 'cover',
        onChangePreset: () => {},
        backgroundColor: '#FAF7F2',
        onChangeBackgroundColor: () => {},
      }),
    );

    expect(html).toContain('data-testid="page-common-properties-cover"');
    expect(html).toContain('预设');
    expect(html).toContain('背景');
    expect(html).toContain('data-testid="page-preset-card-cover-cover"');
    expect(html).toContain('data-testid="page-bg-pill-cover"');
    expect(html).toContain('FAF7F2');
    expect(html).toContain('100%');
  });
});

describe('ADR-0211 Figma Compact 2-Column Component Inspector & Data Model', () => {
  it('resolves writingMode and clamped opacity (0..100) in resolveFieldTypography', () => {
    const resolved = resolveFieldTypography('cover.title', 'modern', {
      'cover.title': {
        writingMode: 'vertical',
        opacity: 145,
      },
    });
    expect(resolved.writingMode).toBe('vertical');
    expect(resolved.opacity).toBe(100);

    const low = resolveFieldTypography('cover.title', 'modern', {
      'cover.title': {
        writingMode: 'horizontal',
        opacity: -20,
      },
    });
    expect(low.writingMode).toBe('horizontal');
    expect(low.opacity).toBe(0);

    const mid = resolveFieldTypography('cover.title', 'modern', {
      'cover.title': {
        opacity: 65,
      },
    });
    expect(mid.opacity).toBe(65);
  });

  it('renders 3x2 geometry grid (X/Y, W/H, 横排/竖排), layer opacity slider, compact text panel, and pill fills without stroke', () => {
    const geoHtml = renderToStaticMarkup(
      React.createElement(ComponentBoxGeometrySection, {
        values: { x: 12, y: 24, width: 80, height: 30, writingMode: 'vertical' },
        disabled: false,
        onChange: () => {},
      }),
    );
    expect(geoHtml).toContain('data-testid="component-pos-x-input"');
    expect(geoHtml).toContain('data-testid="component-pos-y-input"');
    expect(geoHtml).toContain('data-testid="component-size-width-input"');
    expect(geoHtml).toContain('data-testid="component-size-height-input"');
    expect(geoHtml).toContain('data-testid="component-writing-mode-horizontal"');
    expect(geoHtml).toContain('data-testid="component-writing-mode-vertical"');
    expect(geoHtml).toContain('横排');
    expect(geoHtml).toContain('竖排');

    const appearHtml = renderToStaticMarkup(
      React.createElement(ComponentAppearanceSection, {
        values: { hidden: false, opacity: 60, backgroundColor: '#EFEFEF' },
        disabled: false,
        onToggleHidden: () => {},
        onChangeAppearance: () => {},
      }),
    );
    expect(appearHtml).toContain('图层');
    expect(appearHtml).toContain('data-testid="component-layer-visibility-btn"');
    expect(appearHtml).toContain('data-testid="component-opacity-slider"');
    expect(appearHtml).toContain('data-testid="component-opacity-input"');
    expect(appearHtml).toContain('60');
    expect(appearHtml).toContain('EFEFEF');

    const textHtml = renderToStaticMarkup(
      React.createElement(ComponentTextStyleSection, {
        labelPrefix: '文本',
        values: {
          color: '#E31818',
          fontFamily: 'song',
          fontSize: 24,
          textAlign: 'center',
          fontWeight: 'bold',
          fontStyle: 'italic',
          letterSpacing: 2,
        },
        disabled: false,
        onChange: () => {},
      }),
    );
    expect(textHtml).toContain('data-testid="component-text-font-family"');
    expect(textHtml).toContain('data-testid="component-text-font-weight"');
    expect(textHtml).toContain('data-testid="component-text-font-size"');
    expect(textHtml).toContain('data-testid="component-text-letter-spacing"');
    expect(textHtml).toContain('data-testid="component-text-italic-btn"');
    expect(textHtml).toContain('data-testid="component-text-align-center"');
    expect(textHtml).toContain('E31818');
    expect(textHtml).not.toContain('描边');
  });
});
