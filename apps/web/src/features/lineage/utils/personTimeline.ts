import { formatGenealogyDate, getPersonDateDisplay } from '../../date-input'
import type { GenealogyDate } from '../../date-input/date.types'
import { formatGenealogyPlace, getPersonPlaceDisplay } from '../../place-input'
import type { GenealogyPlace } from '../../place-input/place.types'
import type { DetailGraphIndex } from '../domain/detailGraphIndex'
import {
  getChildren,
  getSpouses,
  type SpouseEdge,
} from '../domain/lineageGraphIndex'
import type { PersonEventType, PersonRecord } from '../types'
import {
  extractGregorianYear,
  extractYearDisplay,
  extractYearLabel,
} from './dateRange'
import { resolvePersonDisplayName } from './personDisplay'
import { normalizeEventType } from './personNormalization'

export { extractGregorianYear, extractYearDisplay, extractYearLabel }
export {
  buildImmediateFamilyGroups,
  calculateAgeDisplay,
  formatHeaderBirthLine,
  formatPersonGregorianLifespan,
  formatPersonYearsSummary,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
  resolveRomanizedDisplayName,
  type FamilyMemberRow,
  type ImmediateFamilyGroups,
} from './personDisplay'
export {
  buildCoupleDivorceEventId,
  buildCoupleMarriageEventId,
  findCoupleLifecycleEvents,
  findCoupleMarriageInfo,
  matchMarriageEventOnRecord,
  type CoupleLifecycleEventSummary,
  type CoupleLifecycleEvents,
  type CoupleMarriageInfo,
} from './personMarriageEvents'
export {
  applyCoupleMarriageEvent,
  applyUnifiedEventToPerson,
  removeUnifiedEventFromPerson,
  type EventEditContext,
  type UnifiedEventSubmitPayload,
} from './personEventMutations'

export const EVENT_TYPE_OPTIONS: ReadonlyArray<{
  value: PersonEventType
  label: string
}> = [
  { value: 'birth', label: '出生' },
  { value: 'education', label: '求学' },
  { value: 'career', label: '任职' },
  { value: 'marriage', label: '婚姻' },
  { value: 'divorce', label: '离婚' },
  { value: 'residence', label: '迁居' },
  { value: 'death', label: '卒葬' },
  { value: 'burial', label: '葬事' },
  { value: 'other', label: '其他' },
]

export const EVENT_TYPE_LABELS: Record<PersonEventType, string> = {
  birth: '出生',
  education: '求学',
  career: '任职',
  marriage: '婚姻',
  divorce: '离婚',
  residence: '迁居',
  death: '卒葬',
  burial: '葬事',
  other: '其他',
}

export type TimelineSectionTarget = 'vital' | 'other' | 'family' | 'biography'

export type TimelineSourceKind =
  | 'birth'
  | 'death'
  | 'burial'
  | 'marriage_node'
  | 'child_birth'
  | 'custom_event'

export interface TimelineRelatedPerson {
  personId?: string
  displayName: string
  avatarUrl?: string
  gender: 'male' | 'female' | 'unknown'
}

export interface PersonTimelineEvent {
  id: string
  eventType: PersonEventType
  sourceKind: TimelineSourceKind
  sourceId?: string
  targetPersonId: string
  sortYear: number
  sortOrder: number
  yearLabel: string
  ageLabel?: string
  title: string
  dateText?: string
  structuredDate?: GenealogyDate | null
  placeText?: string
  structuredPlace?: GenealogyPlace | null
  detailText?: string
  description?: string
  relatedPerson?: TimelineRelatedPerson
  editTargetSection: TimelineSectionTarget
  jumpPersonId?: string
}

const FALLBACK_OFFSET_BY_TYPE: Record<PersonEventType, number> = {
  birth: -99990,
  education: 18,
  career: 24,
  marriage: 25,
  divorce: 28,
  residence: 30,
  death: 99050,
  burial: 99060,
  other: 35,
}

export function buildPersonTimelineEvents(
  person: PersonRecord,
  index: DetailGraphIndex,
  clanSurname: string = ''
): PersonTimelineEvent[] {
  const events: PersonTimelineEvent[] = []
  const birthYear = extractGregorianYear(person.birth?.structuredDate)
  const consumedEventIds = new Set<string>()

  const computeAgeAt = (year: number | null): string | undefined => {
    if (birthYear === null || year === null) return undefined
    const age = year - birthYear
    if (age < 0 || age > 130) return undefined
    return `年龄 ${age}`
  }

  // 1. Birth
  const birthDateText = getPersonDateDisplay(person, 'birth').trim()
  const birthPlaceText = getPersonPlaceDisplay(person, 'birth').trim()
  if (birthDateText || birthPlaceText || person.birth?.summary?.trim()) {
    events.push({
      id: `tl-birth-${person.id}`,
      eventType: 'birth',
      sourceKind: 'birth',
      targetPersonId: person.id,
      sortYear: birthYear ?? -99999,
      sortOrder: 10,
      yearLabel:
        birthYear !== null
          ? String(birthYear)
          : extractYearDisplay(person.birth?.structuredDate) || '出生',
      title: '出生',
      dateText: birthDateText || undefined,
      structuredDate: person.birth?.structuredDate ?? null,
      placeText: birthPlaceText || undefined,
      structuredPlace: person.birth?.structuredPlace ?? null,
      detailText: person.birth?.summary?.trim() || undefined,
      description: person.birth?.summary?.trim() || undefined,
      editTargetSection: 'vital',
    })
  }

  // 2. Marriage / divorce events resolved via relation-scoped index edges.
  const spouseEdges = getSpouses(index, person.id)
  const uniqueSpouseEdges = spouseEdges.filter(
    (edge, i) =>
      spouseEdges.findIndex((other) => other.spouseId === edge.spouseId) === i
  )
  uniqueSpouseEdges.forEach((edge: SpouseEdge, idx: number) => {
    const spouse = index.displayPersonById.get(edge.spouseId)
    const spouseName = spouse
      ? resolvePersonDisplayName(spouse, clanSurname)
      : edge.spouseId
    const relationEvents = index.eventsByRelation.get(edge.relation.id) ?? []
    const lifecycle = relationEvents.filter((ev) => {
      const type = normalizeEventType(ev.type)
      return type === 'marriage' || type === 'divorce'
    })

    lifecycle.forEach((identity, evIdx) => {
      const full = index.eventById.get(identity.id)
      const evType = normalizeEventType(identity.type) as 'marriage' | 'divorce'
      if (consumedEventIds.has(identity.id)) return
      consumedEventIds.add(identity.id)

      const structuredDate = full?.structuredDate ?? null
      const structuredPlace = full?.structuredPlace ?? null
      const dateText = structuredDate
        ? formatGenealogyDate(structuredDate).trim()
        : ''
      const placeText = structuredPlace
        ? formatGenealogyPlace(structuredPlace).trim()
        : ''
      const evYear = extractGregorianYear(structuredDate)
      const description = full?.description?.trim() || ''

      events.push({
        id: `tl-relation-${identity.id}`,
        eventType: evType,
        sourceKind: 'marriage_node',
        sourceId: identity.id,
        targetPersonId: person.id,
        sortYear:
          evYear ??
          (birthYear !== null
            ? birthYear + 25 + idx + evIdx * 0.1
            : 90200 + idx),
        sortOrder: 40 + idx * 2 + evIdx,
        yearLabel:
          evYear !== null
            ? String(evYear)
            : extractYearDisplay(structuredDate) || EVENT_TYPE_LABELS[evType],
        ageLabel: computeAgeAt(evYear),
        title: EVENT_TYPE_LABELS[evType],
        dateText: dateText || undefined,
        structuredDate,
        placeText: placeText || undefined,
        structuredPlace,
        detailText: description || undefined,
        description: description || undefined,
        relatedPerson: spouse
          ? {
              personId: spouse.id,
              displayName: spouseName,
              avatarUrl: spouse.avatarUrl,
              gender: spouse.gender,
            }
          : undefined,
        editTargetSection: 'family',
        jumpPersonId: spouse?.id,
      })
    })
  })

  // 3. Children births
  const childIds = [
    ...new Set(getChildren(index, person.id).map((e) => e.childId)),
  ]
  childIds.forEach((childId, idx) => {
    const child = index.displayPersonById.get(childId)
    if (!child) return
    const cDateText = getPersonDateDisplay(child, 'birth').trim()
    const cPlaceText = getPersonPlaceDisplay(child, 'birth').trim()
    const cYear = extractGregorianYear(child.birth?.structuredDate)
    events.push({
      id: `tl-child-${child.id}`,
      eventType: 'birth',
      sourceKind: 'child_birth',
      sourceId: child.id,
      targetPersonId: child.id,
      sortYear:
        cYear ?? (birthYear !== null ? birthYear + 27 + idx : 90300 + idx),
      sortOrder: 50 + idx,
      yearLabel:
        cYear !== null
          ? String(cYear)
          : extractYearDisplay(child.birth?.structuredDate) || '子嗣',
      ageLabel: computeAgeAt(cYear),
      title: child.gender === 'female' ? '女儿出生' : '儿子出生',
      dateText: cDateText || undefined,
      structuredDate: child.birth?.structuredDate ?? null,
      placeText: cPlaceText || undefined,
      structuredPlace: child.birth?.structuredPlace ?? null,
      detailText: child.birth?.summary?.trim() || undefined,
      description: child.birth?.summary?.trim() || undefined,
      relatedPerson: {
        personId: child.id,
        displayName: resolvePersonDisplayName(child, clanSurname),
        avatarUrl: child.avatarUrl,
        gender: child.gender,
      },
      editTargetSection: 'family',
      jumpPersonId: child.id,
    })
  })

  // 4. Unified life events (person-scoped, enriched from the index DTOs)
  const personEvents = index.eventsByPerson.get(person.id) ?? []
  personEvents.forEach((identity, idx) => {
    if (consumedEventIds.has(identity.id)) return
    if (identity.personId && identity.personId !== person.id) return
    const full = index.eventById.get(identity.id)
    const ev = full
      ? {
          id: full.id,
          type: full.type,
          structuredDate: full.structuredDate,
          structuredPlace: full.structuredPlace,
          description: full.description ?? undefined,
        }
      : {
          id: identity.id,
          type: identity.type,
          structuredDate: null,
          structuredPlace: null,
          description: undefined,
        }
    consumedEventIds.add(identity.id)

    const evType = normalizeEventType(ev.type)
    const evDateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate).trim()
      : ''
    const evPlaceText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : ''
    const evYear = extractGregorianYear(ev.structuredDate)
    const title = EVENT_TYPE_LABELS[evType] || '其他'
    const desc = ev.description?.trim() || undefined

    const fallbackSortYear =
      evType === 'birth'
        ? -99990
        : evType === 'death'
          ? 99050
          : birthYear !== null
            ? birthYear + FALLBACK_OFFSET_BY_TYPE[evType] + idx * 0.01
            : 90400 + idx

    events.push({
      id: `tl-ev-${ev.id}`,
      eventType: evType,
      sourceKind: 'custom_event',
      sourceId: ev.id,
      targetPersonId: person.id,
      sortYear: evYear ?? fallbackSortYear,
      sortOrder: 60 + idx,
      yearLabel:
        evYear !== null
          ? String(evYear)
          : extractYearDisplay(ev.structuredDate) || title,
      ageLabel: computeAgeAt(evYear),
      title,
      dateText: evDateText || undefined,
      structuredDate: ev.structuredDate ?? null,
      placeText: evPlaceText || undefined,
      structuredPlace: ev.structuredPlace ?? null,
      detailText: desc,
      description: desc,
      editTargetSection: 'other',
    })
  })

  // 5. Death & Burial (when deceased)
  if (person.status === 'deceased') {
    const deathDateText = getPersonDateDisplay(person, 'death').trim()
    const deathPlaceText = getPersonPlaceDisplay(person, 'death').trim()
    const deathCauseText = person.death?.cause?.trim() || ''
    const deathYear = extractGregorianYear(person.death?.structuredDate)
    const deathAgeVal =
      person.death?.manualAge ??
      (deathYear !== null && birthYear !== null ? deathYear - birthYear : null)

    if (
      deathDateText ||
      deathPlaceText ||
      deathCauseText ||
      person.death?.summary?.trim()
    ) {
      events.push({
        id: `tl-death-${person.id}`,
        eventType: 'death',
        sourceKind: 'death',
        targetPersonId: person.id,
        sortYear: deathYear ?? 99000,
        sortOrder: 80,
        yearLabel:
          deathYear !== null
            ? String(deathYear)
            : extractYearDisplay(person.death?.structuredDate) || '卒葬',
        ageLabel:
          typeof deathAgeVal === 'number' && deathAgeVal >= 0
            ? `享寿 ${deathAgeVal}`
            : undefined,
        title: '卒葬',
        dateText: deathDateText || undefined,
        structuredDate: person.death?.structuredDate ?? null,
        placeText: deathPlaceText || undefined,
        structuredPlace: person.death?.structuredPlace ?? null,
        detailText:
          [
            deathCauseText ? `死因：${deathCauseText}` : '',
            person.death?.summary?.trim() || '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        description: person.death?.summary?.trim() || undefined,
        editTargetSection: 'vital',
      })
    }

    const burialDateText = getPersonDateDisplay(person, 'burial').trim()
    const burialPlaceText = getPersonPlaceDisplay(person, 'burial').trim()
    const burialYear = extractGregorianYear(person.death?.structuredBurialDate)

    if (burialDateText || burialPlaceText) {
      events.push({
        id: `tl-burial-${person.id}`,
        eventType: 'death',
        sourceKind: 'burial',
        targetPersonId: person.id,
        sortYear: burialYear ?? (deathYear !== null ? deathYear : 99100),
        sortOrder: 90,
        yearLabel:
          burialYear !== null
            ? String(burialYear)
            : extractYearDisplay(person.death?.structuredBurialDate) || '卒葬',
        ageLabel: computeAgeAt(burialYear),
        title: '卒葬（安葬）',
        dateText: burialDateText || undefined,
        structuredDate: person.death?.structuredBurialDate ?? null,
        placeText: burialPlaceText || undefined,
        structuredPlace: person.death?.structuredBurialPlace ?? null,
        editTargetSection: 'vital',
      })
    }
  }

  return events.sort((a, b) => {
    if (a.sortYear !== b.sortYear) return a.sortYear - b.sortYear
    return a.sortOrder - b.sortOrder
  })
}
