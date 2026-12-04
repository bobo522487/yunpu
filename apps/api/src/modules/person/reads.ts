import {
  lineage,
  lineageProjection,
  person,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type { PersonDeathInfoInput } from "@yunpu/shared";
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { parseUuidCursor, sliceCursorPage } from "../../lib/pagination";
import {
  listPersonAddresses,
  listPersonAttributes,
} from "./attributes-addresses";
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
  primarySiblingOrderSql,
  type RelationView,
  relationColumns,
  type SubgraphResult,
} from "./person-views";
import { filterVisibleItems } from "./pii";

export type ListPageOptions = {
  lineageId?: string;
  cursor?: string;
  limit: number;
};

export async function getPerson(
  tx: ProjectTx,
  personId: string,
): Promise<PersonView | null> {
  const rows = await tx.db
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
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const base = mapPersonRow(row);
  const [hydrated, attributes, addresses] = await Promise.all([
    hydratePersonsDetails(tx, [base]),
    listPersonAttributes(tx, personId),
    listPersonAddresses(tx, personId),
  ]);
  return {
    ...(hydrated[0] ?? base),
    attributes,
    addresses,
  };
}

export async function listPersons(
  tx: ProjectTx,
  options: ListPageOptions,
): Promise<{ persons: PersonView[]; nextCursor: string | null }> {
  const conditions = [
    eq(person.organizationId, tx.organizationId),
    eq(person.projectId, tx.projectId),
  ];
  if (options.lineageId) {
    conditions.push(eq(person.lineageId, options.lineageId));
  }
  if (options.cursor) {
    conditions.push(gt(person.id, parseUuidCursor(options.cursor)));
  }
  const rows = await tx.db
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
    const nameRows = await tx.db
      .select({ personId: personName.personId, value: personName.value })
      .from(personName)
      .where(
        and(
          eq(personName.organizationId, tx.organizationId),
          eq(personName.projectId, tx.projectId),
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

export async function queryLineageGraphData(
  tx: ProjectTx,
  lineageId: string,
  options: { includeEvents?: boolean } = {},
): Promise<{
  persons: PersonView[];
  relations: RelationView[];
  projections: ProjectionView[];
  coupleEvents: PersonEventView[];
}> {
  const includeEvents = options.includeEvents ?? false;
  // Query person rows without joining person_name in SQL to avoid O(N^2) RLS nested-loop
  // plans on un-analyzed tables; hydratePersonsDetails resolves primary displayName & names.
  const personRows = await tx.db
    .select({
      ...personBaseColumns,
      displayName: sql<string>`coalesce(${person.surname}, '')`,
    })
    .from(person)
    .where(
      and(
        eq(person.organizationId, tx.organizationId),
        eq(person.projectId, tx.projectId),
        eq(person.lineageId, lineageId),
      ),
    )
    .orderBy(primarySiblingOrderSql, asc(person.createdAt), asc(person.id));

  // Omit full person_event rows from /graph by default, but always hydrate birth/death
  // vital events so initial canvas cards render exact birthInfo/deathInfo lifespans
  // (regnal dates, lunisolar year boundaries, manualAge) before clicking a person.
  const persons = await hydratePersonsDetails(
    tx,
    personRows.map(mapPersonRow),
    { includeNames: true, includeEvents, includeVitalEvents: true },
  );
  if (persons.length === 0) {
    return { persons: [], relations: [], projections: [], coupleEvents: [] };
  }

  const personIds = persons.map((item) => item.id);
  const [relations, projectionRows] = await Promise.all([
    tx.db
      .select(relationColumns)
      .from(personRelation)
      .where(
        and(
          eq(personRelation.organizationId, tx.organizationId),
          eq(personRelation.projectId, tx.projectId),
          inArray(personRelation.fromPersonId, personIds),
          inArray(personRelation.toPersonId, personIds),
        ),
      )
      .orderBy(asc(personRelation.sortOrder), asc(personRelation.createdAt)),
    tx.db
      .select({
        personId: lineageProjection.personId,
        primaryPath: sql<string>`${lineageProjection.primaryPath}::text`,
        generation: lineageProjection.generation,
      })
      .from(lineageProjection)
      .where(
        and(
          eq(lineageProjection.organizationId, tx.organizationId),
          eq(lineageProjection.projectId, tx.projectId),
          inArray(lineageProjection.personId, personIds),
        ),
      )
      .orderBy(
        asc(lineageProjection.generation),
        asc(lineageProjection.personId),
      ),
  ]);

  let coupleEvents: PersonEventView[] = [];
  if (includeEvents) {
    const coupleRelIds = relations
      .filter((r) => r.kind === "spouse" || r.kind === "partner")
      .map((r) => r.id);
    if (coupleRelIds.length > 0) {
      const rows = await tx.db
        .select(personEventColumns)
        .from(personEvent)
        .where(
          and(
            eq(personEvent.organizationId, tx.organizationId),
            eq(personEvent.projectId, tx.projectId),
            inArray(personEvent.relationId, coupleRelIds),
          ),
        )
        .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt));
      const mappedCouple = rows.map(mapEventRow);
      coupleEvents = tx.role
        ? filterVisibleItems(mappedCouple, tx.role)
        : mappedCouple;
    }
  }

  return { persons, relations, projections: projectionRows, coupleEvents };
}

export async function querySubgraph(
  tx: ProjectTx,
  options: {
    rootPersonId: string;
    upDepth: number;
    downDepth: number;
    limit: number;
  },
): Promise<SubgraphResult | null> {
  type Payload = {
    root_ok: boolean;
    persons: PersonView[] | null;
    relations: RelationView[] | null;
    has_more_ancestors: boolean;
    has_more_descendants: boolean;
  };

  const { db, organizationId, projectId } = tx;
  const executed = await db.execute(sql`
    WITH RECURSIVE
    root_path AS (
      SELECT lp.person_id, lp.primary_path, lp.generation
        FROM lineage_projection lp
       WHERE lp.organization_id = ${organizationId}::uuid
         AND lp.project_id = ${projectId}::uuid
         AND lp.person_id = ${options.rootPersonId}::uuid
    ),
    ancestors AS (
      SELECT ${options.rootPersonId}::uuid AS person_id, 0 AS depth
      UNION ALL
      SELECT r.from_person_id, a.depth + 1
        FROM person_relation r
        JOIN ancestors a ON r.to_person_id = a.person_id
       WHERE r.organization_id = ${organizationId}::uuid
         AND r.project_id = ${projectId}::uuid
         AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
         AND a.depth < ${options.upDepth}
    ),
    descendants AS (
      SELECT rp.person_id, 0 AS depth
        FROM root_path rp
      UNION ALL
      SELECT lp.person_id,
             (nlevel(lp.primary_path) - nlevel(rp.primary_path)) AS depth
        FROM lineage_projection lp
        JOIN root_path rp ON true
       WHERE lp.organization_id = ${organizationId}::uuid
         AND lp.project_id = ${projectId}::uuid
         AND ${options.downDepth} > 0
         AND lp.primary_path::text ~>=~ (rp.primary_path::text || '.')
         AND lp.primary_path::text ~<~ (rp.primary_path::text || '/')
         AND nlevel(lp.primary_path) <= nlevel(rp.primary_path) + ${options.downDepth}
    ),
    spouse_of_core AS (
      SELECT CASE
               WHEN r.from_person_id = c.person_id THEN r.to_person_id
               ELSE r.from_person_id
             END AS person_id
        FROM person_relation r
        JOIN (
          SELECT person_id FROM ancestors
          UNION
          SELECT person_id FROM descendants
        ) c ON c.person_id IN (r.from_person_id, r.to_person_id)
       WHERE r.organization_id = ${organizationId}::uuid
         AND r.project_id = ${projectId}::uuid
         AND r.kind IN ('spouse', 'partner')
    ),
    candidate AS (
      SELECT person_id, min(depth) AS depth, 'up'::text AS direction
        FROM ancestors
       GROUP BY person_id
      UNION ALL
      SELECT person_id, min(depth) AS depth, 'down'::text AS direction
        FROM descendants
       GROUP BY person_id
      UNION ALL
      SELECT person_id, 0 AS depth, 'spouse'::text AS direction
        FROM spouse_of_core
    ),
    ordered AS (
      SELECT DISTINCT ON (person_id) person_id, depth, direction
        FROM candidate
       ORDER BY person_id,
                CASE direction WHEN 'up' THEN 0 WHEN 'down' THEN 1 ELSE 2 END,
                depth
    ),
    limited AS (
      SELECT person_id, depth, direction
        FROM ordered
       ORDER BY
         CASE WHEN person_id = ${options.rootPersonId}::uuid THEN 0 ELSE 1 END,
         depth,
         person_id
       LIMIT ${options.limit}
    ),
    person_json AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id,
               'projectId', p.project_id,
               'lineageId', p.lineage_id,
               'displayName', coalesce((
                 SELECT pn.value
                   FROM person_name pn
                  WHERE pn.organization_id = p.organization_id
                    AND pn.project_id = p.project_id
                    AND pn.person_id = p.id
                    AND pn.is_primary
                  LIMIT 1
               ), p.surname, ''),
               'sex', p.sex,
               'surname', p.surname,
               'givenName', CASE
                 WHEN pn.surname IS NOT NULL AND pn.value LIKE pn.surname || '%'
                      AND length(pn.value) > length(pn.surname)
                   THEN substring(pn.value from length(pn.surname) + 1)
                 WHEN pn.value = pn.surname THEN NULL
                 ELSE pn.value
               END,
               'romanizedSurname', pn.romanized_surname,
               'romanizedName', pn.romanized_name,
               'romanizedSuffix', pn.romanized_suffix,
               'birthYear', p.birth_year,
               'deathYear', p.death_year,
               'isLiving', p.is_living,
               'birthInfo', (
                 SELECT jsonb_build_object(
                          'structuredDate', e.structured_date,
                          'structuredPlace', e.structured_place,
                          'summary', e.description
                        )
                   FROM person_event e
                  WHERE e.project_id = p.project_id
                    AND e.person_id = p.id
                    AND e.type = 'birth'
                  LIMIT 1
               ),
               'deathInfo', (
                 SELECT jsonb_build_object(
                          'structuredDate', e.structured_date,
                          'structuredPlace', e.structured_place,
                          'summary', e.description,
                          'cause', e.metadata -> 'cause',
                          'manualAge', e.metadata -> 'manualAge',
                          'structuredBurialDate', (
                            SELECT b.structured_date FROM person_event b
                             WHERE b.project_id = p.project_id
                               AND b.person_id = p.id
                               AND b.type = 'burial'
                             LIMIT 1
                          ),
                          'structuredBurialPlace', (
                            SELECT b.structured_place FROM person_event b
                             WHERE b.project_id = p.project_id
                               AND b.person_id = p.id
                               AND b.type = 'burial'
                             LIMIT 1
                          )
                        )
                   FROM person_event e
                  WHERE e.project_id = p.project_id
                    AND e.person_id = p.id
                    AND e.type = 'death'
                  LIMIT 1
               ),
               'generationWord', p.generation_word,
               'relationTitle', p.relation_title,
               'siblingOrder', (
                 SELECT pr.sort_order FROM person_relation pr
                  WHERE pr.project_id = p.project_id
                    AND pr.to_person_id = p.id
                    AND pr.is_primary
                  LIMIT 1
               ),
               'biography', p.biography,
               'notes', p.notes,
               'avatarKey', p.avatar_key,
               'version', p.version,
               'createdAt', to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
               'updatedAt', to_char(p.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             ) ORDER BY p.id), '[]'::jsonb) AS persons
        FROM limited l
        JOIN person p
          ON p.organization_id = ${organizationId}::uuid
         AND p.project_id = ${projectId}::uuid
         AND p.id = l.person_id
        LEFT JOIN LATERAL (
          SELECT pn.value, pn.surname, pn.romanized_surname,
                 pn.romanized_name, pn.romanized_suffix
            FROM person_name pn
           WHERE pn.project_id = p.project_id
             AND pn.person_id = p.id
             AND pn.is_primary
           LIMIT 1
        ) pn ON true
    ),
    relation_json AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id,
               'projectId', r.project_id,
               'fromPersonId', r.from_person_id,
               'toPersonId', r.to_person_id,
               'kind', r.kind,
               'fromRoleLabel', r.from_role_label,
               'toRoleLabel', r.to_role_label,
               'sortOrder', r.sort_order,
               'note', r.note,
               'createdAt', to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
               'updatedAt', to_char(r.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             ) ORDER BY r.id), '[]'::jsonb) AS relations
        FROM person_relation r
       WHERE r.organization_id = ${organizationId}::uuid
         AND r.project_id = ${projectId}::uuid
         AND r.from_person_id IN (SELECT person_id FROM limited)
         AND r.to_person_id IN (SELECT person_id FROM limited)
    )
    SELECT
      EXISTS (SELECT 1 FROM root_path) AS root_ok,
      (SELECT persons FROM person_json) AS persons,
      (SELECT relations FROM relation_json) AS relations,
      (
        EXISTS (
          SELECT 1 FROM ancestors a
           WHERE a.depth = ${options.upDepth}
             AND ${options.upDepth} > 0
             AND EXISTS (
               SELECT 1 FROM person_relation r
                WHERE r.organization_id = ${organizationId}::uuid
                  AND r.project_id = ${projectId}::uuid
                  AND r.to_person_id = a.person_id
                  AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
             )
        )
        OR (
          (SELECT count(*) FROM ordered) > ${options.limit}
          AND EXISTS (
            SELECT 1 FROM ordered o
             WHERE o.direction = 'up'
               AND o.person_id NOT IN (SELECT person_id FROM limited)
          )
        )
      ) AS has_more_ancestors,
      (
        EXISTS (
          SELECT 1
            FROM lineage_projection lp
            JOIN root_path rp ON true
           WHERE lp.organization_id = ${organizationId}::uuid
             AND lp.project_id = ${projectId}::uuid
             AND lp.primary_path::text ~>=~ (rp.primary_path::text || '.')
             AND lp.primary_path::text ~<~ (rp.primary_path::text || '/')
             AND nlevel(lp.primary_path) = nlevel(rp.primary_path) + ${options.downDepth}
             AND ${options.downDepth} > 0
             AND EXISTS (
               SELECT 1 FROM person_relation r
                WHERE r.organization_id = ${organizationId}::uuid
                  AND r.project_id = ${projectId}::uuid
                  AND r.from_person_id = lp.person_id
                  AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
             )
        )
        OR (
          (SELECT count(*) FROM ordered) > ${options.limit}
          AND EXISTS (
            SELECT 1 FROM ordered o
             WHERE o.direction = 'down'
               AND o.person_id NOT IN (SELECT person_id FROM limited)
          )
        )
      ) AS has_more_descendants
  `);

  const row = (executed as unknown as { rows: Payload[] }).rows[0];
  if (!row?.root_ok) return null;

  return {
    rootPersonId: options.rootPersonId,
    persons: (row.persons ?? []) as PersonView[],
    relations: (row.relations ?? []) as RelationView[],
    hasMoreAncestors: Boolean(row.has_more_ancestors),
    hasMoreDescendants: Boolean(row.has_more_descendants),
  };
}

// ---- shared read helpers ----

export async function lineageExistsInProject(
  tx: ProjectTx,
  lineageId: string,
): Promise<boolean> {
  const rows = await tx.db
    .select({ id: lineage.id })
    .from(lineage)
    .where(and(eq(lineage.projectId, tx.projectId), eq(lineage.id, lineageId)))
    .limit(1);
  return rows.length > 0;
}

export async function personExistsInProject(
  tx: ProjectTx,
  personId: string,
): Promise<boolean> {
  const rows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .limit(1);
  return rows.length > 0;
}

export async function countPersonsInProject(
  tx: ProjectTx,
  personIds: string[],
): Promise<number> {
  const rows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), inArray(person.id, personIds)),
    );
  return rows.length;
}

export async function getPersonAnchorInfo(
  tx: ProjectTx,
  personId: string,
): Promise<{ id: string; lineageId: string } | null> {
  const rows = await tx.db
    .select({ id: person.id, lineageId: person.lineageId })
    .from(person)
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPersonLivingState(
  tx: ProjectTx,
  personId: string,
): Promise<{
  isLiving: boolean;
  deathInfo: PersonDeathInfoInput | null;
} | null> {
  const rows = await tx.db
    .select({ isLiving: person.isLiving })
    .from(person)
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .limit(1);
  if (!rows[0]) return null;
  const deaths = await tx.db
    .select({
      structuredDate: personEvent.structuredDate,
      structuredPlace: personEvent.structuredPlace,
      description: personEvent.description,
      metadata: personEvent.metadata,
    })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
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

export async function getPersonName(
  tx: ProjectTx,
  personId: string,
  nameId: string,
): Promise<PersonNameView | null> {
  const rows = await tx.db
    .select(personNameColumns)
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.id, nameId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function getPersonEventById(
  tx: ProjectTx,
  eventId: string,
): Promise<PersonEventView | null> {
  const rows = await tx.db
    .select(personEventColumns)
    .from(personEvent)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .limit(1);
  return rows[0] ? mapEventRow(rows[0]) : null;
}

export async function hasEventsForRelation(
  tx: ProjectTx,
  relationId: string,
): Promise<boolean> {
  const rows = await tx.db
    .select({ id: personEvent.id })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
        eq(personEvent.relationId, relationId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function getRelation(
  tx: ProjectTx,
  relationId: string,
): Promise<RelationView | null> {
  const rows = await tx.db
    .select(relationColumns)
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, relationId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listRelationsForPerson(
  tx: ProjectTx,
  personId: string,
): Promise<RelationView[]> {
  return tx.db
    .select(relationColumns)
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        or(
          eq(personRelation.fromPersonId, personId),
          eq(personRelation.toPersonId, personId),
        ),
      ),
    )
    .orderBy(asc(personRelation.sortOrder), asc(personRelation.createdAt));
}

export async function getProjectionForPerson(
  tx: ProjectTx,
  personId: string,
): Promise<ProjectionView | null> {
  const rows = await tx.db
    .select({
      personId: lineageProjection.personId,
      primaryPath: sql<string>`${lineageProjection.primaryPath}::text`,
      generation: lineageProjection.generation,
    })
    .from(lineageProjection)
    .where(
      and(
        eq(lineageProjection.projectId, tx.projectId),
        eq(lineageProjection.personId, personId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}
