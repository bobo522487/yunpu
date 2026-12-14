import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ApiRelationKind } from '@yunpu/shared';
import {
  buildLineageGraphIndex,
  type IndexPersonEvent,
  type IndexRelation,
} from '../domain/lineageGraphIndex';
import { derivePersonFamilyModel } from '../domain/personFamilyModel';
import type { PersonDto } from '../api';
import { PersonFamilySection } from './PersonFamilySection';

function makePerson(
  overrides: Partial<PersonDto> & { id: string },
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
  kind: ApiRelationKind,
  sortOrder = 0,
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: kind === 'biological_parent',
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder,
  };
}

function buildIndex(
  persons: PersonDto[],
  relations: IndexRelation[],
  events: IndexPersonEvent[] = [],
) {
  return buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations,
    events,
  });
}

describe('PersonFamilySection headless avatar rows & inline relation picker (ADR-0087)', () => {
  it('renders four groups in order 父母 → 兄妹 → 配偶 → 儿女 without table headers, with avatars and pill triggers only on parents/children', () => {
    const father = makePerson({
      id: 'p-father',
      surname: '陈',
      displayName: '陈兴恕',
      birthYear: 1943,
      deathYear: 2015,
      isLiving: false,
      avatarKey: 'avatars/father.jpg',
    });
    const adoptiveFather = makePerson({
      id: 'p-adopt',
      surname: '陈',
      displayName: '陈兴义',
      birthYear: 1940,
      isLiving: true,
    });
    const elderBrother = makePerson({
      id: 'p-bro',
      surname: '陈',
      displayName: '陈洪涛',
      sex: 'male',
      birthYear: 1968,
    });
    const youngerSister = makePerson({
      id: 'p-sis',
      surname: '陈',
      displayName: '陈洪梅',
      sex: 'female',
      birthYear: 1974,
    });
    const focus = makePerson({
      id: 'p-focus',
      surname: '陈',
      displayName: '陈洪',
      sex: 'male',
      birthYear: 1970,
    });
    const wife = makePerson({
      id: 'p-wife',
      surname: '张',
      displayName: '张宗仙',
      sex: 'female',
      birthYear: 1972,
    });
    const child = makePerson({
      id: 'p-child',
      surname: '陈',
      displayName: '陈明',
      sex: 'male',
      birthYear: 1998,
    });

    const all = [
      father,
      adoptiveFather,
      elderBrother,
      youngerSister,
      focus,
      wife,
      child,
    ];
    const graphIndex = buildIndex(all, [
      relation('r-f', father.id, focus.id, 'biological_parent', 0),
      relation('r-a', adoptiveFather.id, focus.id, 'ritual_heir', 1),
      relation('r-bro', father.id, elderBrother.id, 'biological_parent', 0),
      relation('r-sis', father.id, youngerSister.id, 'biological_parent', 2),
      relation('r-sp', focus.id, wife.id, 'spouse', 0),
      relation('r-ch', focus.id, child.id, 'adoptive_parent', 0),
    ]);

    const model = derivePersonFamilyModel(
      focus,
      all,
      '陈',
      graphIndex,
      undefined,
      'proj-1',
    );
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        readOnly: false,
        onUpdateRelationKind: () => {},
      }),
    );

    // 1. Strict 4-group order: 父母 → 兄妹 → 配偶 → 儿女
    const idxParents = html.indexOf('data-testid="family-group-parents"');
    const idxSiblings = html.indexOf('data-testid="family-group-siblings"');
    const idxSpouses = html.indexOf('data-testid="family-group-spouses"');
    const idxChildren = html.indexOf('data-testid="family-group-children"');
    expect(idxParents).toBeGreaterThan(-1);
    expect(idxSiblings).toBeGreaterThan(idxParents);
    expect(idxSpouses).toBeGreaterThan(idxSiblings);
    expect(idxChildren).toBeGreaterThan(idxSpouses);

    // 2. No table headers or <table> elements; minimalist eyebrow titles without counts
    expect(html).not.toContain('<table');
    expect(html).not.toContain('<thead');
    expect(html).not.toContain('>姓名<');
    expect(html).not.toContain('>父母 2<');

    // 3. 32px avatars (image for father, initial seal for others)
    expect(html).toContain('w-8 h-8');
    expect(html).toContain('<img ');

    // 4. Parents & children have interactive relation pills; siblings & spouses are read-only text
    expect(html).toContain('data-testid="family-relation-trigger-p-father"');
    expect(html).toContain('data-testid="family-relation-trigger-p-adopt"');
    expect(html).toContain('data-testid="family-relation-trigger-p-child"');
    expect(html).toContain('data-testid="family-relation-readonly-p-bro"');
    expect(html).toContain('data-testid="family-relation-readonly-p-sis"');
    expect(html).toContain('data-testid="family-relation-readonly-p-wife"');
    expect(html).not.toContain('data-testid="family-relation-trigger-p-bro"');
    expect(html).not.toContain('data-testid="family-relation-trigger-p-wife"');

    // 5. Relation labels & compact lifespan
    expect(html).toContain('>亲生<');
    expect(html).toContain('>过继<');
    expect(html).toContain('>收养<');
    expect(html).toContain('>兄<');
    expect(html).toContain('>妹<');
    expect(html).toContain('>配偶<');
    expect(html).toContain('1943–2015');
    expect(html).toContain('1998–存');
    expect(html).toContain('tabular-nums');
  });

  it('hides empty groups automatically and renders static text in readOnly mode', () => {
    const husband = makePerson({
      id: 'p-h',
      surname: '陈',
      displayName: '陈明远',
    });
    const wife = makePerson({
      id: 'p-w',
      surname: '林',
      displayName: '林氏',
      sex: 'female',
    });
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      displayName: '陈安',
    });
    const graphIndex = buildIndex(
      [husband, wife, child],
      [
        relation('r-s', husband.id, wife.id, 'partner'),
        relation('r-c', husband.id, child.id, 'biological_parent'),
      ],
    );
    const model = derivePersonFamilyModel(
      husband,
      [husband, wife, child],
      '陈',
      graphIndex,
    );

    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        readOnly: true,
        onUpdateRelationKind: () => {},
      }),
    );

    expect(html).not.toContain('data-testid="family-group-parents"');
    expect(html).not.toContain('data-testid="family-group-siblings"');
    expect(html).toContain('data-testid="family-group-spouses"');
    expect(html).toContain('data-testid="family-group-children"');
    expect(html).toContain('>伴侣<');
    expect(html).not.toContain('family-relation-trigger-');
    expect(html).toContain('data-testid="family-relation-readonly-p-c"');
  });

  it('renders a light empty state for an isolated person with no family members', () => {
    const solo = makePerson({ id: 'p-solo', surname: '陈', displayName: '陈独' });
    const graphIndex = buildIndex([solo], []);
    const model = derivePersonFamilyModel(solo, [solo], '陈', graphIndex);
    const html = renderToStaticMarkup(
      React.createElement(PersonFamilySection, { model }),
    );
    expect(html).toContain('data-testid="family-empty-state"');
    expect(html).toContain('暂无家庭成员');
  });

  it('contains no hardcoded Tailwind palette classes or hex colors (ADR-0023)', () => {
    const source = readFileSync(
      resolve(import.meta.dirname, './PersonFamilySection.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(
      /\b(sky|rose|slate|blue|pink|amber|stone)-\d{2,3}\b/,
    );
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
