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
import {
  PARENT_CHILD_RELATION_OPTIONS,
  derivePersonFamilyModel,
} from '../domain/personFamilyModel';
import type { PersonDto } from '../api';
import { ChildrenRankForm } from './ChildrenRankModal';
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
  toRoleLabel: string | null = null,
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: kind === 'biological_parent',
    fromRoleLabel: null,
    toRoleLabel,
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

describe('PersonFamilySection single-line avatar rows & hover inline relation edit (ADR-0087)', () => {
  it('exposes the exact 13 parent/child relation options', () => {
    expect(PARENT_CHILD_RELATION_OPTIONS.map((o) => o.label)).toEqual([
      '生子',
      '出嗣',
      '承嗣',
      '出祧',
      '兼祧',
      '抚子',
      '养子',
      '继子',
      '赘子',
      '义子',
      '抱子',
      '奉祀',
      '无',
    ]);
  });

  it('renders single-line name+date rows, plain text relations without capsules, 2-char siblings & children ranks, marriage date on spouses, and hover edit buttons only on parents', () => {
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
    const exWife = makePerson({
      id: 'p-ex',
      surname: '李',
      displayName: '李氏',
      sex: 'female',
      birthYear: 1971,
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
      exWife,
      child,
    ];
    const events: IndexPersonEvent[] = [
      {
        id: 'ev-m1',
        personId: focus.id,
        relationId: 'r-sp',
        type: 'marriage',
        subType: null,
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 1995, month: 5, day: 20 },
        },
        structuredPlace: null,
        description: null,
        sortOrder: 0,
      },
      {
        id: 'ev-m2',
        personId: focus.id,
        relationId: 'r-ex',
        type: 'marriage',
        subType: null,
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1991 },
        },
        structuredPlace: null,
        description: null,
        sortOrder: 0,
      },
      {
        id: 'ev-d2',
        personId: focus.id,
        relationId: 'r-ex',
        type: 'divorce',
        subType: null,
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1993 },
        },
        structuredPlace: null,
        description: null,
        sortOrder: 1,
      },
    ];

    const graphIndex = buildIndex(
      all,
      [
        relation('r-f', father.id, focus.id, 'biological_parent', 0, null),
        relation('r-a', adoptiveFather.id, focus.id, 'ritual_heir', 1, '出嗣'),
        relation('r-bro', father.id, elderBrother.id, 'biological_parent', 0),
        relation('r-sis', father.id, youngerSister.id, 'biological_parent', 2),
        relation('r-sp', focus.id, wife.id, 'spouse', 0),
        relation('r-ex', focus.id, exWife.id, 'spouse', 1),
        relation('r-ch', focus.id, child.id, 'adoptive_parent', 0, '抱子'),
      ],
      events,
    );

    const model = derivePersonFamilyModel(
      focus,
      all,
      '陈',
      graphIndex,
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

    // 2. 3-column aligned grid layout (avatar+name | centered date | right-aligned relation) without table headers or capsules
    expect(html).not.toContain('<table');
    expect(html).not.toContain('rounded-full px-2.5');
    expect(html).toContain('grid-cols-[minmax(0,1fr)_132px_minmax(52px,auto)]');
    expect(html).toContain('data-testid="family-date-p-father"');
    expect(html).toContain('data-testid="family-date-p-wife"');
    expect(html).toContain('data-testid="family-date-p-ex"');

    // 3. Hover/focus edit button only on parents; siblings, spouses & children are readonly plain text
    expect(html).toContain('data-testid="family-relation-edit-p-father"');
    expect(html).toContain('data-testid="family-relation-edit-p-adopt"');
    expect(html).not.toContain('data-testid="family-relation-edit-p-child"');
    expect(html).toContain('data-testid="family-relation-readonly-p-child"');
    expect(html).toContain('data-testid="family-relation-readonly-p-bro"');
    expect(html).toContain('data-testid="family-relation-readonly-p-sis"');
    expect(html).toContain('data-testid="family-relation-readonly-p-wife"');
    expect(html).toContain('data-testid="family-relation-readonly-p-ex"');
    expect(html).not.toContain('data-testid="family-relation-edit-p-bro"');
    expect(html).not.toContain('data-testid="family-relation-edit-p-wife"');

    // 4. Relation labels: 13-option toRoleLabel (with 生子 default), sibling birth-order rank, spouse 结婚/离婚
    expect(html).toContain('>生子<');
    expect(html).toContain('>出嗣<');
    expect(html).toContain('>长子<');
    expect(html).toContain('>长女<');
    expect(html).toContain('>结婚<');
    expect(html).toContain('>离婚<');
    const spousesListHtml = html.slice(html.indexOf('<ul>', idxSpouses), idxChildren);
    expect(spousesListHtml).not.toContain('>配偶<');

    // 5. Spouse displays marriage/divorce year range instead of birth/death lifespan
    expect(html).toContain('1943 - 2015 | 73');
    expect(html).toContain('>1995<');
    expect(html).toContain('>1991 - 1993<');
    expect(html).not.toContain('1972–存');
    expect(html).not.toContain('1971–存');
  });

  it('hides empty groups automatically, renders 结婚 + year for remarried/partner spouses, and renders static text in readOnly mode', () => {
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
    const events: IndexPersonEvent[] = [
      {
        id: 'ev-1',
        personId: husband.id,
        relationId: 'r-s',
        type: 'divorce',
        subType: null,
        structuredDate: { schemaVersion: 1, kind: 'date', calendar: 'gregorian', qualifier: 'exact', precision: 'year', parts: { year: 2000 } },
        structuredPlace: null,
        description: null,
        sortOrder: 0,
      },
      {
        id: 'ev-2',
        personId: husband.id,
        relationId: 'r-s',
        type: 'marriage',
        subType: null,
        structuredDate: { schemaVersion: 1, kind: 'date', calendar: 'gregorian', qualifier: 'exact', precision: 'year', parts: { year: 2002 } },
        structuredPlace: null,
        description: null,
        sortOrder: 1,
      },
    ];
    const graphIndex = buildIndex(
      [husband, wife, child],
      [
        relation('r-s', husband.id, wife.id, 'partner'),
        relation('r-c', husband.id, child.id, 'biological_parent', 0, '无'),
      ],
      events,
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
    expect(html).not.toContain('>伴侣<');
    expect(html).not.toContain('>离婚<');
    expect(html).toContain('>结婚<');
    expect(html).toContain('>2002<');
    expect(html).toContain('>长子<');
    expect(html).not.toContain('family-relation-edit-');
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
    const src = readFileSync(
      resolve(import.meta.dirname, 'PersonFamilySection.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(
      /\b(?:bg|text|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+/,
    );
  });

  it('shows 调整排行 button in children header only in edit mode with >= 2 children and callback', () => {
    const parent = makePerson({ id: 'p-dad', surname: '陈', displayName: '陈父' });
    const c1 = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈甲' });
    const c2 = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈乙' });
    const graphIndex = buildIndex(
      [parent, c1, c2],
      [
        relation('r-1', parent.id, c1.id, 'biological_parent', 0),
        relation('r-2', parent.id, c2.id, 'biological_parent', 1),
      ],
    );
    const model = derivePersonFamilyModel(parent, [parent, c1, c2], '陈', graphIndex);

    const editableHtml = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        readOnly: false,
        onReorderChildren: () => {},
      }),
    );
    expect(editableHtml).toContain('data-testid="family-children-reorder-btn"');
    expect(editableHtml).toContain('调整排行');
    expect(editableHtml).toContain('>长子<');
    expect(editableHtml).toContain('>次子<');

    const readOnlyHtml = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model,
        readOnly: true,
        onReorderChildren: () => {},
      }),
    );
    expect(readOnlyHtml).not.toContain('data-testid="family-children-reorder-btn"');
  });

  it('hides 调整排行 button when all children have strictly distinct birthYears, and shows it for siblings (with self in siblingReorder) when birthYear is missing or tied', () => {
    const father = makePerson({ id: 'p-dad', surname: '陈', displayName: '陈父', birthYear: 1935 });
    const c1 = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈甲', birthYear: 1960 });
    const c2 = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈乙', birthYear: 1963 });
    const distinctIndex = buildIndex(
      [father, c1, c2],
      [
        relation('r-1', father.id, c1.id, 'biological_parent', 0),
        relation('r-2', father.id, c2.id, 'biological_parent', 1),
      ],
    );
    const distinctDadModel = derivePersonFamilyModel(father, [father, c1, c2], '陈', distinctIndex);
    const distinctDadHtml = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model: distinctDadModel,
        readOnly: false,
        onReorderChildren: () => {},
      }),
    );
    expect(distinctDadHtml).not.toContain('data-testid="family-children-reorder-btn"');

    const distinctChildModel = derivePersonFamilyModel(c1, [father, c1, c2], '陈', distinctIndex);
    expect(distinctChildModel.siblings.map((r) => r.personId)).toEqual(['p-c2']);
    expect(distinctChildModel.siblingReorder?.anchorParentId).toBe('p-dad');
    expect(distinctChildModel.siblingReorder?.rows.map((r) => r.personId)).toEqual(['p-c1', 'p-c2']);
    const distinctChildHtml = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model: distinctChildModel,
        readOnly: false,
        onReorderSiblings: () => {},
      }),
    );
    expect(distinctChildHtml).not.toContain('data-testid="family-siblings-reorder-btn"');

    // Missing birthYear on one sibling enables sibling reorder button
    const cNoBirth = makePerson({ id: 'p-c3', surname: '陈', displayName: '陈丙', birthYear: null });
    const mixedIndex = buildIndex(
      [father, c1, cNoBirth],
      [
        relation('r-1', father.id, c1.id, 'biological_parent', 0),
        relation('r-3', father.id, cNoBirth.id, 'biological_parent', 1),
      ],
    );
    const mixedChildModel = derivePersonFamilyModel(c1, [father, c1, cNoBirth], '陈', mixedIndex);
    const mixedChildHtml = renderToStaticMarkup(
      React.createElement(PersonFamilySection, {
        model: mixedChildModel,
        readOnly: false,
        onReorderSiblings: () => {},
      }),
    );
    expect(mixedChildHtml).toContain('data-testid="family-siblings-reorder-btn"');

    // Modal renders self badge and blocks reversed birthYear order with explanation
    const reversedRows = [
      { ...mixedChildModel.siblingReorder!.rows[0], personId: 'p-late', displayName: '陈晚', birthYear: 1968 },
      { ...mixedChildModel.siblingReorder!.rows[1], personId: 'p-early', displayName: '陈早', birthYear: 1960 },
    ];
    const modalHtml = renderToStaticMarkup(
      React.createElement(ChildrenRankForm, {
        childrenRows: reversedRows,
        currentPersonId: 'p-late',
        errorMessage: null,
        onClose: () => {},
        onSave: () => true,
      }),
    );
    expect(modalHtml).toContain('data-testid="children-rank-self-badge"');
    expect(modalHtml).toContain('本人');
    expect(modalHtml).toContain('data-testid="children-rank-birth-conflict"');
    expect(modalHtml).toContain('陈晚（1968年）出生晚于陈早（1960年）');
  });
});
