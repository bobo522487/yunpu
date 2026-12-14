import type {
  PersonEventDto,
  PersonDto,
  ProjectionDto,
  RelationDto,
} from '@yunpu/shared'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  buildLineageGraphIndex,
  collectAncestorIds,
  getChildren,
  getParents,
  getPrimaryParent,
  getPrimaryParentId,
  getSpouses,
  resolveAttachedSpouseAnchorId,
} from './lineageGraphIndex.ts'

const TS = '2026-01-01T00:00:00.000Z'

function person(id: string, overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id,
    projectId: 'project-1',
    lineageId: 'lineage-1',
    displayName: id,
    sex: 'unknown',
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
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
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
    isPrimary: false,
    note: null,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  }
}

function event(
  id: string,
  overrides: Partial<PersonEventDto> = {}
): PersonEventDto {
  return {
    id,
    projectId: 'project-1',
    personId: null,
    relationId: null,
    type: 'other',
    structuredDate: null,
    structuredPlace: null,
    description: null,
    metadata: null,
    sortOrder: 0,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  }
}

function projection(
  personId: string,
  primaryPath: string,
  generation: number
): ProjectionDto {
  return { personId, primaryPath, generation }
}

test('multiple spouses are all visible with perspective-aware role labels', () => {
  const index = buildLineageGraphIndex({
    persons: [person('p1'), person('p2'), person('p3')],
    relations: [
      relation('r1', 'p1', 'p2', 'spouse', {
        fromRoleLabel: '夫',
        toRoleLabel: '妻',
      }),
      relation('r2', 'p3', 'p1', 'partner', {
        fromRoleLabel: '伴侣',
        toRoleLabel: '正室',
      }),
    ],
  })

  assert.deepEqual(
    getSpouses(index, 'p1').map((edge) => ({
      spouseId: edge.spouseId,
      kind: edge.kind,
      roleLabel: edge.roleLabel,
    })),
    [
      { spouseId: 'p2', kind: 'spouse', roleLabel: '妻' },
      { spouseId: 'p3', kind: 'partner', roleLabel: '伴侣' },
    ]
  )
  assert.deepEqual(
    getSpouses(index, 'p2').map((edge) => edge.spouseId),
    ['p1']
  )
  assert.equal(getSpouses(index, 'p2')[0]?.roleLabel, '夫')
})

test('a child without a mother edge stays with the father, not the first spouse', () => {
  const index = buildLineageGraphIndex({
    persons: [
      person('father'),
      person('mother1'),
      person('mother2'),
      person('child'),
    ],
    relations: [
      relation('r-father', 'father', 'child', 'biological_parent', {
        isPrimary: true,
        fromRoleLabel: '父',
        toRoleLabel: '子',
      }),
      relation('r-wife1', 'father', 'mother1', 'spouse'),
      relation('r-wife2', 'father', 'mother2', 'spouse'),
    ],
  })

  assert.deepEqual(
    getParents(index, 'child').map((edge) => edge.parentId),
    ['father']
  )
  assert.deepEqual(
    getChildren(index, 'father').map((edge) => edge.childId),
    ['child']
  )
  assert.equal(getPrimaryParent(index, 'child')?.parentId, 'father')
  assert.deepEqual(getChildren(index, 'mother1'), [])
  assert.deepEqual(getChildren(index, 'mother2'), [])
})

test('dual father edges stay visible while isPrimary only chooses the main line', () => {
  const bio = relation('r-bio', 'bio-father', 'child', 'biological_parent', {
    isPrimary: false,
    fromRoleLabel: '生父',
  })
  const ritual = relation('r-ritual', 'ritual-father', 'child', 'ritual_heir', {
    isPrimary: true,
    fromRoleLabel: '嗣父',
  })
  const persons = [
    person('bio-father'),
    person('ritual-father'),
    person('child'),
  ]

  const ritualMain = buildLineageGraphIndex({
    persons,
    relations: [bio, ritual],
  })
  assert.deepEqual(
    getParents(ritualMain, 'child').map((edge) => edge.parentId),
    ['bio-father', 'ritual-father']
  )
  assert.equal(getPrimaryParent(ritualMain, 'child')?.parentId, 'ritual-father')

  const biologicalMain = buildLineageGraphIndex({
    persons,
    relations: [
      { ...bio, isPrimary: true },
      { ...ritual, isPrimary: false },
    ],
  })
  assert.deepEqual(
    getParents(biologicalMain, 'child').map((edge) => edge.parentId),
    ['bio-father', 'ritual-father']
  )
  assert.equal(
    getPrimaryParent(biologicalMain, 'child')?.parentId,
    'bio-father'
  )
})

test('a spouse natal family resolves independently', () => {
  const index = buildLineageGraphIndex({
    persons: [
      person('p1'),
      person('p2'),
      person('p2-father'),
      person('p2-mother'),
    ],
    relations: [
      relation('r-spouse', 'p1', 'p2', 'spouse'),
      relation('r-p2-father', 'p2-father', 'p2', 'biological_parent', {
        isPrimary: true,
      }),
      relation('r-p2-mother', 'p2-mother', 'p2', 'biological_parent'),
    ],
  })

  assert.deepEqual(
    getSpouses(index, 'p1').map((edge) => edge.spouseId),
    ['p2']
  )
  assert.deepEqual(
    getParents(index, 'p2').map((edge) => edge.parentId),
    ['p2-father', 'p2-mother']
  )
  assert.deepEqual(getParents(index, 'p1'), [])
})

test('isolated persons are indexed with empty adjacency', () => {
  const index = buildLineageGraphIndex({
    persons: [person('solo')],
    relations: [],
  })

  assert.equal(index.personById.get('solo')?.id, 'solo')
  assert.deepEqual(getParents(index, 'solo'), [])
  assert.deepEqual(getChildren(index, 'solo'), [])
  assert.deepEqual(getSpouses(index, 'solo'), [])
  assert.deepEqual(getPrimaryParent(index, 'solo'), undefined)
})

test('windowed subgraphs ignore relations with missing endpoints', () => {
  const index = buildLineageGraphIndex({
    persons: [person('child')],
    relations: [
      relation(
        'r-missing-parent',
        'missing-parent',
        'child',
        'biological_parent',
        {
          isPrimary: true,
        }
      ),
      relation('r-missing-spouse', 'child', 'missing-spouse', 'spouse'),
    ],
  })

  assert.deepEqual(getParents(index, 'child'), [])
  assert.deepEqual(getSpouses(index, 'child'), [])
})

test('ancestor collection terminates on a cycle', () => {
  const index = buildLineageGraphIndex({
    persons: [person('a'), person('b')],
    relations: [
      relation('r1', 'a', 'b', 'biological_parent'),
      relation('r2', 'b', 'a', 'biological_parent'),
    ],
  })

  assert.deepEqual([...collectAncestorIds(index, 'a')].sort(), ['a', 'b'])
})

test('relation events copied to both endpoints are de-duplicated by event id', () => {
  const marriageForP1 = event('e-marriage', {
    type: 'marriage',
    personId: 'p1',
    relationId: 'r-spouse',
  })
  const marriageForP2 = event('e-marriage', {
    type: 'marriage',
    personId: 'p2',
    relationId: 'r-spouse',
  })
  const birth = event('e-birth', { type: 'birth', personId: 'p2' })
  const index = buildLineageGraphIndex({
    persons: [
      person('p1', { events: [marriageForP1] }),
      person('p2', { events: [marriageForP2, birth] }),
    ],
    relations: [relation('r-spouse', 'p1', 'p2', 'spouse')],
    projections: [projection('p2', '1.2', 2)],
  })

  assert.equal(index.eventsByRelation.get('r-spouse')?.length, 1)
  assert.equal(index.eventsByPerson.get('p1')?.length, 1)
  assert.equal(index.eventsByPerson.get('p2')?.length, 2)
  assert.equal(index.projectionByPerson.get('p2')?.generation, 2)
})

test('getPrimaryParentId prefers non-attached-spouse parent when isPrimary is omitted', () => {
  const index = buildLineageGraphIndex({
    persons: [
      person('grandpa'),
      person('father'),
      person('mother'),
      person('child'),
    ],
    relations: [
      relation('r-gp', 'grandpa', 'father', 'biological_parent'),
      relation('r-sp', 'father', 'mother', 'spouse'),
      // 模拟 SQL 按 id 排序时母亲边先于父亲边返回且未标记 isPrimary
      relation('r-mom', 'mother', 'child', 'biological_parent', { isPrimary: false }),
      relation('r-dad', 'father', 'child', 'biological_parent', { isPrimary: false }),
    ],
  })

  assert.equal(getPrimaryParentId(index, 'child'), 'father')
})

test("wufu top couple with wife UUID < husband UUID keeps husband as root (isPrimary=false and isPrimary=true)", () => {
  for (const isPrimary of [false, true]) {
    const index = buildLineageGraphIndex({
      persons: [
        person("0000-wife", { sex: "female" }),
        person("0001-husband", { sex: "male" }),
        person("0002-child", { sex: "male" }),
      ],
      relations: [
        // ck_person_relation_symmetric_order forces fromPersonId < toPersonId
        relation("r-sp", "0000-wife", "0001-husband", "spouse"),
        relation("r-dad", "0001-husband", "0002-child", "biological_parent", { isPrimary }),
        relation("r-mom", "0000-wife", "0002-child", "biological_parent", { isPrimary: false }),
      ],
      projections: [
        projection("0000-wife", "0000-wife", 11),
        projection("0001-husband", "0001-husband", 11),
        projection("0002-child", "0002-child", 12),
      ],
      parentCounts: { "0001-husband": 2, "0002-child": 2 },
    })

    assert.equal(resolveAttachedSpouseAnchorId(index, "0001-husband"), null)
    assert.equal(resolveAttachedSpouseAnchorId(index, "0000-wife"), "0001-husband")
    assert.equal(getPrimaryParentId(index, "0002-child"), "0001-husband")
  }
})

test("root couple without parentCounts uses patrilineal male default over spouse UUID order", () => {
  const index = buildLineageGraphIndex({
    persons: [
      person("0000-wife", { sex: "female" }),
      person("0001-husband", { sex: "male" }),
    ],
    relations: [relation("r-sp", "0000-wife", "0001-husband", "spouse")],
  })

  assert.equal(resolveAttachedSpouseAnchorId(index, "0001-husband"), null)
  assert.equal(resolveAttachedSpouseAnchorId(index, "0000-wife"), "0001-husband")
})

test("female trunk wufu_anchor with external parentCounts stays root over married-in male spouse", () => {
  const index = buildLineageGraphIndex({
    persons: [
      person("0000-husband", { sex: "male" }),
      person("0001-daughter-trunk", { sex: "female" }),
    ],
    relations: [relation("r-sp", "0000-husband", "0001-daughter-trunk", "spouse")],
    parentCounts: { "0001-daughter-trunk": 2 },
  })

  assert.equal(resolveAttachedSpouseAnchorId(index, "0001-daughter-trunk"), null)
  assert.equal(resolveAttachedSpouseAnchorId(index, "0000-husband"), "0001-daughter-trunk")
})
