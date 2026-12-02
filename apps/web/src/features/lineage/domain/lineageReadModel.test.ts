import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { PersonRecord } from '../types.ts';
import { buildLineageGraphIndex } from './lineageGraphIndex.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createLineageReadModel } from './lineageReadModel.ts';

function makePerson(
  partial: Partial<PersonRecord> & Pick<PersonRecord, 'id' | 'name'>,
): PersonRecord {
  return {
    branchId: 'chart-1',
    gender: 'male',
    status: 'deceased',
    generation: 1,
    ...partial,
  };
}

function makeGregorianYear(year: number) {
  return {
    schemaVersion: 1 as const,
    kind: 'date' as const,
    calendar: 'gregorian' as const,
    qualifier: 'exact' as const,
    precision: 'year' as const,
    parts: { year },
  };
}

describe('LineageReadModel — unified read interface over Person & LineageGraphIndex', () => {
  test('derives display, chronological children, rank labels, spouse order, and descendant exclusion from one indexed model', () => {
    const father = makePerson({
      id: 'p-father',
      surname: '陈',
      name: '伯温',
      generation: 1,
      biography: '耕读传家',
      aliasItems: [{ id: 'a1', type: '字', name: '子明' }],
      events: [{ id: 'ev-1', type: 'career', description: '任县丞' }],
    });
    const spouse1 = makePerson({
      id: 'p-spouse-1',
      surname: '林',
      name: '淑贞',
      gender: 'female',
      generation: 1,
      siblingOrder: 1,
    });
    const spouse2 = makePerson({
      id: 'p-spouse-2',
      surname: '王',
      name: '氏',
      gender: 'female',
      generation: 1,
      siblingOrder: 2,
    });
    // Younger son has lower siblingOrder, older son has earlier birth year -> chronological sort puts older first
    const sonYounger = makePerson({
      id: 'p-son-2',
      surname: '陈',
      name: '仲礼',
      generation: 2,
      siblingOrder: 1,
      birth: { structuredDate: makeGregorianYear(1925) },
    });
    const sonOlder = makePerson({
      id: 'p-son-1',
      surname: '陈',
      name: '元亮',
      generation: 2,
      siblingOrder: 2,
      birth: { structuredDate: makeGregorianYear(1920) },
    });
    const grandson = makePerson({
      id: 'p-grandson',
      surname: '陈',
      name: '季常',
      generation: 3,
      siblingOrder: 1,
    });

    const persons = [father, spouse1, spouse2, sonYounger, sonOlder, grandson];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map((p) => ({ id: p.id })),
      relations: [
        {
          id: 'rel-sp-1',
          fromPersonId: father.id,
          toPersonId: spouse1.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻子',
          sortOrder: 0,
        },
        {
          id: 'rel-sp-2',
          fromPersonId: father.id,
          toPersonId: spouse2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻子',
          sortOrder: 1,
        },
        {
          id: 'rel-c-1',
          fromPersonId: father.id,
          toPersonId: sonOlder.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 1,
        },
        {
          id: 'rel-c-2',
          fromPersonId: father.id,
          toPersonId: sonYounger.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
        {
          id: 'rel-gc-1',
          fromPersonId: sonOlder.id,
          toPersonId: grandson.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
      ],
    });

    const model = createLineageReadModel(persons, graphIndex, '陈');

    // Chronological child ordering (1920 before 1925)
    assert.deepEqual(
      model.getChildren(father.id).map((c) => c.id),
      [sonOlder.id, sonYounger.id],
    );

    // Rank labels
    assert.equal(model.getRankLabel(father.id), '始祖');
    assert.equal(model.getRankLabel(sonOlder.id), '长子');
    assert.equal(model.getRankLabel(sonYounger.id), '次子');
    assert.equal(model.getRankLabel(grandson.id), '之男');
    assert.equal(model.getRankLabel(spouse1.id), '');

    // Spouse ordering & attached spouse detection
    assert.equal(model.isAttachedSpouse(spouse1.id), true);
    assert.equal(model.isAttachedSpouse(father.id), false);
    assert.equal(model.getSpouseAnchorId(spouse1.id), father.id);
    assert.deepEqual(
      model.getSpouses(father.id).map((s) => s.id),
      [spouse1.id, spouse2.id],
    );
    assert.equal(model.getSpouseOrderIndex(spouse1.id), 1);
    assert.equal(model.getSpouseOrderIndex(spouse2.id), 2);

    // Descendant exclusion BFS
    assert.deepEqual(
      Array.from(model.getDescendantExclusionSet(father.id)).sort(),
      [father.id, grandson.id, sonOlder.id, sonYounger.id].sort(),
    );

    // Display bundle
    const display = model.getDisplay(father.id);
    assert.equal(display.displayName, '陈伯温');
    assert.equal(display.aliasItems.length, 1);
    assert.match(display.aliasesText, /子明/);

    // Family units & timeline & biography
    const family = model.getFamilyUnits(father.id);
    assert.ok(family);
    assert.equal(model.getPersonalEvents(father.id).length, 1);
    assert.ok(model.getBiography(father.id));
  });

  test('getSummary stitches aliases, rank, spouses, biography, and children; falls back when empty', () => {
    const p1 = makePerson({
      id: 'p1',
      surname: '陈',
      name: '伯温',
      generation: 1,
      biography: '耕读传家',
    });
    const child = makePerson({
      id: 'p-child',
      surname: '陈',
      name: '元亮',
      generation: 2,
    });
    const p2 = makePerson({
      id: 'p2',
      name: '某',
      generation: 2,
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: child.id }, { id: p2.id }],
      relations: [
        {
          id: 'rel-1',
          fromPersonId: p1.id,
          toPersonId: child.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
      ],
    });
    const model = createLineageReadModel([p1, child, p2], graphIndex, '陈');

    const summary = model.getSummary(p1.id);
    assert.match(summary, /始祖/);
    assert.match(summary, /耕读传家/);
    assert.match(summary, /子：元亮/);

    // Detached person with no rank override and no facts
    const emptyModel = createLineageReadModel([p2], buildLineageGraphIndex({ persons: [], relations: [] }), '');
    assert.equal(
      emptyModel.getSummary(p2.id, { rankOverride: '' }),
      '谱系谱名录存录，待补行传。',
    );
  });

  test('enforces unidirectional seam with zero reverse imports from lineageReadModel', () => {
    const downstreamFiles = [
      resolve(__dirname, '../utils/personDisplay.ts'),
      resolve(__dirname, '../utils/personBiography.ts'),
      resolve(__dirname, './personFamilyModel.ts'),
      resolve(__dirname, './addRelativeForm.ts'),
      resolve(__dirname, './lineageTopology.ts'),
    ];
    for (const filePath of downstreamFiles) {
      const content = readFileSync(filePath, 'utf8');
      assert.equal(
        content.includes('lineageReadModel'),
        false,
        `${filePath} must not import lineageReadModel`,
      );
    }
  });
});
