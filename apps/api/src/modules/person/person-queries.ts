import {
  lineage,
  person,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  PersonBirthInfoInput,
  PersonDeathInfoInput,
  PersonSex,
} from "@yunpu/shared";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { parseUuidCursor, sliceCursorPage } from "../../lib/pagination";
import {
  hydratePersonsDetails,
  mapPersonRow,
  type PersonView,
  personBaseColumns,
} from "./person-views";

export async function lineageExistsInProject(
  db: TxDatabase,
  projectId: string,
  lineageId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: lineage.id })
    .from(lineage)
    .where(and(eq(lineage.projectId, projectId), eq(lineage.id, lineageId)))
    .limit(1);
  return rows.length > 0;
}

export async function resolveOrCreateDefaultLineageId(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
): Promise<string> {
  const existing = await db
    .select({ id: lineage.id })
    .from(lineage)
    .where(eq(lineage.projectId, projectId))
    .orderBy(asc(lineage.seq), asc(lineage.createdAt), asc(lineage.id))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const inserted = await db
    .insert(lineage)
    .values({
      organizationId,
      projectId,
      name: "主谱系",
    })
    .returning({ id: lineage.id });
  return inserted[0].id;
}

async function loadPersonView(
  db: TxDatabase,
  projectId: string,
  personId: string,
  includeDetails = false,
): Promise<PersonView | null> {
  const rows = await db
    .select({
      ...personBaseColumns,
      displayName: sql<string>`coalesce(${personName.value}, ${person.surname}, '')`,
    })
    .from(person)
    .leftJoin(
      personName,
      and(
        eq(personName.projectId, person.projectId),
        eq(personName.personId, person.id),
        eq(personName.isPrimary, true),
      ),
    )
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const base = mapPersonRow(row);
  if (!includeDetails) return base;
  const hydrated = await hydratePersonsDetails(db, projectId, [base]);
  return hydrated[0] ?? base;
}

export async function getPerson(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<PersonView | null> {
  return loadPersonView(db, projectId, personId, true);
}

export type ListPageOptions = {
  lineageId?: string;
  cursor?: string;
  limit: number;
};

export async function listPersons(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  options: ListPageOptions,
): Promise<{ persons: PersonView[]; nextCursor: string | null }> {
  const conditions = [
    eq(person.organizationId, organizationId),
    eq(person.projectId, projectId),
  ];
  if (options.lineageId) {
    conditions.push(eq(person.lineageId, options.lineageId));
  }
  if (options.cursor) {
    conditions.push(gt(person.id, parseUuidCursor(options.cursor)));
  }
  const rows = await db
    .select({
      ...personBaseColumns,
      displayName: sql<string>`coalesce(${person.surname}, '')`,
    })
    .from(person)
    .where(and(...conditions))
    .orderBy(person.id)
    .limit(options.limit + 1);
  const page = sliceCursorPage(rows, options.limit, (last) => last.id);
  const pageIds = page.items.map((item) => item.id);
  const primaryNames = new Map<string, string>();
  if (pageIds.length > 0) {
    const nameRows = await db
      .select({ personId: personName.personId, value: personName.value })
      .from(personName)
      .where(
        and(
          eq(personName.organizationId, organizationId),
          eq(personName.projectId, projectId),
          eq(personName.isPrimary, true),
          inArray(personName.personId, pageIds),
        ),
      );
    for (const row of nameRows) {
      primaryNames.set(row.personId, row.value);
    }
  }
  return {
    persons: page.items.map((row) =>
      mapPersonRow({
        ...row,
        displayName: primaryNames.get(row.id) ?? row.surname ?? "",
      }),
    ),
    nextCursor: page.nextCursor,
  };
}

export type CreatePersonValues = {
  lineageId: string;
  displayName: string;
  sex?: PersonSex;
  surname?: string;
  givenName?: string;
  romanizedSurname?: string;
  romanizedName?: string;
  romanizedSuffix?: string;
  birthYear?: number;
  deathYear?: number;
  isLiving?: boolean;
  birthInfo?: PersonBirthInfoInput;
  deathInfo?: PersonDeathInfoInput;
  generationWord?: string;
  relationTitle?: string;
  siblingOrder?: number;
  biography?: string;
  notes?: string;
  avatarKey?: string;
};

export async function insertPerson(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  values: CreatePersonValues,
): Promise<PersonView> {
  const sex = values.sex ?? "unknown";
  const surname = values.surname ?? null;
  const birthYear = values.birthYear ?? null;
  const deathYear = values.deathYear ?? null;
  const isLiving = values.isLiving ?? true;
  const birthInfoJson = values.birthInfo
    ? JSON.stringify(values.birthInfo)
    : null;
  const deathInfoJson = values.deathInfo
    ? JSON.stringify(values.deathInfo)
    : null;
  const generationWord = values.generationWord ?? null;
  const relationTitle = values.relationTitle ?? null;
  const biography = values.biography ?? null;
  const notes = values.notes ?? null;
  const avatarKey = values.avatarKey ?? null;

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
        ${values.lineageId}::uuid,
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
        ${values.displayName},
        ${surname},
        ${values.romanizedSurname ?? null},
        ${values.romanizedName ?? null},
        ${values.romanizedSuffix ?? null},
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
      ${values.siblingOrder ?? null}::int AS "siblingOrder",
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
  const hydrated = await hydratePersonsDetails(db, projectId, [view]);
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

export async function getPersonLivingState(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<{
  isLiving: boolean;
  deathInfo: PersonDeathInfoInput | null;
} | null> {
  const rows = await db
    .select({ isLiving: person.isLiving })
    .from(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);
  if (!rows[0]) return null;
  const deaths = await db
    .select({
      structuredDate: personEvent.structuredDate,
      structuredPlace: personEvent.structuredPlace,
      description: personEvent.description,
      metadata: personEvent.metadata,
    })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, projectId),
        eq(personEvent.personId, personId),
        eq(personEvent.type, "death"),
      ),
    )
    .limit(1);
  const death = deaths[0];
  return {
    isLiving: rows[0].isLiving,
    deathInfo: death
      ? {
          structuredDate: death.structuredDate ?? undefined,
          structuredPlace: death.structuredPlace ?? undefined,
          cause: death.metadata?.cause ?? undefined,
          manualAge: death.metadata?.manualAge ?? undefined,
          summary: death.description ?? undefined,
        }
      : null,
  };
}

export async function casUpdatePerson(
  db: TxDatabase,
  projectId: string,
  personId: string,
  expectedVersion: number,
  values: UpdatePersonValues,
): Promise<PersonView | null> {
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
    if (values[key] !== undefined) set[key] = values[key];
  }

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
    .returning({
      ...personBaseColumns,
      organizationId: person.organizationId,
    });
  const updated = rows[0];
  if (!updated) return null;
  const { organizationId, ...personRow } = updated;

  // Legacy scalar inputs are translated into SSOT rows in the same transaction.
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
  const requiresNameWrite =
    values.displayName !== undefined ||
    values.surname !== undefined ||
    values.givenName !== undefined ||
    values.romanizedSurname !== undefined ||
    values.romanizedName !== undefined ||
    values.romanizedSuffix !== undefined;
  if (requiresNameWrite) {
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
    await db
      .delete(personEvent)
      .where(
        and(
          eq(personEvent.projectId, projectId),
          eq(personEvent.personId, personId),
          eq(personEvent.type, "birth"),
        ),
      );
    const birth = values.birthInfo;
    if (birth) {
      await db.insert(personEvent).values({
        organizationId,
        projectId,
        personId,
        type: "birth",
        structuredDate: birth.structuredDate ?? null,
        structuredPlace: birth.structuredPlace ?? null,
        description: birth.summary ?? null,
        sortOrder: 0,
      });
    }
  }

  if (values.deathInfo !== undefined) {
    await db
      .delete(personEvent)
      .where(
        and(
          eq(personEvent.projectId, projectId),
          eq(personEvent.personId, personId),
          inArray(personEvent.type, ["death", "burial"]),
        ),
      );
    const death = values.deathInfo;
    if (death) {
      await db.insert(personEvent).values({
        organizationId,
        projectId,
        personId,
        type: "death",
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
        await db.insert(personEvent).values({
          organizationId,
          projectId,
          personId,
          type: "burial",
          structuredDate: death.structuredBurialDate ?? null,
          structuredPlace: death.structuredBurialPlace ?? null,
          sortOrder: 0,
        });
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

  const base = mapPersonRow(personRow);
  const hydrated = await hydratePersonsDetails(db, projectId, [base]);
  return hydrated[0] ?? base;
}

export async function deletePerson(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<boolean> {
  const rows = await db
    .delete(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .returning({ id: person.id });
  return rows.length > 0;
}

export async function getPersonAnchorInfo(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<{ id: string; lineageId: string } | null> {
  const rows = await db
    .select({ id: person.id, lineageId: person.lineageId })
    .from(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function personExistsInProject(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: person.id })
    .from(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);
  return rows.length > 0;
}

export async function countPersonsInProject(
  db: TxDatabase,
  projectId: string,
  personIds: string[],
): Promise<number> {
  const rows = await db
    .select({ id: person.id })
    .from(person)
    .where(and(eq(person.projectId, projectId), inArray(person.id, personIds)));
  return rows.length;
}
