import { formatGenealogyDate } from '../../date-input'
import type { GenealogyDate } from '../../date-input/date.types'
import { formatGenealogyPlace } from '../../place-input'
import type { GenealogyPlace } from '../../place-input/place.types'
import type { PersonLifeEvent, PersonRecord } from '../types'
import { resolvePersonDisplayName } from './personDisplay'
import { normalizeEventType } from './personNormalization'

export interface CoupleMarriageInfo {
  dateText: string
  placeText: string
  structuredDate: GenealogyDate | null
  structuredPlace: GenealogyPlace | null
  description: string
  partnerEventId: string
  spouseEventId: string
}

export interface CoupleLifecycleEventSummary {
  type: 'marriage' | 'divorce'
  label: '结婚' | '离婚'
  dateText: string
  placeText: string
  description: string
  summaryText: string
}

export interface CoupleLifecycleEvents {
  marriage?: CoupleLifecycleEventSummary
  divorce?: CoupleLifecycleEventSummary
}

/** Minimal view of an index that can resolve relation-scoped events. */
export interface RelationEventIndex {
  readonly eventsByRelation: ReadonlyMap<
    string,
    readonly { id: string; type: string }[]
  >
  readonly eventById?: ReadonlyMap<
    string,
    {
      id: string
      type: string
      structuredDate?: GenealogyDate | null
      structuredPlace?: GenealogyPlace | null
      description?: string | null
    }
  >
}

export function buildCoupleMarriageEventId(
  partnerId: string,
  spouseId: string
): string {
  return `ev-marriage-${partnerId}-${spouseId}`
}

export function buildCoupleDivorceEventId(
  partnerId: string,
  spouseId: string
): string {
  return `ev-divorce-${partnerId}-${spouseId}`
}

function matchCoupleEventOnRecord(
  ownerEvents: PersonLifeEvent[],
  eventType: 'marriage' | 'divorce',
  otherId: string,
  otherGivenName: string,
  otherDisplayName: string,
  spouseCount: number,
  partnerId?: string,
  spouseId?: string
): PersonLifeEvent | undefined {
  const matchedEvents = ownerEvents.filter(
    (ce) => normalizeEventType(ce.type) === eventType
  )
  if (matchedEvents.length === 0) return undefined

  const coupleId =
    partnerId && spouseId
      ? eventType === 'marriage'
        ? buildCoupleMarriageEventId(partnerId, spouseId)
        : buildCoupleDivorceEventId(partnerId, spouseId)
      : null

  const byDeterministicId = matchedEvents.find(
    (ce) =>
      (coupleId !== null && ce.id === coupleId) ||
      ce.id === `ev-${eventType}-${otherId}` ||
      ce.id === `ev-${eventType}-partner-${otherId}`
  )
  if (byDeterministicId) return byDeterministicId

  const byDesc = matchedEvents.find((ce) => {
    const desc = ce.description?.trim() || ''
    return (
      (otherDisplayName && desc.includes(otherDisplayName)) ||
      (otherGivenName && desc.includes(otherGivenName))
    )
  })
  if (byDesc) return byDesc

  if (spouseCount === 1 && matchedEvents.length === 1) {
    return matchedEvents[0]
  }
  return undefined
}

export function matchMarriageEventOnRecord(
  ownerEvents: PersonLifeEvent[],
  otherId: string,
  otherGivenName: string,
  otherDisplayName: string,
  spouseCount: number,
  partnerId?: string,
  spouseId?: string
): PersonLifeEvent | undefined {
  return matchCoupleEventOnRecord(
    ownerEvents,
    'marriage',
    otherId,
    otherGivenName,
    otherDisplayName,
    spouseCount,
    partnerId,
    spouseId
  )
}

/** Legacy edit metadata helper; kept for mutation flows and older callers. */
export function findCoupleMarriageInfo(
  partner: PersonRecord,
  spouse: PersonRecord,
  spouseCount: number,
  clanSurname: string = ''
): CoupleMarriageInfo {
  const partnerName = resolvePersonDisplayName(partner, clanSurname)
  const spouseName = resolvePersonDisplayName(spouse, clanSurname)
  const canonicalCoupleId = buildCoupleMarriageEventId(partner.id, spouse.id)

  const onPartner = matchCoupleEventOnRecord(
    partner.events || [],
    'marriage',
    spouse.id,
    spouse.name,
    spouseName,
    spouseCount,
    partner.id,
    spouse.id
  )
  const onSpouse = matchCoupleEventOnRecord(
    spouse.events || [],
    'marriage',
    partner.id,
    partner.name,
    partnerName,
    1,
    partner.id,
    spouse.id
  )

  const primary = onPartner || onSpouse
  const structuredDate =
    onPartner?.structuredDate ?? onSpouse?.structuredDate ?? null
  const structuredPlace =
    onPartner?.structuredPlace ?? onSpouse?.structuredPlace ?? null

  return {
    dateText: structuredDate ? formatGenealogyDate(structuredDate).trim() : '',
    placeText: structuredPlace
      ? formatGenealogyPlace(structuredPlace).trim()
      : '',
    structuredDate,
    structuredPlace,
    description: primary?.description?.trim() || '',
    partnerEventId: onPartner?.id || canonicalCoupleId,
    spouseEventId: onSpouse?.id || canonicalCoupleId,
  }
}

function buildLifecycleSummary(
  type: 'marriage' | 'divorce',
  event?: PersonLifeEvent
): CoupleLifecycleEventSummary | undefined {
  if (!event) return undefined
  const structuredDate = event.structuredDate ?? null
  const structuredPlace = event.structuredPlace ?? null
  const dateText = structuredDate
    ? formatGenealogyDate(structuredDate).trim()
    : ''
  const placeText = structuredPlace
    ? formatGenealogyPlace(structuredPlace).trim()
    : ''
  const description = event.description?.trim() || ''

  const parts = [
    dateText,
    placeText,
    !dateText && !placeText ? description : '',
  ].filter(Boolean)
  if (parts.length === 0) return undefined

  return {
    type,
    label: type === 'marriage' ? '结婚' : '离婚',
    dateText,
    placeText,
    description,
    summaryText: parts.join(' · '),
  }
}

/**
 * Resolve a couple's lifecycle events from the relation-scoped index. No
 * string guessing on spouse names and no synthetic `ev-marriage-…` / `ev-divorce-…`
 * identifiers: one relation carries its own real events, rendered once.
 */
export function findCoupleLifecycleEvents(
  index: RelationEventIndex,
  relationId: string
): CoupleLifecycleEvents {
  const events = index.eventsByRelation.get(relationId) ?? []
  const resolveEvent = (
    type: 'marriage' | 'divorce'
  ): PersonLifeEvent | undefined => {
    const identity = events.find((e) => normalizeEventType(e.type) === type)
    if (!identity) return undefined
    const full = index.eventById?.get(identity.id)
    return {
      id: identity.id,
      type: type,
      structuredDate: full?.structuredDate ?? undefined,
      structuredPlace: full?.structuredPlace ?? undefined,
      description: full?.description ?? undefined,
    }
  }

  const marriage = buildLifecycleSummary('marriage', resolveEvent('marriage'))
  const divorce = buildLifecycleSummary('divorce', resolveEvent('divorce'))
  return {
    ...(marriage ? { marriage } : {}),
    ...(divorce ? { divorce } : {}),
  }
}
