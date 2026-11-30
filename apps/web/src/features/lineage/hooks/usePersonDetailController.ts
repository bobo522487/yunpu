import { useEffect, useMemo, useRef, useState } from 'react';
import { createEntityId } from '../../../lib/id';
import {
  applyAliasDelete,
  applyAliasSave,
} from '../domain/personDetailActions';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import {
  type CoupleLifecycleEventSummary,
  derivePersonFamilyModel,
} from '../domain/personFamilyModel';
import type { PersonAliasRecord, PersonRecord } from '../types';
import {
  getPersonAliasItems,
  normalizeEventType,
} from '../utils/personHelpers';
import {
  applyUnifiedEventToPerson,
  buildPersonTimelineEvents,
  type EventEditContext,
  formatHeaderBirthLine,
  type PersonTimelineEvent,
  removeUnifiedEventFromPerson,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
  resolveRomanizedDisplayName,
  type UnifiedEventSubmitPayload,
} from '../utils/personTimeline';
import type { AliasEditContext } from '../components/PersonAliasModal';
import type { VitalQuickEditField } from '../components/PersonVitalEditModal';

const EMPTY_GRAPH_INDEX = buildLineageGraphIndex({ persons: [], relations: [] });

interface UsePersonDetailControllerParams {
  person: PersonRecord | null;
  allPersons: PersonRecord[];
  graphIndex?: LineageGraphIndex;
  clanSurname: string;
  onUpdatePerson: (id: string, updates: Partial<PersonRecord>) => void;
}

export function usePersonDetailController({
  person,
  allPersons,
  graphIndex,
  clanSurname,
  onUpdatePerson,
}: UsePersonDetailControllerParams) {
  const [portraitModalOpen, setPortraitModalOpen] = useState(false);
  const [eventEditContext, setEventEditContext] =
    useState<EventEditContext | null>(null);
  const [vitalQuickEditField, setVitalQuickEditField] =
    useState<VitalQuickEditField>(null);
  const [aliasEditContext, setAliasEditContext] =
    useState<AliasEditContext | null>(null);

  const [vitalsExpanded, setVitalsExpanded] = useState(true);
  const [otherInfoExpanded, setOtherInfoExpanded] = useState(true);
  const [familyExpanded, setFamilyExpanded] = useState(true);
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [confirmDeleteSelf, setConfirmDeleteSelf] = useState(false);

  const prevPersonIdRef = useRef<string | null>(null);
  const personId = person?.id ?? null;
  const effectiveGraphIndex = graphIndex ?? EMPTY_GRAPH_INDEX;

  useEffect(() => {
    if (!personId) {
      prevPersonIdRef.current = null;
      setPortraitModalOpen(false);
      setEventEditContext(null);
      setVitalQuickEditField(null);
      setAliasEditContext(null);
      setConfirmDeleteSelf(false);
      return;
    }

    if (prevPersonIdRef.current !== personId) {
      prevPersonIdRef.current = personId;
      setPortraitModalOpen(false);
      setEventEditContext(null);
      setVitalQuickEditField(null);
      setAliasEditContext(null);
      setConfirmDeleteSelf(false);
    }
  }, [personId]);

  const displayName = useMemo(
    () =>
      person
        ? resolvePersonDisplayName(person, clanSurname, effectiveGraphIndex)
        : '',
    [person, clanSurname, effectiveGraphIndex]
  );

  const romanizedDisplay = useMemo(
    () => (person ? resolveRomanizedDisplayName(person) : ''),
    [person]
  );

  const relationshipSubtitle = useMemo(
    () =>
      person
        ? resolvePersonRelationshipHeader(person, allPersons, effectiveGraphIndex)
        : '',
    [person, allPersons, effectiveGraphIndex]
  );

  const headerBirthLine = useMemo(
    () => (person ? formatHeaderBirthLine(person) : ''),
    [person]
  );

  const familyModel = useMemo(
    () =>
      person
        ? derivePersonFamilyModel(person, allPersons, clanSurname, effectiveGraphIndex)
        : null,
    [person, allPersons, clanSurname, effectiveGraphIndex]
  );

  const timelineEvents = useMemo(
    () =>
      person
        ? buildPersonTimelineEvents(person, allPersons, clanSurname, effectiveGraphIndex)
        : [],
    [person, allPersons, clanSurname, effectiveGraphIndex]
  );

  const aliasItems = useMemo(
    () => (person ? getPersonAliasItems(person) : []),
    [person]
  );

  const openVitalBirthEventModal = () => {
    if (!person) return;
    setVitalQuickEditField('birth');
  };

  const openVitalDeathEventModal = () => {
    if (!person) return;
    setVitalQuickEditField('death');
  };

  const openCreateEventModal = () => {
    if (!person) return;
    setEventEditContext({
      mode: 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      targetPersonId: person.id,
      canDelete: false,
      initialEvent: {
        type: 'career',
        structuredDate: null,
        structuredPlace: null,
        description: '',
      },
    });
  };

  const openCreateCoupleEventModal = (
    relationId: string,
    spouseDisplayName: string
  ) => {
    if (!person) return;
    setEventEditContext({
      mode: 'create',
      scope: 'couple',
      sourceKind: 'couple_event',
      targetPersonId: person.id,
      spouseDisplayName,
      canDelete: false,
      initialEvent: {
        type: 'marriage',
        structuredDate: null,
        structuredPlace: null,
        description: '',
        relationId,
      },
    });
  };

  const resolveCoupleEventTargetId = (eventId?: string) => {
    if (!person) return '';
    if (!eventId || person.events?.some((e) => e.id === eventId)) {
      return person.id;
    }
    return (
      allPersons.find((p) => p.events?.some((e) => e.id === eventId))?.id ??
      person.id
    );
  };

  const openEditCoupleEventModal = (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string
  ) => {
    if (!person) return;
    setEventEditContext({
      mode: 'edit',
      scope: 'couple',
      sourceKind: 'couple_event',
      sourceId: ev.id,
      targetPersonId: resolveCoupleEventTargetId(ev.id),
      spouseDisplayName,
      canDelete: true,
      initialEvent: {
        type: ev.type,
        structuredDate: ev.structuredDate,
        structuredPlace: ev.structuredPlace,
        description: ev.description,
        relationId: ev.relationId,
      },
    });
  };

  const openEditTimelineEventModal = (ev: PersonTimelineEvent) => {
    if (!person) return;

    // 生卒葬统一复用基本资料生卒弹窗，不走通用 4 字段事件弹窗（ADR-0035）
    if (ev.sourceKind === 'birth') {
      setVitalQuickEditField('birth');
      return;
    }
    if (ev.sourceKind === 'death') {
      setVitalQuickEditField('death');
      return;
    }
    if (ev.sourceKind === 'burial') {
      setVitalQuickEditField('burial');
      return;
    }
    if (ev.sourceKind === 'child_birth' || ev.isReadOnly) {
      return;
    }

    const resolvedDate =
      ev.structuredDate ??
      (ev.dateText
        ? {
            schemaVersion: 1 as const,
            kind: 'phrase' as const,
            originalText: ev.dateText,
          }
        : null);

    const resolvedPlace =
      ev.structuredPlace ??
      (ev.placeText
        ? {
            schemaVersion: 1 as const,
            kind: 'phrase' as const,
            originalText: ev.placeText,
          }
        : null);

    const isCouple = ev.sourceKind === 'couple_event';

    setEventEditContext({
      mode: 'edit',
      scope: isCouple ? 'couple' : 'personal',
      sourceKind: ev.sourceKind,
      sourceId: ev.sourceId,
      targetPersonId: isCouple ? resolveCoupleEventTargetId(ev.sourceId) : person.id,
      spouseDisplayName: isCouple ? ev.relatedPerson?.displayName : undefined,
      canDelete: true,
      initialEvent: {
        type: normalizeEventType(ev.eventType),
        structuredDate: resolvedDate,
        structuredPlace: resolvedPlace,
        description: ev.description || '',
        ...(ev.relationId ? { relationId: ev.relationId } : {}),
      },
    });
  };

  const handleUnifiedEventSubmit = (
    ctx: EventEditContext,
    payload: UnifiedEventSubmitPayload
  ) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const updates = applyUnifiedEventToPerson(target, allPersons, payload, ctx);
    onUpdatePerson(target.id, updates);
    setEventEditContext(null);
  };

  const handleUnifiedEventDelete = (ctx: EventEditContext) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const updates = removeUnifiedEventFromPerson(target, allPersons, ctx);
    if (updates) {
      onUpdatePerson(target.id, updates);
    }
    setEventEditContext(null);
  };

  const openCreateAliasModal = () => {
    setAliasEditContext({
      mode: 'create',
      initialAlias: {
        id: createEntityId('alias'),
        type: '',
        surname: '',
        name: '',
      },
    });
  };

  const openEditAliasModal = (item: PersonAliasRecord, index: number) => {
    setAliasEditContext({
      mode: 'edit',
      index,
      initialAlias: item,
    });
  };

  const handleAliasSave = (
    ctx: AliasEditContext,
    nextAlias: PersonAliasRecord
  ) => {
    if (!person) return;
    onUpdatePerson(person.id, applyAliasSave(person, ctx, nextAlias));
  };

  const handleAliasDelete = (ctx: AliasEditContext) => {
    if (!person) return;
    onUpdatePerson(person.id, applyAliasDelete(person, ctx));
  };

  return {
    portraitModalOpen,
    setPortraitModalOpen,
    eventEditContext,
    setEventEditContext,
    vitalQuickEditField,
    setVitalQuickEditField,
    aliasEditContext,
    setAliasEditContext,
    vitalsExpanded,
    setVitalsExpanded,
    otherInfoExpanded,
    setOtherInfoExpanded,
    familyExpanded,
    setFamilyExpanded,
    timelineExpanded,
    setTimelineExpanded,
    confirmDeleteSelf,
    setConfirmDeleteSelf,
    displayName,
    romanizedDisplay,
    relationshipSubtitle,
    headerBirthLine,
    familyModel,
    timelineEvents,
    aliasItems,
    openVitalBirthEventModal,
    openVitalDeathEventModal,
    openCreateEventModal,
    openCreateCoupleEventModal,
    openEditCoupleEventModal,
    openEditTimelineEventModal,
    handleUnifiedEventSubmit,
    handleUnifiedEventDelete,
    openCreateAliasModal,
    openEditAliasModal,
    handleAliasSave,
    handleAliasDelete,
  };
}
