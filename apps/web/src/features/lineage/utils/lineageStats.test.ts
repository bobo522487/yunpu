import type { ProjectionDto, RelationDto } from '@yunpu/shared'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  buildLineageGraphIndex,
  type IndexPerson,
} from '../domain/lineageGraphIndex'
import type { PersonRecord } from '../types'
import { computeLineageStats } from './lineageStats'

function person(
  id: string,
  generation: number,
  gender: 'male' | 'female',
  status: 'living' | 'deceased'
): PersonRecord {
  return {
    id,
    branchId: 'chart-1',
    name: id,
    surname: '陈',
    gender,
    generation: generation + 1,
    status,
    fatherId: null,
  }
}

function relation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: RelationDto['kind'],
  overrides: Partial<RelationDto> = {}
): RelationDto {
  return {
    id,
    projectId: 'project-1',
    fromPersonId,
    toPersonId,
    kind,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: null,
    isPrimary: true,
    note: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function projection(personId: string, generation: number): ProjectionDto {
  return { personId, primaryPath: `p:${personId}`, generation }
}

test('computeLineageStats derives in-law counts from marriage and parent edges', () => {
  const persons = [
    person('ancestor', 0, 'male', 'deceased'),
    person('daughter', 0, 'female', 'living'),
    person('son-in-law', 0, 'male', 'living'),
    person('granddaughter', 1, 'female', 'deceased'),
    person('granddaughter-husband', 1, 'male', 'deceased'),
    person('grandson', 1, 'male', 'living'),
    person('daughter-in-law', 1, 'female', 'living'),
  ]
  const relations: RelationDto[] = [
    relation('r-parent-daughter', 'ancestor', 'daughter', 'biological_parent'),
    relation(
      'r-parent-granddaughter',
      'daughter',
      'granddaughter',
      'biological_parent'
    ),
    relation('r-parent-grandson', 'daughter', 'grandson', 'biological_parent'),
    relation('r-marriage-1', 'daughter', 'son-in-law', 'spouse', {
      fromRoleLabel: '妻',
      toRoleLabel: '夫',
    }),
    relation(
      'r-marriage-2',
      'granddaughter',
      'granddaughter-husband',
      'spouse',
      {
        fromRoleLabel: '妻',
        toRoleLabel: '夫',
      }
    ),
    relation('r-marriage-3', 'grandson', 'daughter-in-law', 'spouse', {
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
    }),
  ]
  const projections = persons.map(({ id }) => {
    const generation =
      persons.findIndex((candidate) => candidate.id === id) < 3 ? 0 : 1
    return projection(id, generation)
  })
  const index = buildLineageGraphIndex({
    persons: persons as unknown as IndexPerson[],
    relations,
    projections,
  })

  const stats = computeLineageStats(index, 3)

  assert.equal(stats.chartCount, 3)
  assert.equal(stats.totalPersons, 7)
  assert.equal(stats.allMaleCount, 4)
  assert.equal(stats.allFemaleCount, 3)
  assert.equal(stats.livingCount, 4)
  assert.equal(stats.deceasedCount, 3)

  assert.equal(stats.daughterInLawCount, 1)
  assert.equal(stats.daughterInLawLiving, 1)
  assert.equal(stats.daughterInLawDeceased, 0)
  assert.equal(stats.sonInLawCount, 2)
  assert.equal(stats.sonInLawLiving, 1)
  assert.equal(stats.sonInLawDeceased, 1)

  assert.equal(stats.maleCount, 2)
  assert.equal(stats.maleLivingMarried, 1)
  assert.equal(stats.femaleCount, 2)
  assert.equal(stats.femaleLivingMarried, 1)
})
