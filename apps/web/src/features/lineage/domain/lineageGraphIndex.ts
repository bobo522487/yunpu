import {
  buildTopology,
  getPrimaryParentId as coreGetPrimaryParentId,
  isAttachedSpouseNode as coreIsAttachedSpouseNode,
  resolveAttachedSpouseAnchorId as coreResolveAttachedSpouseAnchorId,
  type CorePerson,
  type CoreRelation,
  type Topology,
} from '@yunpu/genealogy-core'
import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type PersonDto,
  type PersonEventDto,
  type PersonNameDto,
  type ProjectionDto,
  type RelationDto,
} from '@yunpu/shared'

/** Minimal structural view of a person required by the index. */
export type IndexPerson = Pick<PersonDto, 'id'> & {
  sex?: PersonDto['sex'] | undefined
  names?: readonly PersonNameDto[] | undefined
  events?: readonly IndexPersonEvent[] | undefined
}

/** Only event identity and endpoints matter for graph topology. */
export type IndexPersonEvent = Pick<
  PersonEventDto,
  'id' | 'personId' | 'relationId' | 'type'
> &
  Partial<
    Pick<
      PersonEventDto,
      'subType' | 'structuredDate' | 'structuredPlace' | 'description' | 'sortOrder'
    >
  >

export type IndexRelation = Pick<
  RelationDto,
  | 'id'
  | 'fromPersonId'
  | 'toPersonId'
  | 'kind'
  | 'isPrimary'
  | 'fromRoleLabel'
  | 'toRoleLabel'
  | 'sortOrder'
> & Partial<Pick<RelationDto, 'note'>>

export type IndexProjection = Pick<
  ProjectionDto,
  'personId' | 'primaryPath' | 'generation'
>

export interface ParentEdge {
  relation: IndexRelation
  parentId: string
  childId: string
  kind: ApiRelationKind
  isPrimary: boolean
  roleLabel: string | null
  sortOrder: number | null
}

export interface SpouseEdge {
  relation: IndexRelation
  personId: string
  spouseId: string
  kind: 'spouse' | 'partner'
  roleLabel: string | null
  sortOrder: number | null
}

export interface LineageGraphIndexInput {
  persons: readonly IndexPerson[]
  relations: readonly IndexRelation[]
  projections?: readonly IndexProjection[] | undefined
  parentCounts?: Readonly<Record<string, number>> | undefined
  events?: readonly IndexPersonEvent[] | undefined
  lineage?: { startGeneration?: number | null } | null | undefined
  startGeneration?: number | null | undefined
}

export interface LineageGraphIndex {
  readonly startGeneration: number
  readonly persons: readonly IndexPerson[]
  readonly personById: ReadonlyMap<string, IndexPerson>
  readonly parentsByChild: ReadonlyMap<string, readonly ParentEdge[]>
  readonly primaryParentByChild: ReadonlyMap<string, ParentEdge>
  readonly childrenByParent: ReadonlyMap<string, readonly ParentEdge[]>
  readonly spousesByPerson: ReadonlyMap<string, readonly SpouseEdge[]>
  readonly eventsByPerson: ReadonlyMap<string, readonly IndexPersonEvent[]>
  readonly eventsByRelation: ReadonlyMap<string, readonly IndexPersonEvent[]>
  readonly projectionByPerson: ReadonlyMap<string, IndexProjection>
  readonly parentCountsByPerson: ReadonlyMap<string, number>
  readonly topology?: Topology
}

const PARENT_RELATION_KINDS = new Set<ApiRelationKind>([
  'biological_parent',
  'adoptive_parent',
  'ritual_heir',
  'step_parent',
  'foster_parent',
])

const SPOUSE_RELATION_KINDS = new Set<ApiRelationKind>(['spouse', 'partner'])

const PRIMARY_PARENT_RELATION_KINDS = new Set<string>(
  LINEAGE_PARENT_RELATION_KINDS
)

const EMPTY_PARENT_EDGES: readonly ParentEdge[] = []
const EMPTY_SPOUSE_EDGES: readonly SpouseEdge[] = []

function appendToMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const existing = map.get(key)
  if (existing) {
    existing.push(value)
  } else {
    map.set(key, [value])
  }
}

/** Build an O(1) adjacency index from graph DTOs without React or DOM. */
export function buildLineageGraphIndex(
  input: LineageGraphIndexInput
): LineageGraphIndex {
  const personById = new Map(input.persons.map((item) => [item.id, item]))
  const parentsByChild = new Map<string, ParentEdge[]>()
  const primaryParentByChild = new Map<string, ParentEdge>()
  const childrenByParent = new Map<string, ParentEdge[]>()
  const spousesByPerson = new Map<string, SpouseEdge[]>()
  const eventsByPerson = new Map<string, IndexPersonEvent[]>()
  const eventsByRelation = new Map<string, IndexPersonEvent[]>()
  const projectionByPerson = new Map(
    (input.projections ?? []).map((item) => [item.personId, item])
  )
  const parentCountsByPerson = new Map<string, number>(
    Object.entries(input.parentCounts ?? {}).filter(
      ([, count]) => typeof count === 'number' && count > 0
    )
  )

  for (const relation of input.relations) {
    if (SPOUSE_RELATION_KINDS.has(relation.kind)) {
      const { fromPersonId, toPersonId } = relation
      if (!personById.has(fromPersonId) || !personById.has(toPersonId)) continue
      appendToMap(spousesByPerson, fromPersonId, {
        relation,
        personId: fromPersonId,
        spouseId: toPersonId,
        kind: relation.kind as 'spouse' | 'partner',
        roleLabel: relation.toRoleLabel,
        sortOrder: relation.sortOrder,
      })
      appendToMap(spousesByPerson, toPersonId, {
        relation,
        personId: toPersonId,
        spouseId: fromPersonId,
        kind: relation.kind as 'spouse' | 'partner',
        roleLabel: relation.fromRoleLabel,
        sortOrder: relation.sortOrder,
      })
      continue
    }

    if (!PARENT_RELATION_KINDS.has(relation.kind)) continue
    const { fromPersonId, toPersonId } = relation
    if (!personById.has(fromPersonId) || !personById.has(toPersonId)) continue
    const edge: ParentEdge = {
      relation,
      parentId: fromPersonId,
      childId: toPersonId,
      kind: relation.kind,
      isPrimary: relation.isPrimary,
      roleLabel: relation.fromRoleLabel,
      sortOrder: relation.sortOrder,
    }
    appendToMap(parentsByChild, toPersonId, edge)
    appendToMap(childrenByParent, fromPersonId, edge)
    if (
      relation.isPrimary &&
      PRIMARY_PARENT_RELATION_KINDS.has(relation.kind) &&
      !primaryParentByChild.has(toPersonId)
    ) {
      primaryParentByChild.set(toPersonId, edge)
    }
  }

  const seenPersonEvents = new Set<string>()
  const seenRelationEvents = new Set<string>()
  const events =
    input.events ?? input.persons.flatMap((item) => item.events ?? [])
  for (const item of events) {
    if (item.personId && !seenPersonEvents.has(`${item.personId}:${item.id}`)) {
      seenPersonEvents.add(`${item.personId}:${item.id}`)
      appendToMap(eventsByPerson, item.personId, item)
    }
    if (
      item.relationId &&
      !seenRelationEvents.has(`${item.relationId}:${item.id}`)
    ) {
      seenRelationEvents.add(`${item.relationId}:${item.id}`)
      appendToMap(eventsByRelation, item.relationId, item)
    }
  }

  const rawStart = input.startGeneration ?? input.lineage?.startGeneration ?? 1
  const startGeneration = Math.max(1, Math.trunc(rawStart || 1))

  const topology = buildTopology({
    persons: input.persons as readonly CorePerson[],
    relations: input.relations as readonly CoreRelation[],
    projections: input.projections,
    parentCounts: input.parentCounts,
    startGeneration,
  })
  const index: LineageGraphIndex = {
    startGeneration,
    persons: input.persons,
    personById,
    parentsByChild,
    primaryParentByChild,
    childrenByParent,
    spousesByPerson,
    eventsByPerson,
    eventsByRelation,
    projectionByPerson,
    parentCountsByPerson,
    topology,
  }
  coreTopologyCache.set(index, topology)
  return index
}

export function getPrimaryParent(
  index: LineageGraphIndex,
  personId: string
): ParentEdge | undefined {
  return index.primaryParentByChild.get(personId)
}

export function getParents(
  index: LineageGraphIndex,
  personId: string
): readonly ParentEdge[] {
  return index.parentsByChild.get(personId) ?? EMPTY_PARENT_EDGES
}

export function getChildren(
  index: LineageGraphIndex,
  personId: string
): readonly ParentEdge[] {
  return index.childrenByParent.get(personId) ?? EMPTY_PARENT_EDGES
}

export function getSpouses(
  index: LineageGraphIndex,
  personId: string
): readonly SpouseEdge[] {
  return index.spousesByPerson.get(personId) ?? EMPTY_SPOUSE_EDGES
}

export function collectAncestorIds(
  index: LineageGraphIndex,
  personId: string
): Set<string> {
  const visited = new Set<string>()
  const queue = [personId]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || visited.has(current)) continue
    visited.add(current)
    for (const edge of getParents(index, current)) {
      if (!visited.has(edge.parentId)) queue.push(edge.parentId)
    }
  }
  return visited
}

const coreTopologyCache = new WeakMap<LineageGraphIndex, Topology>()

/**
 * 桥接至 `@yunpu/genealogy-core` 的 `Topology`（ADR-0085）：
 * `buildLineageGraphIndex` 构造的索引直接命中缓存；手工构造的测试桩则惰性适配。
 */
export function getCoreTopology(index: LineageGraphIndex): Topology {
  if (index.topology) return index.topology
  const cached = coreTopologyCache.get(index)
  if (cached) return cached

  const spousesByPerson = new Map<
    string,
    {
      personId: string
      spouseId: string
      kind: 'spouse' | 'partner'
      sortOrder: number | null
      fromPersonId: string
      toPersonId: string
    }[]
  >()
  for (const [pid, edges] of index.spousesByPerson.entries()) {
    spousesByPerson.set(
      pid,
      edges.map((edge) => ({
        personId: edge.personId,
        spouseId: edge.spouseId,
        kind: edge.kind,
        sortOrder: edge.sortOrder,
        fromPersonId: edge.relation.fromPersonId,
        toPersonId: edge.relation.toPersonId,
      }))
    )
  }

  const adapted: Topology = {
    startGeneration: index.startGeneration,
    personById: index.personById as ReadonlyMap<string, CorePerson>,
    parentsByChild: index.parentsByChild,
    primaryParentByChild: index.primaryParentByChild,
    childrenByParent: index.childrenByParent,
    spousesByPerson,
    projectionByPerson: index.projectionByPerson,
    parentCountsByPerson: index.parentCountsByPerson,
  }
  coreTopologyCache.set(index, adapted)
  return adapted
}

/** Return the primary parent ID (delegated to `@yunpu/genealogy-core`). */
export function getPrimaryParentId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  return coreGetPrimaryParentId(getCoreTopology(index), personId)
}

/**
 * Determine if `personId` is an attached (married-in) spouse of another person
 * in this graph (delegated to `@yunpu/genealogy-core`).
 */
export function resolveAttachedSpouseAnchorId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  return coreResolveAttachedSpouseAnchorId(getCoreTopology(index), personId)
}

export function isAttachedSpouseNode(
  index: LineageGraphIndex,
  personId: string
): boolean {
  return coreIsAttachedSpouseNode(getCoreTopology(index), personId)
}
