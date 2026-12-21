import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { CollapseToggleButton } from './CollapseToggleButton';
import { HorizontalCollapseNode } from './HorizontalCollapseNode';
import { HorizontalPersonNode } from './HorizontalPersonNode';
import { PersonNode } from './PersonNode';
import type {
  HorizontalCollapseFlowNode,
  HorizontalPersonFlowNode,
  PersonFlowNode,
} from '../types';

type NodePerson = PersonFlowNode['data']['person'];

function makePerson(overrides: Partial<NodePerson> = {}): NodePerson {
  return {
    id: 'p1',
    projectId: 'proj-1',
    surname: '陈',
    name: '陈大明',
    gender: 'M',
    isLiving: true,
    generation: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as NodePerson;
}

const BASE_NODE_PROPS = {
  selected: false,
  dragging: false,
  draggable: false,
  selectable: true,
  deletable: false,
  isConnectable: false,
  zIndex: 10,
  positionAbsoluteX: 0,
  positionAbsoluteY: 0,
} as const;

function renderHorizontalCollapse(
  overrides: Partial<HorizontalCollapseFlowNode['data']> = {}
): string {
  const props = {
    ...BASE_NODE_PROPS,
    id: 'hcollapse-p1',
    type: 'horizontalCollapse',
    selectable: false,
    zIndex: 20,
    data: {
      personId: 'p1',
      personName: '陈大明',
      isCollapsed: false,
      descendantCount: 3,
      onToggleCollapse: () => {},
      ...overrides,
    },
  } as NodeProps<HorizontalCollapseFlowNode>;

  return renderToStaticMarkup(React.createElement(HorizontalCollapseNode, props));
}

function renderPersonNode<T extends PersonFlowNode | HorizontalPersonFlowNode>(
  Component: React.ComponentType<NodeProps<T>>,
  type: T['type'],
  overrides: Partial<T['data']> = {}
): string {
  const props = {
    ...BASE_NODE_PROPS,
    id: 'p1',
    type,
    data: {
      person: makePerson(),
      hasHiddenAncestors: true,
      onExpandUpward: () => {},
      ...overrides,
    },
  } as NodeProps<T>;

  return renderToStaticMarkup(
    React.createElement(
      ReactFlowProvider,
      null,
      React.createElement(Component, props)
    )
  );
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

describe('CollapseToggleButton & upward expand unification (ADR-0093 §7)', () => {
  it('CollapseToggleButton 单向展开模式（isToggle=false）支持自定义 title 且省略 aria-expanded', () => {
    const html = renderToStaticMarkup(
      React.createElement(CollapseToggleButton, {
        isCollapsed: true,
        isToggle: false,
        size: 'sm',
        actionLabel: '向上展开陈大明的父辈',
        title: '向上展开父辈（+1 代）',
        testId: 'expand-up-arrow-p1',
      })
    );
    expect(html).toContain('data-testid="expand-up-arrow-p1"');
    expect(html).toContain('aria-label="向上展开陈大明的父辈"');
    expect(html).toContain('title="向上展开父辈（+1 代）"');
    expect(html).not.toContain('aria-expanded');
    expect(html).toContain('lucide-plus');
  });

  it('竖向 PersonNode 向上展开父辈渲染统一圆形 + 图标按钮（无文字胶囊、无 aria-expanded）', () => {
    const html = renderPersonNode<PersonFlowNode>(PersonNode, 'person');
    expect(html).toContain('data-testid="expand-up-arrow-p1"');
    expect(html).toContain('aria-label="向上展开大明的父辈"');
    expect(html).toContain('title="向上展开父辈（+1 代）"');
    expect(html).not.toContain('aria-expanded');
    expect(html).toContain('lucide-plus');
    expect(html).not.toContain('↑ 展开父辈');
    expect(html).not.toContain('>展开父辈<');
  });

  it('横向 HorizontalPersonNode 向上展开父辈渲染统一圆形 + 图标按钮（无文字胶囊、无 aria-expanded）', () => {
    const html = renderPersonNode<HorizontalPersonFlowNode>(
      HorizontalPersonNode,
      'horizontalPerson'
    );
    expect(html).toContain('data-testid="expand-up-arrow-p1"');
    expect(html).toContain('aria-label="向上展开大明的父辈"');
    expect(html).toContain('title="向上展开父辈（+1 代）"');
    expect(html).not.toContain('aria-expanded');
    expect(html).toContain('lucide-plus');
    expect(html).not.toContain('← 父辈');
  });
});
