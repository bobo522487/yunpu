import {
  buildTopology,
  getPrimaryParentId as coreGetPrimaryParentId,
  isAttachedSpouseNode as coreIsAttachedSpouseNode,
  resolveAttachedSpouseAnchorId as coreResolveAttachedSpouseAnchorId,
  toChineseNumber as coreToChineseNumber,
  type CorePerson,
  type CoreRelation,
  type Topology,
} from '@yunpu/genealogy-core'
import { getBirthComparableRange } from '../utils/dateRange'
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
  readonly topology: Topology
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

/** Return the primary parent ID (delegated to `@yunpu/genealogy-core`). */
export function getPrimaryParentId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  return coreGetPrimaryParentId(index.topology, personId)
}

/**
 * Determine if `personId` is an attached (married-in) spouse of another person
 * in this graph (delegated to `@yunpu/genealogy-core`).
 */
export function resolveAttachedSpouseAnchorId(
  index: LineageGraphIndex,
  personId: string
): string | null {
  return coreResolveAttachedSpouseAnchorId(index.topology, personId)
}

export function isAttachedSpouseNode(
  index: LineageGraphIndex,
  personId: string
): boolean {
  return coreIsAttachedSpouseNode(index.topology, personId)
}

export interface ReadModelTopologyLookups {
  getRankLabel: (personId: string) => string
  getSpouses: (partnerId: string) => PersonDto[]
  getChildren: (parentId: string) => PersonDto[]
}

export function toChineseNumber(num: number): string {
  if (num <= 0) return String(num)
  return coreToChineseNumber(num)
}

function toChineseOrderPrefix(orderNum: number): string {
  if (orderNum === 1) return '长'
  if (orderNum === 2) return '次'
  return toChineseNumber(orderNum)
}

function getFallbackOrderScore(
  person: Pick<PersonDto, 'id'>,
  graphIndex?: LineageGraphIndex
): number {
  const sortOrder = graphIndex?.primaryParentByChild.get(person.id)?.sortOrder
  return typeof sortOrder === 'number' ? sortOrder : 50
}

function sortChildrenChronologically(
  children: PersonDto[],
  graphIndex?: LineageGraphIndex,
  edgeSortByChildId?: ReadonlyMap<string, number | null>
): PersonDto[] {
  const resolveOrder = (child: PersonDto) =>
    edgeSortByChildId?.get(child.id) ?? getFallbackOrderScore(child, graphIndex)

  const baseSorted = [...children].sort(
    (a, b) => resolveOrder(a) - resolveOrder(b)
  )
  if (baseSorted.length <= 1) return baseSorted

  const datedSlots: number[] = []
  const datedItems: Array<{
    person: PersonDto
    range: { start: number; end: number }
    baseIdx: number
  }> = []

  baseSorted.forEach((person, idx) => {
    const range = getBirthComparableRange(person)
    if (range) {
      datedSlots.push(idx)
      datedItems.push({ person, range, baseIdx: idx })
    }
  })

  if (datedItems.length <= 1) return baseSorted

  const n = datedItems.length
  const inDegree = new Array<number>(n).fill(0)
  const adj: number[][] = Array.from({ length: n }, () => [])

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j && datedItems[i].range.end < datedItems[j].range.start) {
        adj[i].push(j)
        inDegree[j] += 1
      }
    }
  }

  const orderedDated: PersonDto[] = []
  const available: number[] = []
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) available.push(i)
  }

  while (available.length > 0) {
    available.sort((i, j) => datedItems[i].baseIdx - datedItems[j].baseIdx)
    const cur = available.shift()!
    orderedDated.push(datedItems[cur].person)
    for (const nxt of adj[cur]) {
      inDegree[nxt] -= 1
      if (inDegree[nxt] === 0) available.push(nxt)
    }
  }

  if (orderedDated.length !== n) return baseSorted

  const result = [...baseSorted]
  datedSlots.forEach((slotIdx, i) => {
    result[slotIdx] = orderedDated[i]
  })
  return result
}

export function resolveOrderedChildren(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  parentId: string
): PersonDto[] {
  const seen = new Set<string>()
  const children: PersonDto[] = []
  const edgeSortByChildId = new Map<string, number | null>()
  for (const edge of getChildren(graphIndex, parentId)) {
    if (seen.has(edge.childId)) continue
    seen.add(edge.childId)
    const child = personById.get(edge.childId)
    if (child) {
      children.push(child)
      edgeSortByChildId.set(child.id, edge.sortOrder)
    }
  }
  return sortChildrenChronologically(children, graphIndex, edgeSortByChildId)
}

export function resolveOrderedSpouses(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  partnerId: string
): PersonDto[] {
  const seen = new Set<string>()
  const spouses: Array<{ person: PersonDto; sortOrder: number }> = []
  for (const edge of getSpouses(graphIndex, partnerId)) {
    if (seen.has(edge.spouseId)) continue
    seen.add(edge.spouseId)
    const person = personById.get(edge.spouseId)
    if (!person) continue
    spouses.push({ person, sortOrder: edge.sortOrder ?? 100 })
  }
  return spouses
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.person.id.localeCompare(b.person.id)
    )
    .map((item) => item.person)
}

export function resolveRankLabel(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  personId: string,
  getChildrenFn: (parentId: string) => PersonDto[] = (pid) =>
    resolveOrderedChildren(personById, graphIndex, pid)
): string {
  const person = personById.get(personId)
  if (!person || Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId))) {
    return ''
  }
  const primaryParentId = getPrimaryParentId(graphIndex, personId)
  if (!primaryParentId) {
    const relativeGeneration =
      graphIndex.projectionByPerson.get(personId)?.generation ?? 0
    return relativeGeneration === 0 ? '始祖' : '首节点'
  }
  if (person.sex === 'unknown' || person.sex === 'other') return ''
  const allChildren = getChildrenFn(primaryParentId)
  const isFemale = person.sex === 'female'
  const sameGenderGroup = allChildren.filter(
    (child) => child.sex === person.sex
  )
  if (sameGenderGroup.length <= 1) {
    return isFemale ? '之女' : '之男'
  }
  const idx = sameGenderGroup.findIndex((child) => child.id === personId)
  const orderNum = idx >= 0 ? idx + 1 : 1
  return `${toChineseOrderPrefix(orderNum)}${isFemale ? '女' : '子'}`
}

export function createTopologyLookups(
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex
): ReadModelTopologyLookups {
  const personById = new Map(allPersons.map((p) => [p.id, p]))
  const childrenCache = new Map<string, PersonDto[]>()
  const spousesCache = new Map<string, PersonDto[]>()
  const rankCache = new Map<string, string>()

  const getOrderedChildren = (parentId: string): PersonDto[] => {
    const cached = childrenCache.get(parentId)
    if (cached) return cached
    const sorted = resolveOrderedChildren(personById, graphIndex, parentId)
    childrenCache.set(parentId, sorted)
    return sorted
  }

  const getOrderedSpouses = (partnerId: string): PersonDto[] => {
    const cached = spousesCache.get(partnerId)
    if (cached) return cached
    const result = resolveOrderedSpouses(personById, graphIndex, partnerId)
    spousesCache.set(partnerId, result)
    return result
  }

  const getRankLabel = (personId: string): string => {
    const cached = rankCache.get(personId)
    if (cached !== undefined) return cached
    const label = resolveRankLabel(
      personById,
      graphIndex,
      personId,
      getOrderedChildren
    )
    rankCache.set(personId, label)
    return label
  }

  return {
    getRankLabel,
    getSpouses: getOrderedSpouses,
    getChildren: getOrderedChildren,
  }
}
