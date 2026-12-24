import { mediaLink, person, personName } from "@yunpu/db";
import type {
  CreatePersonInput,
  CreatePersonNameInput,
  PersonSex,
  UpdatePersonNameInput,
} from "@yunpu/shared";
import { and, eq, sql } from "drizzle-orm";
import {
  conflict,
  notFound,
  validationError,
  versionConflict,
} from "../../lib/errors";
import { cascadePruneBookSectionsInTx } from "../book/service";
import { recordNewbornAddedActivity } from "../project/family-reminders";
import {
  clearPrimaryPersonName,
  resolveOrCreateDefaultLineageId,
} from "./mutation-helpers";
import {
  hydratePersonsAvatars,
  hydratePersonsDetails,
  mapPersonRow,
  type PersonNameView,
  type PersonView,
  type ProjectTx,
  personBaseColumns,
  personNameColumns,
} from "./person-views";
import {
  getPersonName,
  lineageExistsInProject,
  personExistsInProject,
} from "./reads";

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
  const extrasJson = input.extras ? JSON.stringify(input.extras) : null;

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
        generation_word, relation_title, biography, notes, extras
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
        ${notes},
        ${extrasJson}::jsonb
      )
      RETURNING
        id, project_id, lineage_id, sex, surname, display_name,
        birth_year, death_year, is_living,
        generation_word, relation_title, biography, biography_manual, notes,
        avatar_asset_id, extras, version, created_at, updated_at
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
      ip.extras,
      ip.version,
      to_char(ip.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
      to_char(ip.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt"
    FROM inserted_person ip
    JOIN inserted_name inm ON inm.person_id = ip.id
  `);
  const rows = (executed as unknown as { rows: PersonView[] }).rows;
  const view = rows[0];
  if (!view) throw new Error("person insert failed");
  await recordNewbornAddedActivity(db, {
    projectId,
    lineageId: view.lineageId,
    personId: view.id,
    displayName: view.displayName,
    birthYear: view.birthYear ?? null,
    isLiving: view.isLiving,
  });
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
  await cascadePruneBookSectionsInTx(tx.db, tx.projectId, { personId });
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
