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
>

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

  return {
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
  }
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

/** Return the primary parent ID (falling back to a non-attached-spouse parent before any first parent edge). */
export function getPrimaryParentId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  const explicit = getPrimaryParent(index, personId)?.parentId
  if (explicit) return explicit
  const parents = getParents(index, personId)
  if (parents.length === 0) return null
  const mainLineParent = parents.find(
    (edge) => !resolveAttachedSpouseAnchorId(index, edge.parentId)
  )
  return (mainLineParent ?? parents[0]).parentId
}

/**
 * Strictly antisymmetric anchor rank between two spouses without in-graph parents:
 * returns < 0 when `aId` is the main-line anchor, > 0 when `bId` is the main-line anchor.
 * Guarantees mutual anchor cycles (anchor(A)=B && anchor(B)=A) are impossible.
 */
function compareRootSpouseAnchorPriority(
  index: LineageGraphIndex,
  aId: string,
  bId: string,
  relation: IndexRelation
): number {
  // 1. Has parents in the database outside this windowed subgraph (e.g., wufu_anchor)
  const aExtParents = (index.parentCountsByPerson.get(aId) ?? 0) > 0 ? 1 : 0
  const bExtParents = (index.parentCountsByPerson.get(bId) ?? 0) > 0 ? 1 : 0
  if (aExtParents !== bExtParents) return bExtParents - aExtParents

  // 2. Has an explicit lineage_projection while the spouse does not (full-graph mode)
  const aHasProj = index.projectionByPerson.has(aId) ? 1 : 0
  const bHasProj = index.projectionByPerson.has(bId) ? 1 : 0
  if (aHasProj !== bHasProj) return bHasProj - aHasProj

  // 3. Explicit isPrimary parent of any child
  const aPrimary = getChildren(index, aId).some((c) => c.isPrimary) ? 1 : 0
  const bPrimary = getChildren(index, bId).some((c) => c.isPrimary) ? 1 : 0
  if (aPrimary !== bPrimary) return bPrimary - aPrimary

  // 4. Has children while spouse does not
  const aHasKids = getChildren(index, aId).length > 0 ? 1 : 0
  const bHasKids = getChildren(index, bId).length > 0 ? 1 : 0
  if (aHasKids !== bHasKids) return bHasKids - aHasKids

  // 5. Patrilineal default matching DB app.lineage_primary_parent & Mini Program layout
  const aSex = index.personById.get(aId)?.sex
  const bSex = index.personById.get(bId)?.sex
  const aMale = aSex === 'male' ? 1 : 0
  const bMale = bSex === 'male' ? 1 : 0
  if (aMale !== bMale) return bMale - aMale

  // 6. Deterministic final tie-breaker for completely symmetric couples
  if (relation.fromPersonId === aId && relation.toPersonId === bId) return -1
  if (relation.fromPersonId === bId && relation.toPersonId === aId) return 1
  return aId.localeCompare(bId)
}

/**
 * Determine if `personId` is an attached (married-in) spouse of another person in this graph:
 * a node with no parent edges in the graph whose spouse has in-graph parents
 * or strictly wins the antisymmetric root-level anchor comparison.
 */
export function resolveAttachedSpouseAnchorId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  if (getParents(index, personId).length > 0) return null
  const spouses = getSpouses(index, personId)
  if (spouses.length === 0) return null

  for (const edge of spouses) {
    if (getParents(index, edge.spouseId).length > 0) {
      return edge.spouseId
    }
  }

  for (const edge of spouses) {
    if (compareRootSpouseAnchorPriority(index, personId, edge.spouseId, edge.relation) > 0) {
      return edge.spouseId
    }
  }
  return null
}

export function isAttachedSpouseNode(
  index: LineageGraphIndex,
  personId: string
): boolean {
  return Boolean(resolveAttachedSpouseAnchorId(index, personId))
}
