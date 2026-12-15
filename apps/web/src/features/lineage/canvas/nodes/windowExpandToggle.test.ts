import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HorizontalCollapseNode } from './HorizontalCollapseNode';
import type { HorizontalCollapseFlowNode } from '../types';
import type { NodeProps } from '@xyflow/react';

function renderHorizontalCollapse(
  overrides: Partial<HorizontalCollapseFlowNode['data']> = {}
): string {
  const props = {
    id: 'hcollapse-p1',
    type: 'horizontalCollapse',
    data: {
      personId: 'p1',
      personName: '陈大明',
      isCollapsed: false,
      descendantCount: 3,
      onToggleCollapse: () => {},
      ...overrides,
    },
    selected: false,
    dragging: false,
    draggable: false,
    selectable: false,
    deletable: false,
    isConnectable: false,
    zIndex: 20,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
  } as NodeProps<HorizontalCollapseFlowNode>;

  return renderToStaticMarkup(React.createElement(HorizontalCollapseNode, props));
}

describe('HorizontalCollapseNode pure local circular +/- toggle (ADR-0084)', () => {
  it('未折叠时渲染减号收起态（aria-expanded=true）', () => {
    const html = renderHorizontalCollapse({
      isCollapsed: false,
      descendantCount: 4,
    });
    expect(html).toContain('data-testid="horizontal-collapse-p1"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="隐藏陈大明的后代"');
    expect(html).toContain('title="隐藏陈大明的后代 (4人)"');
  });

  it('已折叠时渲染加号展开态（aria-expanded=false）', () => {
    const html = renderHorizontalCollapse({
      isCollapsed: true,
      descendantCount: 3,
    });
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="显示陈大明的后代"');
    expect(html).toContain('title="显示陈大明的后代 (3人)"');
  });

  it('缺少姓名时遵守 GLOSSARY.md 使用「该族人」而非「该成员」', () => {
    const html = renderHorizontalCollapse({ personName: undefined });
    expect(html).toContain('该族人');
    expect(html).not.toContain('成员');
  });
});
