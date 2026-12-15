import { describe, expect, it } from 'vitest'
import {
  buildTopology,
  layoutTree,
  type LayoutNode,
  type LayoutResult,
} from '../src'
import { layoutFixtures, type ExpectedNode, type LayoutFixture } from './fixtures'

function toTopology(fixture: LayoutFixture) {
  return buildTopology({
    persons: fixture.persons,
    relations: fixture.relations,
    projections: fixture.projections,
    parentCounts: fixture.parentCounts,
    startGeneration: fixture.lineage.startGeneration,
  })
}

function nodeTuple(node: LayoutNode): ExpectedNode {
  return [
    node.generation,
    node.row,
    node.lane,
    node.order,
    node.spouseGroupId,
    node.isAttachedSpouse,
    node.isFirstAncestor,
  ]
}

function toNodeTuples(result: LayoutResult): Record<string, ExpectedNode> {
  return Object.fromEntries(result.nodes.map((node) => [node.personId, nodeTuple(node)]))
}

function toEdgeTuples(result: LayoutResult): string[] {
  return result.edges.map((edge) => `${edge.from}->${edge.to}:${edge.kind}`).sort()
}

describe.each(layoutFixtures.map((fixture) => [fixture.meta.name, fixture] as const))(
  '%s',
  (_name, fixture) => {
    const topology = toTopology(fixture)

    it('竖版布局与金样本一致', () => {
      const result = layoutTree(topology, { direction: 'vertical', scope: 'full' })
      expect(toNodeTuples(result)).toEqual(fixture.expected.vertical)
      expect(result.direction).toBe('vertical')
      expect(result.scope).toBe('full')
    })

    it('横版布局与金样本一致', () => {
      const result = layoutTree(topology, { direction: 'horizontal', scope: 'wufu' })
      expect(toNodeTuples(result)).toEqual(fixture.expected.horizontal)
      expect(result.scope).toBe('wufu')
    })

    it('亲属连线集合与金样本一致', () => {
      const result = layoutTree(topology, { direction: 'vertical' })
      expect(toEdgeTuples(result)).toEqual(
        fixture.expected.edges.map(([from, to, kind]) => `${from}->${to}:${kind}`).sort(),
      )
    })

    it('依附配偶始终紧邻主脉伴侣右侧且同世次', () => {
      const result = layoutTree(topology, { direction: 'vertical' })
      const byId = new Map(result.nodes.map((node) => [node.personId, node]))
      for (const node of result.nodes) {
        if (!node.isAttachedSpouse || !node.spouseGroupId) continue
        const anchor = byId.get(node.spouseGroupId)
        expect(anchor).toBeDefined()
        if (!anchor) continue
        expect(node.generation).toBe(anchor.generation)
        expect(node.row).toBe(anchor.row)
        expect(node.lane).toBeGreaterThan(anchor.lane)
      }
    })

    it('世次连续性与行列自洽', () => {
      const result = layoutTree(topology, { direction: 'vertical' })
      const generations = result.nodes.map((node) => node.generation)
      expect(result.minGeneration).toBe(Math.min(...generations))
      expect(result.maxGeneration).toBe(Math.max(...generations))
      expect(result.rows).toBe(result.maxGeneration - result.minGeneration + 1)
      for (const node of result.nodes) {
        expect(node.row).toBe(node.generation - result.minGeneration)
        expect(node.lane).toBeGreaterThanOrEqual(0)
      }
      const lanes = result.nodes.map((node) => node.lane)
      expect(new Set(lanes).size).toBe(lanes.length)
    })
  },
)