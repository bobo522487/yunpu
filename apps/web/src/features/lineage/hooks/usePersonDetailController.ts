import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  PersonDto,
  UpdatePersonAttributeInput,
} from '../api';
import type { LifecycleEventSlotType } from '../components/PersonEventsSection';
import type { SpouseOption } from '../components/PersonEventSubView';
import {
  buildLineageGraphIndex,
  getPrimaryParent,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import { createLineageReadModel } from '../domain/lineageReadModel';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import { generatePersonBiography } from '../domain/personBiographyGenerator';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import {
  INITIAL_PERSON_DETAIL_SUB_VIEW,
  personDetailSubViewReducer,
  resolvePersonDetailSubViewTitle,
} from '../domain/personDetailSubView';
import { buildBiographySaveMutation } from '../domain/personVitalMutations';
import type { PersonAliasRecord } from '../types';
import {
  type AliasEditContext,
  buildAliasDeleteMutation,
  buildAliasSaveMutation,
} from '../utils/personAliases';
import {
  buildAttributeCreateMutation,
  buildAttributeDeleteMutation,
  buildAttributeUpdateMutation,
} from '../utils/personAttributes';
import {
  formatPersonLifespan,
  getPersonAvatarUrl,
  getPersonGender,
  getPersonGeneration,
  normalizeEventType,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  buildEventDeleteMutation,
  buildEventSaveMutation,
  buildLifecycleEventEditContext,
  type EventEditContext,
  type PersonalEventItem,
  type UnifiedEventSubmitPayload,
  validatePersonEventWriteForPerson,
} from '../utils/personEvents';

const EMPTY_GRAPH_INDEX = buildLineageGraphIndex({ persons: [], relations: [] });

interface UsePersonDetailControllerParams {
  projectId?: string;
  person: PersonDto | null;
  allPersons: PersonDto[];
  graphIndex?: LineageGraphIndex;
  clanSurname: string;
  attributes?: readonly PersonAttributeDto[];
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
  attributes: personAttributes = [],
  onUpdatePersonAggregate,
}: UsePersonDetailControllerParams) {
  const [portraitModalOpen, setPortraitModalOpen] = useState(false);
  const [subView, dispatchSubView] = useReducer(
    personDetailSubViewReducer,
    INITIAL_PERSON_DETAIL_SUB_VIEW,
  );
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const eventEditContext = subView.kind === 'event' ? subView.context : null;
  const attributeModalContext =
    subView.kind === 'attribute' ? subView.context : null;
  const subViewTitle = resolvePersonDetailSubViewTitle(subView);

  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  const prevPersonIdRef = useRef<string | null>(null);
  const personId = person?.id ?? null;
  const effectiveGraphIndex = graphIndex ?? EMPTY_GRAPH_INDEX;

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

  const spouseOptions = useMemo<SpouseOption[]>(() => {
    if (!familyModel) return [];
    const options: SpouseOption[] = [];
    for (const spouse of familyModel.spouses) {
      if (!spouse.relationId || !spouse.displayName) continue;
      options.push({
        relationId: spouse.relationId,
        spouseName: spouse.displayName,
      });
    }
    return options;
  }, [familyModel]);

  const personalEvents = useMemo(
    () => (personId ? readModel.getPersonalEvents(personId) : []),
    [readModel, personId],
  );

  const autoBiography = useMemo(() => {
    if (!person) return '';
    return generatePersonBiography(person, allPersons, effectiveGraphIndex, {
      clanSurname,
    });
  }, [person, allPersons, effectiveGraphIndex, clanSurname]);

  const displayedBiography = person?.biography?.trim() || autoBiography;

  useEffect(() => {
    if (!personId) {
      prevPersonIdRef.current = null;
      setPortraitModalOpen(false);
      dispatchSubView({ type: 'RESET_FOR_PERSON' });
      setDeleteDialogOpen(false);
      setSavingBio(false);
      setBioDraft('');
      return;
    }

    if (prevPersonIdRef.current !== personId) {
      prevPersonIdRef.current = personId;
      setPortraitModalOpen(false);
      dispatchSubView({ type: 'RESET_FOR_PERSON' });
      setDeleteDialogOpen(false);
      setSavingBio(false);
      setBioDraft(displayedBiography);
    }
  }, [personId, displayedBiography]);

  useEffect(() => {
    if (!savingBio) {
      setBioDraft(displayedBiography);
    }
  }, [displayedBiography, savingBio]);

  const isRoot = useMemo(() => {
    if (!person) return false;
    const generation = getPersonGeneration(person.id, effectiveGraphIndex);
    const baseGen = Math.max(1, effectiveGraphIndex.startGeneration || 1);
    return graphIndex
      ? generation <= baseGen && !getPrimaryParent(graphIndex, person.id)
      : generation <= baseGen;
  }, [person, graphIndex, effectiveGraphIndex]);

  const eventTargetPerson = useMemo(() => {
    if (!person) return null;
    if (eventEditContext && eventEditContext.targetPersonId !== person.id) {
      return (
        allPersons.find((p) => p.id === eventEditContext.targetPersonId) ??
        person
      );
    }
    return person;
  }, [person, eventEditContext, allPersons]);

  const eventTargetDisplayName = useMemo(() => {
    if (!person) return '';
    if (eventTargetPerson && eventTargetPerson.id !== person.id) {
      return resolvePersonDisplayName(
        eventTargetPerson,
        clanSurname,
        effectiveGraphIndex,
      );
    }
    return displayName;
  }, [
    person,
    eventTargetPerson,
    clanSurname,
    effectiveGraphIndex,
    displayName,
  ]);

  const commitBio = async (overrideDraft?: string) => {
    if (!person || savingBio) return;
    const nextDraft = overrideDraft ?? bioDraft;
    const mutation = buildBiographySaveMutation(
      person,
      nextDraft,
      autoBiography,
    );
    if (!mutation) {
      return;
    }
    setSavingBio(true);
    try {
      await onUpdatePersonAggregate(person.id, mutation);
    } finally {
      setSavingBio(false);
    }
  };

  const regenerateBioDraft = async () => {
    if (!person || savingBio) return;
    setBioDraft(autoBiography);
    await commitBio(autoBiography);
  };

  const openCreateLifecycleEvent = (type: LifecycleEventSlotType) => {
    if (!person) return;
    const nextCtx = buildLifecycleEventEditContext(person, type);
    if (!nextCtx) return;
    dispatchSubView({ type: 'OPEN_EVENT', context: nextCtx });
  };

  const openCreateEventModal = () => {
    if (!person) return;
    dispatchSubView({
      type: 'OPEN_EVENT',
      context: {
        mode: 'create',
        scope: 'personal',
        sourceKind: 'custom_event',
        targetPersonId: person.id,
        canDelete: false,
        initialEvent: {
          type: '',
          structuredDate: null,
          place: null,
          structuredPlace: null,
          cause: null,
          agency: null,
          source: null,
          description: '',
        },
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
    dispatchSubView({
      type: 'OPEN_EVENT',
      context: {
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
          place: ev.place ?? null,
          structuredPlace: ev.structuredPlace,
          cause: ev.cause ?? null,
          agency: ev.agency ?? null,
          source: ev.source ?? null,
          description: ev.description,
          relationId: ev.relationId,
        },
      },
    });
  };

  const openEditPersonalEventModal = (ev: PersonalEventItem) => {
    if (!person) return;
    dispatchSubView({
      type: 'OPEN_EVENT',
      context: {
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
          place: ev.place ?? null,
          structuredPlace: ev.structuredPlace ?? null,
          cause: ev.cause ?? null,
          agency: ev.agency ?? null,
          source: ev.source ?? null,
          description: ev.description || '',
          visibility: ev.visibility,
        },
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

    const validation = validatePersonEventWriteForPerson({
      person: target,
      mode: ctx.mode,
      eventType: payload.type,
      excludeEventId: ctx.mode === 'edit' ? ctx.sourceId : undefined,
    });
    if (!validation.ok) {
      return;
    }

    const mutation = buildEventSaveMutation(target, payload, ctx);
    const ok = await onUpdatePersonAggregate(target.id, mutation);
    if (ok !== false) {
      dispatchSubView({ type: 'CLOSE' });
    }
  };

  const handleUnifiedEventDelete = async (ctx: EventEditContext) => {
    if (!person) return;
    const target =
      allPersons.find((p) => p.id === ctx.targetPersonId) || person;
    const mutation = buildEventDeleteMutation(target, ctx);
    if (!mutation) {
      dispatchSubView({ type: 'CLOSE' });
      return;
    }
    const ok = await onUpdatePersonAggregate(target.id, mutation);
    if (ok !== false) {
      dispatchSubView({ type: 'CLOSE' });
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

  const handleAttributeCreate = async (
    payload: CreatePersonAttributeInput,
  ): Promise<boolean> => {
    if (!person) return false;
    const result = await onUpdatePersonAggregate(
      person.id,
      buildAttributeCreateMutation(payload),
    );
    return result !== false;
  };

  const handleAttributeUpdate = async (
    attributeId: string,
    payload: UpdatePersonAttributeInput,
  ): Promise<boolean> => {
    if (!person) return false;
    const mutation = buildAttributeUpdateMutation(attributeId, payload);
    if (!mutation) return true;
    const result = await onUpdatePersonAggregate(person.id, mutation);
    return result !== false;
  };

  const handleAttributeDelete = async (
    attributeId: string,
  ): Promise<boolean> => {
    if (!person) return false;
    const result = await onUpdatePersonAggregate(
      person.id,
      buildAttributeDeleteMutation(attributeId),
    );
    return result !== false;
  };

  const detailSections = useMemo(
    () =>
      personId
        ? readModel.getDetailSections(personId, personAttributes)
        : {
            aliases: [],
            events: [],
            attributes: [],
            basicInfoCount: 0,
            totalCount: 0,
          },
    [readModel, personId, personAttributes],
  );

  const gender = person ? getPersonGender(person) : 'unknown';
  const avatarUrl = person ? getPersonAvatarUrl(projectId, person) : undefined;
  const lifespanText = person ? formatPersonLifespan(person) : '';
  const generation = person
    ? getPersonGeneration(person.id, effectiveGraphIndex)
    : 1;

  return {
    effectiveGraphIndex,
    header: {
      displayName,
      relationshipSubtitle,
      rankBadge,
      isRoot,
      gender,
      avatarUrl,
      lifespanText,
      generation,
    },
    detailSections,
    biography: {
      displayed: displayedBiography,
      auto: autoBiography,
      draft: bioDraft,
      saving: savingBio,
      setDraft: setBioDraft,
      regenerateDraft: regenerateBioDraft,
      commit: commitBio,
    },
    events: {
      items: personalEvents,
      spouseOptions,
      editContext: eventEditContext,
      targetPerson: eventTargetPerson,
      targetDisplayName: eventTargetDisplayName,
      closeEdit: () => dispatchSubView({ type: 'CLOSE' }),
      openCreate: openCreateEventModal,
      openCreateLifecycle: openCreateLifecycleEvent,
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
    attributes: {
      modalContext: attributeModalContext,
      openCreate: () =>
        dispatchSubView({
          type: 'OPEN_ATTRIBUTE',
          context: { mode: 'create' },
        }),
      openEdit: (attribute: PersonAttributeDto) =>
        dispatchSubView({
          type: 'OPEN_ATTRIBUTE',
          context: { mode: 'edit_attribute', attribute },
        }),
      openCreateAlias: () =>
        dispatchSubView({
          type: 'OPEN_ATTRIBUTE',
          context: { mode: 'create_alias' },
        }),
      openEditAlias: (index: number, alias: PersonAliasRecord) =>
        dispatchSubView({
          type: 'OPEN_ATTRIBUTE',
          context: { mode: 'edit_alias', index, alias },
        }),
      closeModal: () => dispatchSubView({ type: 'CLOSE' }),
      create: handleAttributeCreate,
      update: handleAttributeUpdate,
      remove: handleAttributeDelete,
    },
    subView: {
      active: subView,
      title: subViewTitle,
      openFamily: () => dispatchSubView({ type: 'OPEN_FAMILY' }),
      close: () => dispatchSubView({ type: 'CLOSE' }),
    },
    family: {
      model: familyModel,
    },
    portrait: {
      open: portraitModalOpen,
      setOpen: setPortraitModalOpen,
    },
    deleteDialog: {
      open: deleteDialogOpen,
      setOpen: setDeleteDialogOpen,
    },
  };
}
