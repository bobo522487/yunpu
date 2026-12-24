import { describe, expect, it } from 'vitest'
import {
  buildTopology,
  buildVisibleTree,
  getPersonGeneration,
  getPrimaryParentId,
  isAttachedSpouseNode,
  layoutTree,
  resolveAttachedSpouseAnchorId,
} from '../src'
import { multiSpouseFixture, siblingOrderFixture, topWifeUuidFixture } from './fixtures'

describe('依附配偶锚点（#236 顶层夫妻）', () => {
  const topology = buildTopology({
    persons: topWifeUuidFixture.persons,
    relations: topWifeUuidFixture.relations,
    projections: topWifeUuidFixture.projections,
  })

  it('UUID 更小的无投影妻必须依附于有投影的夫', () => {
    expect(resolveAttachedSpouseAnchorId(topology, 'a1-wang')).toBe('z9-zhang')
    expect(resolveAttachedSpouseAnchorId(topology, 'z9-zhang')).toBeNull()
    expect(isAttachedSpouseNode(topology, 'a1-wang')).toBe(true)
    expect(isAttachedSpouseNode(topology, 'z9-zhang')).toBe(false)
  })

  it('依附配偶继承主脉伴侣的绝对世次', () => {
    expect(getPersonGeneration(topology, 'z9-zhang')).toBe(1)
    expect(getPersonGeneration(topology, 'a1-wang')).toBe(1)
    expect(getPersonGeneration(topology, 'm5-son')).toBe(2)
  })
})

describe('主脉父辈与子女排序', () => {
  const topology = buildTopology({
    persons: multiSpouseFixture.persons,
    relations: multiSpouseFixture.relations,
    projections: multiSpouseFixture.projections,
  })

  it('显式 isPrimary 父辈优先于其他父母边', () => {
    expect(getPrimaryParentId(topology, 'p-ka')).toBe('p-hus')
    expect(getPrimaryParentId(topology, 'p-ku')).toBe('p-hus')
  })

  it('子女按亲子关系 sortOrder 排序，ID 仅兜底', () => {
    const siblingTopology = buildTopology({
      persons: siblingOrderFixture.persons,
      relations: siblingOrderFixture.relations,
      projections: siblingOrderFixture.projections,
    })
    const tree = buildVisibleTree(siblingTopology)
    expect(tree.childrenByParent.get('d-fa')?.map((person) => person.id)).toEqual([
      'z-son-first',
      'a-son-second',
      'm-dau',
    ])
  })
})

describe('折叠口径（ADR-0084）', () => {
  const topology = buildTopology({
    persons: multiSpouseFixture.persons,
    relations: multiSpouseFixture.relations,
    projections: multiSpouseFixture.projections,
  })

  it('主脉父辈折叠：隐藏全部依附配偶与全部后代', () => {
    const tree = buildVisibleTree(topology, ['p-hus'])
    expect(tree.visiblePersons.map((person) => person.id)).toEqual(['p-hus'])
  })

  it('依附配偶折叠：只隐藏该配偶所出子女', () => {
    const tree = buildVisibleTree(topology, ['p-wa'])
    expect(tree.hiddenPersonIds.has('p-ka')).toBe(true)
    expect(tree.hiddenPersonIds.has('p-kb')).toBe(false)
    expect(tree.hiddenPersonIds.has('p-ku')).toBe(false)
    expect(tree.visiblePersons).toHaveLength(5)
  })

  it('折叠后的布局不再连出被隐藏的子女子树', () => {
    const result = layoutTree(topology, {
      direction: 'vertical',
      collapsedPersonIds: ['p-wa'],
    })
    expect(result.nodes.map((node) => node.personId)).not.toContain('p-ka')
    expect(result.edges.some((edge) => edge.to === 'p-ka')).toBe(false)
  })

  it('深层双亲链折叠保持线性耗时（避免 markDescendantsHidden O(2^D) 爆炸）', () => {
    const depth = 22
    const persons: Array<{ id: string; displayName: string; sex: 'male' | 'female' }> = []
    const relations: Array<{
      id: string
      fromPersonId: string
      toPersonId: string
      kind: 'biological_parent' | 'spouse'
      isPrimary?: boolean
    }> = []
    const projections: Array<{ personId: string; generation: number }> = []

    for (let g = 0; g < depth; g += 1) {
      const mId = `m-${g}`
      const fId = `f-${g}`
      persons.push({ id: mId, displayName: `男${g}`, sex: 'male' })
      persons.push({ id: fId, displayName: `女${g}`, sex: 'female' })
      projections.push({ personId: mId, generation: g })
      relations.push({ id: `sp-${g}`, fromPersonId: mId, toPersonId: fId, kind: 'spouse' })
      if (g > 0) {
        relations.push({
          id: `pm-${g}`,
          fromPersonId: `m-${g - 1}`,
          toPersonId: mId,
          kind: 'biological_parent',
          isPrimary: true,
        })
        relations.push({
          id: `pf-${g}`,
          fromPersonId: `f-${g - 1}`,
          toPersonId: mId,
          kind: 'biological_parent',
          isPrimary: false,
        })
      }
    }

    const deepTopology = buildTopology({ persons, relations, projections })
    const start = performance.now()
    const tree = buildVisibleTree(deepTopology, ['m-0'])
    const elapsedMs = performance.now() - start

    expect(tree.visiblePersons.map((p) => p.id)).toEqual(['m-0'])
    expect(tree.hiddenPersonIds.size).toBe(depth * 2 - 1)
    expect(elapsedMs).toBeLessThan(200)
  })
})