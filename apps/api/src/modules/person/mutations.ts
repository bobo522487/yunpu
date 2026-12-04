import {
  lineage,
  lineageProjection,
  person,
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
  PersonBirthInfoInput,
  PersonDeathInfoInput,
  PersonSex,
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
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  conflict,
  notFound,
  validationError,
  versionConflict,
} from "../../lib/errors";
import {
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
  getPersonLivingState,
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
 * `PATCH /persons/:id`, `PUT /persons/:id/aggregate`, and `/events` vital-year sync.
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

export function assertLivingDeathConsistency(
  isLiving: boolean,
  deathInfo: PersonDeathInfoInput | null | undefined,
): void {
  if (isLiving && deathInfo) {
    throw validationError({
      deathInfo: ["在世人物不能填写死亡或葬地信息"],
    });
  }
}

export function resolveUpdateLifeYears(values: {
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
        ? extractYearFromDate(values.birthInfo?.structuredDate)
        : undefined;
  const deathYear =
    values.deathYear !== undefined
      ? values.deathYear
      : values.deathInfo !== undefined
        ? extractYearFromDate(values.deathInfo?.structuredDate)
        : undefined;
  return { birthYear, deathYear };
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
      organizationId: tx.organizationId,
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
): Promise<PersonView> {
  let lineageId = input.lineageId;
  if (lineageId) {
    if (!(await lineageExistsInProject(tx, lineageId))) {
      throw notFound();
    }
  } else {
    lineageId = await resolveOrCreateDefaultLineageId(tx);
  }

  const birthYear =
    input.birthYear ?? extractYearFromDate(input.birthInfo?.structuredDate);
  const deathYear =
    input.deathYear ?? extractYearFromDate(input.deathInfo?.structuredDate);
  const isLiving = input.isLiving ?? true;

  assertLivingDeathConsistency(isLiving, input.deathInfo);

  const sex = input.sex ?? "unknown";
  const surname = input.surname ?? null;
  const birthInfoJson = input.birthInfo
    ? JSON.stringify(input.birthInfo)
    : null;
  const deathInfoJson = input.deathInfo
    ? JSON.stringify(input.deathInfo)
    : null;
  const generationWord = input.generationWord ?? null;
  const relationTitle = input.relationTitle ?? null;
  const biography = input.biography ?? null;
  const notes = input.notes ?? null;
  const avatarKey = input.avatarKey ?? null;

  const { db, organizationId, projectId } = tx;
  const executed = await db.execute<PersonView>(sql`
    WITH inserted_person AS (
      INSERT INTO person (
        organization_id, project_id, lineage_id, sex, surname,
        birth_year, death_year, is_living,
        generation_word, relation_title, biography, notes, avatar_key
      )
      VALUES (
        ${organizationId}::uuid,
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
        ${notes},
        ${avatarKey}
      )
      RETURNING
        id, project_id, lineage_id, sex, surname, display_name,
        birth_year, death_year, is_living,
        generation_word, relation_title, biography, notes, avatar_key,
        version, created_at, updated_at
    ),
    inserted_name AS (
      INSERT INTO person_name (
        organization_id, project_id, person_id, kind, value,
        surname, romanized_surname, romanized_name, romanized_suffix, is_primary
      )
      SELECT
        ${organizationId}::uuid,
        ${projectId}::uuid,
        ip.id,
        'formal',
        ${input.displayName},
        ${surname},
        ${input.romanizedSurname ?? null},
        ${input.romanizedName ?? null},
        ${input.romanizedSuffix ?? null},
        true
      FROM inserted_person ip
      RETURNING id, project_id, person_id, kind, value,
                surname, romanized_surname, romanized_name, romanized_suffix,
                label, is_primary, created_at, updated_at
    ),
    inserted_birth AS (
      INSERT INTO person_event (
        organization_id, project_id, person_id, type,
        structured_date, structured_place, description, sort_order
      )
      SELECT ${organizationId}::uuid, ${projectId}::uuid, ip.id, 'birth',
             (${birthInfoJson}::jsonb -> 'structuredDate'),
             (${birthInfoJson}::jsonb -> 'structuredPlace'),
             (${birthInfoJson}::jsonb ->> 'summary'), 0
      FROM inserted_person ip
      WHERE ${birthInfoJson}::jsonb IS NOT NULL
      RETURNING 1
    ),
    inserted_death AS (
      INSERT INTO person_event (
        organization_id, project_id, person_id, type,
        structured_date, structured_place, description, metadata, sort_order
      )
      SELECT ${organizationId}::uuid, ${projectId}::uuid, ip.id, 'death',
             (${deathInfoJson}::jsonb -> 'structuredDate'),
             (${deathInfoJson}::jsonb -> 'structuredPlace'),
             (${deathInfoJson}::jsonb ->> 'summary'),
             jsonb_strip_nulls(jsonb_build_object(
               'cause', ${deathInfoJson}::jsonb ->> 'cause',
               'manualAge', (${deathInfoJson}::jsonb ->> 'manualAge')::int
             )), 0
      FROM inserted_person ip
      WHERE ${deathInfoJson}::jsonb IS NOT NULL
      RETURNING 1
    ),
    inserted_burial AS (
      INSERT INTO person_event (
        organization_id, project_id, person_id, type,
        structured_date, structured_place, sort_order
      )
      SELECT ${organizationId}::uuid, ${projectId}::uuid, ip.id, 'burial',
             (${deathInfoJson}::jsonb -> 'structuredBurialDate'),
             (${deathInfoJson}::jsonb -> 'structuredBurialPlace'), 0
      FROM inserted_person ip
      WHERE ${deathInfoJson}::jsonb IS NOT NULL
        AND (${deathInfoJson}::jsonb ? 'structuredBurialDate'
             OR ${deathInfoJson}::jsonb ? 'structuredBurialPlace')
      RETURNING 1
    )
    SELECT
      ip.id,
      ip.project_id AS "projectId",
      ip.lineage_id AS "lineageId",
      inm.value AS "displayName",
      ip.sex,
      ip.surname,
      CASE
        WHEN inm.surname IS NOT NULL AND inm.value LIKE inm.surname || '%'
             AND length(inm.value) > length(inm.surname)
          THEN substring(inm.value from length(inm.surname) + 1)
        WHEN inm.value = inm.surname THEN NULL
        ELSE inm.value
      END AS "givenName",
      inm.romanized_surname AS "romanizedSurname",
      inm.romanized_name AS "romanizedName",
      inm.romanized_suffix AS "romanizedSuffix",
      ip.birth_year AS "birthYear",
      ip.death_year AS "deathYear",
      ip.is_living AS "isLiving",
      ${birthInfoJson}::jsonb AS "birthInfo",
      ${deathInfoJson}::jsonb AS "deathInfo",
      ip.generation_word AS "generationWord",
      ip.relation_title AS "relationTitle",
      ${input.siblingOrder ?? null}::int AS "siblingOrder",
      ip.biography,
      ip.notes,
      ip.avatar_key AS "avatarKey",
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
  displayName?: string;
  sex?: PersonSex;
  surname?: string | null;
  givenName?: string | null;
  romanizedSurname?: string | null;
  romanizedName?: string | null;
  romanizedSuffix?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  isLiving?: boolean;
  birthInfo?: PersonBirthInfoInput | null;
  deathInfo?: PersonDeathInfoInput | null;
  generationWord?: string | null;
  relationTitle?: string | null;
  siblingOrder?: number | null;
  biography?: string | null;
  notes?: string | null;
  avatarKey?: string | null;
};

/**
 * Translate a legacy scalar vital input into its SSOT person_event row while
 * preserving the row's id. A delete+insert would mint a new id and break any
 * follow-up `events.update` in the same aggregate request (which addresses the
 * event by its original id).
 */
async function upsertVitalEvent(
  tx: ProjectTx,
  personId: string,
  type: "birth" | "death" | "burial",
  values: Partial<typeof personEvent.$inferInsert>,
): Promise<void> {
  const { db, organizationId, projectId } = tx;
  const existing = await db
    .select({ id: personEvent.id })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, projectId),
        eq(personEvent.personId, personId),
        eq(personEvent.type, type),
      ),
    )
    .limit(1);
  const row = existing[0];
  if (row) {
    await db
      .update(personEvent)
      .set({ ...values, updatedAt: sql`clock_timestamp()` })
      .where(
        and(eq(personEvent.projectId, projectId), eq(personEvent.id, row.id)),
      );
    return;
  }
  await db.insert(personEvent).values({
    organizationId,
    projectId,
    personId,
    type,
    ...values,
  });
}

/**
 * Shared CAS person update core used by both `PATCH /persons/:id` and
 * `PUT /persons/:id/aggregate`. Pass `{ hydrate: false }` when the caller
 * performs follow-up child mutations and hydrates once at the end.
 */
export async function casUpdatePersonCore(
  tx: ProjectTx,
  personId: string,
  expectedVersion: number,
  values: UpdatePersonValues,
  options: { hydrate?: boolean } = {},
): Promise<PersonView> {
  const existingState = await getPersonLivingState(tx, personId);
  if (!existingState) throw notFound();

  assertLivingDeathConsistency(
    values.isLiving ?? existingState.isLiving,
    values.deathInfo === undefined ? existingState.deathInfo : values.deathInfo,
  );

  const { birthYear, deathYear } = resolveUpdateLifeYears(values);
  const effectiveValues: UpdatePersonValues = {
    ...values,
    birthYear,
    deathYear,
  };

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
    "notes",
    "avatarKey",
  ] as const) {
    if (effectiveValues[key] !== undefined) set[key] = effectiveValues[key];
  }

  const { db, organizationId, projectId } = tx;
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

  // Legacy scalar inputs are translated into SSOT rows in the same transaction.
  const requiresNameWrite =
    values.displayName !== undefined ||
    values.surname !== undefined ||
    values.givenName !== undefined ||
    values.romanizedSurname !== undefined ||
    values.romanizedName !== undefined ||
    values.romanizedSuffix !== undefined;
  if (requiresNameWrite) {
    const primaryRows = await db
      .select({
        id: personName.id,
        value: personName.value,
        surname: personName.surname,
      })
      .from(personName)
      .where(
        and(
          eq(personName.projectId, projectId),
          eq(personName.personId, personId),
          eq(personName.isPrimary, true),
        ),
      )
      .limit(1);
    const primary = primaryRows[0];
    const nextSurname =
      values.surname !== undefined
        ? values.surname
        : (primary?.surname ?? null);
    const nextValue =
      values.displayName !== undefined
        ? values.displayName
        : values.givenName !== undefined
          ? `${nextSurname ?? ""}${values.givenName ?? ""}`
          : primary?.value;
    const primarySet: Record<string, unknown> = {
      updatedAt: sql`clock_timestamp()`,
    };
    if (nextValue) primarySet.value = nextValue;
    if (values.surname !== undefined) primarySet.surname = values.surname;
    if (values.romanizedSurname !== undefined)
      primarySet.romanizedSurname = values.romanizedSurname;
    if (values.romanizedName !== undefined)
      primarySet.romanizedName = values.romanizedName;
    if (values.romanizedSuffix !== undefined)
      primarySet.romanizedSuffix = values.romanizedSuffix;
    if (primary) {
      await db
        .update(personName)
        .set(primarySet)
        .where(
          and(
            eq(personName.projectId, projectId),
            eq(personName.id, primary.id),
          ),
        );
    } else {
      await db.insert(personName).values({
        organizationId,
        projectId,
        personId,
        kind: "formal",
        value: nextValue || "未详",
        surname: nextSurname,
        romanizedSurname: values.romanizedSurname ?? null,
        romanizedName: values.romanizedName ?? null,
        romanizedSuffix: values.romanizedSuffix ?? null,
        isPrimary: true,
      });
    }
  }

  if (values.birthInfo !== undefined) {
    const birth = values.birthInfo;
    if (!birth) {
      await db
        .delete(personEvent)
        .where(
          and(
            eq(personEvent.projectId, projectId),
            eq(personEvent.personId, personId),
            eq(personEvent.type, "birth"),
          ),
        );
    } else {
      await upsertVitalEvent(tx, personId, "birth", {
        structuredDate: birth.structuredDate ?? null,
        structuredPlace: birth.structuredPlace ?? null,
        description: birth.summary ?? null,
        sortOrder: 0,
      });
    }
  }

  if (values.deathInfo !== undefined) {
    const death = values.deathInfo;
    if (!death) {
      await db
        .delete(personEvent)
        .where(
          and(
            eq(personEvent.projectId, projectId),
            eq(personEvent.personId, personId),
            inArray(personEvent.type, ["death", "burial"]),
          ),
        );
    } else {
      await upsertVitalEvent(tx, personId, "death", {
        structuredDate: death.structuredDate ?? null,
        structuredPlace: death.structuredPlace ?? null,
        description: death.summary ?? null,
        metadata: {
          cause: death.cause,
          manualAge: death.manualAge,
        },
        sortOrder: 0,
      });
      if (death.structuredBurialDate || death.structuredBurialPlace) {
        await upsertVitalEvent(tx, personId, "burial", {
          structuredDate: death.structuredBurialDate ?? null,
          structuredPlace: death.structuredBurialPlace ?? null,
          sortOrder: 0,
        });
      } else {
        await db
          .delete(personEvent)
          .where(
            and(
              eq(personEvent.projectId, projectId),
              eq(personEvent.personId, personId),
              eq(personEvent.type, "burial"),
            ),
          );
      }
    }
  }

  if (values.siblingOrder !== undefined) {
    await db
      .update(personRelation)
      .set({ sortOrder: values.siblingOrder })
      .where(
        and(
          eq(personRelation.projectId, projectId),
          eq(personRelation.toPersonId, personId),
          eq(personRelation.isPrimary, true),
        ),
      );
  }

  const base = mapPersonRow(updated);
  if (options.hydrate === false) return base;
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
      organizationId: tx.organizationId,
      projectId: tx.projectId,
      personId,
      kind: input.kind,
      value: input.value,
      surname: input.surname ?? null,
      romanizedSurname: input.romanizedSurname ?? null,
      romanizedName: input.romanizedName ?? null,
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
  if (input.romanizedSurname !== undefined)
    set.romanizedSurname = input.romanizedSurname;
  if (input.romanizedName !== undefined)
    set.romanizedName = input.romanizedName;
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
      organizationId: tx.organizationId,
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
        organizationId: tx.organizationId,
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
      organizationId: tx.organizationId,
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

  const [hydratedPerson, relations, projection] = await Promise.all([
    getPerson(tx, personId),
    listRelationsForPerson(tx, personId),
    getProjectionForPerson(tx, personId),
  ]);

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

  const createdPerson = await createPersonMutation(tx, {
    ...input.person,
    lineageId: input.person.lineageId ?? anchor.lineageId,
  });

  for (const item of input.names ?? []) {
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
      and(
        eq(person.organizationId, tx.organizationId),
        eq(person.projectId, tx.projectId),
        eq(person.lineageId, lineageId),
      ),
    );
  const existingIds = existingRows.map((row) => row.id);

  if (existingIds.length > 0) {
    const existingRelRows = await tx.db
      .select({ id: personRelation.id })
      .from(personRelation)
      .where(
        and(
          eq(personRelation.organizationId, tx.organizationId),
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
          eq(lineageProjection.organizationId, tx.organizationId),
          eq(lineageProjection.projectId, tx.projectId),
          inArray(lineageProjection.personId, existingIds),
        ),
      );

    await tx.db
      .delete(personEvent)
      .where(
        and(
          eq(personEvent.organizationId, tx.organizationId),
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
          eq(personRelation.organizationId, tx.organizationId),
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
          eq(personName.organizationId, tx.organizationId),
          eq(personName.projectId, tx.projectId),
          inArray(personName.personId, existingIds),
        ),
      );

    await tx.db
      .delete(person)
      .where(
        and(
          eq(person.organizationId, tx.organizationId),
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
