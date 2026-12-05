import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexPersonEvent,
  type IndexRelation,
} from '../domain/lineageGraphIndex';
import { derivePersonFamilyModel } from '../domain/personFamilyModel';
import type { PersonDto } from '../api';
import { PersonFamilySection } from './PersonFamilySection';

function makePerson(
  overrides: Partial<PersonDto> & { id: string }
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: overrides.displayName ?? '测试',
    sex: 'male',
    surname: null,
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function relation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: 'spouse' | 'biological_parent',
  sortOrder = 0
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: true,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder,
  };
}

function buildIndex(
  persons: PersonDto[],
  relations: IndexRelation[],
  events: IndexPersonEvent[] = []
) {
  return buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations,
    events,
  });
}

describe('PersonFamilySection read-only unified rendering (T4)', () => {
  it('renders unified family unit card with read-only marriage/divorce strip, accordion grid, and zero write/edit controls', () => {
    const father = makePerson({
      id: 'p-f',
      surname: '陈',
      displayName: '陈兴恕',
      birthYear: 1943,
      events: [
        {
          id: 'ev-b-f',
          projectId: 'proj-1',
          personId: 'p-f',
          relationId: null,
          type: 'birth',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1943 },
          },
          structuredPlace: null,
          description: null,
          metadata: null,
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const mother = makePerson({
      id: 'p-w',
      surname: '张',
      displayName: '张宗仙',
      sex: 'female',
    });
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      displayName: '陈洪',
    });
    const graphIndex = buildIndex(
      [father, mother, child],
      [
        relation('rel-spouse', father.id, mother.id, 'spouse'),
        relation('rel-parent-f', father.id, child.id, 'biological_parent'),
        relation('rel-parent-m', mother.id, child.id, 'biological_parent'),
      ],
      [
        {
          id: 'ev-marriage-real',
          personId: father.id,
          relationId: 'rel-spouse',
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1970 },
          },
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '贵州贵阳',
          },
        },
        {
          id: 'ev-divorce-real',
          personId: father.id,
          relationId: 'rel-spouse',
          type: 'divorce',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1985 },
          },
        },
      ]
    );

    const model = derivePersonFamilyModel(
      father,
      [father, mother, child],
      '陈',
      graphIndex
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        isWide: true,
        onSelectPerson: () => {},
      })
    );

    // Unified container, focus highlight, sr-only gender, accordion grid
    expect(html).toContain('data-testid="family-unit-card"');
    expect(html).toContain('data-testid="focusPersonHighlight"');
    expect(html).toContain('class="sr-only">男</span>');
    expect(html).toContain('class="sr-only">女</span>');
    expect(html).toContain('data-testid="children-person-list"');
    expect(html).toContain('data-testid="family-tree-connectors"');
    expect(html).toContain('h-[44px]');
    expect(html).toContain('padding-left:0');
    expect(html).toContain('padding-left:32px');
    expect(html).toContain('padding-left:64px');
    expect(html).not.toContain('data-testid="drawer-collapse-p-f"');
    expect(html).toContain('data-testid="drawer-collapse-p-w"');
    expect(html).not.toContain('>子女<');
    expect(html).not.toContain('divide-y');

    // Marriage & divorce events are unified into the Fact timeline (ADR-0043), not rendered in family cards
    expect(html).not.toContain('data-testid="couple-lifecycle-events"');
    expect(html).not.toContain('data-testid="couple-event-marriage"');
    expect(html).not.toContain('data-testid="couple-event-divorce"');

    // Only spouse/children group exists -> forces single column even when isWide=true
    expect(html).toContain('grid-cols-1');
    expect(html).not.toContain('grid-cols-2');
    expect(html).not.toContain('family-group-parents-siblings');

    // Zero write / edit controls
    expect(html).not.toContain('加入配偶');
    expect(html).not.toContain('加入子女');
    expect(html).not.toContain('加入父亲');
    expect(html).not.toContain('加入母亲');
    expect(html).not.toContain('parent-child-relationship-view-button');
    expect(html).not.toContain('couple-relationship-view-button');
  });

  it('keeps single-column layout even in wide drawer so horizontal-tree cards have ample width', () => {
    const grandpa = makePerson({ id: 'p-g', surname: '陈', displayName: '陈祖' });
    const father = makePerson({
      id: 'p-f',
      surname: '陈',
      displayName: '陈兴恕',
    });
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      displayName: '张宗仙',
      sex: 'female',
    });
    const graphIndex = buildIndex(
      [grandpa, father, wife],
      [
        relation('rel-parent-g', grandpa.id, father.id, 'biological_parent'),
        relation('rel-spouse', father.id, wife.id, 'spouse'),
      ]
    );

    const model = derivePersonFamilyModel(
      father,
      [grandpa, father, wife],
      '陈',
      graphIndex
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        isWide: true,
        onSelectPerson: () => {},
      })
    );

    expect(html).toContain('grid-cols-1');
    expect(html).not.toContain('grid-cols-2');
    expect(html).toContain('family-group-spouses-children');
    expect(html).toContain('family-group-parents-siblings');
    // No marriage/divorce events recorded -> omitted
    expect(html).not.toContain('couple-lifecycle-events');
    // Spouse couple has 0 children -> no 子女（0）
    expect(html).not.toContain('子女（0）');
  });

  it('renders nothing for an isolated person with no family relations', () => {
    const solo = makePerson({ id: 'p-solo', surname: '陈', displayName: '陈独' });
    const graphIndex = buildIndex([solo], []);
    const model = derivePersonFamilyModel(solo, [solo], '陈', graphIndex);
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, { model, isWide: true })
    );
    expect(html).toBe('');
  });

  it('contains no hardcoded Tailwind palette classes or hex colors (ADR-0023)', () => {
    const source = readFileSync(
      resolve(import.meta.dirname, './PersonFamilySection.tsx'),
      'utf8'
    );
    expect(source).not.toMatch(/\b(sky|rose|slate|blue|pink|amber|stone)-\d{2,3}\b/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('omits marriage/divorce events from compact family cards even when couple events exist (ADR-0043)', () => {
    const husband = makePerson({ id: 'p-h2', surname: '陈', displayName: '陈明远' });
    const wife = makePerson({ id: 'p-w2', surname: '林', displayName: '林氏', sex: 'female' });
    const graphIndex = buildIndex(
      [husband, wife],
      [relation('rel-remarry', husband.id, wife.id, 'spouse')],
      [
        {
          id: 'ev-m1',
          personId: null,
          relationId: 'rel-remarry',
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1990 },
          },
        },
      ]
    );
    const model = derivePersonFamilyModel(husband, [husband, wife], '陈', graphIndex);
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        onSelectPerson: () => {},
      })
    );
    expect(html).toContain('明远');
    expect(html).toContain('林氏');
    expect(html).not.toContain('couple-lifecycle-events');
    expect(html).not.toContain('添加婚离事件');
  });

  it('shows overflow toggle only when a family unit has more than 4 children', () => {
    const father = makePerson({ id: 'p-f5', surname: '陈', displayName: '陈多子' });
    const children = [1, 2, 3, 4, 5, 6].map((n) =>
      makePerson({ id: `p-c${n}`, surname: '陈', displayName: `陈子${n}` }),
    );
    const graphIndex = buildIndex(
      [father, ...children],
      children.map((c, i) => relation(`rel-p-${i}`, father.id, c.id, 'biological_parent', i)),
    );
    const model = derivePersonFamilyModel(father, [father, ...children], '陈', graphIndex);
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, { model, onSelectPerson: () => {} }),
    );
    expect(html).toContain('data-testid="children-overflow-button"');
    expect(html).toContain('展开其余 2 人');
    expect(html).not.toContain('子5');
  });

  it('merges multiple spouses under a single primary root tree without repeating the root person', () => {
    const father = makePerson({ id: 'p-su', surname: '苏', displayName: '苏轼' });
    const wife1 = makePerson({ id: 'p-w1', surname: '王', displayName: '王弗', sex: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '王', displayName: '王闰之', sex: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '苏', displayName: '苏迈' });
    const child2 = makePerson({ id: 'p-c2', surname: '苏', displayName: '苏迨' });
    const graphIndex = buildIndex(
      [father, wife1, wife2, child1, child2],
      [
        relation('rel-s1', father.id, wife1.id, 'spouse', 0),
        relation('rel-s2', father.id, wife2.id, 'spouse', 1),
        relation('rel-f1', father.id, child1.id, 'biological_parent', 0),
        relation('rel-w1', wife1.id, child1.id, 'biological_parent', 0),
        relation('rel-f2', father.id, child2.id, 'biological_parent', 1),
        relation('rel-w2', wife2.id, child2.id, 'biological_parent', 1),
      ]
    );
    const model = derivePersonFamilyModel(
      father,
      [father, wife1, wife2, child1, child2],
      '苏',
      graphIndex
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, { model, isWide: true, onSelectPerson: () => {} })
    );

    // 仅生成一个统一树块，苏轼只出现 1 次
    expect(html.match(/data-testid="family-unit-card"/g)).toHaveLength(1);
    expect(html.match(/data-testid="focusPersonHighlight"/g)).toHaveLength(1);
    expect(html).toContain('王弗');
    expect(html).toContain('王闰之');
    expect(html).toContain('>迈<');
    expect(html).toContain('>迨<');
    expect(html).not.toContain('苏迈');
    expect(html).not.toContain('苏迨');
    expect(html).not.toContain('data-testid="drawer-collapse-p-su"');
    expect(html).toContain('data-testid="drawer-collapse-p-w1"');
    expect(html).toContain('data-testid="drawer-collapse-p-w2"');
  });
});
