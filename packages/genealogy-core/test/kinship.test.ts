import { describe, expect, it } from 'vitest'
import { buildTopology, computeKinshipTitle, type KinshipPersonInfo } from '../src'
import { marriedInFixture, multiSpouseFixture } from './fixtures'

function buildContext(persons: typeof marriedInFixture.persons) {
  const topology = buildTopology({
    persons,
    relations: marriedInFixture.relations,
    projections: marriedInFixture.projections,
  })
  const personsById = new Map<string, KinshipPersonInfo>(
    persons.map((person) => [
      person.id,
      {
        id: person.id,
        sex: person.sex ?? undefined,
        birthYear: person.birthYear ?? null,
        siblingOrder: person.siblingOrder ?? null,
      },
    ]),
  )
  return { topology, personsById }
}

describe('亲属称谓（ADR-0077 双端共用）', () => {
  const { topology, personsById } = buildContext(marriedInFixture.persons)

  it('本人返回「本人」', () => {
    expect(
      computeKinshipTitle({
        graphIndex: topology,
        personsById,
        selfPersonId: 'c-child',
        targetPersonId: 'c-child',
      })?.title,
    ).toBe('本人')
  })

  it('父母称谓按性别区分', () => {
    const mother = computeKinshipTitle({
      graphIndex: topology,
      personsById,
      selfPersonId: 'c-child',
      targetPersonId: 'c-dau',
    })
    const father = computeKinshipTitle({
      graphIndex: topology,
      personsById,
      selfPersonId: 'c-child',
      targetPersonId: 'c-hus',
    })
    expect(mother?.title).toBe('母亲')
    expect(father?.title).toBe('父亲')
    expect(mother?.generationDelta).toBe(1)
    expect(mother?.isExact).toBe(true)
  })

  it('配偶称谓按性别区分', () => {
    expect(
      computeKinshipTitle({
        graphIndex: topology,
        personsById,
        selfPersonId: 'c-dau',
        targetPersonId: 'c-hus',
      })?.title,
    ).toBe('丈夫')
  })

  it('不可达人物返回 null', () => {
    expect(
      computeKinshipTitle({
        graphIndex: topology,
        personsById,
        selfPersonId: 'c-child',
        targetPersonId: 'not-in-graph',
      }),
    ).toBeNull()
  })
})

describe('同辈兄弟称谓回退', () => {
  const topology = buildTopology({
    persons: multiSpouseFixture.persons,
    relations: multiSpouseFixture.relations,
    projections: multiSpouseFixture.projections,
  })
  const personsById = new Map<string, KinshipPersonInfo>(
    multiSpouseFixture.persons.map((person) => [
      person.id,
      { id: person.id, sex: person.sex ?? undefined, birthYear: null, siblingOrder: null },
    ]),
  )

  it('同父兄弟在无法比较长幼时回退为「兄弟」', () => {
    const result = computeKinshipTitle({
      graphIndex: topology,
      personsById,
      selfPersonId: 'p-ka',
      targetPersonId: 'p-kb',
    })
    expect(result?.title).toBe('兄弟')
    expect(result?.isExact).toBe(true)
  })
})