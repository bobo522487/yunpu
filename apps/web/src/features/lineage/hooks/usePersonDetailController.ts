import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  PersonDto,
  UpdatePersonAttributeInput,
} from '../api';
import type { AttributeModalContext } from '../components/PersonAttributeSubView';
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
  getPersonVitalEvent,
  normalizeEventType,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  buildEventDeleteMutation,
  buildEventSaveMutation,
  DECEASED_ONLY_EVENT_TYPES,
  type EventEditContext,
  findDuplicateSingletonEvent,
  type PersonalEventItem,
  SINGLETON_LIFECYCLE_EVENT_TYPES,
  type UnifiedEventSubmitPayload,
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
  const [eventEditContext, setEventEditContext] =
    useState<EventEditContext | null>(null);
  const [attributeModalContext, setAttributeModalContext] =
    useState<AttributeModalContext | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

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
      setEventEditContext(null);
      setAttributeModalContext(null);
      setDeleteDialogOpen(false);
      setSavingBio(false);
      setBioDraft('');
      return;
    }

    if (prevPersonIdRef.current !== personId) {
      prevPersonIdRef.current = personId;
      setPortraitModalOpen(false);
      setEventEditContext(null);
      setAttributeModalContext(null);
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

  const openVitalBirthEventModal = () => {
    if (!person) return;
    const birthEv = getPersonVitalEvent(person, 'birth');
    const hasBirth = Boolean(
      birthEv?.structuredDate ||
        birthEv?.place ||
        birthEv?.structuredPlace ||
        birthEv?.description,
    );
    setAttributeModalContext(null);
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
        place: birthEv?.place ?? null,
        structuredPlace: birthEv?.structuredPlace ?? null,
        source: birthEv?.source ?? null,
        description: birthEv?.description ?? '',
      },
    });
  };

  const openVitalDeathEventModal = () => {
    if (!person || person.isLiving) return;
    const deathEv = getPersonVitalEvent(person, 'death');
    const hasDeath = Boolean(deathEv);
    setAttributeModalContext(null);
    setEventEditContext({
      mode: hasDeath ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: deathEv?.id,
      targetPersonId: person.id,
      initialIsLiving: Boolean(person.isLiving),
      canDelete: hasDeath,
      initialEvent: {
        type: 'death',
        structuredDate: deathEv?.structuredDate ?? null,
        place: deathEv?.place ?? null,
        structuredPlace: deathEv?.structuredPlace ?? null,
        cause: deathEv?.cause ?? null,
        source: deathEv?.source ?? null,
        description: deathEv?.description ?? '',
      },
    });
  };

  const openVitalBurialEventModal = () => {
    if (!person || person.isLiving) return;
    const burialEv = getPersonVitalEvent(person, 'burial');
    const hasBurial = Boolean(
      burialEv?.structuredDate ||
        burialEv?.place ||
        burialEv?.structuredPlace ||
        burialEv?.source ||
        burialEv?.description,
    );
    setAttributeModalContext(null);
    setEventEditContext({
      mode: hasBurial ? 'edit' : 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: burialEv?.id,
      targetPersonId: person.id,
      canDelete: hasBurial,
      initialEvent: {
        type: 'burial',
        structuredDate: burialEv?.structuredDate ?? null,
        place: burialEv?.place ?? null,
        structuredPlace: burialEv?.structuredPlace ?? null,
        source: burialEv?.source ?? null,
        description: burialEv?.description ?? '',
      },
    });
  };

  const openCreateLifecycleEvent = (type: LifecycleEventSlotType) => {
    if (!person) return;
    if (type === 'birth') {
      openVitalBirthEventModal();
      return;
    }
    if (person.isLiving) return;
    if (type === 'death') {
      openVitalDeathEventModal();
      return;
    }
    openVitalBurialEventModal();
  };

  const openCreateEventModal = () => {
    if (!person) return;
    setAttributeModalContext(null);
    setEventEditContext({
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
    setAttributeModalContext(null);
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
        place: ev.place ?? null,
        structuredPlace: ev.structuredPlace,
        cause: ev.cause ?? null,
        agency: ev.agency ?? null,
        source: ev.source ?? null,
        description: ev.description,
        relationId: ev.relationId,
      },
    });
  };

  const openEditPersonalEventModal = (ev: PersonalEventItem) => {
    if (!person) return;
    setAttributeModalContext(null);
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
        place: ev.place ?? null,
        structuredPlace: ev.structuredPlace ?? null,
        cause: ev.cause ?? null,
        agency: ev.agency ?? null,
        source: ev.source ?? null,
        description: ev.description || '',
        visibility: ev.visibility,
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

    if (
      ctx.mode === 'create' &&
      target.isLiving &&
      DECEASED_ONLY_EVENT_TYPES.has(payload.type)
    ) {
      return;
    }

    if (
      SINGLETON_LIFECYCLE_EVENT_TYPES.has(payload.type) &&
      findDuplicateSingletonEvent(
        target,
        payload.type,
        ctx.mode === 'edit' ? ctx.sourceId : undefined,
      )
    ) {
      return;
    }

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
      closeEdit: () => setEventEditContext(null),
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
      openCreate: () => {
        setEventEditContext(null);
        setAttributeModalContext({ mode: 'create' });
      },
      openEdit: (attribute: PersonAttributeDto) => {
        setEventEditContext(null);
        setAttributeModalContext({ mode: 'edit_attribute', attribute });
      },
      openCreateAlias: () => {
        setEventEditContext(null);
        setAttributeModalContext({ mode: 'create_alias' });
      },
      openEditAlias: (index: number, alias: PersonAliasRecord) => {
        setEventEditContext(null);
        setAttributeModalContext({ mode: 'edit_alias', index, alias });
      },
      closeModal: () => setAttributeModalContext(null),
      create: handleAttributeCreate,
      update: handleAttributeUpdate,
      remove: handleAttributeDelete,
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
