import { useEffect, useMemo, useRef, useState } from 'react';
import { createEntityId } from '../../../lib/id';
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
  onUpdatePersonAggregate: (id: string, mutation: PersonAggregateMutation) => void;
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
  const [aliasEditContext, setAliasEditContext] =
    useState<AliasEditContext | null>(null);

  const [vitalsExpanded, setVitalsExpanded] = useState(true);
  const [personalEventsExpanded, setPersonalEventsExpanded] = useState(true);
  const [otherInfoExpanded, setOtherInfoExpanded] = useState(true);
  const [familyExpanded, setFamilyExpanded] = useState(true);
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
  const headerBirthLine = display?.headerBirthLine ?? '';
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
    return graphIndex
      ? generation === 1 && !getPrimaryParent(graphIndex, person.id)
      : generation === 1;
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

  const openCreateCoupleEventModal = (
    relationId: string,
    spouseDisplayName: string,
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

  const handleUnifiedEventSubmit = (
    ctx: EventEditContext,
    payload: UnifiedEventSubmitPayload,
  ) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const mutation = buildEventSaveMutation(target, payload, ctx);
    onUpdatePersonAggregate(target.id, mutation);
    setEventEditContext(null);
  };

  const handleUnifiedEventDelete = (ctx: EventEditContext) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const mutation = buildEventDeleteMutation(target, ctx);
    if (mutation) {
      onUpdatePersonAggregate(target.id, mutation);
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
    nextAlias: PersonAliasRecord,
  ) => {
    if (!person) return;
    onUpdatePersonAggregate(person.id, buildAliasSaveMutation(ctx, nextAlias));
  };

  const handleAliasDelete = (ctx: AliasEditContext) => {
    if (!person) return;
    const mutation = buildAliasDeleteMutation(ctx);
    if (mutation) {
      onUpdatePersonAggregate(person.id, mutation);
    }
  };

  return {
    effectiveGraphIndex,
    header: {
      displayName,
      romanizedDisplay,
      relationshipSubtitle,
      headerBirthLine,
      isRoot,
    },
    vitals: {
      expanded: vitalsExpanded,
      toggle: () => setVitalsExpanded((prev) => !prev),
      quickEditField: vitalQuickEditField,
      openEdit: setVitalQuickEditField,
      closeEdit: () => setVitalQuickEditField(null),
      openBirthEvent: openVitalBirthEventModal,
      openDeathEvent: openVitalDeathEventModal,
    },
    events: {
      items: personalEvents,
      expanded: personalEventsExpanded,
      toggle: () => setPersonalEventsExpanded((prev) => !prev),
      editContext: eventEditContext,
      targetDisplayName: eventTargetDisplayName,
      closeEdit: () => setEventEditContext(null),
      openCreate: openCreateEventModal,
      openEditPersonal: openEditPersonalEventModal,
      openCreateCouple: openCreateCoupleEventModal,
      openEditCouple: openEditCoupleEventModal,
      submit: handleUnifiedEventSubmit,
      remove: handleUnifiedEventDelete,
    },
    aliases: {
      items: aliasItems,
      expanded: otherInfoExpanded,
      toggle: () => setOtherInfoExpanded((prev) => !prev),
      editContext: aliasEditContext,
      closeEdit: () => setAliasEditContext(null),
      openCreate: openCreateAliasModal,
      openEdit: openEditAliasModal,
      save: handleAliasSave,
      remove: handleAliasDelete,
    },
    family: {
      model: familyModel,
      expanded: familyExpanded,
      toggle: () => setFamilyExpanded((prev) => !prev),
    },
    portrait: {
      open: portraitModalOpen,
      setOpen: setPortraitModalOpen,
    },
    deleteBar: {
      confirming: confirmDeleteSelf,
      startConfirm: () => setConfirmDeleteSelf(true),
      cancelConfirm: () => setConfirmDeleteSelf(false),
    },
  };
}
