import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Tree } from './Tree';
import type { TreeItem } from './types';

const items: TreeItem[] = [
  {
    id: 'folder-a',
    type: 'folder',
    collapsed: false,
    data: { name: '第一章' },
    children: [{ id: 'art-1', type: 'article', children: [], data: { name: '序' } }],
  },
];

describe('Tree readonly mode', () => {
  it('skips sortable DnD chrome when draggable is false', () => {
    const html = renderToStaticMarkup(
      React.createElement(Tree, {
        items,
        onItemsChange: vi.fn(),
        draggable: false,
        collapsible: true,
        canHaveChildren: (item) => item.type === 'folder',
      }),
    );

    expect(html).toContain('role="tree"');
    expect(html).toContain('aria-label="节点树"');
    expect(html).not.toContain('可排序节点树');
    expect(html).toContain('第一章');
    expect(html).toContain('序');
  });

  it('keeps custom renderActions visible while a nested menu trigger is open', () => {
    const html = renderToStaticMarkup(
      React.createElement(Tree, {
        items,
        onItemsChange: vi.fn(),
        draggable: false,
        collapsible: true,
        hideTrailingOnHover: true,
        renderTrailing: () => React.createElement('span', null, 'p.1'),
        renderActions: () =>
          React.createElement('button', { type: 'button', 'data-state': 'open' }, '...'),
      }),
    );

    expect(html).toContain('has-[[data-state=open]]:flex');
    expect(html).toContain('group-has-[[data-state=open]]:hidden');
  });
});
