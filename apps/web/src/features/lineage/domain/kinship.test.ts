import { describe, expect, it } from 'vitest'
import { computeKinshipTitle, type KinshipPersonInfo } from './kinship'
import { buildLineageGraphIndex, type IndexRelation } from './lineageGraphIndex'

function rel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: IndexRelation['kind'] = 'biological_parent',
  isPrimary = true
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: null,
  }
}

describe('ADR-0077: computeKinshipTitle 中文亲属称谓计算器', () => {
  const persons: KinshipPersonInfo[] = [
    { id: 'ggf', sex: 'male', birthYear: 1910 },
    { id: 'gf', sex: 'male', birthYear: 1935 },
    { id: 'gm', sex: 'female', birthYear: 1937 },
    { id: 'father', sex: 'male', birthYear: 1962, siblingOrder: 2 },
    { id: 'mother', sex: 'female', birthYear: 1964 },
    { id: 'uncleElder', sex: 'male', birthYear: 1959, siblingOrder: 1 },
    { id: 'uncleYounger', sex: 'male', birthYear: 1966, siblingOrder: 3 },
    { id: 'aunt', sex: 'female', birthYear: 1968, siblingOrder: 4 },
    { id: 'me', sex: 'male', birthYear: 1990, siblingOrder: 2 },
    { id: 'wife', sex: 'female', birthYear: 1991 },
    { id: 'fatherInLaw', sex: 'male', birthYear: 1963 },
    { id: 'elderBro', sex: 'male', birthYear: 1987, siblingOrder: 1 },
    { id: 'youngerSis', sex: 'female', birthYear: 1994, siblingOrder: 3 },
    { id: 'cousinElder', sex: 'male', birthYear: 1988 },
    { id: 'cousinYounger', sex: 'female', birthYear: 1993 },
    { id: 'son', sex: 'male', birthYear: 2018 },
    { id: 'grandson', sex: 'male', birthYear: 2045 },
    { id: 'isolated', sex: 'male', birthYear: 1990 },
  ]

  const relations: IndexRelation[] = [
    rel('r1', 'ggf', 'gf'),
    rel('r2', 'gf', 'gm', 'spouse', false),
    rel('r3', 'gf', 'father'),
    rel('r4', 'gf', 'uncleElder'),
    rel('r5', 'gf', 'uncleYounger'),
    rel('r6', 'gf', 'aunt'),
    rel('r7', 'father', 'mother', 'spouse', false),
    rel('r8', 'father', 'me'),
    rel('r9', 'mother', 'me', 'biological_parent', false),
    rel('r10', 'father', 'elderBro'),
    rel('r11', 'father', 'youngerSis'),
    rel('r12', 'uncleElder', 'cousinElder'),
    rel('r13', 'uncleYounger', 'cousinYounger'),
    rel('r14', 'me', 'wife', 'spouse', false),
    rel('r15', 'fatherInLaw', 'wife'),
    rel('r16', 'me', 'son'),
    rel('r17', 'son', 'grandson'),
  ]

  const graphIndex = buildLineageGraphIndex({
    persons: persons.map((p) => ({ id: p.id })),
    relations,
  })
  const personsById = new Map(persons.map((p) => [p.id, p]))

  const titleOf = (targetPersonId: string) =>
    computeKinshipTitle({
      graphIndex,
      personsById,
      selfPersonId: 'me',
      targetPersonId,
    })

  it('准确识别本人、直系长辈与直系晚辈', () => {
    expect(titleOf('me')?.title).toBe('本人')
    expect(titleOf('father')?.title).toBe('父亲')
    expect(titleOf('mother')?.title).toBe('母亲')
    expect(titleOf('gf')?.title).toBe('祖父')
    expect(titleOf('gm')?.title).toBe('祖母')
    expect(titleOf('ggf')?.title).toBe('曾祖父')
    expect(titleOf('son')?.title).toBe('儿子')
    expect(titleOf('grandson')?.title).toBe('孙子')
  })

  it('按出生年份/排行区分兄妹、伯叔姑与堂亲', () => {
    expect(titleOf('elderBro')?.title).toBe('兄长')
    expect(titleOf('youngerSis')?.title).toBe('妹妹')
    expect(titleOf('uncleElder')?.title).toBe('伯父')
    expect(titleOf('uncleYounger')?.title).toBe('叔父')
    expect(titleOf('aunt')?.title).toBe('姑母')
    expect(titleOf('cousinElder')?.title).toBe('堂兄')
    expect(titleOf('cousinYounger')?.title).toBe('堂妹')
  })

  it('识别配偶与岳父等姻亲，孤立节点返回 null', () => {
    expect(titleOf('wife')?.title).toBe('妻子')
    expect(titleOf('fatherInLaw')?.title).toBe('岳父')
    expect(titleOf('isolated')).toBeNull()
  })

  it('超出精确映射范围时优雅回退为结构化辈分描述', () => {
    const res = computeKinshipTitle({
      graphIndex,
      personsById,
      selfPersonId: 'grandson',
      targetPersonId: 'cousinElder',
    })
    expect(res).not.toBeNull()
    expect(res?.isExact).toBe(false)
    expect(res?.title).toBe('长两辈 · 宗亲')
  })
})
