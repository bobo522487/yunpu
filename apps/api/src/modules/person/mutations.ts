import {
  lineage,
  lineageProjection,
  mediaLink,
  person,
  personAttribute,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  ApiRelationKind,
  CoupleEventType,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  CreateRelationInput,
  CreateRelativeEventInput,
  CreateRelativeInput,
  GenealogyDateInput,
  GenealogyPlaceInput,
  PersonSex,
  ReorderPersonChildrenInput,
  UpdatePersonAggregateInput,
  UpdatePersonEventInput,
  UpdatePersonNameInput,
  UpdateRelationInput,
} from "@yunpu/shared";
import {
  COUPLE_EVENT_TYPES,
  findBirthYearOrderConflict,
  LINEAGE_PARENT_RELATION_KINDS,
  needsManualRankReorder,
} from "@yunpu/shared";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  conflict,
  notFound,
  validationError,
  versionConflict,
} from "../../lib/errors";
import {
  createPersonAttributeMutation,
  deletePersonAttributeMutation,
  updatePersonAttributeMutation,
} from "./attributes";
import { computeChildOrderUpdates } from "./childOrder";
import {
  hydratePersonsAvatars,
  hydratePersonsDetails,
  mapEventRow,
  mapPersonRow,
  type PersonEventView,
  type PersonNameView,
  type PersonView,
  type ProjectionView,
  type ProjectTx,
  personBaseColumns,
  personEventColumns,
  personNameColumns,
  type RelationView,
  relationColumns,
} from "./person-views";
import {
  countPersonsInProject,
  getPerson,
  getPersonAnchorInfo,
  getPersonEventById,
  getPersonName,
  getProjectionForPerson,
  getRelation,
  hasEventsForRelation,
  lineageExistsInProject,
  listRelationsForPerson,
  personExistsInProject,
} from "./reads";

// ---- pure write-invariant helpers (exported for direct unit testing) ----

/**
 * Single authoritative year-extraction rule shared by `POST /persons`,
 * `PUT /persons/:id/aggregate`, and vital-event year sync.
 *
 * Extracts an integer year from `kind: "date"` (`parts.year`) or `kind: "range"`
 * (`start.parts.year`). Returns `null` for `phrase`, `regnal`/`sexagenary` without
 * a numeric year, or non-integer values.
 */
function parseIsoYearFromNormalized(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const match = /^(-?\d+)-/.exec(iso.trim());
  if (!match) return null;
  const yr = Number.parseInt(match[1], 10);
  return Number.isInteger(yr) ? yr : null;
}

export function extractYearFromDate(
  date: GenealogyDateInput | null | undefined,
): number | null {
  if (!date || typeof date !== "object") return null;
  if (date.kind === "date") {
    const normalized = (date as { normalized?: { start?: unknown } | null })
      .normalized;
    const normYear = parseIsoYearFromNormalized(normalized?.start);
    if (normYear !== null) return normYear;
    const parts = date.parts as { year?: unknown };
    return typeof parts.year === "number" && Number.isInteger(parts.year)
      ? parts.year
      : null;
  }
  if (date.kind === "range") {
    const normalized = (date as { normalized?: { start?: unknown } | null })
      .normalized;
    const normYear = parseIsoYearFromNormalized(normalized?.start);
    if (normYear !== null) return normYear;
    const parts = date.start.parts as { year?: unknown };
    return typeof parts.year === "number" && Number.isInteger(parts.year)
      ? parts.year
      : null;
  }
  if (date.kind === "phrase") {
    const text = (date as { originalText?: unknown }).originalText;
    if (typeof text === "string") {
      const match = /(?<!\d)(-?\d{4})(?!\d)/.exec(text);
      if (match) {
        const yr = Number.parseInt(match[1], 10);
        if (Number.isInteger(yr)) return yr;
      }
    }
  }
  return null;
}

export function isSymmetricRelationKind(kind: ApiRelationKind): boolean {
  return kind === "spouse" || kind === "partner";
}

export function normalizeSymmetricPair(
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

/** POST /relatives creates spouse relations and couple events in one transaction. */
export function bindCoupleEventRelation(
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

// ---- internal SQL helpers ----

async function resolveOrCreateDefaultLineageId(tx: ProjectTx): Promise<string> {
  const existing = await tx.db
    .select({ id: lineage.id })
    .from(lineage)
    .where(eq(lineage.projectId, tx.projectId))
    .orderBy(asc(lineage.seq), asc(lineage.createdAt), asc(lineage.id))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const inserted = await tx.db
    .insert(lineage)
    .values({
      projectId: tx.projectId,
      name: "主谱系",
    })
    .returning({ id: lineage.id });
  return inserted[0].id;
}

async function clearPrimaryPersonName(
  tx: ProjectTx,
  personId: string,
): Promise<void> {
  await tx.db
    .update(personName)
    .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.isPrimary, true),
      ),
    );
}

async function clearPrimaryParentRelation(
  tx: ProjectTx,
  toPersonId: string,
): Promise<void> {
  await tx.db
    .update(personRelation)
    .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.toPersonId, toPersonId),
        eq(personRelation.isPrimary, true),
      ),
    );
}

async function assertCoupleRelationForPerson(
  tx: ProjectTx,
  personId: string,
  relationId: string,
): Promise<void> {
  const rel = await getRelation(tx, relationId);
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

async function syncPersonVitalYearForType(
  tx: ProjectTx,
  personId: string,
  vitalType: "birth" | "death",
  options: { markDeceased?: boolean } = {},
): Promise<void> {
  const rows = await tx.db
    .select({ structuredDate: personEvent.structuredDate })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
        eq(personEvent.personId, personId),
        eq(personEvent.type, vitalType),
      ),
    )
    .limit(1);
  const year = rows[0] ? extractYearFromDate(rows[0].structuredDate) : null;
  await tx.db
    .update(person)
    .set({
      ...(vitalType === "birth" ? { birthYear: year } : { deathYear: year }),
      ...(options.markDeceased ? { isLiving: false } : {}),
      updatedAt: sql`clock_timestamp()`,
    })
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)));
}

// ---- Person mutations ----

export async function createPersonMutation(
  tx: ProjectTx,
  input: CreatePersonInput,
  options?: { primaryName?: CreatePersonNameInput },
): Promise<PersonView> {
  let lineageId = input.lineageId;
  if (lineageId) {
    if (!(await lineageExistsInProject(tx, lineageId))) {
      throw notFound();
    }
  } else {
    lineageId = await resolveOrCreateDefaultLineageId(tx);
  }

  const birthYear = input.birthYear ?? null;
  const deathYear = input.deathYear ?? null;
  const isLiving = input.isLiving ?? true;

  const sex = input.sex ?? "unknown";
  const surname = input.surname ?? null;
  const generationWord = input.generationWord ?? null;
  const relationTitle = input.relationTitle ?? null;
  const biography = input.biography ?? null;
  const notes = input.notes ?? null;

  const primaryName = options?.primaryName;
  const primaryKind = primaryName?.kind ?? "formal";
  const primaryValue = primaryName?.value ?? input.displayName;
  const primarySurname =
    primaryName?.surname !== undefined ? primaryName.surname : surname;
  const primaryLabel = primaryName?.label ?? null;

  const { db, projectId } = tx;
  const executed = await db.execute<PersonView>(sql`
    WITH inserted_person AS (
      INSERT INTO person (
        project_id, lineage_id, sex, surname,
        birth_year, death_year, is_living,
        generation_word, relation_title, biography, notes
      )
      VALUES (
        ${projectId}::uuid,
        ${lineageId}::uuid,
        ${sex},
        ${surname},
        ${birthYear},
        ${deathYear},
        ${isLiving},
        ${generationWord},
        ${relationTitle},
        ${biography},
        ${notes}
      )
      RETURNING
        id, project_id, lineage_id, sex, surname, display_name,
        birth_year, death_year, is_living,
        generation_word, relation_title, biography, biography_manual, notes,
        avatar_asset_id, version, created_at, updated_at
    ),
    inserted_name AS (
      INSERT INTO person_name (
        project_id, person_id, kind, value,
        surname, label, is_primary
      )
      SELECT
        ${projectId}::uuid,
        ip.id,
        ${primaryKind},
        ${primaryValue},
        ${primarySurname},
        ${primaryLabel},
        true
      FROM inserted_person ip
      RETURNING id, project_id, person_id, kind, value,
                surname, label, is_primary, created_at, updated_at
    )
    SELECT
      ip.id,
      ip.project_id AS "projectId",
      ip.lineage_id AS "lineageId",
      inm.value AS "displayName",
      ip.sex,
      ip.surname,
      ip.birth_year AS "birthYear",
      ip.death_year AS "deathYear",
      ip.is_living AS "isLiving",
      ip.generation_word AS "generationWord",
      ip.relation_title AS "relationTitle",
      ip.biography,
      ip.biography_manual AS "biographyManual",
      ip.notes,
      NULL::text AS "avatarKey",
      ip.avatar_asset_id AS "avatarAssetId",
      ip.version,
      to_char(ip.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
      to_char(ip.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt"
    FROM inserted_person ip
    JOIN inserted_name inm ON inm.person_id = ip.id
  `);
  const rows = (executed as unknown as { rows: PersonView[] }).rows;
  const view = rows[0];
  if (!view) throw new Error("person insert failed");
  const hydrated = await hydratePersonsDetails(tx, [view]);
  return hydrated[0] ?? view;
}

export type UpdatePersonValues = {
  sex?: PersonSex;
  surname?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  isLiving?: boolean;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
  biographyManual?: boolean;
  notes?: string | null;
  extras?: Record<string, unknown> | null;
};

/**
 * 唯一的人物聚合 CAS 标量更新核心（由 `PUT /persons/:id/aggregate` 调用）。
 * 当后续还需在同一事务内更新名号/事件/关系时传入 `{ hydrate: false }`，避免重复查询。
 */
export async function casUpdatePersonCore(
  tx: ProjectTx,
  personId: string,
  expectedVersion: number,
  values: UpdatePersonValues,
  options: { hydrate?: boolean } = {},
): Promise<PersonView> {
  const effectiveValues: UpdatePersonValues = {
    ...values,
    // 在世人物切回存态时先清空 deathYear，避免 ck_person_life_years 先于后续 events.deleteIds 触发
    ...(values.isLiving === true && values.deathYear === undefined
      ? { deathYear: null }
      : {}),
  };
  if (
    effectiveValues.isLiving === true &&
    effectiveValues.deathYear !== null &&
    effectiveValues.deathYear !== undefined
  ) {
    throw validationError({
      deathYear: ["在世人物不能设置卒年"],
    });
  }

  const set: Record<string, unknown> = {
    version: sql`${person.version} + 1`,
    updatedAt: sql`clock_timestamp()`,
  };
  for (const key of [
    "sex",
    "surname",
    "birthYear",
    "deathYear",
    "isLiving",
    "generationWord",
    "relationTitle",
    "biography",
    "biographyManual",
    "notes",
    "extras",
  ] as const) {
    if (effectiveValues[key] !== undefined) set[key] = effectiveValues[key];
  }

  const { db, projectId } = tx;
  const rows = await db
    .update(person)
    .set(set)
    .where(
      and(
        eq(person.projectId, projectId),
        eq(person.id, personId),
        eq(person.version, expectedVersion),
      ),
    )
    .returning(personBaseColumns);
  const updated = rows[0];
  if (!updated) {
    if (!(await personExistsInProject(tx, personId))) {
      throw notFound();
    }
    throw versionConflict();
  }

  const base = mapPersonRow(updated);
  if (options.hydrate === false) {
    const resolved = await hydratePersonsAvatars(tx, [base]);
    return resolved[0] ?? base;
  }
  const hydrated = await hydratePersonsDetails(tx, [base]);
  return hydrated[0] ?? base;
}

export async function deletePersonMutation(
  tx: ProjectTx,
  personId: string,
): Promise<void> {
  const rows = await tx.db
    .delete(person)
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .returning({ id: person.id });
  if (rows.length === 0) throw notFound();
  // Polymorphic media_link has no FK on target_id; clean up person links explicitly.
  await tx.db
    .delete(mediaLink)
    .where(
      and(
        eq(mediaLink.projectId, tx.projectId),
        eq(mediaLink.targetType, "person"),
        eq(mediaLink.targetId, personId),
      ),
    );
}

// ---- PersonName mutations ----

export async function createPersonNameMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  if (!(await personExistsInProject(tx, personId))) {
    throw notFound();
  }
  if (input.isPrimary) {
    await clearPrimaryPersonName(tx, personId);
  }
  const rows = await tx.db
    .insert(personName)
    .values({
      projectId: tx.projectId,
      personId,
      kind: input.kind,
      value: input.value,
      surname: input.surname ?? null,
      label: input.label ?? null,
      isPrimary: input.isPrimary ?? false,
    })
    .returning(personNameColumns);
  return rows[0];
}

export async function updatePersonNameMutation(
  tx: ProjectTx,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  const existing = await getPersonName(tx, personId, nameId);
  if (!existing) throw notFound();

  if (input.isPrimary === false && existing.isPrimary) {
    throw conflict("不能取消人物唯一主名，请改设其他名号为主名");
  }
  if (input.isPrimary === true && !existing.isPrimary) {
    await clearPrimaryPersonName(tx, personId);
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
  };
  if (input.kind !== undefined) set.kind = input.kind;
  if (input.value !== undefined) set.value = input.value;
  if (input.surname !== undefined) set.surname = input.surname;
  if (input.label !== undefined) set.label = input.label;
  if (input.isPrimary !== undefined) set.isPrimary = input.isPrimary;

  const rows = await tx.db
    .update(personName)
    .set(set)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.id, nameId),
      ),
    )
    .returning(personNameColumns);
  const updated = rows[0];
  if (!updated) throw notFound();
  return updated;
}

export async function deletePersonNameMutation(
  tx: ProjectTx,
  personId: string,
  nameId: string,
): Promise<void> {
  const existing = await getPersonName(tx, personId, nameId);
  if (!existing) throw notFound();
  if (existing.isPrimary) {
    throw conflict("不能删除人物主名");
  }
  const rows = await tx.db
    .delete(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.id, nameId),
      ),
    )
    .returning({ id: personName.id });
  if (rows.length === 0) throw notFound();
}

// ---- PersonRelation mutations ----

export async function createRelationMutation(
  tx: ProjectTx,
  input: CreateRelationInput,
): Promise<RelationView> {
  if (
    (await countPersonsInProject(tx, [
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
    await clearPrimaryParentRelation(tx, toPersonId);
  }

  const rows = await tx.db
    .insert(personRelation)
    .values({
      projectId: tx.projectId,
      fromPersonId,
      toPersonId,
      kind,
      fromRoleLabel: fromRoleLabel ?? null,
      toRoleLabel: toRoleLabel ?? null,
      sortOrder: input.sortOrder ?? null,
      isPrimary,
      note: input.note ?? null,
    })
    .returning(relationColumns);
  return rows[0];
}

export async function updateRelationMutation(
  tx: ProjectTx,
  relationId: string,
  input: UpdateRelationInput,
  scopedPersonId?: string,
): Promise<RelationView> {
  const existing = await getRelation(tx, relationId);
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
    (await hasEventsForRelation(tx, relationId))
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
    await clearPrimaryParentRelation(tx, toPersonId);
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
    fromPersonId,
    toPersonId,
    kind: nextKind,
    fromRoleLabel,
    toRoleLabel,
  };
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;
  if (nextIsPrimary !== undefined) set.isPrimary = nextIsPrimary;
  if (input.note !== undefined) set.note = input.note;

  const rows = await tx.db
    .update(personRelation)
    .set(set)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, relationId),
      ),
    )
    .returning(relationColumns);
  const updated = rows[0];
  if (!updated) throw notFound();
  return updated;
}

export async function deleteRelationMutation(
  tx: ProjectTx,
  relationId: string,
): Promise<void> {
  const rows = await tx.db
    .delete(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, relationId),
      ),
    )
    .returning({ id: personRelation.id });
  if (rows.length === 0) throw notFound();
}

// ---- PersonEvent mutations ----

export async function createPersonEventMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  if (!(await personExistsInProject(tx, personId))) {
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
    await assertCoupleRelationForPerson(tx, personId, input.relationId);
    const rows = await tx.db
      .insert(personEvent)
      .values({
        projectId: tx.projectId,
        personId: null,
        relationId: input.relationId,
        type: input.type,
        subType: input.subType ?? null,
        structuredDate: input.structuredDate ?? null,
        sortDate: input.sortDate ?? null,
        structuredPlace: input.structuredPlace ?? null,
        description: input.description ?? null,
        metadata: input.metadata ?? null,
        visibility: input.visibility ?? "clan",
        origin: input.origin ?? "asserted",
        extras: input.extras ?? null,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning(personEventColumns);
    return mapEventRow(rows[0]);
  }
  if (input.relationId) {
    throw validationError({
      relationId: ["个人事件不得绑定 relationId"],
    });
  }
  const rows = await tx.db
    .insert(personEvent)
    .values({
      projectId: tx.projectId,
      personId,
      relationId: null,
      type: input.type,
      subType: input.subType ?? null,
      structuredDate: input.structuredDate ?? null,
      sortDate: input.sortDate ?? null,
      structuredPlace: input.structuredPlace ?? null,
      description: input.description ?? null,
      metadata: input.metadata ?? null,
      visibility: input.visibility ?? "clan",
      origin: input.origin ?? "asserted",
      extras: input.extras ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(personEventColumns);
  const created = mapEventRow(rows[0]);
  if (input.type === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  } else if (input.type === "death") {
    await syncPersonVitalYearForType(tx, personId, "death", {
      markDeceased: true,
    });
  }
  return created;
}

export async function updatePersonEventMutation(
  tx: ProjectTx,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  const existing = await getPersonEventById(tx, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(tx, personId, existing.relationId);
  }

  const nextType = input.type ?? existing.type;
  const nextIsCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
    nextType,
  );
  const nextRelationId =
    input.relationId !== undefined ? input.relationId : existing.relationId;

  let ownerUpdates: { personId: string | null; relationId: string | null };
  if (nextIsCouple) {
    if (!nextRelationId) {
      throw validationError({
        relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
      });
    }
    await assertCoupleRelationForPerson(tx, personId, nextRelationId);
    ownerUpdates = { personId: null, relationId: nextRelationId };
  } else {
    if (input.relationId) {
      throw validationError({
        relationId: ["个人事件不得绑定 relationId"],
      });
    }
    ownerUpdates = { personId, relationId: null };
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
    personId: ownerUpdates.personId,
    relationId: ownerUpdates.relationId,
  };
  if (input.type !== undefined) set.type = input.type;
  if (input.subType !== undefined) set.subType = input.subType;
  if (input.structuredDate !== undefined)
    set.structuredDate = input.structuredDate;
  if (input.sortDate !== undefined) set.sortDate = input.sortDate;
  if (input.structuredPlace !== undefined)
    set.structuredPlace = input.structuredPlace;
  if (input.description !== undefined) set.description = input.description;
  if (input.metadata !== undefined) set.metadata = input.metadata;
  if (input.visibility !== undefined) set.visibility = input.visibility;
  if (input.origin !== undefined) set.origin = input.origin;
  if (input.extras !== undefined) set.extras = input.extras;
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;

  const rows = await tx.db
    .update(personEvent)
    .set(set)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .returning(personEventColumns);
  const updated = rows[0] ? mapEventRow(rows[0]) : null;
  if (!updated) throw notFound();
  if (existing.type === "birth" || nextType === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  }
  if (existing.type === "death" || nextType === "death") {
    await syncPersonVitalYearForType(tx, personId, "death", {
      markDeceased: nextType === "death",
    });
  }
  return updated;
}

export async function deletePersonEventMutation(
  tx: ProjectTx,
  personId: string,
  eventId: string,
): Promise<void> {
  const existing = await getPersonEventById(tx, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(tx, personId, existing.relationId);
  }
  const rows = await tx.db
    .delete(personEvent)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .returning({ id: personEvent.id });
  if (rows.length === 0) throw notFound();
  if (existing.type === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  } else if (existing.type === "death") {
    await syncPersonVitalYearForType(tx, personId, "death");
  }
}

// ---- Aggregate & Relative mutations ----

export async function updatePersonAggregateMutation(
  tx: ProjectTx,
  personId: string,
  input: UpdatePersonAggregateInput,
): Promise<{
  person: PersonView;
  relations: RelationView[];
  projection: ProjectionView | null;
}> {
  const mutatesDeathEvent =
    (input.events?.create ?? []).some((ev) => ev.type === "death") ||
    (input.events?.update ?? []).some((ev) => ev.type === "death");
  if (input.person?.isLiving === true && mutatesDeathEvent) {
    throw validationError({
      isLiving: ["在世人物不能同时记录死亡事件"],
    });
  }

  const updatedBase = await casUpdatePersonCore(
    tx,
    personId,
    input.version,
    input.person ?? {},
    { hydrate: false },
  );

  if (input.names) {
    for (const nameId of input.names.deleteIds ?? []) {
      await deletePersonNameMutation(tx, personId, nameId);
    }
    for (const { id, ...patch } of input.names.update ?? []) {
      await updatePersonNameMutation(tx, personId, id, patch);
    }
    for (const item of input.names.create ?? []) {
      await createPersonNameMutation(tx, personId, item);
    }
  }

  if (input.attributes) {
    for (const attributeId of input.attributes.deleteIds ?? []) {
      await deletePersonAttributeMutation(tx, personId, attributeId, {
        bumpPersonVersion: false,
      });
    }
    for (const { id, ...patch } of input.attributes.update ?? []) {
      await updatePersonAttributeMutation(tx, personId, id, patch, {
        bumpPersonVersion: false,
      });
    }
    for (const item of input.attributes.create ?? []) {
      await createPersonAttributeMutation(tx, personId, item, {
        bumpPersonVersion: false,
      });
    }
  }

  if (input.events) {
    for (const eventId of input.events.deleteIds ?? []) {
      await deletePersonEventMutation(tx, personId, eventId);
    }
    for (const { id, ...patch } of input.events.update ?? []) {
      await updatePersonEventMutation(tx, personId, id, patch);
    }
    for (const item of input.events.create ?? []) {
      await createPersonEventMutation(tx, personId, item);
    }
  }

  // 在事件删改之后再核验最终在世状态与死亡事件一致性，确保 isLiving=true + deleteIds(death) 可单次原子完成
  if (input.person?.isLiving === true) {
    const remainingDeaths = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, personId),
          eq(personEvent.type, "death"),
        ),
      )
      .limit(1);
    if (remainingDeaths.length > 0) {
      throw validationError({
        isLiving: ["在世人物不能保留死亡事件，请同时删除死亡事件"],
      });
    }
  }

  if (input.relations) {
    for (const relationId of input.relations.deleteIds ?? []) {
      const existing = await getRelation(tx, relationId);
      if (
        !existing ||
        (existing.fromPersonId !== personId && existing.toPersonId !== personId)
      ) {
        throw notFound();
      }
      await deleteRelationMutation(tx, relationId);
    }
    for (const { id, ...patch } of input.relations.update ?? []) {
      await updateRelationMutation(tx, id, patch, personId);
    }
    for (const item of input.relations.create ?? []) {
      if (item.fromPersonId !== personId && item.toPersonId !== personId) {
        throw validationError({
          relations: ["关系必须关联当前人物"],
        });
      }
      await createRelationMutation(tx, item);
    }
  }

  const hydratedPerson = await getPerson(tx, personId);
  const relations = await listRelationsForPerson(tx, personId);
  const projection = await getProjectionForPerson(tx, personId);

  return {
    person: hydratedPerson ?? updatedBase,
    relations,
    projection,
  };
}

export async function createRelativeMutation(
  tx: ProjectTx,
  input: CreateRelativeInput,
): Promise<{
  person: PersonView;
  companionPerson: PersonView | null;
  relations: RelationView[];
  anchorEvents: PersonEventView[];
}> {
  const anchor = await getPersonAnchorInfo(tx, input.anchorPersonId);
  if (!anchor) throw notFound();

  const primaryNameInput = (input.names ?? []).find((item) => item.isPrimary);
  const createdPerson = await createPersonMutation(
    tx,
    {
      ...input.person,
      lineageId: input.person.lineageId ?? anchor.lineageId,
    },
    primaryNameInput ? { primaryName: primaryNameInput } : undefined,
  );

  for (const item of input.names ?? []) {
    if (item === primaryNameInput) continue;
    await createPersonNameMutation(tx, createdPerson.id, item);
  }

  const createdRelations: RelationView[] = [];
  for (const rel of input.relations) {
    const otherPersonId = rel.otherPersonId ?? input.anchorPersonId;
    const fromPersonId =
      rel.direction === "new_to_other" ? createdPerson.id : otherPersonId;
    const toPersonId =
      rel.direction === "new_to_other" ? otherPersonId : createdPerson.id;
    createdRelations.push(
      await createRelationMutation(tx, {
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
    companionPerson = await createPersonMutation(tx, {
      ...input.companion.person,
      lineageId: input.companion.person.lineageId ?? createdPerson.lineageId,
    });
    if (input.companion.spouseRelation) {
      createdRelations.push(
        await createRelationMutation(tx, {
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
      await createRelationMutation(tx, {
        fromPersonId: companionPerson.id,
        toPersonId: createdPerson.id,
        kind: input.companion.childRelation.kind,
        toRoleLabel: input.companion.childRelation.toRoleLabel,
      }),
    );
  }

  for (const item of input.events ?? []) {
    await createPersonEventMutation(
      tx,
      createdPerson.id,
      bindCoupleEventRelation(item, createdPerson.id, createdRelations),
    );
  }

  const anchorEvents: PersonEventView[] = [];
  for (const ev of input.anchorEvents ?? []) {
    anchorEvents.push(
      await createPersonEventMutation(
        tx,
        input.anchorPersonId,
        bindCoupleEventRelation(ev, input.anchorPersonId, createdRelations),
      ),
    );
  }

  const hydratedPerson =
    (await getPerson(tx, createdPerson.id)) ?? createdPerson;

  return {
    person: hydratedPerson,
    companionPerson,
    relations: createdRelations,
    anchorEvents,
  };
}

export interface ReplaceLineageGraphPersonSpec {
  refKey: string;
  input: Omit<CreatePersonInput, "lineageId">;
  names: CreatePersonNameInput[];
  events: CreatePersonEventInput[];
}

export interface ReplaceLineageGraphRelationSpec {
  fromRefKey: string;
  toRefKey: string;
  kind: ApiRelationKind;
  isPrimary?: boolean;
  sortOrder?: number;
  note?: string;
}

export interface ReplaceLineageGraphCoupleEventSpec {
  husbandRefKey: string;
  wifeRefKey: string;
  type: CoupleEventType;
  subType?: string;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string;
  structuredPlace?: CreatePersonEventInput["structuredPlace"];
  description?: string;
  metadata?: CreatePersonEventInput["metadata"];
  visibility?: CreatePersonEventInput["visibility"];
  sortOrder?: number;
}

export interface ReplaceLineageGraphInput {
  persons: ReplaceLineageGraphPersonSpec[];
  relations: ReplaceLineageGraphRelationSpec[];
  coupleEvents: ReplaceLineageGraphCoupleEventSpec[];
}

/**
 * Single-transaction replacement of all persons, names, relations, events
 * (both personal and relation-bound couple events), and lineage projections
 * within a target lineage.
 */
export async function replaceLineageGraphMutation(
  tx: ProjectTx,
  lineageId: string,
  bundle: ReplaceLineageGraphInput,
): Promise<{ personCount: number; relationCount: number; eventCount: number }> {
  const existingRows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    );
  const existingIds = existingRows.map((row) => row.id);

  if (existingIds.length > 0) {
    const existingRelRows = await tx.db
      .select({ id: personRelation.id })
      .from(personRelation)
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          or(
            inArray(personRelation.fromPersonId, existingIds),
            inArray(personRelation.toPersonId, existingIds),
          ),
        ),
      );
    const existingRelIds = existingRelRows.map((row) => row.id);

    await tx.db
      .delete(lineageProjection)
      .where(
        and(
          eq(lineageProjection.projectId, tx.projectId),
          inArray(lineageProjection.personId, existingIds),
        ),
      );

    await tx.db
      .delete(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          existingRelIds.length > 0
            ? or(
                inArray(personEvent.personId, existingIds),
                inArray(personEvent.relationId, existingRelIds),
              )
            : inArray(personEvent.personId, existingIds),
        ),
      );

    await tx.db
      .delete(personRelation)
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          or(
            inArray(personRelation.fromPersonId, existingIds),
            inArray(personRelation.toPersonId, existingIds),
          ),
        ),
      );

    await tx.db
      .delete(personName)
      .where(
        and(
          eq(personName.projectId, tx.projectId),
          inArray(personName.personId, existingIds),
        ),
      );

    await tx.db
      .delete(person)
      .where(
        and(
          eq(person.projectId, tx.projectId),
          eq(person.lineageId, lineageId),
        ),
      );
  }

  const personIdByRef = new Map<string, string>();
  let eventCount = 0;

  for (const spec of bundle.persons) {
    const createdPerson = await createPersonMutation(tx, {
      ...spec.input,
      lineageId,
    });
    personIdByRef.set(spec.refKey, createdPerson.id);

    for (const nameInput of spec.names) {
      await createPersonNameMutation(tx, createdPerson.id, nameInput);
    }

    for (const evInput of spec.events) {
      await createPersonEventMutation(tx, createdPerson.id, evInput);
      eventCount += 1;
    }
  }

  const spouseRelIdByPair = new Map<string, string>();
  let relationCount = 0;

  for (const rel of bundle.relations) {
    const fromPersonId = personIdByRef.get(rel.fromRefKey);
    const toPersonId = personIdByRef.get(rel.toRefKey);
    if (!fromPersonId || !toPersonId) continue;

    const createdRel = await createRelationMutation(tx, {
      fromPersonId,
      toPersonId,
      kind: rel.kind,
      isPrimary: rel.isPrimary,
      sortOrder: rel.sortOrder,
      note: rel.note,
    });
    relationCount += 1;

    if (rel.kind === "spouse" || rel.kind === "partner") {
      spouseRelIdByPair.set(
        `${rel.fromRefKey}::${rel.toRefKey}`,
        createdRel.id,
      );
      spouseRelIdByPair.set(
        `${rel.toRefKey}::${rel.fromRefKey}`,
        createdRel.id,
      );
    }
  }

  for (const cev of bundle.coupleEvents) {
    const relationId = spouseRelIdByPair.get(
      `${cev.husbandRefKey}::${cev.wifeRefKey}`,
    );
    const husbandId = personIdByRef.get(cev.husbandRefKey);
    if (!relationId || !husbandId) continue;

    await createPersonEventMutation(tx, husbandId, {
      type: cev.type,
      subType: cev.subType,
      relationId,
      structuredDate: cev.structuredDate ?? undefined,
      sortDate: cev.sortDate,
      structuredPlace: cev.structuredPlace ?? undefined,
      description: cev.description,
      metadata: cev.metadata,
      visibility: cev.visibility,
      origin: "imported",
      sortOrder: cev.sortOrder,
    });
    eventCount += 1;
  }

  return {
    personCount: personIdByRef.size,
    relationCount,
    eventCount,
  };
}

// ---- high-leverage transactional profile & idempotent relation entrypoints ----

export interface CreatePersonProfileInput {
  lineageId: string;
  displayName: string;
  sex: PersonSex;
  surname?: string | null;
  generationWord?: string | null;
  isLiving: boolean;
  birthYear?: number | null;
  deathYear?: number | null;
  biography?: string | null;
  alias?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  birthDateStructured?: GenealogyDateInput | null;
  birthPlaceStructured?: GenealogyPlaceInput | null;
  deathDateStructured?: GenealogyDateInput | null;
  education?: string | null;
  occupation?: string | null;
  phone?: string | null;
  email?: string | null;
  wechat?: string | null;
  currentResidence?: string | null;
}

export type MergeablePersonAttributeKind =
  | "education_level"
  | "occupation"
  | "phone"
  | "email"
  | "wechat"
  | "address"
  | "id_card";

export interface MergePersonProfilePatch {
  corePatch: Pick<
    UpdatePersonValues,
    | "surname"
    | "sex"
    | "generationWord"
    | "isLiving"
    | "birthYear"
    | "deathYear"
    | "biography"
  >;
  primaryNameValue?: string | null;
  alias?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  birthDateStructured?: GenealogyDateInput | null;
  birthPlaceStructured?: GenealogyPlaceInput | null;
  deathDateStructured?: GenealogyDateInput | null;
  attributes?: ReadonlyArray<{
    kind: MergeablePersonAttributeKind;
    value: string;
  }>;
  currentResidence?: string | null;
}

async function upsertPersonAttributeInTx(
  tx: ProjectTx,
  personId: string,
  kind: MergeablePersonAttributeKind,
  value: string,
): Promise<void> {
  // ADR-0086：person_attribute 不再持久化明文证件号，身份证仅保留于采丁加密提交记录中
  if (kind === "id_card") return;
  const existingRows = await tx.db
    .select({ id: personAttribute.id })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.kind, kind),
      ),
    )
    .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt))
    .limit(1);

  if (existingRows[0]) {
    await updatePersonAttributeMutation(tx, personId, existingRows[0].id, {
      value,
    });
  } else {
    await createPersonAttributeMutation(tx, personId, {
      kind,
      value,
      origin: "asserted",
      sortOrder: 0,
    });
  }
}

async function upsertSecondaryNameInTx(
  tx: ProjectTx,
  personId: string,
  kind: "aka" | "courtesy" | "art",
  value: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personName.id })
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.kind, kind),
      ),
    )
    .limit(1);

  if (existingRows[0]) {
    await updatePersonNameMutation(tx, personId, existingRows[0].id, { value });
  } else {
    await createPersonNameMutation(tx, personId, {
      kind,
      value,
      isPrimary: false,
    });
  }
}

/** 事务内一次性创建人物及其字/号、生卒事件与扩展属性。 */
export async function createPersonWithProfileInTx(
  tx: ProjectTx,
  input: CreatePersonProfileInput,
): Promise<{ id: string }> {
  const created = await createPersonMutation(tx, {
    lineageId: input.lineageId,
    displayName: input.displayName,
    surname: input.surname ?? undefined,
    sex: input.sex,
    generationWord: input.generationWord ?? undefined,
    isLiving: input.isLiving,
    birthYear: input.birthYear ?? undefined,
    deathYear: input.deathYear ?? undefined,
    biography: input.biography ?? undefined,
  });

  if (input.alias) {
    await createPersonNameMutation(tx, created.id, {
      kind: "aka",
      value: input.alias,
      isPrimary: false,
    });
  }
  if (input.courtesyName) {
    await createPersonNameMutation(tx, created.id, {
      kind: "courtesy",
      value: input.courtesyName,
      isPrimary: false,
    });
  }
  if (input.artName) {
    await createPersonNameMutation(tx, created.id, {
      kind: "art",
      value: input.artName,
      isPrimary: false,
    });
  }
  if (input.birthDateStructured || input.birthPlaceStructured) {
    await createPersonEventMutation(tx, created.id, {
      type: "birth",
      structuredDate: input.birthDateStructured ?? undefined,
      structuredPlace: input.birthPlaceStructured ?? undefined,
    });
  }
  if (input.deathDateStructured) {
    await createPersonEventMutation(tx, created.id, {
      type: "death",
      structuredDate: input.deathDateStructured,
    });
  }
  if (input.education) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "education_level",
      value: input.education,
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.occupation) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "occupation",
      value: input.occupation,
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.phone) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "phone",
      value: input.phone,
      visibility: "editors_only",
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.email) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "email",
      value: input.email,
      visibility: "editors_only",
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.wechat) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "wechat",
      value: input.wechat,
      visibility: "editors_only",
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.currentResidence) {
    await createPersonAttributeMutation(tx, created.id, {
      kind: "address",
      value: input.currentResidence,
      visibility: "editors_only",
      origin: "asserted",
      sortOrder: 0,
    });
  }

  return { id: created.id };
}

/** 事务内按补丁合并既有档案：CAS 更新标量、upsert 主/副名号、补录生卒事件与属性（遵循 ADR-0086）。 */
export async function mergePersonProfileInTx(
  tx: ProjectTx,
  targetPersonId: string,
  patch: MergePersonProfilePatch,
): Promise<void> {
  const [existingRow] = await tx.db
    .select({ version: person.version })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.id, targetPersonId)),
    )
    .limit(1);
  if (!existingRow) throw notFound();

  if (Object.keys(patch.corePatch).length > 0) {
    await casUpdatePersonCore(
      tx,
      targetPersonId,
      existingRow.version,
      patch.corePatch,
      { hydrate: false },
    );
  }

  if (patch.primaryNameValue) {
    const primaryRows = await tx.db
      .select({ id: personName.id })
      .from(personName)
      .where(
        and(
          eq(personName.projectId, tx.projectId),
          eq(personName.personId, targetPersonId),
          eq(personName.isPrimary, true),
        ),
      )
      .limit(1);
    if (primaryRows[0]) {
      await updatePersonNameMutation(tx, targetPersonId, primaryRows[0].id, {
        value: patch.primaryNameValue,
      });
    } else {
      await createPersonNameMutation(tx, targetPersonId, {
        kind: "formal",
        value: patch.primaryNameValue,
        isPrimary: true,
      });
    }
  }

  if (patch.alias) {
    await upsertSecondaryNameInTx(tx, targetPersonId, "aka", patch.alias);
  }
  if (patch.courtesyName) {
    await upsertSecondaryNameInTx(
      tx,
      targetPersonId,
      "courtesy",
      patch.courtesyName,
    );
  }
  if (patch.artName) {
    await upsertSecondaryNameInTx(tx, targetPersonId, "art", patch.artName);
  }
  if (patch.birthDateStructured || patch.birthPlaceStructured) {
    const existingBirth = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, targetPersonId),
          eq(personEvent.type, "birth"),
        ),
      )
      .limit(1);
    if (existingBirth[0]) {
      await updatePersonEventMutation(tx, targetPersonId, existingBirth[0].id, {
        ...(patch.birthDateStructured !== undefined
          ? { structuredDate: patch.birthDateStructured }
          : {}),
        ...(patch.birthPlaceStructured !== undefined
          ? { structuredPlace: patch.birthPlaceStructured }
          : {}),
      });
    } else {
      await createPersonEventMutation(tx, targetPersonId, {
        type: "birth",
        structuredDate: patch.birthDateStructured ?? undefined,
        structuredPlace: patch.birthPlaceStructured ?? undefined,
      });
    }
  }
  if (patch.deathDateStructured) {
    await createPersonEventMutation(tx, targetPersonId, {
      type: "death",
      structuredDate: patch.deathDateStructured,
    });
  }

  for (const attr of patch.attributes ?? []) {
    await upsertPersonAttributeInTx(tx, targetPersonId, attr.kind, attr.value);
  }
  if (patch.currentResidence) {
    await upsertPersonAttributeInTx(
      tx,
      targetPersonId,
      "address",
      patch.currentResidence,
    );
  }
}

/** 事务内幂等建立亲子关系，若子辈已存在主父/主母则自动将 preferPrimary 回退为 false。 */
export async function ensureParentRelationInTx(
  tx: ProjectTx,
  parentPersonId: string,
  childPersonId: string,
  kind: "biological_parent" | "adoptive_parent" | "ritual_heir",
  preferPrimary: boolean,
): Promise<boolean> {
  if (parentPersonId === childPersonId) return false;
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, parentPersonId),
        eq(personRelation.toPersonId, childPersonId),
      ),
    )
    .limit(1);
  if (existing.length > 0) return false;

  let isPrimary = preferPrimary;
  if (preferPrimary) {
    const existingPrimary = await tx.db
      .select({ id: personRelation.id })
      .from(personRelation)
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          eq(personRelation.toPersonId, childPersonId),
          eq(personRelation.isPrimary, true),
        ),
      )
      .limit(1);
    if (existingPrimary.length > 0) {
      isPrimary = false;
    }
  }

  await createRelationMutation(tx, {
    fromPersonId: parentPersonId,
    toPersonId: childPersonId,
    kind,
    isPrimary,
  });
  return true;
}

/** 事务内幂等建立对称配偶关系（自动归一化端点顺序）。 */
export async function ensureSpouseRelationInTx(
  tx: ProjectTx,
  personAId: string,
  personBId: string,
): Promise<boolean> {
  if (personAId === personBId) return false;
  const pair = normalizeSymmetricPair(personAId, personBId);
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, pair.fromPersonId),
        eq(personRelation.toPersonId, pair.toPersonId),
        eq(personRelation.kind, "spouse"),
      ),
    )
    .limit(1);
  if (existing.length > 0) return false;

  await createRelationMutation(tx, {
    fromPersonId: pair.fromPersonId,
    toPersonId: pair.toPersonId,
    kind: "spouse",
    isPrimary: false,
  });
  return true;
}

const ALL_PARENT_CHILD_RELATION_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
] as const;

/**
 * 调整某位父母名下儿女的排行顺序（写入 person_relation.sort_order），
 * 并按槽位保持算法同步更新共享 >= 2 名儿女的配偶/共同父母名下排序。
 */
export async function reorderPersonChildrenMutation(
  tx: ProjectTx,
  personId: string,
  input: ReorderPersonChildrenInput,
): Promise<{ updatedCount: number }> {
  const exists = await personExistsInProject(tx, personId);
  if (!exists) throw notFound();

  const ownEdges = await tx.db
    .select({
      id: personRelation.id,
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
      sortOrder: personRelation.sortOrder,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, personId),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const ownChildIds = new Set(ownEdges.map((e) => e.toPersonId));
  const invalidIds = input.childIds.filter((id) => !ownChildIds.has(id));
  if (invalidIds.length > 0) {
    throw validationError({
      childIds: ["存在不属于当前人物的儿女 ID，无法调整排行"],
    });
  }
  if (ownChildIds.size < 2) {
    return { updatedCount: 0 };
  }

  const coParentRows = await tx.db
    .select({ fromPersonId: personRelation.fromPersonId })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.toPersonId, [...ownChildIds]),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const allParentIds = [
    ...new Set([personId, ...coParentRows.map((r) => r.fromPersonId)]),
  ];

  const allRelevantEdges = await tx.db
    .select({
      id: personRelation.id,
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
      sortOrder: personRelation.sortOrder,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.fromPersonId, allParentIds),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const allChildIds = [...new Set(allRelevantEdges.map((e) => e.toPersonId))];
  const childRows = allChildIds.length
    ? await tx.db
        .select({
          id: person.id,
          displayName: person.displayName,
          birthYear: person.birthYear,
        })
        .from(person)
        .where(
          and(
            eq(person.projectId, tx.projectId),
            inArray(person.id, allChildIds),
          ),
        )
    : [];
  const childMetaById = new Map(childRows.map((r) => [r.id, r]));
  const birthYearByChildId = new Map<string, number | null>(
    childRows.map((r) => [r.id, r.birthYear]),
  );

  // 兜底校验：全员有互不相同的出生年份时不允许手动调整；混合场景下禁止晚生排在早生之前
  const seenRequested = new Set<string>();
  const finalOwnChildIds: string[] = [];
  for (const cid of input.childIds) {
    if (ownChildIds.has(cid) && !seenRequested.has(cid)) {
      seenRequested.add(cid);
      finalOwnChildIds.push(cid);
    }
  }
  for (const edge of ownEdges) {
    if (!seenRequested.has(edge.toPersonId)) {
      seenRequested.add(edge.toPersonId);
      finalOwnChildIds.push(edge.toPersonId);
    }
  }
  const orderedEntries = finalOwnChildIds.map((id) => {
    const meta = childMetaById.get(id);
    return {
      id,
      displayName: meta?.displayName ?? "",
      birthYear: meta?.birthYear ?? null,
    };
  });
  if (!needsManualRankReorder(orderedEntries)) {
    throw validationError({
      childIds: [
        "所有成员均已记录不同出生年份，系统已按生年自动排行；如需调整请先修改出生日期",
      ],
    });
  }
  const birthConflict = findBirthYearOrderConflict(orderedEntries);
  if (birthConflict) {
    throw validationError({
      childIds: [birthConflict.message],
    });
  }

  const updates = computeChildOrderUpdates(
    personId,
    input.childIds,
    allRelevantEdges,
    birthYearByChildId,
  );

  for (const update of updates) {
    await tx.db
      .update(personRelation)
      .set({ sortOrder: update.sortOrder, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          eq(personRelation.id, update.relationId),
        ),
      );
  }

  return { updatedCount: updates.length };
}
