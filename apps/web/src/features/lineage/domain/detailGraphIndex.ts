import type { LineageGraphPayload, PersonEventDto } from '../api'
import type { PersonRecord } from '../types'
import {
  buildLineageGraphIndex,
  type IndexProjection,
  type IndexRelation,
  type LineageGraphIndex,
} from './lineageGraphIndex'

/**
 * Input for the detail-view index. Topology comes from relation DTOs (which
 * carry stable relation ids and relation-scoped events); display comes from
 * the PersonRecord[] already used by the charts.
 */
export interface DetailGraphIndexInput {
  persons: readonly PersonRecord[]
  relations: readonly IndexRelation[]
  projections?: readonly IndexProjection[] | undefined
  events?: readonly PersonEventDto[] | undefined
}

/**
 * The pure LineageGraphIndex enriched with just enough record/DTO data for
 * the detail drawer to render without reaching for `spouseOfId` strings.
 */
export interface DetailGraphIndex extends LineageGraphIndex {
  readonly allPersons: readonly PersonRecord[]
  readonly displayPersonById: ReadonlyMap<string, PersonRecord>
  readonly eventById: ReadonlyMap<string, PersonEventDto>
}

function toIndexEvent(event: PersonEventDto) {
  return {
    id: event.id,
    personId: event.personId ?? null,
    relationId: event.relationId ?? null,
    type: event.type,
  }
}

export function buildDetailGraphIndex(
  input: DetailGraphIndexInput
): DetailGraphIndex {
  const allPersons = [...input.persons]
  const displayPersonById = new Map(allPersons.map((p) => [p.id, p]))
  const events = [...(input.events ?? [])]
  const eventById = new Map(events.map((e) => [e.id, e]))
  const indexEvents = events.map(toIndexEvent)

  const base = buildLineageGraphIndex({
    persons: allPersons.map((p) => ({
      id: p.id,
      events: indexEvents.filter((e) => e.personId === p.id),
    })),
    relations: input.relations,
    projections: input.projections,
    events: indexEvents,
  })

  return {
    ...base,
    allPersons,
    displayPersonById,
    eventById,
  }
}

/** Convenience builder for the live page, where events live on DTO persons. */
export function buildDetailGraphIndexFromPayload(
  payload: LineageGraphPayload,
  persons: readonly PersonRecord[]
): DetailGraphIndex {
  const events = payload.persons.flatMap((dto) =>
    (dto.events ?? []).map((event) => ({
      ...event,
      personId: event.personId ?? dto.id,
    }))
  )
  return buildDetailGraphIndex({
    persons,
    relations: payload.relations,
    projections: payload.projections,
    events,
  })
}
