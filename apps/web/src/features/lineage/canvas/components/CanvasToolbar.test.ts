import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CanvasToolbar, LINEAGE_VIEW_OPTIONS } from './CanvasToolbar';

describe('CanvasToolbar (ADR-0036 / ADR-0037 / ADR-0081 §3.1)', () => {
  it('按顺序渲染左下角 4 个等高 40px 悬浮单元，展示缩放百分比且标注 data-no-print', () => {
    const html = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1.25,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onZoomReset: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );

    expect(html).toContain('data-no-print="true"');
    expect(html).toContain('role="group" aria-label="缩放控制"');
    expect(html).toContain('aria-label="缩小"');
    expect(html).toContain('data-testid="zoom-percentage-button"');
    expect(html).toContain('125%');
    expect(html).toContain('aria-label="放大"');
    expect(html).toContain('data-testid="reset-lineage-view-button"');
    expect(html).toContain('aria-label="重置视图"');
    expect(html).toContain('data-testid="print-lineage-button"');
    expect(html).toContain('aria-label="打印"');
    expect(html).toContain('data-testid="lineage-view-menu-button"');
    expect(html).toContain('横向谱系图');
    // 严格遵守 GLOSSARY.md，不出现「世系」或「pedigree」文案/标识
    expect(html).not.toContain('世系');
    expect(html).not.toContain('pedigree');

    // 验证 4 单元从左到右的 DOM 顺序：缩小 -> 百分比 -> 放大 -> 重置视图 -> 打印 -> 视图切换
    const zoomOutIdx = html.indexOf('aria-label="缩小"');
    const percentIdx = html.indexOf('data-testid="zoom-percentage-button"');
    const zoomInIdx = html.indexOf('aria-label="放大"');
    const resetIdx = html.indexOf('data-testid="reset-lineage-view-button"');
    const printIdx = html.indexOf('data-testid="print-lineage-button"');
    const menuIdx = html.indexOf('data-testid="lineage-view-menu-button"');
    expect(zoomOutIdx).toBeLessThan(percentIdx);
    expect(percentIdx).toBeLessThan(zoomInIdx);
    expect(zoomInIdx).toBeLessThan(resetIdx);
    expect(resetIdx).toBeLessThan(printIdx);
    expect(printIdx).toBeLessThan(menuIdx);
  });

  it('缩放触达极值时正确禁用对应按钮', () => {
    const atMax = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 2.8,
        minZoom: 0.2,
        maxZoom: 2.8,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );
    expect(atMax).toMatch(
      /disabled=""[^>]*aria-label="放大"|aria-label="放大"[^>]*disabled=""/
    );
    expect(atMax).toContain('280%');

    const atMin = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 0.2,
        minZoom: 0.2,
        maxZoom: 2.8,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );
    expect(atMin).toMatch(
      /disabled=""[^>]*aria-label="缩小"|aria-label="缩小"[^>]*disabled=""/
    );
    expect(atMin).toContain('20%');
  });

  it('解锁横向谱系图后视图选项均可用，且按钮文案随 viewDirection 切换', () => {
    expect(LINEAGE_VIEW_OPTIONS).toEqual([
      { value: 'vertical', label: '竖向谱系图' },
      { value: 'horizontal', label: '横向谱系图' },
    ]);

    const horizontalHtml = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        viewDirection: 'horizontal',
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );
    expect(horizontalHtml).toContain('横向谱系图');
    expect(horizontalHtml).toContain('100%');
  });

  it('传入 onLocateMe 时在重置视图右侧渲染统一 40px 纯图标按钮，未传入时不渲染', () => {
    const withoutLocate = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );
    expect(withoutLocate).not.toContain('data-testid="locate-me-button"');

    const withLocate = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onLocateMe: () => {},
        onPrint: () => {},
      })
    );
    expect(withLocate).toContain('data-testid="locate-me-button"');
    expect(withLocate).toContain('aria-label="定位到我"');
    expect(withLocate).not.toContain('>定位到我<');

    const resetIdx = withLocate.indexOf('data-testid="reset-lineage-view-button"');
    const locateIdx = withLocate.indexOf('data-testid="locate-me-button"');
    const printIdx = withLocate.indexOf('data-testid="print-lineage-button"');
    expect(resetIdx).toBeLessThan(locateIdx);
    expect(locateIdx).toBeLessThan(printIdx);
  });

  it('传入搜索回调时在左下角图标按钮区渲染 40px 族人搜索图标按钮（ADR-0081 §3.1）', () => {
    const withoutSearch = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );
    expect(withoutSearch).not.toContain(
      'data-testid="search-lineage-person-button"'
    );

    const withSearch = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
        onSearchPersons: () => [],
        onSelectSearchResult: () => {},
      })
    );
    expect(withSearch).toContain('data-testid="search-lineage-person-button"');
    expect(withSearch).toContain('aria-label="搜索族人"');
    expect(withSearch).not.toContain('>搜索族人<');
    expect(withSearch).not.toContain('成员');

    const printIdx = withSearch.indexOf('data-testid="print-lineage-button"');
    const searchIdx = withSearch.indexOf(
      'data-testid="search-lineage-person-button"'
    );
    const menuIdx = withSearch.indexOf('data-testid="lineage-view-menu-button"');
    expect(printIdx).toBeLessThan(searchIdx);
    expect(searchIdx).toBeLessThan(menuIdx);
  });

  it('只读态未传入 onPrint 时隐藏打印按钮', () => {
    const html = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
      })
    );
    expect(html).not.toContain('aria-label="打印"');
    expect(html).not.toContain('data-testid="print-lineage-button"');
  });

  it('传入 viewScope 与 onChangeViewScope 时渲染「五服 | 全谱」范围切换，未传入时不渲染', () => {
    const withoutScope = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
      })
    );
    expect(withoutScope).not.toContain('data-testid="view-scope-wufu"');
    expect(withoutScope).not.toContain('data-testid="view-scope-full"');

    const withWufu = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        viewScope: 'wufu',
        onChangeViewScope: () => {},
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onLocateMe: () => {},
        onPrint: () => {},
      })
    );
    expect(withWufu).toContain('aria-label="谱系范围"');
    expect(withWufu).toContain('data-testid="view-scope-wufu"');
    expect(withWufu).toContain('data-testid="view-scope-full"');
    expect(withWufu).toMatch(
      /data-testid="view-scope-wufu"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-testid="view-scope-wufu"/
    );
    expect(withWufu).toMatch(
      /data-testid="view-scope-full"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-testid="view-scope-full"/
    );

    const locateIdx = withWufu.indexOf('data-testid="locate-me-button"');
    const wufuIdx = withWufu.indexOf('data-testid="view-scope-wufu"');
    const printIdx = withWufu.indexOf('data-testid="print-lineage-button"');
    expect(locateIdx).toBeLessThan(wufuIdx);
    expect(wufuIdx).toBeLessThan(printIdx);
  });
});
