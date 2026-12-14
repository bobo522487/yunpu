import {
  lineage,
  lineageProjection,
  person,
  personEvent,
  personName,
  personRelation,
  projectPersonBinding,
} from "@yunpu/db";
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
  type RelationView,
  relationColumns,
  type SubgraphResult,
} from "./person-views";
import { filterVisibleItems } from "./pii";

export type ListPageOptions = {
  lineageId?: string;
  cursor?: string;
  limit: number;
  q?: string;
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
  const conditions = [eq(person.projectId, tx.projectId)];
  if (options.lineageId) {
    conditions.push(eq(person.lineageId, options.lineageId));
  }
  if (options.cursor) {
    conditions.push(gt(person.id, parseUuidCursor(options.cursor)));
  }
  const keyword = options.q?.trim();
  if (keyword) {
    const pattern = `%${keyword}%`;
    conditions.push(
      sql`(
        coalesce(${person.surname}, '') ILIKE ${pattern}
        OR coalesce(${person.generationWord}, '') ILIKE ${pattern}
        OR coalesce(${person.relationTitle}, '') ILIKE ${pattern}
        OR EXISTS (
          SELECT 1
            FROM ${personName} pn
           WHERE pn.project_id = ${person.projectId}
             AND pn.person_id = ${person.id}
             AND pn.value ILIKE ${pattern}
        )
      )`,
    );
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
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    )
    .orderBy(asc(person.createdAt), asc(person.id));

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

async function resolveSubgraphRootPersonId(
  tx: ProjectTx,
  options: {
    rootPersonId?: string;
    lineageId?: string;
    userId?: string;
  },
): Promise<
  | { status: "ok"; rootPersonId: string }
  | { status: "empty" }
  | { status: "not_found" }
> {
  const { db, projectId } = tx;

  if (options.rootPersonId) {
    const conditions = [
      eq(person.projectId, projectId),
      eq(person.id, options.rootPersonId),
    ];
    if (options.lineageId) {
      conditions.push(eq(person.lineageId, options.lineageId));
    }
    const found = await db
      .select({ id: person.id })
      .from(person)
      .where(and(...conditions))
      .limit(1);
    if (found[0]) {
      return { status: "ok", rootPersonId: found[0].id };
    }
    if (!options.lineageId) {
      return { status: "not_found" };
    }
  }

  if (!options.lineageId) {
    return { status: "not_found" };
  }

  if (options.userId) {
    const bound = await db
      .select({ personId: projectPersonBinding.personId })
      .from(projectPersonBinding)
      .innerJoin(
        person,
        and(
          eq(person.projectId, projectPersonBinding.projectId),
          eq(person.id, projectPersonBinding.personId),
        ),
      )
      .where(
        and(
          eq(projectPersonBinding.projectId, projectId),
          eq(projectPersonBinding.userId, options.userId),
          eq(person.lineageId, options.lineageId),
        ),
      )
      .limit(1);
    if (bound[0]) {
      return { status: "ok", rootPersonId: bound[0].personId };
    }
  }

  const progenitor = await db
    .select({ personId: lineageProjection.personId })
    .from(lineageProjection)
    .innerJoin(
      person,
      and(
        eq(person.projectId, lineageProjection.projectId),
        eq(person.id, lineageProjection.personId),
      ),
    )
    .where(
      and(
        eq(lineageProjection.projectId, projectId),
        eq(person.lineageId, options.lineageId),
      ),
    )
    .orderBy(
      asc(lineageProjection.generation),
      sql`nlevel(${lineageProjection.primaryPath}) ASC`,
      asc(lineageProjection.personId),
    )
    .limit(1);
  if (progenitor[0]) {
    return { status: "ok", rootPersonId: progenitor[0].personId };
  }

  const fallback = await db
    .select({ id: person.id })
    .from(person)
    .where(
      and(
        eq(person.projectId, projectId),
        eq(person.lineageId, options.lineageId),
      ),
    )
    .orderBy(asc(person.createdAt), asc(person.id))
    .limit(1);
  if (fallback[0]) {
    return { status: "ok", rootPersonId: fallback[0].id };
  }

  return { status: "empty" };
}

export async function querySubgraph(
  tx: ProjectTx,
  options: {
    rootPersonId?: string;
    lineageId?: string;
    userId?: string;
    mode?: "window" | "wufu";
    upDepth: number;
    downDepth: number;
    limit: number;
  },
): Promise<SubgraphResult | null> {
  const resolved = await resolveSubgraphRootPersonId(tx, options);
  if (resolved.status === "not_found") return null;
  if (resolved.status === "empty") {
    return {
      rootPersonId: null,
      persons: [],
      relations: [],
      hasMoreAncestors: false,
      hasMoreDescendants: false,
      parentCounts: {},
      childCounts: {},
      generations: {},
    };
  }
  const effectiveRootPersonId = resolved.rootPersonId;
  const isWufu = options.mode === "wufu";
  const effectiveDownDepth = isWufu
    ? Math.min(20, Math.max(0, options.upDepth + options.downDepth))
    : options.downDepth;
  type Payload = {
    root_ok: boolean;
    persons: PersonView[] | null;
    relations: RelationView[] | null;
    has_more_ancestors: boolean;
    has_more_descendants: boolean;
    parent_counts: Record<string, number> | null;
    child_counts: Record<string, number> | null;
    generations: Record<string, number> | null;
  };

  const { db, projectId } = tx;
  const executed = await db.execute(sql`
    WITH RECURSIVE
    root_path AS (
      SELECT lp.person_id, lp.primary_path, lp.generation
        FROM lineage_projection lp
       WHERE lp.project_id = ${projectId}::uuid
         AND lp.person_id = ${effectiveRootPersonId}::uuid
    ),
    wufu_trunk AS (
      SELECT person_id, primary_path, generation
        FROM (
          -- 若已绑定本人本身有主干祖先路径（generation > 0）或自身名下有直系后代，直接以本人主干上溯
          SELECT rp.person_id, rp.primary_path, rp.generation, 0 AS prio
            FROM root_path rp
           WHERE rp.generation > 0
              OR EXISTS (
                SELECT 1
                  FROM lineage_projection clp
                 WHERE clp.project_id = ${projectId}::uuid
                   AND clp.primary_path::text ~>=~ (rp.primary_path::text || '.')
                   AND clp.primary_path::text ~<~ (rp.primary_path::text || '/')
              )
          UNION ALL
          -- 若已绑定本人为外姓入嫁/入赘配偶（无本支父母与直系主干），借道其伴侣的 primary_path 上溯高祖父
          SELECT slp.person_id, slp.primary_path, slp.generation, 1 AS prio
            FROM person_relation sr
            JOIN lineage_projection slp
              ON slp.project_id = ${projectId}::uuid
             AND slp.person_id = CASE
                   WHEN sr.from_person_id = ${effectiveRootPersonId}::uuid THEN sr.to_person_id
                   ELSE sr.from_person_id
                 END
           WHERE ${isWufu}
             AND sr.project_id = ${projectId}::uuid
             AND sr.kind IN ('spouse', 'partner')
             AND ${effectiveRootPersonId}::uuid IN (sr.from_person_id, sr.to_person_id)
             AND (
               slp.generation > 0
               OR EXISTS (
                 SELECT 1
                   FROM lineage_projection clp
                  WHERE clp.project_id = ${projectId}::uuid
                    AND clp.primary_path::text ~>=~ (slp.primary_path::text || '.')
                    AND clp.primary_path::text ~<~ (slp.primary_path::text || '/')
               )
             )
          UNION ALL
          SELECT rp.person_id, rp.primary_path, rp.generation, 2 AS prio
            FROM root_path rp
        ) wt
       ORDER BY prio ASC, generation DESC, person_id ASC
       LIMIT 1
    ),
    ancestors AS (
      SELECT ${effectiveRootPersonId}::uuid AS person_id, 0 AS depth
       WHERE NOT ${isWufu}
      UNION ALL
      SELECT r.from_person_id, a.depth + 1
        FROM person_relation r
        JOIN ancestors a ON r.to_person_id = a.person_id
       WHERE NOT ${isWufu}
         AND r.project_id = ${projectId}::uuid
         AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
         AND a.depth < ${options.upDepth}
    ),
    wufu_anchor AS (
      SELECT lp.person_id, lp.primary_path, lp.generation
        FROM wufu_trunk wt
        JOIN lineage_projection lp
          ON lp.project_id = ${projectId}::uuid
         AND lp.primary_path = subpath(
               wt.primary_path,
               0,
               GREATEST(1, nlevel(wt.primary_path) - ${options.upDepth})
             )
       LIMIT 1
    ),
    wufu_direct_ancestors AS (
      -- wufu 模式：严格沿 wufu_trunk 的主干 primary_path 上溯至 wufu_anchor（高祖父），不误爬母系外支
      SELECT lp.person_id,
             (nlevel(wt.primary_path) - lvl) AS depth
        FROM wufu_trunk wt
        JOIN wufu_anchor wa ON true
        CROSS JOIN LATERAL generate_series(nlevel(wa.primary_path), nlevel(wt.primary_path)) AS lvl
        JOIN lineage_projection lp
          ON lp.project_id = ${projectId}::uuid
         AND lp.primary_path::text = subpath(wt.primary_path, 0, lvl)::text
       WHERE ${isWufu}
      UNION
      SELECT ${effectiveRootPersonId}::uuid AS person_id, 0 AS depth
       WHERE ${isWufu}
    ),
    effective_ancestors AS (
      SELECT person_id, depth FROM ancestors
      UNION ALL
      SELECT person_id, depth FROM wufu_direct_ancestors
    ),
    descendant_root AS (
      SELECT person_id, primary_path, generation
        FROM (
          SELECT person_id, primary_path, generation, 0 AS prio
            FROM wufu_anchor
           WHERE ${isWufu}
          UNION ALL
          SELECT person_id, primary_path, generation, 1 AS prio
            FROM root_path
        ) dr
       ORDER BY prio ASC
       LIMIT 1
    ),
    descendants AS (
      SELECT dr.person_id, 0 AS depth
        FROM descendant_root dr
      UNION ALL
      SELECT lp.person_id,
             (nlevel(lp.primary_path) - nlevel(dr.primary_path)) AS depth
        FROM lineage_projection lp
        JOIN descendant_root dr ON true
       WHERE lp.project_id = ${projectId}::uuid
         AND ${effectiveDownDepth} > 0
         AND lp.primary_path::text ~>=~ (dr.primary_path::text || '.')
         AND lp.primary_path::text ~<~ (dr.primary_path::text || '/')
         AND nlevel(lp.primary_path) <= nlevel(dr.primary_path) + ${effectiveDownDepth}
    ),
    direct_descendant_ids AS (
      SELECT lp.person_id
        FROM lineage_projection lp
        JOIN wufu_trunk wt ON true
       WHERE ${isWufu}
         AND lp.project_id = ${projectId}::uuid
         AND (
           lp.person_id = wt.person_id
           OR (
             lp.primary_path::text ~>=~ (wt.primary_path::text || '.')
             AND lp.primary_path::text ~<~ (wt.primary_path::text || '/')
             AND nlevel(lp.primary_path) <= nlevel(wt.primary_path) + ${effectiveDownDepth}
           )
         )
    ),
    spouse_of_core AS (
      SELECT CASE
               WHEN r.from_person_id = c.person_id THEN r.to_person_id
               ELSE r.from_person_id
             END AS person_id,
             c.depth AS depth,
             c.is_priority AS is_priority
        FROM person_relation r
        JOIN (
          SELECT person_id, depth, true AS is_priority FROM effective_ancestors
          UNION ALL
          SELECT d.person_id,
                 d.depth,
                 (d.person_id IN (SELECT person_id FROM direct_descendant_ids)) AS is_priority
            FROM descendants d
            JOIN lineage_projection dlp
              ON dlp.project_id = ${projectId}::uuid
             AND dlp.person_id = d.person_id
           WHERE ${isWufu} OR NOT (
             d.depth = ${effectiveDownDepth}
             AND ${effectiveDownDepth} > 0
             AND EXISTS (
               SELECT 1
                 FROM lineage_projection clp
                WHERE clp.project_id = ${projectId}::uuid
                  AND clp.primary_path::text ~>=~ (dlp.primary_path::text || '.')
                  AND clp.primary_path::text ~<~ (dlp.primary_path::text || '/')
                  AND nlevel(clp.primary_path) = nlevel(dlp.primary_path) + 1
             )
           )
        ) c ON c.person_id IN (r.from_person_id, r.to_person_id)
       WHERE r.project_id = ${projectId}::uuid
         AND r.kind IN ('spouse', 'partner')
    ),
    candidate AS (
      SELECT person_id,
             min(depth) AS depth,
             'up'::text AS direction,
             CASE WHEN ${isWufu} THEN 0 ELSE 1 END AS prio
        FROM effective_ancestors
       GROUP BY person_id
      UNION ALL
      SELECT person_id,
             min(depth) AS depth,
             'down'::text AS direction,
             CASE
               WHEN ${isWufu} AND person_id IN (SELECT person_id FROM direct_descendant_ids) THEN 1
               ELSE 2
             END AS prio
        FROM descendants
       GROUP BY person_id
      UNION ALL
      SELECT person_id,
             min(depth) AS depth,
             'spouse'::text AS direction,
             CASE WHEN ${isWufu} AND bool_or(is_priority) THEN 1 ELSE 2 END AS prio
        FROM spouse_of_core
       GROUP BY person_id
      UNION ALL
      SELECT p.id AS person_id, 999 AS depth, 'disconnected'::text AS direction, 3 AS prio
        FROM person p
        LEFT JOIN lineage_projection lp
          ON lp.project_id = p.project_id
         AND lp.person_id = p.id
       WHERE NOT ${isWufu}
         AND ${options.lineageId ?? null}::uuid IS NOT NULL
         AND p.project_id = ${projectId}::uuid
         AND p.lineage_id = ${options.lineageId ?? null}::uuid
         AND NOT EXISTS (
           SELECT 1
             FROM person_relation sr
            WHERE sr.project_id = p.project_id
              AND sr.kind IN ('spouse', 'partner')
              AND p.id IN (sr.from_person_id, sr.to_person_id)
         )
         AND (
           lp.person_id IS NULL
           OR NOT EXISTS (
             SELECT 1
               FROM wufu_trunk wt
              WHERE subpath(lp.primary_path, 0, 1) = subpath(wt.primary_path, 0, 1)
           )
         )
    ),
    ordered AS (
      SELECT DISTINCT ON (person_id) person_id, depth, direction, prio
        FROM candidate
       ORDER BY person_id,
                prio ASC,
                CASE direction WHEN 'up' THEN 0 WHEN 'down' THEN 1 WHEN 'spouse' THEN 2 ELSE 3 END,
                depth
    ),
    limited_raw AS (
      SELECT o.person_id, o.depth, o.direction
        FROM ordered o
       ORDER BY
         CASE WHEN o.person_id = ${effectiveRootPersonId}::uuid THEN 0 ELSE 1 END,
         CASE WHEN ${isWufu} THEN o.prio ELSE 1 END,
         o.depth,
         CASE o.direction WHEN 'up' THEN 0 WHEN 'down' THEN 1 WHEN 'spouse' THEN 2 ELSE 3 END,
         o.person_id
       LIMIT ${options.limit}
    ),
    limited AS (
      -- 裁剪因 LIMIT 截断导致伴侣缺失的游离配偶节点，避免画布出现大量单独配偶卡片
      SELECT l.person_id, l.depth, l.direction
        FROM limited_raw l
       WHERE l.direction <> 'spouse'
          OR l.person_id = ${effectiveRootPersonId}::uuid
          OR EXISTS (
            SELECT 1
              FROM person_relation r
              JOIN limited_raw partner
                ON partner.person_id = CASE
                     WHEN r.from_person_id = l.person_id THEN r.to_person_id
                     ELSE r.from_person_id
                   END
               AND partner.direction <> 'spouse'
             WHERE r.project_id = ${projectId}::uuid
               AND r.kind IN ('spouse', 'partner')
               AND l.person_id IN (r.from_person_id, r.to_person_id)
          )
    ),
    person_json AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id,
               'projectId', p.project_id,
               'lineageId', p.lineage_id,
               'displayName', coalesce((
                 SELECT pn.value
                   FROM person_name pn
                  WHERE pn.project_id = p.project_id
                    AND pn.person_id = p.id
                    AND pn.is_primary
                  LIMIT 1
               ), p.surname, ''),
               'sex', p.sex,
               'surname', p.surname,
               'birthYear', p.birth_year,
               'deathYear', p.death_year,
               'isLiving', p.is_living,
               'generationWord', p.generation_word,
               'relationTitle', p.relation_title,
               'biography', p.biography,
               'notes', p.notes,
               'avatarKey', p.avatar_key,
               'avatarAssetId', p.avatar_asset_id,
               'version', p.version,
               'createdAt', to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
               'updatedAt', to_char(p.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             ) ORDER BY p.id), '[]'::jsonb) AS persons
        FROM limited l
        JOIN person p
          ON p.project_id = ${projectId}::uuid
         AND p.id = l.person_id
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
               'isPrimary', r.is_primary,
               'note', r.note,
               'createdAt', to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
               'updatedAt', to_char(r.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             ) ORDER BY r.id), '[]'::jsonb) AS relations
        FROM person_relation r
       WHERE r.project_id = ${projectId}::uuid
         AND r.from_person_id IN (SELECT person_id FROM limited)
         AND r.to_person_id IN (SELECT person_id FROM limited)
    ),
    parent_count_rows AS (
      SELECT l.person_id, count(r.id)::int AS cnt
        FROM limited l
        JOIN person_relation r
          ON r.project_id = ${projectId}::uuid
         AND r.to_person_id = l.person_id
         AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
       GROUP BY l.person_id
    ),
    child_count_rows AS (
      SELECT parent_lp.person_id, count(child_lp.person_id)::int AS cnt
        FROM limited l
        JOIN lineage_projection parent_lp
          ON parent_lp.project_id = ${projectId}::uuid
         AND parent_lp.person_id = l.person_id
        JOIN lineage_projection child_lp
          ON child_lp.project_id = ${projectId}::uuid
         AND child_lp.primary_path::text ~>=~ (parent_lp.primary_path::text || '.')
         AND child_lp.primary_path::text ~<~ (parent_lp.primary_path::text || '/')
         AND nlevel(child_lp.primary_path) = nlevel(parent_lp.primary_path) + 1
       GROUP BY parent_lp.person_id
    ),
    parent_counts_json AS (
      SELECT coalesce(jsonb_object_agg(person_id::text, cnt), '{}'::jsonb) AS parent_counts
        FROM parent_count_rows
    ),
    child_counts_json AS (
      SELECT coalesce(jsonb_object_agg(person_id::text, cnt), '{}'::jsonb) AS child_counts
        FROM child_count_rows
    ),
    generation_rows AS (
      SELECT l.person_id,
             GREATEST(
               1,
               coalesce(lin.start_generation, 1) +
               CASE
                 WHEN coalesce(lp.generation, 0) > 0 THEN lp.generation
                 WHEN lp.primary_path IS NOT NULL AND EXISTS (
                   SELECT 1
                     FROM lineage_projection clp
                    WHERE clp.project_id = ${projectId}::uuid
                      AND clp.primary_path::text ~>=~ (lp.primary_path::text || '.')
                      AND clp.primary_path::text ~<~ (lp.primary_path::text || '/')
                 ) THEN coalesce(lp.generation, 0)
                 ELSE coalesce((
                   SELECT max(slp.generation)
                     FROM person_relation sr
                     JOIN lineage_projection slp
                       ON slp.project_id = ${projectId}::uuid
                      AND slp.person_id = CASE
                            WHEN sr.from_person_id = l.person_id THEN sr.to_person_id
                            ELSE sr.from_person_id
                          END
                    WHERE sr.project_id = ${projectId}::uuid
                      AND sr.kind IN ('spouse', 'partner')
                      AND l.person_id IN (sr.from_person_id, sr.to_person_id)
                      AND slp.generation > 0
                 ), coalesce(lp.generation, 0))
               END
             ) AS abs_gen
        FROM limited l
        JOIN person p
          ON p.project_id = ${projectId}::uuid
         AND p.id = l.person_id
        LEFT JOIN lineage lin
          ON lin.project_id = p.project_id
         AND lin.id = p.lineage_id
        LEFT JOIN lineage_projection lp
          ON lp.project_id = p.project_id
         AND lp.person_id = p.id
    ),
    generations_json AS (
      SELECT coalesce(jsonb_object_agg(person_id::text, abs_gen), '{}'::jsonb) AS generations
        FROM generation_rows
    )
    SELECT
      EXISTS (
        SELECT 1
          FROM person p
         WHERE p.project_id = ${projectId}::uuid
           AND p.id = ${effectiveRootPersonId}::uuid
      ) AS root_ok,
      (SELECT persons FROM person_json) AS persons,
      (SELECT relations FROM relation_json) AS relations,
      (SELECT parent_counts FROM parent_counts_json) AS parent_counts,
      (SELECT child_counts FROM child_counts_json) AS child_counts,
      (SELECT generations FROM generations_json) AS generations,
      (
        EXISTS (
          SELECT 1 FROM effective_ancestors a
           WHERE a.depth = ${options.upDepth}
             AND ${options.upDepth} > 0
             AND EXISTS (
               SELECT 1 FROM person_relation r
                WHERE r.project_id = ${projectId}::uuid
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
            JOIN descendant_root dr ON true
           WHERE lp.project_id = ${projectId}::uuid
             AND lp.primary_path::text ~>=~ (dr.primary_path::text || '.')
             AND lp.primary_path::text ~<~ (dr.primary_path::text || '/')
             AND nlevel(lp.primary_path) = nlevel(dr.primary_path) + ${effectiveDownDepth}
             AND ${effectiveDownDepth} > 0
             AND EXISTS (
               SELECT 1
                 FROM lineage_projection clp
                WHERE clp.project_id = ${projectId}::uuid
                  AND clp.primary_path::text ~>=~ (lp.primary_path::text || '.')
                  AND clp.primary_path::text ~<~ (lp.primary_path::text || '/')
                  AND nlevel(clp.primary_path) = nlevel(lp.primary_path) + 1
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
    rootPersonId: effectiveRootPersonId,
    persons: (row.persons ?? []) as PersonView[],
    relations: (row.relations ?? []) as RelationView[],
    hasMoreAncestors: Boolean(row.has_more_ancestors),
    hasMoreDescendants: Boolean(row.has_more_descendants),
    parentCounts: row.parent_counts ?? {},
    childCounts: row.child_counts ?? {},
    generations: row.generations ?? {},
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
