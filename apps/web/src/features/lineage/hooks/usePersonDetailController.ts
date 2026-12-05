import { useEffect, useMemo, useRef, useState } from 'react';
import { createEntityId } from '../../../lib/id';
import {
  buildLineageGraphIndex,
  getPrimaryParent,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import { createLineageReadModel } from '../domain/lineageReadModel';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { VitalQuickEditField } from '../domain/personVitalMutations';
import type { PersonAliasRecord, PersonRecord } from '../types';
import {
  type AliasEditContext,
  applyAliasDelete,
  applyAliasSave,
} from '../utils/personAliases';
import { resolvePersonDisplayName } from '../utils/personDisplay';
import {
  type EventEditContext,
  type PersonalEventItem,
  removePersonEvent,
  type UnifiedEventSubmitPayload,
  upsertPersonEvent,
} from '../utils/personEvents';
import { normalizeEventType, normalizePersonForSave } from '../utils/personNormalization';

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
    () => createLineageReadModel(allPersons, effectiveGraphIndex, clanSurname),
    [allPersons, effectiveGraphIndex, clanSurname],
  );

  const display = useMemo(
    () => (personId ? readModel.getDisplay(personId) : null),
    [readModel, personId],
  );

  const displayName = display?.displayName ?? '';
  const romanizedDisplay = display?.romanizedDisplay ?? '';
  const relationshipSubtitle = display?.relationshipSubtitle ?? '';
  const headerBirthLine = display?.headerBirthLine ?? '';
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
    return graphIndex
      ? person.generation === 1 && !getPrimaryParent(graphIndex, person.id)
      : person.generation === 1;
  }, [person, graphIndex]);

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
    const hasBirth = Boolean(
      person.birth?.structuredDate ||
        person.birth?.structuredPlace ||
        person.birth?.summary,
    );
    setEventEditContext({
      mode: hasBirth ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      targetPersonId: person.id,
      canDelete: hasBirth,
      initialEvent: {
        type: 'birth',
        structuredDate: person.birth?.structuredDate ?? null,
        structuredPlace: person.birth?.structuredPlace ?? null,
        description: person.birth?.summary ?? '',
      },
    });
  };

  const openVitalDeathEventModal = () => {
    if (!person) return;
    const isDeceased = person.status === 'deceased';
    setEventEditContext({
      mode: isDeceased ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      targetPersonId: person.id,
      canDelete: isDeceased,
      initialEvent: {
        type: 'death',
        structuredDate: person.death?.structuredDate ?? null,
        structuredPlace: person.death?.structuredPlace ?? null,
        description: person.death?.summary ?? '',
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

    if (payload.type === 'birth') {
      const summary = payload.description.trim() || undefined;
      const nextBirth =
        payload.structuredDate || payload.structuredPlace || summary
          ? {
              structuredDate: payload.structuredDate ?? undefined,
              structuredPlace: payload.structuredPlace ?? undefined,
              summary,
            }
          : undefined;
      const normalized = normalizePersonForSave(
        { ...target, birth: nextBirth },
        allPersons,
      );
      onUpdatePerson(target.id, { ...normalized, birth: nextBirth });
      setEventEditContext(null);
      return;
    }

    if (payload.type === 'death') {
      const summary = payload.description.trim() || undefined;
      const nextDeath =
        payload.structuredDate || payload.structuredPlace || summary
          ? {
              ...target.death,
              structuredDate: payload.structuredDate ?? undefined,
              structuredPlace: payload.structuredPlace ?? undefined,
              summary,
            }
          : target.death;
      const normalized = normalizePersonForSave(
        { ...target, status: 'deceased', death: nextDeath },
        allPersons,
      );
      onUpdatePerson(target.id, {
        ...normalized,
        status: 'deceased',
        death: nextDeath,
      });
      setEventEditContext(null);
      return;
    }

    const updates = upsertPersonEvent(target, allPersons, payload, ctx);
    onUpdatePerson(target.id, updates);
    setEventEditContext(null);
  };

  const handleUnifiedEventDelete = (ctx: EventEditContext) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;

    if (ctx.initialEvent.type === 'birth') {
      const normalized = normalizePersonForSave(
        { ...target, birth: undefined },
        allPersons,
      );
      onUpdatePerson(target.id, { ...normalized, birth: undefined });
      setEventEditContext(null);
      return;
    }

    if (ctx.initialEvent.type === 'death') {
      const normalized = normalizePersonForSave(
        { ...target, status: 'living', death: undefined },
        allPersons,
      );
      onUpdatePerson(target.id, {
        ...normalized,
        status: 'living',
        death: undefined,
      });
      setEventEditContext(null);
      return;
    }

    const updates = removePersonEvent(target, allPersons, ctx);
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
    nextAlias: PersonAliasRecord,
  ) => {
    if (!person) return;
    onUpdatePerson(person.id, applyAliasSave(person, ctx, nextAlias));
  };

  const handleAliasDelete = (ctx: AliasEditContext) => {
    if (!person) return;
    onUpdatePerson(person.id, applyAliasDelete(person, ctx));
  };

  return {
    effectiveGraphIndex,
    header: {
      displayName,
      romanizedDisplay,
      relationshipSubtitle,
      headerBirthLine,
      rankBadge,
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
