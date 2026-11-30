import { describe, expect, it } from 'vitest'
import type { PersonEventDto } from '../api'
import type { PersonRecord } from '../types'
import { findCoupleLifecycleEvents } from '../utils/personMarriageEvents'
import { normalizeEventType } from '../utils/personNormalization'
import {
  buildPersonTimelineEvents,
  EVENT_TYPE_LABELS,
  EVENT_TYPE_OPTIONS,
} from '../utils/personTimeline'
import {
  buildDetailGraphIndex,
  type DetailGraphIndex,
} from './detailGraphIndex'
import type { IndexRelation } from './lineageGraphIndex'
import { derivePersonFamilyModel } from './personFamilyModel'

function makePerson(
  overrides: Partial<PersonRecord> & { id: string }
): PersonRecord {
  return {
    branchId: 'branch-1',
    name: '测试',
    gender: 'male',
    status: 'living',
    generation: 1,
    fatherId: null,
    ...overrides,
  }
}

function makeRelation(
  id: string,
  kind: IndexRelation['kind'],
  fromPersonId: string,
  toPersonId: string,
  overrides: Partial<IndexRelation> = {}
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: kind === 'biological_parent',
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: 1,
    ...overrides,
  }
}

/** Derive relation DTOs from the legacy PersonRecord sentinels for fixtures. */
function relationsFromPersons(
  persons: readonly PersonRecord[]
): IndexRelation[] {
  const relations: IndexRelation[] = []
  persons.forEach((p) => {
    if (p.fatherId) {
      relations.push(
        makeRelation(`r-f-${p.id}`, 'biological_parent', p.fatherId, p.id, {
          isPrimary: true,
        })
      )
    }
    if (p.motherId) {
      relations.push(
        makeRelation(`r-m-${p.id}`, 'biological_parent', p.motherId, p.id)
      )
    }
    if (p.spouseOfId) {
      relations.push(
        makeRelation(`r-s-${p.id}`, 'spouse', p.spouseOfId, p.id, {
          fromRoleLabel: '夫',
          toRoleLabel: '妻',
        })
      )
    }
  })
  return relations
}

function buildIndex(
  persons: PersonRecord[],
  relations: IndexRelation[] = relationsFromPersons(persons),
  events: PersonEventDto[] = []
): DetailGraphIndex {
  return buildDetailGraphIndex({ persons, relations, events })
}

function makeEvent(
  id: string,
  type: string,
  year: number,
  opts: {
    relationId?: string | null
    personId?: string | null
    place?: string
    description?: string
  } = {}
): PersonEventDto {
  return {
    id,
    projectId: 'project-1',
    personId: opts.personId ?? null,
    relationId: opts.relationId ?? null,
    type: type as PersonEventDto['type'],
    structuredDate: {
      schemaVersion: 1,
      kind: 'date',
      calendar: 'gregorian',
      qualifier: 'exact',
      precision: 'year',
      parts: { year },
    },
    structuredPlace: opts.place
      ? { schemaVersion: 1, kind: 'phrase', originalText: opts.place }
      : null,
    description: opts.description ?? null,
    metadata: null,
    sortOrder: 0,
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
  }
}

describe('divorce event type & timeline integration (T3)', () => {
  it('recognizes divorce as a first-class PersonEventType in normalization and timeline labels', () => {
    expect(normalizeEventType('divorce')).toBe('divorce')
    expect(EVENT_TYPE_LABELS.divorce).toBe('离婚')
    expect(EVENT_TYPE_OPTIONS.some((opt) => opt.value === 'divorce')).toBe(true)
  })

  it('includes divorce events in buildPersonTimelineEvents with 离婚 title', () => {
    const father = makePerson({
      id: 'p-1',
      surname: '陈',
      name: '兴恕',
      birth: {
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1943 },
        },
      },
    })
    const index = buildIndex(
      [father],
      [],
      [
        makeEvent('ev-div-1', 'divorce', 1985, {
          personId: 'p-1',
          description: '与张宗仙离异',
        }),
      ]
    )

    const timeline = buildPersonTimelineEvents(father, index, '陈')
    const divorceEntry = timeline.find((ev) => ev.eventType === 'divorce')
    expect(divorceEntry).toBeDefined()
    expect(divorceEntry?.title).toBe('离婚')
    expect(divorceEntry?.yearLabel).toBe('1985')
  })
})

describe('findCoupleLifecycleEvents (T3)', () => {
  it('resolves events strictly by relationId without cross-spouse leakage', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕' })
    const wife1 = makePerson({
      id: 'p-w1',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-h',
      siblingOrder: 1,
    })
    const wife2 = makePerson({
      id: 'p-w2',
      surname: '李',
      name: '梅',
      gender: 'female',
      spouseOfId: 'p-h',
      siblingOrder: 2,
    })
    const relation1 = makeRelation('rel-1', 'spouse', 'p-h', 'p-w1', {
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
    })
    const relation2 = makeRelation('rel-2', 'spouse', 'p-h', 'p-w2', {
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
    })
    const index = buildIndex(
      [husband, wife1, wife2],
      [relation1, relation2],
      [
        makeEvent('ev-m1', 'marriage', 1970, {
          relationId: 'rel-1',
          place: '贵州贵阳',
        }),
        makeEvent('ev-d1', 'divorce', 1985, { relationId: 'rel-1' }),
        makeEvent('ev-m2', 'marriage', 1988, { relationId: 'rel-2' }),
      ]
    )

    const couple1 = findCoupleLifecycleEvents(index, 'rel-1')
    expect(couple1.marriage?.label).toBe('结婚')
    expect(couple1.marriage?.summaryText).toBe('1970年 · 贵州贵阳')
    expect(couple1.divorce?.label).toBe('离婚')
    expect(couple1.divorce?.summaryText).toBe('1985年')

    const couple2 = findCoupleLifecycleEvents(index, 'rel-2')
    expect(couple2.marriage?.summaryText).toBe('1988年')
    expect(couple2.divorce).toBeUndefined()
  })

  it('omits both marriage and divorce when no relation event exists', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕' })
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-h',
    })
    const relation = makeRelation('rel-1', 'spouse', 'p-h', 'p-w', {
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
    })
    const index = buildIndex([husband, wife], [relation])

    const events = findCoupleLifecycleEvents(index, 'rel-1')
    expect(events.marriage).toBeUndefined()
    expect(events.divorce).toBeUndefined()
  })

  it('renders one relation event once even when both endpoints carry the event id', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕' })
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-h',
    })
    const relation = makeRelation('rel-1', 'spouse', 'p-h', 'p-w', {
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
    })
    const event = makeEvent('ev-shared', 'marriage', 1970, {
      relationId: 'rel-1',
      personId: 'p-h',
    })
    const index = buildIndex(
      [husband, wife],
      [relation],
      [event, { ...event, personId: 'p-w' }]
    )

    expect(index.eventsByRelation.get('rel-1')).toHaveLength(1)
    const couple = findCoupleLifecycleEvents(index, 'rel-1')
    expect(couple.marriage?.summaryText).toBe('1970年')

    const timeline = buildPersonTimelineEvents(husband, index, '陈')
    const marriages = timeline.filter((ev) => ev.eventType === 'marriage')
    expect(marriages).toHaveLength(1)
    expect(marriages[0].sourceId).toBe('ev-shared')
  })
})

describe('derivePersonFamilyModel (T3)', () => {
  it('returns hasAnyFamily = false for an isolated person with no spouse, children, parents, or siblings', () => {
    const solo = makePerson({ id: 'p-solo', surname: '陈', name: '始祖' })
    const index = buildIndex([solo])
    const model = derivePersonFamilyModel(solo, index, '陈')
    expect(model.hasSpouseOrChildren).toBe(false)
    expect(model.hasParentsOrSiblings).toBe(false)
    expect(model.hasAnyFamily).toBe(false)
    expect(model.coupleUnits).toHaveLength(0)
    expect(model.parentUnit).toBeNull()
  })

  it('hides parents group when only spouse/children exist and buckets children per spouse', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕' })
    const wife1 = makePerson({
      id: 'p-w1',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
      siblingOrder: 1,
    })
    const wife2 = makePerson({
      id: 'p-w2',
      surname: '李',
      name: '梅',
      gender: 'female',
      spouseOfId: 'p-f',
      siblingOrder: 2,
    })
    const child1 = makePerson({
      id: 'p-c1',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-w1',
      siblingOrder: 1,
    })
    const child2 = makePerson({
      id: 'p-c2',
      surname: '陈',
      name: '波',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-w2',
      siblingOrder: 2,
    })
    const all = [father, wife1, wife2, child1, child2]

    const model = derivePersonFamilyModel(father, buildIndex(all), '陈')
    expect(model.hasSpouseOrChildren).toBe(true)
    expect(model.hasParentsOrSiblings).toBe(false)
    expect(model.hasAnyFamily).toBe(true)
    expect(model.coupleUnits).toHaveLength(2)
    expect(model.coupleUnits[0].bottomItem?.personId).toBe('p-w1')
    expect(model.coupleUnits[0].children.map((c) => c.personId)).toEqual([
      'p-c1',
    ])
    expect(model.coupleUnits[1].bottomItem?.personId).toBe('p-w2')
    expect(model.coupleUnits[1].children.map((c) => c.personId)).toEqual([
      'p-c2',
    ])
  })

  it('shows only parents/siblings group when a child has no spouse or children', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕' })
    const mother = makePerson({
      id: 'p-m',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
    })
    const child1 = makePerson({
      id: 'p-c1',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-m',
      siblingOrder: 1,
    })
    const child2 = makePerson({
      id: 'p-c2',
      surname: '陈',
      name: '波',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-m',
      siblingOrder: 2,
    })
    const all = [father, mother, child1, child2]

    const model = derivePersonFamilyModel(child2, buildIndex(all), '陈')
    expect(model.hasSpouseOrChildren).toBe(false)
    expect(model.hasParentsOrSiblings).toBe(true)
    expect(model.hasAnyFamily).toBe(true)
    expect(model.parentUnit?.topItem.personId).toBe('p-f')
    expect(model.parentUnit?.bottomItem?.personId).toBe('p-m')
    expect(model.parentUnit?.children.map((c) => c.personId)).toEqual([
      'p-c1',
      'p-c2',
    ])
    expect(model.parentUnit?.children[1].isFocus).toBe(true)
    expect(model.parentUnit?.children[1].genderLabel).toBe('男')
  })

  it('supports single parent without spouse and omits empty children list cleanly', () => {
    const mother = makePerson({
      id: 'p-m',
      surname: '林',
      name: '婉',
      gender: 'female',
    })
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      name: '明',
      generation: 2,
      fatherId: null,
      motherId: 'p-m',
    })
    const model = derivePersonFamilyModel(
      child,
      buildIndex([mother, child]),
      '陈'
    )
    expect(model.hasParentsOrSiblings).toBe(true)
    expect(model.parentUnit?.topItem.personId).toBe('p-m')
    expect(model.parentUnit?.bottomItem).toBeUndefined()
  })
})

describe('FR-006 index-driven family semantics', () => {
  it('places a child without a mother edge in a 母氏不详/单亲 unit, not a spouse unit', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕' })
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
    })
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
    })
    const all = [father, wife, child]
    const model = derivePersonFamilyModel(father, buildIndex(all), '陈')

    const spouseUnit = model.coupleUnits.find(
      (u) => u.bottomItem?.personId === 'p-w'
    )
    expect(spouseUnit?.children).toEqual([])
    const singleUnit = model.coupleUnits.find(
      (u) => u.label === '母氏不详 / 单亲'
    )
    expect(singleUnit).toBeDefined()
    expect(singleUnit?.children.map((c) => c.personId)).toEqual(['p-c'])
  })

  it('shows a dual-father child in both family units with role badges', () => {
    const fatherA = makePerson({ id: 'p-fa', surname: '陈', name: '兴恕' })
    const motherA = makePerson({
      id: 'p-ma',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-fa',
    })
    const fatherB = makePerson({ id: 'p-fb', surname: '陈', name: '兴义' })
    const motherB = makePerson({
      id: 'p-mb',
      surname: '李',
      name: '梅',
      gender: 'female',
      spouseOfId: 'p-fb',
    })
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-fa',
      motherId: 'p-ma',
    })
    const relations = [
      makeRelation('r-a', 'spouse', 'p-fa', 'p-ma', {
        fromRoleLabel: '夫',
        toRoleLabel: '妻',
      }),
      makeRelation('r-b', 'spouse', 'p-fb', 'p-mb', {
        fromRoleLabel: '夫',
        toRoleLabel: '妻',
      }),
      makeRelation('r-c-fa', 'biological_parent', 'p-fa', 'p-c', {
        isPrimary: true,
      }),
      makeRelation('r-c-ma', 'biological_parent', 'p-ma', 'p-c'),
      makeRelation('r-c-fb', 'adoptive_parent', 'p-fb', 'p-c'),
    ]
    const all = [fatherA, motherA, fatherB, motherB, child]
    const index = buildIndex(all, relations)

    expect(index.primaryParentByChild.get('p-c')?.parentId).toBe('p-fa')

    const modelA = derivePersonFamilyModel(fatherA, index, '陈')
    const childA = modelA.coupleUnits
      .flatMap((u) => u.children)
      .find((c) => c.personId === 'p-c')
    expect(childA?.badges).toContain('生父')

    const modelB = derivePersonFamilyModel(fatherB, index, '陈')
    const childB = modelB.coupleUnits
      .flatMap((u) => u.children)
      .find((c) => c.personId === 'p-c')
    expect(childB?.badges).toContain('养父')
  })

  it('resolves a spouse natal parents group via getParents(index, spouse.id)', () => {
    const wife = makePerson({
      id: 'p-w',
      surname: '林',
      name: '婉',
      gender: 'female',
    })
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕' })
    const wifeFather = makePerson({ id: 'p-wf', surname: '林', name: '父' })
    const wifeMother = makePerson({
      id: 'p-wm',
      surname: '王',
      name: '母',
      gender: 'female',
      spouseOfId: 'p-wf',
    })
    const relations = [
      makeRelation('r-s', 'spouse', 'p-h', 'p-w', {
        fromRoleLabel: '夫',
        toRoleLabel: '妻',
      }),
      makeRelation('r-wf', 'biological_parent', 'p-wf', 'p-w', {
        isPrimary: true,
      }),
      makeRelation('r-wm', 'biological_parent', 'p-wm', 'p-w'),
    ]
    const all = [wife, husband, wifeFather, wifeMother]
    const model = derivePersonFamilyModel(
      wife,
      buildIndex(all, relations),
      '陈'
    )

    expect(model.parentUnit?.topItem.personId).toBe('p-wf')
    expect(model.parentUnit?.bottomItem?.personId).toBe('p-wm')
  })
})
