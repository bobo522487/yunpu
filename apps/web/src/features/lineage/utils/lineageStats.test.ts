import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexProjection,
  type IndexRelation,
} from '../domain/lineageGraphIndex';
import type { PersonDto } from '../api';
import { computeLineageStats } from './lineageStats';

function person(
  id: string,
  sex: PersonDto['sex'],
  isLiving = true,
): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'default',
    displayName: id,
    sex,
    surname: null,
    birthYear: null,
    deathYear: null,
    isLiving,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

function relation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: IndexRelation['kind'],
  overrides: Partial<IndexRelation> = {}
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: false,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: null,
    ...overrides,
  };
}

function projection(
  personId: string,
  primaryPath: string,
  generation: number
): IndexProjection {
  return { personId, primaryPath, generation };
}

test('counts attached spouses and lineage hasSpouse using graph edges only', () => {
  const persons = [
    person('p1', 'male'),
    person('p2', 'female'),
    person('p3', 'male'),
    person('p4', 'female'),
    person('p5', 'female', false),
    person('p6', 'male'),
    person('p7', 'male', false),
  ];

  // p1 and p4 have parent edges, so their spouses (p2/p5 and p3) are attached nodes.
  // p6 is a no-parent, no-spouse lineage member and must stay in the hasSpouse bucket.
  const graphIndex = buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations: [
      relation('parent-1', 'p7', 'p1', 'biological_parent', { isPrimary: true }),
      relation('parent-4', 'p7', 'p4', 'biological_parent', { isPrimary: true }),
      relation('spouse-1', 'p1', 'p2', 'spouse'),
      relation('spouse-2', 'p5', 'p1', 'spouse'),
      relation('spouse-3', 'p3', 'p4', 'spouse'),
    ],
  });

  const stats = computeLineageStats(persons, 1, graphIndex);

  // p2 and p5 attached to male p1 -> daughters-in-law; p3 attached to female p4 -> son-in-law.
  assert.equal(stats.daughterInLawCount, 2);
  assert.equal(stats.daughterInLawLiving, 1);
  assert.equal(stats.daughterInLawDeceased, 1);
  assert.equal(stats.sonInLawCount, 1);
  assert.equal(stats.sonInLawLiving, 1);
  assert.equal(stats.sonInLawDeceased, 0);

  // Only p1 (multi-spouse), p4 and childless/no-spouse p6 remain lineage members.
  assert.equal(stats.maleCount, 3);
  assert.equal(stats.maleLiving, 2);
  assert.equal(stats.maleDeceased, 1);
  assert.equal(stats.maleLivingMarried, 1);
  assert.equal(stats.maleLivingUnmarried, 1);
  assert.equal(stats.femaleCount, 1);
  assert.equal(stats.femaleLiving, 1);
  assert.equal(stats.femaleLivingMarried, 1);
  assert.equal(stats.femaleLivingUnmarried, 0);
  assert.equal(stats.totalPersons, 7);
});

test('multi-spouse root without parent edges counts married members from graph index', () => {
  const persons = [
    person('root', 'male'),
    person('wife-1', 'female'),
    person('wife-2', 'female', false),
  ];

  // All three nodes are parentless. The projection marks `root` as the lineage member;
  // both spouse nodes resolve to it via the graph resolver.
  const graphIndex = buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations: [
      relation('r-spouse-1', 'root', 'wife-1', 'spouse'),
      relation('r-spouse-2', 'root', 'wife-2', 'spouse'),
    ],
    projections: [projection('root', '1', 1)],
  });

  const stats = computeLineageStats(persons, 2, graphIndex);

  assert.equal(stats.chartCount, 2);
  assert.equal(stats.daughterInLawCount, 2);
  assert.equal(stats.daughterInLawLiving, 1);
  assert.equal(stats.daughterInLawDeceased, 1);
  assert.equal(stats.sonInLawCount, 0);
  assert.equal(stats.maleCount, 1);
  assert.equal(stats.maleLiving, 1);
  assert.equal(stats.maleLivingMarried, 1);
  assert.equal(stats.maleLivingUnmarried, 0);
  assert.equal(stats.femaleCount, 0);
});
