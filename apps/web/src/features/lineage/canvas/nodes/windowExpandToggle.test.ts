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
      unexpandedChildCount: 0,
      onToggleCollapse: () => {},
      onExpandBranch: () => {},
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

describe('HorizontalCollapseNode unified circular +/- toggle (ADR-0081 §3.1)', () => {
  it('未折叠且无未加载子女时渲染减号收起态（aria-expanded=true）', () => {
    const html = renderHorizontalCollapse({
      isCollapsed: false,
      descendantCount: 4,
      unexpandedChildCount: 0,
    });
    expect(html).toContain('data-testid="horizontal-collapse-p1"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="隐藏陈大明的后代"');
    expect(html).toContain('title="隐藏陈大明的后代 (4人)"');
    expect(html).not.toContain('+ 展开');
    expect(html).not.toContain('上溯');
  });

  it('未折叠但仍有未加载子女时保持单一圆形加号展开态，无带数字胶囊文案', () => {
    const html = renderHorizontalCollapse({
      isCollapsed: false,
      descendantCount: 2,
      unexpandedChildCount: 5,
    });
    expect(html).toContain('data-testid="horizontal-collapse-p1"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="展开陈大明的更多子女"');
    expect(html).toContain('title="展开陈大明的更多子女 (5人)"');
    expect(html).not.toContain('+ 展开');
    expect(html).not.toContain('>5<');
  });

  it('本地已折叠时优先展示显示后代的加号态', () => {
    const html = renderHorizontalCollapse({
      isCollapsed: true,
      descendantCount: 3,
      unexpandedChildCount: 2,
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
