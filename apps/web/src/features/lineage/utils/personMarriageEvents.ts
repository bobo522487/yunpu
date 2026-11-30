import { formatGenealogyDate } from '../../date-input';
import type { GenealogyDate } from '../../date-input/date.types';
import { formatGenealogyPlace } from '../../place-input';
import type { GenealogyPlace } from '../../place-input/place.types';
import type { PersonLifeEvent, PersonRecord } from '../types';
import { resolvePersonDisplayName } from './personDisplay';
import { normalizeEventType } from './personNormalization';

export interface CoupleMarriageInfo {
  dateText: string;
  placeText: string;
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  description: string;
  partnerEventId: string;
  spouseEventId: string;
}

export interface CoupleLifecycleEventSummary {
  type: 'marriage' | 'divorce';
  label: '结婚' | '离婚';
  dateText: string;
  placeText: string;
  description: string;
  summaryText: string;
}

export interface CoupleLifecycleEvents {
  marriage?: CoupleLifecycleEventSummary;
  divorce?: CoupleLifecycleEventSummary;
}

export function buildCoupleMarriageEventId(
  partnerId: string,
  spouseId: string
): string {
  return `ev-marriage-${partnerId}-${spouseId}`;
}

export function buildCoupleDivorceEventId(
  partnerId: string,
  spouseId: string
): string {
  return `ev-divorce-${partnerId}-${spouseId}`;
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
  );
  if (matchedEvents.length === 0) return undefined;

  const coupleId =
    partnerId && spouseId
      ? eventType === 'marriage'
        ? buildCoupleMarriageEventId(partnerId, spouseId)
        : buildCoupleDivorceEventId(partnerId, spouseId)
      : null;

  const byDeterministicId = matchedEvents.find(
    (ce) =>
      (coupleId !== null && ce.id === coupleId) ||
      ce.id === `ev-${eventType}-${otherId}` ||
      ce.id === `ev-${eventType}-partner-${otherId}`
  );
  if (byDeterministicId) return byDeterministicId;

  const byDesc = matchedEvents.find((ce) => {
    const desc = ce.description?.trim() || '';
    return (
      (otherDisplayName && desc.includes(otherDisplayName)) ||
      (otherGivenName && desc.includes(otherGivenName))
    );
  });
  if (byDesc) return byDesc;

  if (spouseCount === 1 && matchedEvents.length === 1) {
    return matchedEvents[0];
  }
  return undefined;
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
  );
}

export function findCoupleMarriageInfo(
  partner: PersonRecord,
  spouse: PersonRecord,
  spouseCount: number,
  clanSurname: string = ''
): CoupleMarriageInfo {
  const partnerName = resolvePersonDisplayName(partner, clanSurname);
  const spouseName = resolvePersonDisplayName(spouse, clanSurname);
  const canonicalCoupleId = buildCoupleMarriageEventId(partner.id, spouse.id);

  const onPartner = matchCoupleEventOnRecord(
    partner.events || [],
    'marriage',
    spouse.id,
    spouse.name,
    spouseName,
    spouseCount,
    partner.id,
    spouse.id
  );
  const onSpouse = matchCoupleEventOnRecord(
    spouse.events || [],
    'marriage',
    partner.id,
    partner.name,
    partnerName,
    1,
    partner.id,
    spouse.id
  );

  const primary = onPartner || onSpouse;
  const structuredDate =
    onPartner?.structuredDate ?? onSpouse?.structuredDate ?? null;
  const structuredPlace =
    onPartner?.structuredPlace ?? onSpouse?.structuredPlace ?? null;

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
  };
}

function buildLifecycleSummary(
  type: 'marriage' | 'divorce',
  onPartner?: PersonLifeEvent,
  onSpouse?: PersonLifeEvent
): CoupleLifecycleEventSummary | undefined {
  const primary = onPartner || onSpouse;
  if (!primary) return undefined;

  const structuredDate =
    onPartner?.structuredDate ?? onSpouse?.structuredDate ?? null;
  const structuredPlace =
    onPartner?.structuredPlace ?? onSpouse?.structuredPlace ?? null;
  const dateText = structuredDate
    ? formatGenealogyDate(structuredDate).trim()
    : '';
  const placeText = structuredPlace
    ? formatGenealogyPlace(structuredPlace).trim()
    : '';
  const description =
    onPartner?.description?.trim() || onSpouse?.description?.trim() || '';

  const parts = [
    dateText,
    placeText,
    !dateText && !placeText ? description : '',
  ].filter(Boolean);

  if (parts.length === 0) return undefined;

  return {
    type,
    label: type === 'marriage' ? '结婚' : '离婚',
    dateText,
    placeText,
    description,
    summaryText: parts.join(' · '),
  };
}

export function findCoupleLifecycleEvents(
  partner: PersonRecord,
  spouse: PersonRecord,
  spouseCount: number,
  clanSurname: string = ''
): CoupleLifecycleEvents {
  const partnerName = resolvePersonDisplayName(partner, clanSurname);
  const spouseName = resolvePersonDisplayName(spouse, clanSurname);

  const marriageOnPartner = matchCoupleEventOnRecord(
    partner.events || [],
    'marriage',
    spouse.id,
    spouse.name,
    spouseName,
    spouseCount,
    partner.id,
    spouse.id
  );
  const marriageOnSpouse = matchCoupleEventOnRecord(
    spouse.events || [],
    'marriage',
    partner.id,
    partner.name,
    partnerName,
    1,
    partner.id,
    spouse.id
  );

  const divorceOnPartner = matchCoupleEventOnRecord(
    partner.events || [],
    'divorce',
    spouse.id,
    spouse.name,
    spouseName,
    spouseCount,
    partner.id,
    spouse.id
  );
  const divorceOnSpouse = matchCoupleEventOnRecord(
    spouse.events || [],
    'divorce',
    partner.id,
    partner.name,
    partnerName,
    1,
    partner.id,
    spouse.id
  );

  const marriage = buildLifecycleSummary(
    'marriage',
    marriageOnPartner,
    marriageOnSpouse
  );
  const divorce = buildLifecycleSummary(
    'divorce',
    divorceOnPartner,
    divorceOnSpouse
  );

  return {
    ...(marriage ? { marriage } : {}),
    ...(divorce ? { divorce } : {}),
  };
}
