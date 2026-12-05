import { useEffect, useMemo, useRef, useState } from 'react';
import type { PersonDto } from '../api';
import {
  buildLineageGraphIndex,
  getPrimaryParent,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import { createLineageReadModel } from '../domain/lineageReadModel';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { VitalQuickEditField } from '../domain/personVitalMutations';
import type { PersonAliasRecord } from '../types';
import {
  type AliasEditContext,
  buildAliasDeleteMutation,
  buildAliasSaveMutation,
} from '../utils/personAliases';
import {
  getPersonGeneration,
  getPersonVitalEvent,
  normalizeEventType,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  buildEventDeleteMutation,
  buildEventSaveMutation,
  type EventEditContext,
  type PersonalEventItem,
  type UnifiedEventSubmitPayload,
} from '../utils/personEvents';

const EMPTY_GRAPH_INDEX = buildLineageGraphIndex({ persons: [], relations: [] });

interface UsePersonDetailControllerParams {
  projectId?: string;
  person: PersonDto | null;
  allPersons: PersonDto[];
  graphIndex?: LineageGraphIndex;
  clanSurname: string;
  onUpdatePersonAggregate: (
    id: string,
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
}

export function usePersonDetailController({
  projectId,
  person,
  allPersons,
  graphIndex,
  clanSurname,
  onUpdatePersonAggregate,
}: UsePersonDetailControllerParams) {
  const [portraitModalOpen, setPortraitModalOpen] = useState(false);
  const [eventEditContext, setEventEditContext] =
    useState<EventEditContext | null>(null);
  const [vitalQuickEditField, setVitalQuickEditField] =
    useState<VitalQuickEditField>(null);

  const prevPersonIdRef = useRef<string | null>(null);
  const personId = person?.id ?? null;
  const effectiveGraphIndex = graphIndex ?? EMPTY_GRAPH_INDEX;

  useEffect(() => {
    if (!personId) {
      prevPersonIdRef.current = null;
      setPortraitModalOpen(false);
      setEventEditContext(null);
      setVitalQuickEditField(null);
      return;
    }

    if (prevPersonIdRef.current !== personId) {
      prevPersonIdRef.current = personId;
      setPortraitModalOpen(false);
      setEventEditContext(null);
      setVitalQuickEditField(null);
    }
  }, [personId]);

  const readModel = useMemo(
    () =>
      createLineageReadModel(
        allPersons,
        effectiveGraphIndex,
        clanSurname,
        projectId,
      ),
    [allPersons, effectiveGraphIndex, clanSurname, projectId],
  );

  const display = useMemo(
    () => (personId ? readModel.getDisplay(personId) : null),
    [readModel, personId],
  );

  const displayName = display?.displayName ?? '';
  const romanizedDisplay = display?.romanizedDisplay ?? '';
  const relationshipSubtitle = display?.relationshipSubtitle ?? '';
  const rankBadge = personId
    ? readModel.getRankLabel(personId) ||
      (readModel.isAttachedSpouse(personId) ? '配' : '')
    : '';
  const aliasItems = useMemo(() => display?.aliasItems ?? [], [display]);

  const familyModel = useMemo(
    () => (personId ? readModel.getFamilyUnits(personId) : null),
    [readModel, personId],
  );

  const personalEvents = useMemo(
    () => (personId ? readModel.getPersonalEvents(personId) : []),
    [readModel, personId],
  );

  const isRoot = useMemo(() => {
    if (!person) return false;
    const generation = getPersonGeneration(person.id, effectiveGraphIndex);
    const baseGen = Math.max(1, effectiveGraphIndex.startGeneration || 1);
    return graphIndex
      ? generation <= baseGen && !getPrimaryParent(graphIndex, person.id)
      : generation <= baseGen;
  }, [person, graphIndex, effectiveGraphIndex]);

  const eventTargetDisplayName = useMemo(() => {
    if (!person) return '';
    if (eventEditContext && eventEditContext.targetPersonId !== person.id) {
      const target =
        allPersons.find((p) => p.id === eventEditContext.targetPersonId) ||
        person;
      return resolvePersonDisplayName(target, clanSurname, effectiveGraphIndex);
    }
    return displayName;
  }, [person, eventEditContext, allPersons, clanSurname, effectiveGraphIndex, displayName]);

  const openVitalBirthEventModal = () => {
    if (!person) return;
    const birthEv = getPersonVitalEvent(person, 'birth');
    const hasBirth = Boolean(
      birthEv?.structuredDate ||
        birthEv?.structuredPlace ||
        birthEv?.description,
    );
    setEventEditContext({
      mode: hasBirth ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: birthEv?.id,
      targetPersonId: person.id,
      canDelete: hasBirth,
      initialEvent: {
        type: 'birth',
        structuredDate: birthEv?.structuredDate ?? null,
        structuredPlace: birthEv?.structuredPlace ?? null,
        description: birthEv?.description ?? '',
      },
    });
  };

  const openVitalDeathEventModal = () => {
    if (!person) return;
    const deathEv = getPersonVitalEvent(person, 'death');
    const isDeceased = !person.isLiving;
    setEventEditContext({
      mode: isDeceased || Boolean(deathEv) ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: deathEv?.id,
      targetPersonId: person.id,
      canDelete: isDeceased,
      initialEvent: {
        type: 'death',
        structuredDate: deathEv?.structuredDate ?? null,
        structuredPlace: deathEv?.structuredPlace ?? null,
        description: deathEv?.description ?? '',
      },
    });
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
        type: '',
        structuredDate: null,
        structuredPlace: null,
        description: '',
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
    spouseDisplayName: string,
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
        subType: ev.subType ?? null,
        structuredDate: ev.structuredDate,
        structuredPlace: ev.structuredPlace,
        description: ev.description,
        relationId: ev.relationId,
      },
    });
  };

  const openEditPersonalEventModal = (ev: PersonalEventItem) => {
    if (!person) return;
    setEventEditContext({
      mode: 'edit',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: ev.sourceId,
      targetPersonId: person.id,
      canDelete: true,
      initialEvent: {
        type: normalizeEventType(ev.eventType),
        subType: ev.subType ?? null,
        structuredDate: ev.structuredDate ?? null,
        structuredPlace: ev.structuredPlace ?? null,
        description: ev.description || '',
        visibility: ev.visibility,
        metadata: ev.metadata ?? null,
      },
    });
  };

  const handleUnifiedEventSubmit = async (
    ctx: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const mutation = buildEventSaveMutation(target, payload, ctx);
    const ok = await onUpdatePersonAggregate(target.id, mutation);
    if (ok !== false) {
      setEventEditContext(null);
    }
  };

  const handleUnifiedEventDelete = async (ctx: EventEditContext) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const mutation = buildEventDeleteMutation(target, ctx);
    if (!mutation) {
      setEventEditContext(null);
      return;
    }
    const ok = await onUpdatePersonAggregate(target.id, mutation);
    if (ok !== false) {
      setEventEditContext(null);
    }
  };

  const handleAliasSave = async (
    ctx: AliasEditContext,
    nextAlias: PersonAliasRecord,
  ): Promise<boolean> => {
    if (!person) return false;
    const result = await onUpdatePersonAggregate(
      person.id,
      buildAliasSaveMutation(ctx, nextAlias),
    );
    return result !== false;
  };

  const handleAliasDelete = async (ctx: AliasEditContext): Promise<boolean> => {
    if (!person) return false;
    const mutation = buildAliasDeleteMutation(ctx);
    if (!mutation) return true;
    const result = await onUpdatePersonAggregate(person.id, mutation);
    return result !== false;
  };

  return {
    effectiveGraphIndex,
    header: {
      displayName,
      romanizedDisplay,
      relationshipSubtitle,
      rankBadge,
      isRoot,
    },
    vitals: {
      quickEditField: vitalQuickEditField,
      openEdit: setVitalQuickEditField,
      closeEdit: () => setVitalQuickEditField(null),
      openBirthEvent: openVitalBirthEventModal,
      openDeathEvent: openVitalDeathEventModal,
    },
    events: {
      items: personalEvents,
      editContext: eventEditContext,
      targetDisplayName: eventTargetDisplayName,
      closeEdit: () => setEventEditContext(null),
      openCreate: openCreateEventModal,
      openEditPersonal: openEditPersonalEventModal,
      openEditCouple: openEditCoupleEventModal,
      submit: handleUnifiedEventSubmit,
      remove: handleUnifiedEventDelete,
    },
    aliases: {
      items: aliasItems,
      save: handleAliasSave,
      remove: handleAliasDelete,
    },
    family: {
      model: familyModel,
    },
    portrait: {
      open: portraitModalOpen,
      setOpen: setPortraitModalOpen,
    },
  };
}
