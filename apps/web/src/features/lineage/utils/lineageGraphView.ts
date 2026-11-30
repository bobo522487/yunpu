import type { PersonDto } from '@yunpu/shared'
import { graphToPersonRecords } from '../adapter'
import type { LineageGraphPayload } from '../api'
import {
  buildLineageGraphIndex,
  type IndexPerson,
  type IndexRelation,
  type LineageGraphIndex,
  type SpouseEdge,
} from '../domain/lineageGraphIndex'
import type { PersonRecord } from '../types'

export interface LineageGraphView {
  index: LineageGraphIndex
  persons: PersonRecord[]
  personById: ReadonlyMap<string, PersonRecord>
}

function isPersonRecord(value: unknown): value is PersonRecord {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'id' in value &&
    'name' in value &&
    typeof (value as PersonRecord).name === 'string'
  )
}

function personDtoToRecord(
  dto: PersonDto,
  index: LineageGraphIndex
): PersonRecord {
  const projection = index.projectionByPerson.get(dto.id)
  return {
    id: dto.id,
    branchId: dto.lineageId,
    version: dto.version,
    avatarKey: dto.avatarKey,
    surname: dto.surname ?? undefined,
    name: dto.givenName ?? dto.displayName,
    gender:
      dto.sex === 'female' ? 'female' : dto.sex === 'male' ? 'male' : 'unknown',
    status: dto.isLiving ? 'living' : 'deceased',
    generation: (projection?.generation ?? 0) + 1,
    generationWord: dto.generationWord ?? undefined,
    siblingOrder: dto.siblingOrder ?? undefined,
    fatherId: null,
    relationTitle: dto.relationTitle ?? undefined,
    birth: dto.birthInfo as PersonRecord['birth'],
    death: dto.deathInfo as PersonRecord['death'],
    biography: dto.biography ?? undefined,
    notes: dto.notes ?? undefined,
  }
}

/**
 * Mirrors the adapter's spouse-anchor rule from relation data alone: the
 * person who has parents in this graph is the lineage member; the other side
 * is the in-law. Role labels, sex and relation title are only tie-breakers.
 */
export function resolveSpouseAnchor(
  index: LineageGraphIndex,
  edge: SpouseEdge,
  displayById?: ReadonlyMap<string, PersonRecord>
): { anchorId: string; spouseId: string } {
  const rel = edge.relation
  const fromId = rel.fromPersonId
  const toId = rel.toPersonId
  const parentedIds = new Set(index.parentsByChild.keys())
  const fromHasParent = parentedIds.has(fromId)
  const toHasParent = parentedIds.has(toId)
  const from = getDisplayPerson(index, fromId, displayById)
  const to = getDisplayPerson(index, toId, displayById)
  const fromRole = rel.fromRoleLabel ?? ''
  const toRole = rel.toRoleLabel ?? ''

  let fromIsAnchor = true
  if (fromHasParent !== toHasParent) {
    fromIsAnchor = fromHasParent
  } else if (fromRole === '夫' && toRole !== '夫') {
    fromIsAnchor = true
  } else if (toRole === '夫' && fromRole !== '夫') {
    fromIsAnchor = false
  } else if (from?.gender === 'female' && to?.gender === 'male') {
    fromIsAnchor = false
  } else if (from?.gender === 'male' && to?.gender === 'female') {
    fromIsAnchor = true
  } else if (
    to?.relationTitle?.includes('始') &&
    !from?.relationTitle?.includes('始')
  ) {
    fromIsAnchor = false
  } else if (
    from?.relationTitle?.includes('始') &&
    !to?.relationTitle?.includes('始')
  ) {
    fromIsAnchor = true
  } else if (
    from?.relationTitle?.includes('配') ||
    from?.relationTitle?.includes('妻')
  ) {
    fromIsAnchor = false
  }

  return fromIsAnchor
    ? { anchorId: fromId, spouseId: toId }
    : { anchorId: toId, spouseId: fromId }
}

/** Build an index from graph DTOs while keeping rich display records for the UI. */
export function buildLineageGraphView(
  payload: LineageGraphPayload
): LineageGraphView {
  const persons = graphToPersonRecords(payload.lineage.projectId, payload)
  const index = buildLineageGraphIndex({
    // PersonRecord is a superset of IndexPerson; keeping the rich records here
    // lets every downstream view render names without re-adapting the DTOs.
    persons: persons as unknown as IndexPerson[],
    relations: payload.relations,
    projections: payload.projections,
  })
  return {
    index,
    persons,
    personById: new Map(persons.map((person) => [person.id, person])),
  }
}

/**
 * Display records carried by the index are produced by graphToPersonRecords,
 * but tests and callers may build an index directly from DTOs. Support both.
 */
export function buildDisplayPersonMap(
  index: LineageGraphIndex
): Map<string, PersonRecord> {
  const result = new Map<string, PersonRecord>()
  for (const person of index.persons) {
    result.set(
      person.id,
      isPersonRecord(person)
        ? person
        : personDtoToRecord(person as PersonDto, index)
    )
  }
  return result
}

export function filterLineageGraphIndex(
  index: LineageGraphIndex,
  personIds: ReadonlySet<string>
): LineageGraphIndex {
  const persons = index.persons.filter((person) => personIds.has(person.id))
  const relations = new Map<string, IndexRelation>()
  const addRelations = <T extends { relation: IndexRelation }>(
    edges: readonly T[] | undefined
  ) => {
    for (const edge of edges ?? []) {
      if (
        personIds.has(edge.relation.fromPersonId) &&
        personIds.has(edge.relation.toPersonId)
      ) {
        relations.set(edge.relation.id, edge.relation)
      }
    }
  }

  for (const personId of personIds) {
    addRelations(index.parentsByChild.get(personId))
    addRelations(index.childrenByParent.get(personId))
    addRelations(index.spousesByPerson.get(personId))
  }

  const projections = [...personIds]
    .map((personId) => index.projectionByPerson.get(personId))
    .filter((projection) => Boolean(projection))
    .map((projection) => projection!)

  return buildLineageGraphIndex({
    persons: persons as unknown as IndexPerson[],
    relations: [...relations.values()],
    projections,
  })
}

export function getDisplayPerson(
  index: LineageGraphIndex,
  personId: string,
  displayById?: ReadonlyMap<string, PersonRecord>
): PersonRecord | undefined {
  const cached = displayById?.get(personId)
  if (cached) return cached
  const person = index.personById.get(personId)
  if (!person) return undefined
  return isPersonRecord(person)
    ? person
    : personDtoToRecord(person as PersonDto, index)
}
