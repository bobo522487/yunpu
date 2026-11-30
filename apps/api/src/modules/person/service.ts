import type {
  ApiRelationKind,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  CreateRelationInput,
  CreateRelativeEventInput,
  CreateRelativeInput,
  GenealogyDateInput,
  PersonDeathInfoInput,
  SubgraphQueryInput,
  UpdatePersonAggregateInput,
  UpdatePersonEventInput,
  UpdatePersonInput,
  UpdatePersonNameInput,
  UpdateRelationInput,
} from "@yunpu/shared";
import {
  COUPLE_EVENT_TYPES,
  LINEAGE_PARENT_RELATION_KINDS,
} from "@yunpu/shared";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import {
  conflict,
  notFound,
  validationError,
  versionConflict,
} from "../../lib/errors";
import { withProjectMember } from "../../lib/with-project-member";
import { queryLineageGraphData, querySubgraph } from "./graph-queries";
import {
  clearPrimaryPersonName,
  deletePersonEvent,
  deletePersonName,
  getPersonEventById,
  getPersonName,
  hasEventsForRelation,
  insertPersonEvent,
  insertPersonName,
  syncPersonVitalYearForType,
  updatePersonEvent,
  updatePersonName,
} from "./name-event-queries";
import {
  casUpdatePerson,
  countPersonsInProject,
  deletePerson,
  getPerson,
  getPersonAnchorInfo,
  getPersonLivingState,
  insertPerson,
  lineageExistsInProject,
  listPersons,
  personExistsInProject,
  resolveOrCreateDefaultLineageId,
} from "./person-queries";
import type {
  PersonEventView,
  PersonNameView,
  PersonView,
  ProjectionView,
  RelationView,
} from "./person-views";
import {
  clearPrimaryParentRelation,
  deleteRelation,
  getProjectionForPerson,
  getRelation,
  insertRelation,
  listRelationsForPerson,
  updateRelation,
} from "./relation-queries";

export type {
  PersonEventView,
  PersonNameView,
  PersonView,
  ProjectionView,
  RelationView,
  SubgraphResult,
} from "./person-views";

// ---- private helpers ----

function extractGregorianYear(
  date: GenealogyDateInput | null | undefined,
): number | undefined {
  if (!date || date.kind !== "date" || date.calendar !== "gregorian") {
    return undefined;
  }
  const parts = date.parts as { year?: unknown };
  return typeof parts.year === "number" && Number.isInteger(parts.year)
    ? parts.year
    : undefined;
}

function assertLivingDeathConsistency(
  isLiving: boolean,
  deathInfo: PersonDeathInfoInput | null | undefined,
): void {
  if (isLiving && deathInfo) {
    throw validationError({
      deathInfo: ["在世人物不能填写死亡或葬地信息"],
    });
  }
}

function resolveUpdateLifeYears(values: {
  birthYear?: number | null;
  deathYear?: number | null;
  birthInfo?: UpdatePersonInput["birthInfo"];
  deathInfo?: UpdatePersonInput["deathInfo"];
}): {
  birthYear: number | null | undefined;
  deathYear: number | null | undefined;
} {
  const birthYear =
    values.birthYear !== undefined
      ? values.birthYear
      : values.birthInfo !== undefined
        ? (extractGregorianYear(values.birthInfo?.structuredDate) ?? null)
        : undefined;
  const deathYear =
    values.deathYear !== undefined
      ? values.deathYear
      : values.deathInfo !== undefined
        ? (extractGregorianYear(values.deathInfo?.structuredDate) ?? null)
        : undefined;
  return { birthYear, deathYear };
}

function isSymmetricRelationKind(kind: ApiRelationKind): boolean {
  return kind === "spouse" || kind === "partner";
}

/** POST /relatives creates spouse relations and couple events in one transaction. */
function bindCoupleEventRelation(
  event: CreateRelativeEventInput,
  personId: string,
  relations: RelationView[],
): CreatePersonEventInput {
  const isCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
    event.type,
  );
  if (!isCouple || event.relationId) {
    return event as CreatePersonEventInput;
  }
  const relation = relations.find(
    (item) =>
      isSymmetricRelationKind(item.kind) &&
      (item.fromPersonId === personId || item.toPersonId === personId),
  );
  if (!relation) {
    throw validationError({
      relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
    });
  }
  return { ...event, relationId: relation.id };
}

function normalizeSymmetricPair(
  fromPersonId: string,
  toPersonId: string,
  fromRoleLabel?: string | null,
  toRoleLabel?: string | null,
): {
  fromPersonId: string;
  toPersonId: string;
  fromRoleLabel: string | null | undefined;
  toRoleLabel: string | null | undefined;
} {
  if (fromPersonId < toPersonId) {
    return { fromPersonId, toPersonId, fromRoleLabel, toRoleLabel };
  }
  return {
    fromPersonId: toPersonId,
    toPersonId: fromPersonId,
    fromRoleLabel: toRoleLabel,
    toRoleLabel: fromRoleLabel,
  };
}

// ---- caller-owned transaction primitives ----
// Each `*InTx` primitive runs inside a transaction owned by the CALLER.
// The caller supplies a `TxDatabase` from an enclosing transaction; these
// primitives never open, commit, or roll back a transaction themselves.

/** Caller-owned tx: insert a Person using the caller's active transaction. */
export async function createPersonInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  input: CreatePersonInput,
): Promise<PersonView> {
  let lineageId = input.lineageId;
  if (lineageId) {
    if (!(await lineageExistsInProject(db, projectId, lineageId))) {
      throw notFound();
    }
  } else {
    lineageId = await resolveOrCreateDefaultLineageId(
      db,
      organizationId,
      projectId,
    );
  }

  const birthYear =
    input.birthYear ?? extractGregorianYear(input.birthInfo?.structuredDate);
  const deathYear =
    input.deathYear ?? extractGregorianYear(input.deathInfo?.structuredDate);
  const isLiving = input.isLiving ?? true;

  assertLivingDeathConsistency(isLiving, input.deathInfo);

  return insertPerson(db, organizationId, projectId, {
    ...input,
    lineageId,
    birthYear,
    deathYear,
    isLiving,
  });
}

/** Caller-owned tx: load a lineage graph using the caller's active transaction. */
export async function loadLineageGraphDataInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  lineageId: string,
): Promise<{
  persons: PersonView[];
  relations: RelationView[];
  projections: ProjectionView[];
}> {
  return queryLineageGraphData(db, organizationId, projectId, lineageId);
}

/** Caller-owned tx: create a PersonName using the caller's active transaction. */
export async function createPersonNameInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  if (!(await personExistsInProject(db, projectId, personId))) {
    throw notFound();
  }
  if (input.isPrimary) {
    await clearPrimaryPersonName(db, projectId, personId);
  }
  return insertPersonName(db, organizationId, projectId, personId, input);
}

/** Caller-owned tx: create a Relation using the caller's active transaction. */
export async function createRelationInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  input: CreateRelationInput,
): Promise<RelationView> {
  if (
    (await countPersonsInProject(db, projectId, [
      input.fromPersonId,
      input.toPersonId,
    ])) !== 2
  ) {
    throw notFound();
  }

  let fromPersonId = input.fromPersonId;
  let toPersonId = input.toPersonId;
  let fromRoleLabel: string | null | undefined = input.fromRoleLabel;
  let toRoleLabel: string | null | undefined = input.toRoleLabel;
  const kind = input.kind;

  if (isSymmetricRelationKind(kind)) {
    ({ fromPersonId, toPersonId, fromRoleLabel, toRoleLabel } =
      normalizeSymmetricPair(
        fromPersonId,
        toPersonId,
        fromRoleLabel,
        toRoleLabel,
      ));
  }

  const isPrimary = input.isPrimary ?? false;
  if (isPrimary) {
    if (!(LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(kind)) {
      throw validationError({
        isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"],
      });
    }
    await clearPrimaryParentRelation(db, projectId, toPersonId);
  }

  return insertRelation(db, organizationId, projectId, {
    fromPersonId,
    toPersonId,
    kind,
    fromRoleLabel,
    toRoleLabel,
    sortOrder: input.sortOrder,
    isPrimary,
    note: input.note,
  });
}

/** Caller-owned tx: create a PersonEvent using the caller's active transaction. */
async function assertCoupleRelationForPerson(
  db: TxDatabase,
  projectId: string,
  personId: string,
  relationId: string,
): Promise<void> {
  const rel = await getRelation(db, projectId, relationId);
  if (!rel) throw notFound();
  if (rel.fromPersonId !== personId && rel.toPersonId !== personId) {
    throw notFound();
  }
  if (!isSymmetricRelationKind(rel.kind)) {
    throw validationError({
      relationId: ["仅配偶/伴侣关系可挂载结婚或离婚事件"],
    });
  }
}

export async function createPersonEventInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  if (!(await personExistsInProject(db, projectId, personId))) {
    throw notFound();
  }
  const isCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
    input.type,
  );
  if (isCouple) {
    if (!input.relationId) {
      throw validationError({
        relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
      });
    }
    await assertCoupleRelationForPerson(
      db,
      projectId,
      personId,
      input.relationId,
    );
    return insertPersonEvent(
      db,
      organizationId,
      projectId,
      { personId: null, relationId: input.relationId },
      input,
    );
  }
  if (input.relationId) {
    throw validationError({
      relationId: ["个人事件不得绑定 relationId"],
    });
  }
  const created = await insertPersonEvent(
    db,
    organizationId,
    projectId,
    { personId, relationId: null },
    input,
  );
  if (input.type === "birth") {
    await syncPersonVitalYearForType(db, projectId, personId, "birth");
  } else if (input.type === "death") {
    await syncPersonVitalYearForType(db, projectId, personId, "death", {
      markDeceased: true,
    });
  }
  return created;
}

async function updatePersonEventInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  const existing = await getPersonEventById(db, projectId, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(
      db,
      projectId,
      personId,
      existing.relationId,
    );
  }

  const nextType = input.type ?? existing.type;
  const nextIsCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
    nextType,
  );
  const nextRelationId =
    input.relationId !== undefined ? input.relationId : existing.relationId;

  let ownerUpdates: { personId?: string | null; relationId?: string | null } =
    {};
  if (nextIsCouple) {
    if (!nextRelationId) {
      throw validationError({
        relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
      });
    }
    await assertCoupleRelationForPerson(
      db,
      projectId,
      personId,
      nextRelationId,
    );
    ownerUpdates = { personId: null, relationId: nextRelationId };
  } else {
    if (input.relationId) {
      throw validationError({
        relationId: ["个人事件不得绑定 relationId"],
      });
    }
    ownerUpdates = { personId, relationId: null };
  }

  const nextMetadata =
    input.metadata !== undefined ? input.metadata : existing.metadata;
  if (nextMetadata && nextType !== "death") {
    throw validationError({
      metadata: ["仅死亡事件支持 cause/manualAge 扩展元数据"],
    });
  }

  const updated = await updatePersonEvent(db, projectId, eventId, {
    ...input,
    ...ownerUpdates,
  });
  if (!updated) throw notFound();
  if (existing.type === "birth" || nextType === "birth") {
    await syncPersonVitalYearForType(db, projectId, personId, "birth");
  }
  if (existing.type === "death" || nextType === "death") {
    await syncPersonVitalYearForType(db, projectId, personId, "death", {
      markDeceased: nextType === "death",
    });
  }
  return updated;
}

async function deletePersonEventInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  eventId: string,
): Promise<void> {
  const existing = await getPersonEventById(db, projectId, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(
      db,
      projectId,
      personId,
      existing.relationId,
    );
  }
  const deleted = await deletePersonEvent(db, projectId, eventId);
  if (!deleted) throw notFound();
  if (existing.type === "birth") {
    await syncPersonVitalYearForType(db, projectId, personId, "birth");
  } else if (existing.type === "death") {
    await syncPersonVitalYearForType(db, projectId, personId, "death");
  }
}

// ---- detail transaction helpers (private, caller-owned tx) ----

async function updatePersonNameInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  const existing = await getPersonName(db, projectId, personId, nameId);
  if (!existing) throw notFound();

  if (input.isPrimary === false && existing.isPrimary) {
    throw conflict("不能取消人物唯一主名，请改设其他名号为主名");
  }
  if (input.isPrimary === true && !existing.isPrimary) {
    await clearPrimaryPersonName(db, projectId, personId);
  }

  const updated = await updatePersonName(
    db,
    projectId,
    personId,
    nameId,
    input,
  );
  if (!updated) throw notFound();
  return updated;
}

async function deletePersonNameInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  nameId: string,
): Promise<void> {
  const existing = await getPersonName(db, projectId, personId, nameId);
  if (!existing) throw notFound();
  if (existing.isPrimary) {
    throw conflict("不能删除人物主名");
  }
  const deleted = await deletePersonName(db, projectId, personId, nameId);
  if (!deleted) throw notFound();
}

async function updateRelationInTx(
  db: TxDatabase,
  projectId: string,
  relationId: string,
  input: UpdateRelationInput,
  scopedPersonId?: string,
): Promise<RelationView> {
  const existing = await getRelation(db, projectId, relationId);
  if (!existing) throw notFound();
  if (
    scopedPersonId &&
    existing.fromPersonId !== scopedPersonId &&
    existing.toPersonId !== scopedPersonId
  ) {
    throw notFound();
  }

  const nextKind = input.kind ?? existing.kind;
  if (
    isSymmetricRelationKind(existing.kind) &&
    !isSymmetricRelationKind(nextKind) &&
    (await hasEventsForRelation(db, projectId, relationId))
  ) {
    throw conflict("该配偶关系下存在结婚或离婚事件，不能修改为非配偶关系");
  }
  let fromPersonId = existing.fromPersonId;
  let toPersonId = existing.toPersonId;
  let fromRoleLabel =
    input.fromRoleLabel === undefined
      ? existing.fromRoleLabel
      : input.fromRoleLabel;
  let toRoleLabel =
    input.toRoleLabel === undefined ? existing.toRoleLabel : input.toRoleLabel;

  if (isSymmetricRelationKind(nextKind)) {
    const normalized = normalizeSymmetricPair(
      fromPersonId,
      toPersonId,
      fromRoleLabel,
      toRoleLabel,
    );
    fromPersonId = normalized.fromPersonId;
    toPersonId = normalized.toPersonId;
    fromRoleLabel = normalized.fromRoleLabel ?? null;
    toRoleLabel = normalized.toRoleLabel ?? null;
  }

  const canBePrimary = (
    LINEAGE_PARENT_RELATION_KINDS as readonly string[]
  ).includes(nextKind);
  if (input.isPrimary === true && !canBePrimary) {
    throw validationError({
      isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"],
    });
  }
  const nextIsPrimary =
    input.isPrimary !== undefined
      ? input.isPrimary
      : !canBePrimary && existing.isPrimary
        ? false
        : undefined;
  if (nextIsPrimary === true && !existing.isPrimary) {
    await clearPrimaryParentRelation(db, projectId, toPersonId);
  }

  const updated = await updateRelation(db, projectId, relationId, {
    fromPersonId,
    toPersonId,
    kind: nextKind,
    fromRoleLabel,
    toRoleLabel,
    sortOrder: input.sortOrder,
    isPrimary: nextIsPrimary,
    note: input.note,
  });
  if (!updated) throw notFound();
  return updated;
}

async function applyAggregateNamesInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  names: NonNullable<UpdatePersonAggregateInput["names"]>,
): Promise<void> {
  for (const nameId of names.deleteIds ?? []) {
    await deletePersonNameInTx(db, projectId, personId, nameId);
  }
  for (const { id, ...patch } of names.update ?? []) {
    await updatePersonNameInTx(db, projectId, personId, id, patch);
  }
  for (const item of names.create ?? []) {
    await createPersonNameInTx(db, organizationId, projectId, personId, item);
  }
}

async function applyAggregateEventsInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  events: NonNullable<UpdatePersonAggregateInput["events"]>,
): Promise<void> {
  for (const eventId of events.deleteIds ?? []) {
    await deletePersonEventInTx(db, projectId, personId, eventId);
  }
  for (const { id, ...patch } of events.update ?? []) {
    await updatePersonEventInTx(db, projectId, personId, id, patch);
  }
  for (const item of events.create ?? []) {
    await createPersonEventInTx(db, organizationId, projectId, personId, item);
  }
}

async function applyAggregateRelationsInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  relations: NonNullable<UpdatePersonAggregateInput["relations"]>,
): Promise<void> {
  for (const relationId of relations.deleteIds ?? []) {
    const existing = await getRelation(db, projectId, relationId);
    if (
      !existing ||
      (existing.fromPersonId !== personId && existing.toPersonId !== personId)
    ) {
      throw notFound();
    }
    const deleted = await deleteRelation(db, projectId, relationId);
    if (!deleted) throw notFound();
  }
  for (const { id, ...patch } of relations.update ?? []) {
    await updateRelationInTx(db, projectId, id, patch, personId);
  }
  for (const item of relations.create ?? []) {
    if (item.fromPersonId !== personId && item.toPersonId !== personId) {
      throw validationError({
        relations: ["关系必须关联当前人物"],
      });
    }
    await createRelationInTx(db, organizationId, projectId, item);
  }
}

// ---- core ----

export async function createPersonForProject(
  userId: string,
  projectId: string,
  input: CreatePersonInput,
): Promise<PersonView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId) =>
      createPersonInTx(db, organizationId, projectId, input),
  );
}

export async function getPersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<PersonView> {
  return withProjectMember(
    userId,
    projectId,
    { role: null, readOnly: true },
    async (db) => {
      const person = await getPerson(db, projectId, personId);
      if (!person) throw notFound();
      return person;
    },
  );
}

export async function listPersonsForProject(
  userId: string,
  projectId: string,
  options: { lineageId?: string; cursor?: string; limit?: number },
): Promise<{ persons: PersonView[]; nextCursor: string | null }> {
  return withProjectMember(
    userId,
    projectId,
    { role: null, readOnly: true, needsOrganizationId: true },
    (db, organizationId) =>
      listPersons(db, organizationId, projectId, {
        lineageId: options.lineageId,
        cursor: options.cursor,
        limit: options.limit ?? 50,
      }),
  );
}

export async function updatePersonForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: UpdatePersonInput,
): Promise<PersonView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor" },
    async (db) => {
      const existingState = await getPersonLivingState(db, projectId, personId);
      if (!existingState) throw notFound();

      const { version, ...values } = input;
      assertLivingDeathConsistency(
        values.isLiving ?? existingState.isLiving,
        values.deathInfo === undefined
          ? existingState.deathInfo
          : values.deathInfo,
      );

      const { birthYear, deathYear } = resolveUpdateLifeYears(values);

      const updated = await casUpdatePerson(db, projectId, personId, version, {
        ...values,
        birthYear,
        deathYear,
      });
      if (updated) return updated;
      if (!(await personExistsInProject(db, projectId, personId))) {
        throw notFound();
      }
      throw versionConflict();
    },
  );
}

export async function deletePersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<void> {
  await withProjectMember(userId, projectId, { role: "editor" }, async (db) => {
    const ok = await deletePerson(db, projectId, personId);
    if (!ok) throw notFound();
  });
}

export async function getSubgraphForProject(
  userId: string,
  projectId: string,
  query: SubgraphQueryInput,
) {
  return withProjectMember(
    userId,
    projectId,
    { role: null, readOnly: true, needsOrganizationId: true },
    async (db, organizationId) => {
      const graph = await querySubgraph(db, organizationId, projectId, {
        rootPersonId: query.rootPersonId,
        upDepth: query.upDepth ?? 2,
        downDepth: query.downDepth ?? 4,
        limit: query.limit ?? 300,
      });
      if (!graph) throw notFound();
      return graph;
    },
  );
}

// ---- detail: names ----

export async function createPersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId) =>
      createPersonNameInTx(db, organizationId, projectId, personId, input),
  );
}

export async function updatePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectMember(userId, projectId, { role: "editor" }, (db) =>
    updatePersonNameInTx(db, projectId, personId, nameId, input),
  );
}

export async function deletePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
): Promise<void> {
  await withProjectMember(userId, projectId, { role: "editor" }, async (db) => {
    await deletePersonNameInTx(db, projectId, personId, nameId);
  });
}

// ---- detail: relations ----

export async function createRelationForProject(
  userId: string,
  projectId: string,
  input: CreateRelationInput,
): Promise<RelationView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId) =>
      createRelationInTx(db, organizationId, projectId, input),
  );
}

export async function updateRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
  input: UpdateRelationInput,
): Promise<RelationView> {
  return withProjectMember(userId, projectId, { role: "editor" }, (db) =>
    updateRelationInTx(db, projectId, relationId, input),
  );
}

export async function deleteRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
): Promise<void> {
  await withProjectMember(userId, projectId, { role: "editor" }, async (db) => {
    const deleted = await deleteRelation(db, projectId, relationId);
    if (!deleted) throw notFound();
  });
}

// ---- detail: events ----

export async function createPersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId) =>
      createPersonEventInTx(db, organizationId, projectId, personId, input),
  );
}

export async function updatePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor" },
    async (db) => {
      return updatePersonEventInTx(db, projectId, personId, eventId, input);
    },
  );
}

export async function deletePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
): Promise<void> {
  await withProjectMember(userId, projectId, { role: "editor" }, async (db) => {
    await deletePersonEventInTx(db, projectId, personId, eventId);
  });
}

// ---- aggregate ----

export async function updatePersonAggregateForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: UpdatePersonAggregateInput,
): Promise<{
  person: PersonView;
  relations: RelationView[];
  projection: ProjectionView | null;
}> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    async (db, organizationId) => {
      const existingState = await getPersonLivingState(db, projectId, personId);
      if (!existingState) throw notFound();

      const scalarValues = input.person ?? {};
      assertLivingDeathConsistency(
        scalarValues.isLiving ?? existingState.isLiving,
        scalarValues.deathInfo === undefined
          ? existingState.deathInfo
          : scalarValues.deathInfo,
      );

      const { birthYear, deathYear } = resolveUpdateLifeYears(scalarValues);
      const updated = await casUpdatePerson(
        db,
        projectId,
        personId,
        input.version,
        {
          ...scalarValues,
          birthYear,
          deathYear,
        },
      );
      if (!updated) {
        throw versionConflict();
      }

      if (input.names) {
        await applyAggregateNamesInTx(
          db,
          organizationId,
          projectId,
          personId,
          input.names,
        );
      }
      if (input.events) {
        await applyAggregateEventsInTx(
          db,
          organizationId,
          projectId,
          personId,
          input.events,
        );
      }
      if (input.relations) {
        await applyAggregateRelationsInTx(
          db,
          organizationId,
          projectId,
          personId,
          input.relations,
        );
      }

      const [person, relations, projection] = await Promise.all([
        getPerson(db, projectId, personId),
        listRelationsForPerson(db, projectId, personId),
        getProjectionForPerson(db, projectId, personId),
      ]);

      return {
        person: person ?? updated,
        relations,
        projection,
      };
    },
  );
}

export async function createRelativeForProject(
  userId: string,
  projectId: string,
  input: CreateRelativeInput,
): Promise<{
  person: PersonView;
  companionPerson: PersonView | null;
  relations: RelationView[];
  anchorEvents: PersonEventView[];
}> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    async (db, organizationId) => {
      const anchor = await getPersonAnchorInfo(
        db,
        projectId,
        input.anchorPersonId,
      );
      if (!anchor) throw notFound();

      const createdPerson = await createPersonInTx(
        db,
        organizationId,
        projectId,
        {
          ...input.person,
          lineageId: input.person.lineageId ?? anchor.lineageId,
        },
      );

      for (const item of input.names ?? []) {
        await createPersonNameInTx(
          db,
          organizationId,
          projectId,
          createdPerson.id,
          item,
        );
      }

      const createdRelations: RelationView[] = [];
      for (const rel of input.relations) {
        const otherPersonId = rel.otherPersonId ?? input.anchorPersonId;
        const fromPersonId =
          rel.direction === "new_to_other" ? createdPerson.id : otherPersonId;
        const toPersonId =
          rel.direction === "new_to_other" ? otherPersonId : createdPerson.id;
        createdRelations.push(
          await createRelationInTx(db, organizationId, projectId, {
            fromPersonId,
            toPersonId,
            kind: rel.kind,
            fromRoleLabel: rel.fromRoleLabel,
            toRoleLabel: rel.toRoleLabel,
            sortOrder: rel.sortOrder,
            note: rel.note,
          }),
        );
      }

      let companionPerson: PersonView | null = null;
      if (input.companion) {
        companionPerson = await createPersonInTx(
          db,
          organizationId,
          projectId,
          {
            ...input.companion.person,
            lineageId:
              input.companion.person.lineageId ?? createdPerson.lineageId,
          },
        );
        if (input.companion.spouseRelation) {
          createdRelations.push(
            await createRelationInTx(db, organizationId, projectId, {
              fromPersonId: input.anchorPersonId,
              toPersonId: companionPerson.id,
              kind: "spouse",
              fromRoleLabel: input.companion.spouseRelation.fromRoleLabel,
              toRoleLabel: input.companion.spouseRelation.toRoleLabel,
              sortOrder: input.companion.spouseRelation.sortOrder,
            }),
          );
        }
        createdRelations.push(
          await createRelationInTx(db, organizationId, projectId, {
            fromPersonId: companionPerson.id,
            toPersonId: createdPerson.id,
            kind: input.companion.childRelation.kind,
            toRoleLabel: input.companion.childRelation.toRoleLabel,
          }),
        );
      }

      for (const item of input.events ?? []) {
        await createPersonEventInTx(
          db,
          organizationId,
          projectId,
          createdPerson.id,
          bindCoupleEventRelation(item, createdPerson.id, createdRelations),
        );
      }

      const anchorEvents: PersonEventView[] = [];
      for (const ev of input.anchorEvents ?? []) {
        anchorEvents.push(
          await createPersonEventInTx(
            db,
            organizationId,
            projectId,
            input.anchorPersonId,
            bindCoupleEventRelation(ev, input.anchorPersonId, createdRelations),
          ),
        );
      }

      const person =
        (await getPerson(db, projectId, createdPerson.id)) ?? createdPerson;

      return {
        person,
        companionPerson,
        relations: createdRelations,
        anchorEvents,
      };
    },
  );
}
