import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type CreatePersonInput,
  type CreateRelationInput,
  type CreateRelativeInput,
  type CreateRelativeRelationInput,
  type PersonAggregateRelationUpdateInput,
  type PersonBirthInfoInput,
  type PersonDeathInfoInput,
  type PersonNameKind,
  type UpdatePersonAggregateInput,
  type UpdatePersonInput,
} from '@yunpu/shared';
import {
  buildLineageGraphIndex,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type ParentEdge,
} from './domain/lineageGraphIndex';
import type { AddRelativeContext, AddRelativeSubmitPayload } from './domain/addRelativeTypes';
import {
  createPersonRequest,
  createRelativeRequest,
  type LineageGraphPayload,
  type PersonDto,
  updatePersonAggregateRequest,
} from './api';
import type { PersonRecord } from './types';
import { normalizeAliasItems } from './utils/personAliases';
import { composeDisplayName } from './utils/nameUtils';
import { nonEmptyOrNull, nonEmptyOrUndefined } from './utils/personNormalization';

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const nonEmptyOps = <C, U>(create: C[], update: U[], deleteIds: string[]) =>
  create.length || update.length || deleteIds.length
    ? { ...(create.length ? { create } : {}), ...(update.length ? { update } : {}), ...(deleteIds.length ? { deleteIds } : {}) }
    : undefined;

function diffCollection<E extends { id: string }, N extends { id: string }, C, U>(
  existing: E[], nextItems: N[],
  buildUpdate: (oldItem: E, nextItem: N, index: number) => U | null,
  buildCreate: (nextItem: N, index: number) => C,
) {
  const nextById = new Map(nextItems.map((item, index) => [item.id, { item, index }]));
  const existingIds = new Set(existing.map((item) => item.id));
  const deleteIds: string[] = [];
  const update: U[] = [];
  for (const oldItem of existing) {
    const matched = nextById.get(oldItem.id);
    if (!matched) { deleteIds.push(oldItem.id); continue; }
    const patch = buildUpdate(oldItem, matched.item, matched.index);
    if (patch) update.push(patch);
  }
  const create = nextItems.map((item, index) => ({ item, index }))
    .filter(({ item }) => !(isUuid(item.id) && existingIds.has(item.id)))
    .map(({ item, index }) => buildCreate(item, index));
  return nonEmptyOps(create, update, deleteIds);
}

function aliasTypeToPersonNameKind(type?: string): PersonNameKind {
  switch (type?.trim()) {
    case '字': return 'courtesy';
    case '号': return 'art';
    case '乳名': return 'milk';
    case '谱名': return 'genealogy';
    case '谥':
    case '谥号': return 'posthumous';
    case '曾用名': return 'formal';
    default: return 'other';
  }
}

function chineseRelationToApiKind(label?: string): ApiRelationKind {
  const clean = label?.trim() ?? '';
  if (!clean) return 'biological_parent';
  if (clean === '养子' || clean === '养女' || clean === '义子') return 'adoptive_parent';
  if (
    clean === '过继' || clean === '承嗣' || clean === '出嗣' || clean === '出继' ||
    clean === '承继' || clean === '出祧' || clean === '兼祧' || clean === '出绍' ||
    clean === '奉祀'
  ) return 'ritual_heir';
  if (clean === '继子' || clean === '继女') return 'step_parent';
  if (clean === '抚子') return 'foster_parent';
  if (clean === '妻子' || clean === '丈夫' || clean === '配偶') return 'spouse';
  return 'biological_parent';
}

function cleanBirthInfo(birth?: PersonRecord['birth']): PersonBirthInfoInput | null {
  if (!birth) return null;
  const payload: PersonBirthInfoInput = {
    ...(birth.structuredDate !== undefined ? { structuredDate: birth.structuredDate } : {}),
    ...(birth.structuredPlace !== undefined ? { structuredPlace: birth.structuredPlace } : {}),
    ...(birth.summary?.trim() ? { summary: birth.summary.trim() } : {}),
  };
  return Object.keys(payload).length > 0 ? payload : null;
}

function cleanDeathInfo(death?: PersonRecord['death']): PersonDeathInfoInput | null {
  if (!death) return null;
  const payload: PersonDeathInfoInput = {
    ...(death.structuredDate !== undefined ? { structuredDate: death.structuredDate } : {}),
    ...(death.structuredPlace !== undefined ? { structuredPlace: death.structuredPlace } : {}),
    ...(death.structuredBurialDate !== undefined ? { structuredBurialDate: death.structuredBurialDate } : {}),
    ...(death.structuredBurialPlace !== undefined ? { structuredBurialPlace: death.structuredBurialPlace } : {}),
    ...(death.cause?.trim() ? { cause: death.cause.trim() } : {}),
    ...(death.summary?.trim() ? { summary: death.summary.trim() } : {}),
    ...(typeof death.manualAge === 'number' ? { manualAge: death.manualAge } : {}),
  };
  return Object.keys(payload).length > 0 ? payload : null;
}

function buildUpdatePersonInput(
  current: PersonRecord,
  updates: Partial<PersonRecord>,
  isAttachedSpouse = false,
): UpdatePersonInput | null {
  const payload: Record<string, unknown> = { version: current.version ?? 1 };
  let hasField = false;

  if (updates.surname !== undefined || updates.name !== undefined) {
    const nextSurname = updates.surname !== undefined ? updates.surname : current.surname;
    const nextName = updates.name !== undefined ? updates.name : current.name;
    payload.displayName = composeDisplayName(nextSurname, nextName);
    if (updates.surname !== undefined) payload.surname = nonEmptyOrNull(updates.surname);
    if (updates.name !== undefined) payload.givenName = nonEmptyOrNull(updates.name);
    hasField = true;
  }
  if (updates.romanizedName !== undefined) {
    payload.romanizedSurname = nonEmptyOrNull(updates.romanizedName?.surname);
    payload.romanizedName = nonEmptyOrNull(updates.romanizedName?.name);
    payload.romanizedSuffix = nonEmptyOrNull(updates.romanizedName?.suffix);
    hasField = true;
  }
  if (updates.gender !== undefined) {
    payload.sex = updates.gender;
    hasField = true;
  }
  if (updates.status !== undefined) {
    const nextLiving = updates.status === 'living';
    payload.isLiving = nextLiving;
    if (nextLiving) {
      payload.deathInfo = null;
      payload.deathYear = null;
    }
    hasField = true;
  }
  if (updates.birth !== undefined) {
    payload.birthInfo = cleanBirthInfo(updates.birth);
    hasField = true;
  }
  if (updates.death !== undefined && updates.status !== 'living') {
    payload.deathInfo = cleanDeathInfo(updates.death);
    hasField = true;
  }
  if (updates.generationWord !== undefined) {
    payload.generationWord = nonEmptyOrNull(updates.generationWord);
    hasField = true;
  }
  if (updates.relationTitle !== undefined) {
    payload.relationTitle = nonEmptyOrNull(updates.relationTitle);
    hasField = true;
  }
  if (updates.siblingOrder !== undefined && !isAttachedSpouse) {
    payload.siblingOrder = updates.siblingOrder === null || updates.siblingOrder === undefined
      ? null
      : Math.max(0, updates.siblingOrder);
    hasField = true;
  }
  if (updates.biography !== undefined) {
    payload.biography = updates.biography?.trim() ? updates.biography : null;
    hasField = true;
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes?.trim() ? updates.notes : null;
    hasField = true;
  }
  if (updates.avatarKey !== undefined) {
    payload.avatarKey = nonEmptyOrNull(updates.avatarKey);
    hasField = true;
  }
  return hasField ? (payload as UpdatePersonInput) : null;
}

const diffNames = (dto: PersonDto, nextRecord: PersonRecord): UpdatePersonAggregateInput['names'] =>
  diffCollection(
    (dto.names ?? []).filter((n) => !n.isPrimary), normalizeAliasItems(nextRecord.aliasItems),
    (old, next) => {
      const [kind, label, surname, romanizedSurname, romanizedName] = [
        aliasTypeToPersonNameKind(next.type), nonEmptyOrNull(next.type), nonEmptyOrNull(next.surname),
        nonEmptyOrNull(next.romanizedName?.surname), nonEmptyOrNull(next.romanizedName?.name),
      ];
      return old.kind !== kind || old.value !== next.name || old.label !== label ||
        old.surname !== surname || old.romanizedSurname !== romanizedSurname || old.romanizedName !== romanizedName
        ? { id: old.id, kind, value: next.name, label, surname, romanizedSurname, romanizedName } : null;
    },
    (item) => ({
      kind: aliasTypeToPersonNameKind(item.type), value: item.name,
      ...(nonEmptyOrUndefined(item.type) ? { label: item.type!.trim() } : {}),
      ...(nonEmptyOrUndefined(item.surname) ? { surname: item.surname!.trim() } : {}),
      ...(nonEmptyOrUndefined(item.romanizedName?.surname) ? { romanizedSurname: item.romanizedName!.surname!.trim() } : {}),
      ...(nonEmptyOrUndefined(item.romanizedName?.name) ? { romanizedName: item.romanizedName!.name!.trim() } : {}),
    }),
  );

const diffEvents = (dto: PersonDto, nextEventsInput: PersonRecord['events']): UpdatePersonAggregateInput['events'] =>
  diffCollection(
    dto.events ?? [], nextEventsInput ?? [],
    (old, next, idx) => {
      const description = nonEmptyOrNull(next.description);
      const relationId = nonEmptyOrNull(next.relationId);
      return old.type !== next.type || old.description !== description ||
        (old.relationId ?? null) !== relationId || old.sortOrder !== idx ||
        JSON.stringify(old.structuredDate) !== JSON.stringify(next.structuredDate ?? null) ||
        JSON.stringify(old.structuredPlace) !== JSON.stringify(next.structuredPlace ?? null)
        ? { id: old.id, type: next.type, structuredDate: next.structuredDate ?? null, structuredPlace: next.structuredPlace ?? null, description, sortOrder: idx, ...(relationId ? { relationId } : {}) } : null;
    },
    (item, idx) => ({
      type: item.type, structuredDate: item.structuredDate ?? null, structuredPlace: item.structuredPlace ?? null,
      ...(nonEmptyOrUndefined(item.description) ? { description: item.description!.trim() } : {}),
      ...(nonEmptyOrUndefined(item.relationId) ? { relationId: item.relationId!.trim() } : {}),
      sortOrder: idx,
    }),
  );

function diffRelations(graph: LineageGraphPayload, current: PersonRecord, updates: Partial<PersonRecord>): UpdatePersonAggregateInput['relations'] {
  const [create, update, deleteIds]: [CreateRelationInput[], PersonAggregateRelationUpdateInput[], string[]] = [[], [], []];
  const graphIndex = buildLineageGraphIndex(graph);
  const attachedAnchorId = resolveAttachedSpouseAnchorId(graphIndex, current.id);
  if (attachedAnchorId && updates.siblingOrder !== undefined) {
    const spouseEdge = getSpouses(graphIndex, current.id).find((e) => e.spouseId === attachedAnchorId);
    if (spouseEdge) update.push({ id: spouseEdge.relation.id, sortOrder: Math.max(0, Number(updates.siblingOrder) - 1) });
  }
  return nonEmptyOps(create, update, Array.from(new Set(deleteIds)));
}

/**
 * Diff a single parent edge by endpoints and relation ID. Lineage structure lives in the
 * graph index now, so re-parenting is an explicit operation instead of a PersonRecord field.
 */
function collectParentEdgeDiff(
  childId: string,
  previousParentId: string | null,
  nextParentId: string | null,
  roleLabel: string | undefined,
  parentEdges: readonly ParentEdge[],
  create: CreateRelationInput[],
  update: PersonAggregateRelationUpdateInput[],
  deleteIds: string[],
) {
  const findEdge = (parentId: string | null) =>
    parentId ? parentEdges.find((edge) => edge.parentId === parentId) : undefined;
  const previousEdge = findEdge(previousParentId);
  if (!nextParentId) {
    if (previousEdge) deleteIds.push(previousEdge.relation.id);
    return;
  }
  if (previousEdge && previousEdge.parentId !== nextParentId) {
    deleteIds.push(previousEdge.relation.id);
  }
  const kind = chineseRelationToApiKind(roleLabel);
  const toRoleLabel = nonEmptyOrNull(roleLabel);
  const targetEdge = findEdge(nextParentId);
  if (targetEdge) {
    if (targetEdge.relation.kind !== kind || targetEdge.relation.toRoleLabel !== toRoleLabel) {
      update.push({ id: targetEdge.relation.id, kind, toRoleLabel });
    }
    return;
  }
  create.push({ fromPersonId: nextParentId, toPersonId: childId, kind, ...(toRoleLabel ? { toRoleLabel } : {}) });
}

/** Reparent a person via aggregate relation ops, without flat PersonRecord fields. */
export async function syncParentEdgeUpdateToApi(
  projectId: string,
  graph: LineageGraphPayload,
  childId: string,
  nextParentId: string | null,
  roleLabel?: string,
  explicitPreviousParentId?: string | null,
): Promise<void> {
  const dto = graph.persons.find((p) => p.id === childId);
  if (!dto) return;
  const graphIndex = buildLineageGraphIndex(graph);
  const parentEdges = getParents(graphIndex, childId);
  const primaryEdge = parentEdges.find(
    (edge) =>
      edge.isPrimary &&
      (LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(edge.kind),
  );
  const previousParentId =
    explicitPreviousParentId !== undefined
      ? explicitPreviousParentId
      : (primaryEdge?.parentId ?? parentEdges[0]?.parentId ?? null);
  const [create, update, deleteIds]: [CreateRelationInput[], PersonAggregateRelationUpdateInput[], string[]] = [[], [], []];
  collectParentEdgeDiff(childId, previousParentId, nextParentId, roleLabel, parentEdges, create, update, deleteIds);
  const relations = nonEmptyOps(create, update, Array.from(new Set(deleteIds)));
  if (!relations) return;
  await updatePersonAggregateRequest(projectId, childId, { version: dto.version, relations });
}

export async function syncPersonUpdatesToApi(
  projectId: string, graph: LineageGraphPayload, currentPersons: PersonRecord[], personId: string, updates: Partial<PersonRecord>,
): Promise<void> {
  const current = currentPersons.find((p) => p.id === personId);
  const dto = graph.persons.find((p) => p.id === personId);
  if (!current || !dto) return;
  const nextRecord: PersonRecord = { ...current, ...updates };
  const graphIndex = buildLineageGraphIndex(graph);
  const isAttachedSpouse = Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId));
  const scalarWithVersion = buildUpdatePersonInput(current, updates, isAttachedSpouse);
  const person = scalarWithVersion ? (({ version: _, ...fields }) => fields)(scalarWithVersion) : undefined;
  const names = updates.aliasItems !== undefined || updates.aliases !== undefined ? diffNames(dto, nextRecord) : undefined;
  const events = updates.events !== undefined ? diffEvents(dto, updates.events) : undefined;
  const relations = diffRelations(graph, current, updates);
  if (!person && !names && !events && !relations) return;
  await updatePersonAggregateRequest(projectId, personId, { version: dto.version, ...(person ? { person } : {}), ...(names ? { names } : {}), ...(events ? { events } : {}), ...(relations ? { relations } : {}) });
}

export async function syncCoupleMarriageEventToApi(projectId: string, graph: LineageGraphPayload, prevPersons: PersonRecord[], nextPersons: PersonRecord[]): Promise<void> {
  for (const next of nextPersons) {
    const prev = prevPersons.find((p) => p.id === next.id);
    const dto = graph.persons.find((p) => p.id === next.id);
    if (!prev || !dto || prev.events === next.events) continue;
    const events = diffEvents(dto, next.events);
    if (events) await updatePersonAggregateRequest(projectId, dto.id, { version: dto.version, events });
  }
}

export async function createDirectPersonViaApi(projectId: string, lineageId: string, effectiveSurname: string, existingCount: number, initialData: Partial<PersonRecord>): Promise<PersonDto> {
  const surname = nonEmptyOrUndefined(initialData.surname ?? effectiveSurname);
  const givenName = nonEmptyOrUndefined(initialData.name) ?? '新录族人';
  const { person } = await createPersonRequest(projectId, {
    lineageId, displayName: composeDisplayName(surname, givenName), ...(surname ? { surname } : {}),
    givenName, sex: initialData.gender ?? 'male', isLiving: (initialData.status ?? 'living') === 'living', siblingOrder: Math.max(0, existingCount),
  });
  return person;
}

const spouseEdge = (direction: 'new_to_other' | 'other_to_new', toRoleLabel: string, sortOrder = 0, otherPersonId?: string, fromRoleLabel = '夫'): CreateRelativeRelationInput =>
  ({ ...(otherPersonId ? { otherPersonId } : {}), direction, kind: 'spouse', fromRoleLabel, toRoleLabel, sortOrder });

export async function createRelativeViaApi(
  projectId: string, lineageId: string, graph: LineageGraphPayload, currentPersons: PersonRecord[],
  effectiveSurname: string, context: AddRelativeContext, payload: AddRelativeSubmitPayload,
): Promise<{ selectId: string }> {
  const birthInfo = cleanBirthInfo(payload.birthDate || payload.birthPlace ? { structuredDate: payload.birthDate ?? undefined, structuredPlace: payload.birthPlace ?? undefined } : undefined);
  const deathInfo = payload.status === 'deceased' ? cleanDeathInfo(payload.deathDate || payload.deathPlace || payload.deathCause || payload.burialPlace ? { structuredDate: payload.deathDate ?? undefined, structuredPlace: payload.deathPlace ?? undefined, cause: payload.deathCause, structuredBurialPlace: payload.burialPlace ?? undefined } : undefined) : null;
  const surname = nonEmptyOrUndefined(payload.surname);
  const givenName = nonEmptyOrUndefined(payload.name) ?? '未命名';
  const displayName = composeDisplayName(surname, givenName);
  const person: CreatePersonInput = {
    lineageId, displayName, ...(surname ? { surname } : {}), givenName, sex: payload.gender, isLiving: payload.status === 'living', siblingOrder: currentPersons.length,
    ...(nonEmptyOrUndefined(payload.romanizedName?.surname) ? { romanizedSurname: payload.romanizedName!.surname!.trim() } : {}),
    ...(nonEmptyOrUndefined(payload.romanizedName?.name) ? { romanizedName: payload.romanizedName!.name!.trim() } : {}),
    ...(nonEmptyOrUndefined(payload.romanizedName?.suffix) ? { romanizedSuffix: payload.romanizedName!.suffix!.trim() } : {}),
    ...(birthInfo ? { birthInfo } : {}), ...(deathInfo ? { deathInfo } : {}),
  };
  const graphIndex = buildLineageGraphIndex(graph);
  const anchor = context.targetPerson;
  const anchorAttachedTo = resolveAttachedSpouseAnchorId(graphIndex, anchor.id);
  const anchorParents = getParents(graphIndex, anchor.id);
  const relations: CreateRelativeRelationInput[] = [];
  let [companion, events, anchorEvents]: [CreateRelativeInput['companion'], CreateRelativeInput['events'], CreateRelativeInput['anchorEvents']] = [undefined, undefined, undefined];
  const defaultRel = payload.gender === 'female' ? '生女' : '生子';

  if (context.relation === 'child') {
    const isAnchorMother = Boolean(anchor.gender === 'female' && !anchorAttachedTo);
    const fatherRel = payload.fatherRelationType || payload.relationType || defaultRel;
    const motherRel = payload.motherRelationType || payload.relationType || defaultRel;
    relations.push({ direction: 'other_to_new', kind: chineseRelationToApiKind(isAnchorMother ? motherRel : fatherRel), toRoleLabel: isAnchorMother ? motherRel : fatherRel });
    const motherId = payload.motherId ?? context.motherInfo?.motherId;
    if (!isAnchorMother && payload.shouldAutoCreateMother && !motherId) {
      const motherName = nonEmptyOrUndefined(payload.motherName) ?? '不详';
      companion = { person: { lineageId, displayName: motherName, givenName: motherName, sex: 'female', isLiving: anchor.status === 'living' }, spouseRelation: { fromRoleLabel: '夫', toRoleLabel: '妻子' }, childRelation: { kind: chineseRelationToApiKind(motherRel), toRoleLabel: motherRel } };
    } else if (!isAnchorMother && motherId) {
      relations.push({ otherPersonId: motherId, direction: 'other_to_new', kind: chineseRelationToApiKind(motherRel), toRoleLabel: motherRel });
    }
  } else if (context.relation === 'sibling') {
    for (const parentEdge of anchorParents) {
      relations.push({ otherPersonId: parentEdge.parentId, direction: 'other_to_new', kind: chineseRelationToApiKind(parentEdge.roleLabel ?? defaultRel), toRoleLabel: parentEdge.roleLabel ?? defaultRel });
    }
  } else if (context.relation === 'spouse') {
    relations.push(spouseEdge('other_to_new', payload.gender === 'male' ? '丈夫' : payload.gender === 'female' ? '妻子' : '配偶', getSpouses(graphIndex, anchor.id).length, undefined, anchor.gender === 'female' ? '妻' : '夫'));
    if (payload.marriageDate || payload.marriagePlace) {
      const anchorName = composeDisplayName(anchor.surname || effectiveSurname, anchor.name);
      events = [{ type: 'marriage', structuredDate: payload.marriageDate ?? null, structuredPlace: payload.marriagePlace ?? null, description: `与${anchorName}结缡` }];
      anchorEvents = [{ type: 'marriage', structuredDate: payload.marriageDate ?? null, structuredPlace: payload.marriagePlace ?? null, description: `与${displayName}结缡` }];
    }
  } else {
    relations.push({ direction: 'new_to_other', kind: 'biological_parent', toRoleLabel: anchor.gender === 'female' ? '生女' : '生子' });
    const personById = new Map(currentPersons.map((p) => [p.id, p]));
    const existingFatherId = anchorParents.find((pe) => personById.get(pe.parentId)?.gender !== 'female')?.parentId;
    const existingMotherId = anchorParents.find((pe) => personById.get(pe.parentId)?.gender === 'female')?.parentId;
    if (payload.gender === 'female' && existingFatherId) relations.push(spouseEdge('other_to_new', '妻子', getSpouses(graphIndex, existingFatherId).length, existingFatherId));
    else if (payload.gender === 'male' && existingMotherId) relations.push(spouseEdge('new_to_other', '妻子', 0, existingMotherId));
  }

  if (relations.length === 0 && !companion) return { selectId: (await createPersonRequest(projectId, person)).person.id };
  const created = await createRelativeRequest(projectId, {
    anchorPersonId: anchor.id, person, relations, ...(companion ? { companion } : {}), ...(events ? { events } : {}), ...(anchorEvents ? { anchorEvents } : {}),
  });
  return { selectId: created.person.id };
}
