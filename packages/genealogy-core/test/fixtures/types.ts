import type { CorePerson, CoreProjection, CoreRelation, LayoutEdgeKind } from '../../src'

/**
 * [generation, row, lane, order, spouseGroupId, isAttachedSpouse, isFirstAncestor]
 * 全部字段显式断言，避免「漏断言字段」的假绿。
 */
export type ExpectedNode = [
  number,
  number,
  number,
  number,
  string | null,
  boolean,
  boolean,
]

export type ExpectedEdge = [string, string, LayoutEdgeKind]

export interface LayoutFixture {
  meta: {
    name: string
    note: string
  }
  clanSurname?: string
  lineage: { startGeneration: number }
  persons: CorePerson[]
  relations: CoreRelation[]
  projections: CoreProjection[]
  parentCounts?: Record<string, number>
  display?: Record<string, string>
  expected: {
    vertical: Record<string, ExpectedNode>
    horizontal: Record<string, ExpectedNode>
    edges: ExpectedEdge[]
  }
}