import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PersonAttributeSubView } from '../components/PersonAttributeSubView';
import {
  ALIAS_TYPE_OPTIONS,
  buildAliasSaveMutation,
  getPersonAliasItems,
} from './personAliases';

describe('personAliases taxonomy & single-field form (ADR-0235)', () => {
  it('exposes 又名 instead of 常用名 and normalizes legacy common records', () => {
    const values = ALIAS_TYPE_OPTIONS.map((o) => o.value);
    expect(values).toContain('又名');
    expect(values).not.toContain('常用名');

    const items = getPersonAliasItems({
      names: [
        {
          id: 'n-1',
          projectId: 'proj-1',
          personId: 'person-1',
          kind: 'common',
          value: '明华',
          surname: '陈',
          label: '常用名',
          isPrimary: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    expect(items).toEqual([
      { id: 'n-1', type: '又名', surname: '陈', name: '明华' },
    ]);

    const mutation = buildAliasSaveMutation(
      {
        mode: 'edit',
        initialAlias: { id: 'n-1', type: '又名', surname: '陈', name: '明华' },
      },
      { id: 'n-1', type: '又名', name: '陈明华' },
    );
    expect(mutation).toEqual({
      names: {
        update: [
          {
            id: 'n-1',
            kind: 'common',
            value: '陈明华',
            label: '又名',
            surname: null,
          },
        ],
      },
    });
  });

  it('renders PersonAttributeSubView with single 名称 field and no 姓氏 input for 又名/别名', () => {
    const html = renderToStaticMarkup(
      createElement(PersonAttributeSubView, {
        context: { mode: 'create_alias' },
        onClose: vi.fn(),
        onSaveAlias: vi.fn(),
        onDeleteAlias: vi.fn(),
      }),
    );
    expect(html).toContain('又名');
    expect(html).toContain('别名');
    expect(html).not.toContain('常用名');
    expect(html).toContain('名称');
    expect(html).not.toContain('姓氏');
  });
});
