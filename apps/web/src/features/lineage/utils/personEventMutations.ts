import { createEntityId } from '../../../lib/id';
import type { GenealogyDate } from '../../date-input/date.types';
import type { GenealogyPlace } from '../../place-input/place.types';
import type { PersonEventType, PersonLifeEvent, PersonRecord } from '../types';
import { normalizeEventType, normalizePersonForSave } from './personNormalization';
import type { TimelineSourceKind } from './personTimeline';

export interface UnifiedEventSubmitPayload {
  type: PersonEventType;
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  description: string;
  relationId?: string | null;
}

export type EventModalScope = 'personal' | 'couple';

export interface EventEditContext {
  mode: 'create' | 'edit';
  scope?: EventModalScope;
  sourceKind?: TimelineSourceKind;
  sourceId?: string;
  targetPersonId: string;
  spouseDisplayName?: string;
  initialEvent: UnifiedEventSubmitPayload;
  canDelete?: boolean;
}

/**
 * 将事件弹窗提交结果应用到目标人物记录（单份权威记录；夫妻事件携带 relationId）。
 */
export function applyUnifiedEventToPerson(
  targetPerson: PersonRecord,
  allPersons: PersonRecord[],
  payload: UnifiedEventSubmitPayload,
  context: EventEditContext
): Partial<PersonRecord> {
  const desc = payload.description.trim();
  const normalizedType = normalizeEventType(payload.type);

  const hasExistingBirth = Boolean(
    targetPerson.birth?.structuredDate ||
      targetPerson.birth?.structuredPlace ||
      targetPerson.birth?.summary?.trim()
  );
  if (
    context.sourceKind === 'birth' ||
    (context.mode === 'create' && normalizedType === 'birth' && !hasExistingBirth)
  ) {
    return normalizePersonForSave(
      {
        ...targetPerson,
        birth: {
          ...(targetPerson.birth || {}),
          structuredDate: payload.structuredDate ?? undefined,
          structuredPlace: payload.structuredPlace ?? undefined,
          summary: desc || undefined,
        },
      },
      allPersons
    );
  }

  const hasExistingDeath = Boolean(
    targetPerson.status === 'deceased' &&
      (targetPerson.death?.structuredDate ||
        targetPerson.death?.structuredPlace ||
        targetPerson.death?.summary?.trim())
  );
  if (
    context.sourceKind === 'death' ||
    (context.mode === 'create' && normalizedType === 'death' && !hasExistingDeath)
  ) {
    return normalizePersonForSave(
      {
        ...targetPerson,
        status: 'deceased',
        death: {
          ...(targetPerson.death || {}),
          structuredDate: payload.structuredDate ?? undefined,
          structuredPlace: payload.structuredPlace ?? undefined,
          summary: desc || undefined,
        },
      },
      allPersons
    );
  }

  if (context.sourceKind === 'burial') {
    return normalizePersonForSave(
      {
        ...targetPerson,
        status: 'deceased',
        death: {
          ...(targetPerson.death || {}),
          structuredBurialDate: payload.structuredDate ?? undefined,
          structuredBurialPlace: payload.structuredPlace ?? undefined,
          summary: desc || targetPerson.death?.summary || undefined,
        },
      },
      allPersons
    );
  }

  const existingEvents: PersonLifeEvent[] = [...(targetPerson.events || [])];
  const eventId =
    context.mode === 'edit' && context.sourceId
      ? context.sourceId
      : createEntityId('ev');

  const resolvedRelationId =
    payload.relationId ?? context.initialEvent.relationId ?? undefined;

  const nextLifeEvent: PersonLifeEvent = {
    id: eventId,
    type: normalizedType,
    structuredDate: payload.structuredDate ?? undefined,
    structuredPlace: payload.structuredPlace ?? undefined,
    description: desc || undefined,
    ...(resolvedRelationId ? { relationId: resolvedRelationId } : {}),
  };

  const idx = existingEvents.findIndex((e) => e.id === eventId);
  const nextEvents =
    idx >= 0
      ? existingEvents.map((e, i) => (i === idx ? nextLifeEvent : e))
      : [...existingEvents, nextLifeEvent];

  const normalized = normalizePersonForSave(
    {
      ...targetPerson,
      events: nextEvents,
    },
    allPersons
  );
  return {
    ...normalized,
    events: nextEvents,
  };
}

/**
 * 删除可删除的个人普通事件或夫妻婚离事件（生卒葬事件不通过时间线直接删除，ADR-0035）。
 */
export function removeUnifiedEventFromPerson(
  targetPerson: PersonRecord,
  allPersons: PersonRecord[],
  context: EventEditContext
): Partial<PersonRecord> | null {
  if (
    (context.sourceKind === 'custom_event' ||
      context.sourceKind === 'couple_event') &&
    context.sourceId
  ) {
    const nextEvents = (targetPerson.events || []).filter(
      (e) => e.id !== context.sourceId
    );
    const normalized = normalizePersonForSave(
      {
        ...targetPerson,
        events: nextEvents,
      },
      allPersons
    );
    return {
      ...normalized,
      events: nextEvents,
    };
  }

  return null;
}
