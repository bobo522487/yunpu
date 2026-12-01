import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CanvasToolbar } from './CanvasToolbar';

describe('CanvasToolbar (ADR-0036)', () => {
  it('按顺序渲染左下角 4 个悬浮控制单元，无缩放百分比且标注 data-no-print', () => {
    const html = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );

    expect(html).toContain('data-no-print="true"');
    expect(html).toContain('aria-label="放大"');
    expect(html).toContain('aria-label="缩小"');
    expect(html).not.toContain('100%');
    expect(html).toContain('data-testid="reset-pedigree-button"');
    expect(html).toContain('aria-label="重置视图"');
    expect(html).toContain('data-testid="print-pedigree-button"');
    expect(html).toContain('aria-label="打印"');
    expect(html).toContain('data-testid="pedigree-menu-button"');
    expect(html).toContain('竖向谱系图');
    // 严格遵守 docs/glossary.md，不出现「世系」文案
    expect(html).not.toContain('世系');

    // 验证 4 单元从左到右的 DOM 顺序：放大 -> 缩小 -> 重置视图 -> 打印 -> 视图切换
    const zoomInIdx = html.indexOf('aria-label="放大"');
    const zoomOutIdx = html.indexOf('aria-label="缩小"');
    const resetIdx = html.indexOf('data-testid="reset-pedigree-button"');
    const printIdx = html.indexOf('data-testid="print-pedigree-button"');
    const menuIdx = html.indexOf('data-testid="pedigree-menu-button"');
    expect(zoomInIdx).toBeLessThan(zoomOutIdx);
    expect(zoomOutIdx).toBeLessThan(resetIdx);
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
    expect(atMax).toMatch(/disabled=""[^>]*aria-label="放大"|aria-label="放大"[^>]*disabled=""/);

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
    expect(atMin).toMatch(/disabled=""[^>]*aria-label="缩小"|aria-label="缩小"[^>]*disabled=""/);
  });

  it('视图切换菜单展开时展示竖向谱系图（已选中）与横向谱系图（待开发禁用）', () => {
    const html = renderToStaticMarkup(
      React.createElement(CanvasToolbar, {
        zoom: 1,
        defaultMenuOpen: true,
        onZoomIn: () => {},
        onZoomOut: () => {},
        onResetView: () => {},
        onPrint: () => {},
      })
    );

    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('role="menuitemradio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('横向谱系图');
    expect(html).toContain('待开发');
    expect(html).toContain('aria-disabled="true"');
  });
});
