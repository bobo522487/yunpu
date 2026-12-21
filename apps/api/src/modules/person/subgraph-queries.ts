import { person, personRelation } from "@yunpu/db";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  applyPrimaryDisplayNames,
  fetchPersonAvatarMap,
  fetchPrimaryNameMap,
  mapPersonRow,
  type PersonView,
  type ProjectTx,
  personBaseColumns,
  type RelationView,
  relationColumns,
} from "./person-views";
import { applyAccountPrivacyToPersons } from "./profile-privacy";
import {
  computeAbsoluteGenerations,
  type SubgraphAncestorCandidate,
  type SubgraphDescendantCandidate,
  type SubgraphProjectionNode,
  type SubgraphSpouseEdge,
} from "./subgraph-slice";

/**
 * 世系子图 PostgreSQL 窄查询适配层（P4-3）：
 * 所有事务内查询严格保持顺序 await，避免单 pg.Client 上 Promise.all 引发 25P02。
 */

const PARENT_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
] as const;
const SPOUSE_KINDS = ["spouse", "partner"] as const;

type SqlRows<T> = { rows: T[] };

function toUuidArraySql(ids: string[]) {
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;
}

/** 读取根节点存在性及其（及五服模式下配偶的）投影信息。 */
export async function fetchRootContext(
  tx: ProjectTx,
  rootPersonId: string,
  isWufu: boolean,
): Promise<{
  rootOk: boolean;
  rootProjection: SubgraphProjectionNode | null;
  spouseProjections: SubgraphProjectionNode[];
}> {
  const { db, projectId } = tx;

  const rootExistsRows = await db
    .select({ id: person.id })
    .from(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, rootPersonId)))
    .limit(1);

  if (rootExistsRows.length === 0) {
    return { rootOk: false, rootProjection: null, spouseProjections: [] };
  }

  const rootProjExecuted = await db.execute(sql`
    SELECT lp.person_id,
           lp.primary_path::text AS primary_path,
           lp.generation::int AS generation,
           EXISTS (
             SELECT 1
               FROM lineage_projection clp
              WHERE clp.project_id = ${projectId}::uuid
                AND clp.primary_path::text ~>=~ (lp.primary_path::text || '.')
                AND clp.primary_path::text ~<~ (lp.primary_path::text || '/')
           ) AS has_children
      FROM lineage_projection lp
     WHERE lp.project_id = ${projectId}::uuid
       AND lp.person_id = ${rootPersonId}::uuid
     LIMIT 1
  `);

  const spouseProjExecuted = isWufu
    ? await db.execute(sql`
        SELECT slp.person_id,
               slp.primary_path::text AS primary_path,
               slp.generation::int AS generation,
               EXISTS (
                 SELECT 1
                   FROM lineage_projection clp
                  WHERE clp.project_id = ${projectId}::uuid
                    AND clp.primary_path::text ~>=~ (slp.primary_path::text || '.')
                    AND clp.primary_path::text ~<~ (slp.primary_path::text || '/')
               ) AS has_children
          FROM person_relation sr
          JOIN lineage_projection slp
            ON slp.project_id = ${projectId}::uuid
           AND slp.person_id = CASE
                 WHEN sr.from_person_id = ${rootPersonId}::uuid THEN sr.to_person_id
                 ELSE sr.from_person_id
               END
         WHERE sr.project_id = ${projectId}::uuid
           AND sr.kind IN ('spouse', 'partner')
           AND ${rootPersonId}::uuid IN (sr.from_person_id, sr.to_person_id)
      `)
    : { rows: [] };

  type ProjRow = {
    person_id: string;
    primary_path: string;
    generation: number;
    has_children: boolean;
  };
  const mapProj = (row: ProjRow): SubgraphProjectionNode => ({
    personId: row.person_id,
    primaryPath: row.primary_path,
    generation: Number(row.generation),
    hasChildren: Boolean(row.has_children),
  });

  const rootRow = (rootProjExecuted as unknown as SqlRows<ProjRow>).rows[0];
  const spouseRows = (spouseProjExecuted as unknown as SqlRows<ProjRow>).rows;

  return {
    rootOk: true,
    rootProjection: rootRow ? mapProj(rootRow) : null,
    spouseProjections: spouseRows.map(mapProj),
  };
}

/** 按 ltree subpath 查询五服上溯锚点祖先节点。 */
export async function fetchWufuAnchor(
  tx: ProjectTx,
  trunk: SubgraphProjectionNode,
  upDepth: number,
): Promise<SubgraphProjectionNode | null> {
  const { db, projectId } = tx;
  const executed = await db.execute(sql`
    SELECT lp.person_id,
           lp.primary_path::text AS primary_path,
           lp.generation::int AS generation
      FROM lineage_projection lp
     WHERE lp.project_id = ${projectId}::uuid
       AND lp.primary_path = subpath(
             ${trunk.primaryPath}::ltree,
             0,
             GREATEST(1, nlevel(${trunk.primaryPath}::ltree) - ${upDepth})
           )
     LIMIT 1
  `);
  type AnchorRow = {
    person_id: string;
    primary_path: string;
    generation: number;
  };
  const row = (executed as unknown as SqlRows<AnchorRow>).rows[0];
  if (!row) return null;
  return {
    personId: row.person_id,
    primaryPath: row.primary_path,
    generation: Number(row.generation),
    hasChildren: true,
  };
}

/** 查询祖先候选集合及是否超出 `upDepth` 边界。 */
export async function fetchAncestors(
  tx: ProjectTx,
  params: {
    rootPersonId: string;
    isWufu: boolean;
    upDepth: number;
    wufuTrunk: SubgraphProjectionNode | null;
    wufuAnchor: SubgraphProjectionNode | null;
  },
): Promise<{
  ancestors: SubgraphAncestorCandidate[];
  hasParentBeyondUpDepth: boolean;
}> {
  const { db, projectId } = tx;
  const { rootPersonId, isWufu, upDepth, wufuTrunk, wufuAnchor } = params;

  type AncRow = {
    person_id: string;
    depth: number;
    has_parent: boolean;
  };

  if (isWufu) {
    if (!wufuTrunk || !wufuAnchor) {
      return {
        ancestors: [{ personId: rootPersonId, depth: 0 }],
        hasParentBeyondUpDepth: false,
      };
    }

    const executed = await db.execute(sql`
      WITH direct_anc AS (
        SELECT lp.person_id,
               (nlevel(${wufuTrunk.primaryPath}::ltree) - lvl)::int AS depth
          FROM generate_series(
                 nlevel(${wufuAnchor.primaryPath}::ltree),
                 nlevel(${wufuTrunk.primaryPath}::ltree)
               ) AS lvl
          JOIN lineage_projection lp
            ON lp.project_id = ${projectId}::uuid
           AND lp.primary_path::text = subpath(${wufuTrunk.primaryPath}::ltree, 0, lvl)::text
        UNION
        SELECT ${rootPersonId}::uuid AS person_id, 0 AS depth
      )
      SELECT da.person_id,
             da.depth,
             (
               da.depth = ${upDepth}
               AND ${upDepth} > 0
               AND EXISTS (
                 SELECT 1
                   FROM person_relation r
                  WHERE r.project_id = ${projectId}::uuid
                    AND r.to_person_id = da.person_id
                    AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
               )
             ) AS has_parent
        FROM direct_anc da
    `);
    const rows = (executed as unknown as SqlRows<AncRow>).rows;
    return {
      ancestors: rows.map((r) => ({
        personId: r.person_id,
        depth: Number(r.depth),
      })),
      hasParentBeyondUpDepth: rows.some((r) => Boolean(r.has_parent)),
    };
  }

  const executed = await db.execute(sql`
    WITH RECURSIVE anc AS (
      SELECT ${rootPersonId}::uuid AS person_id, 0 AS depth
      UNION ALL
      SELECT r.from_person_id, a.depth + 1
        FROM person_relation r
        JOIN anc a ON r.to_person_id = a.person_id
       WHERE r.project_id = ${projectId}::uuid
         AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
         AND a.depth < ${upDepth}
    )
    SELECT a.person_id,
           a.depth::int AS depth,
           (
             a.depth = ${upDepth}
             AND ${upDepth} > 0
             AND EXISTS (
               SELECT 1
                 FROM person_relation r
                WHERE r.project_id = ${projectId}::uuid
                  AND r.to_person_id = a.person_id
                  AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
             )
           ) AS has_parent
      FROM anc a
  `);
  const rows = (executed as unknown as SqlRows<AncRow>).rows;
  return {
    ancestors: rows.map((r) => ({
      personId: r.person_id,
      depth: Number(r.depth),
    })),
    hasParentBeyondUpDepth: rows.some((r) => Boolean(r.has_parent)),
  };
}

/** 查询后代候选集合及是否超出 `effectiveDownDepth` 边界。 */
export async function fetchDescendants(
  tx: ProjectTx,
  descendantRoot: SubgraphProjectionNode | null,
  effectiveDownDepth: number,
): Promise<{
  descendants: SubgraphDescendantCandidate[];
  hasChildBeyondDownDepth: boolean;
}> {
  if (!descendantRoot) {
    return { descendants: [], hasChildBeyondDownDepth: false };
  }
  const { db, projectId } = tx;
  type DescRow = {
    person_id: string;
    depth: number;
    has_child_at_boundary: boolean;
  };
  const executed = await db.execute(sql`
    WITH desc_nodes AS (
      SELECT ${descendantRoot.personId}::uuid AS person_id,
             ${descendantRoot.primaryPath}::ltree AS primary_path,
             0 AS depth
      UNION ALL
      SELECT lp.person_id,
             lp.primary_path,
             (nlevel(lp.primary_path) - nlevel(${descendantRoot.primaryPath}::ltree))::int AS depth
        FROM lineage_projection lp
       WHERE lp.project_id = ${projectId}::uuid
         AND ${effectiveDownDepth} > 0
         AND lp.primary_path::text ~>=~ (${descendantRoot.primaryPath} || '.')
         AND lp.primary_path::text ~<~ (${descendantRoot.primaryPath} || '/')
         AND nlevel(lp.primary_path) <= nlevel(${descendantRoot.primaryPath}::ltree) + ${effectiveDownDepth}
    )
    SELECT dn.person_id,
           dn.depth,
           (
             dn.depth = ${effectiveDownDepth}
             AND ${effectiveDownDepth} > 0
             AND EXISTS (
               SELECT 1
                 FROM lineage_projection clp
                WHERE clp.project_id = ${projectId}::uuid
                  AND clp.primary_path::text ~>=~ (dn.primary_path::text || '.')
                  AND clp.primary_path::text ~<~ (dn.primary_path::text || '/')
                  AND nlevel(clp.primary_path) = nlevel(dn.primary_path) + 1
             )
           ) AS has_child_at_boundary
      FROM desc_nodes dn
  `);
  const rows = (executed as unknown as SqlRows<DescRow>).rows;
  return {
    descendants: rows.map((r) => ({
      personId: r.person_id,
      depth: Number(r.depth),
      hasChildrenAtBoundary: Boolean(r.has_child_at_boundary),
    })),
    hasChildBeyondDownDepth: rows.some((r) => Boolean(r.has_child_at_boundary)),
  };
}

/** 查询五服主干节点自身的直系后代集合（用于高优先级排序）。 */
export async function fetchDirectDescendantIds(
  tx: ProjectTx,
  wufuTrunk: SubgraphProjectionNode | null,
  effectiveDownDepth: number,
): Promise<Set<string>> {
  if (!wufuTrunk) return new Set();
  const { db, projectId } = tx;
  const executed = await db.execute(sql`
    SELECT lp.person_id
      FROM lineage_projection lp
     WHERE lp.project_id = ${projectId}::uuid
       AND (
         lp.person_id = ${wufuTrunk.personId}::uuid
         OR (
           lp.primary_path::text ~>=~ (${wufuTrunk.primaryPath} || '.')
           AND lp.primary_path::text ~<~ (${wufuTrunk.primaryPath} || '/')
           AND nlevel(lp.primary_path) <= nlevel(${wufuTrunk.primaryPath}::ltree) + ${effectiveDownDepth}
         )
       )
  `);
  const rows = (executed as unknown as SqlRows<{ person_id: string }>).rows;
  return new Set(rows.map((r) => r.person_id));
}

/** 查询窗口模式下不属于当前主干且无配偶关联的孤立分支人物 ID。 */
export async function fetchDisconnectedPersonIds(
  tx: ProjectTx,
  lineageId: string,
  wufuTrunk: SubgraphProjectionNode | null,
): Promise<string[]> {
  const { db, projectId } = tx;
  const trunkRootSegment = wufuTrunk
    ? (wufuTrunk.primaryPath.split(".")[0] ?? null)
    : null;
  const executed = await db.execute(sql`
    SELECT p.id AS person_id
      FROM person p
      LEFT JOIN lineage_projection lp
        ON lp.project_id = p.project_id
       AND lp.person_id = p.id
     WHERE p.project_id = ${projectId}::uuid
       AND p.lineage_id = ${lineageId}::uuid
       AND NOT EXISTS (
         SELECT 1
           FROM person_relation sr
          WHERE sr.project_id = p.project_id
            AND sr.kind IN ('spouse', 'partner')
            AND p.id IN (sr.from_person_id, sr.to_person_id)
       )
       AND (
         lp.person_id IS NULL
         OR ${trunkRootSegment}::text IS NULL
         OR subpath(lp.primary_path, 0, 1)::text <> ${trunkRootSegment}::text
       )
  `);
  return (executed as unknown as SqlRows<{ person_id: string }>).rows.map(
    (r) => r.person_id,
  );
}

/** 查询与核心候选节点集合相邻的配偶/伴侣关系边。 */
export async function fetchSpouseEdges(
  tx: ProjectTx,
  coreIds: string[],
): Promise<SubgraphSpouseEdge[]> {
  if (coreIds.length === 0) return [];
  return tx.db
    .select({
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.kind, [...SPOUSE_KINDS]),
        or(
          inArray(personRelation.fromPersonId, coreIds),
          inArray(personRelation.toPersonId, coreIds),
        ),
      ),
    );
}

/** 按最终选中的人物 ID 集合批量水合视图字段、关系、亲子计数与绝对世次。 */
export async function hydrateSubgraphPayload(
  tx: ProjectTx,
  selectedPersonIds: string[],
): Promise<{
  persons: PersonView[];
  relations: RelationView[];
  parentCounts: Record<string, number>;
  childCounts: Record<string, number>;
  generations: Record<string, number>;
}> {
  if (selectedPersonIds.length === 0) {
    return {
      persons: [],
      relations: [],
      parentCounts: {},
      childCounts: {},
      generations: {},
    };
  }

  const { db, projectId } = tx;
  const idArraySql = toUuidArraySql(selectedPersonIds);

  const personRows = await db
    .select(personBaseColumns)
    .from(person)
    .where(
      and(
        eq(person.projectId, projectId),
        inArray(person.id, selectedPersonIds),
      ),
    )
    .orderBy(asc(person.id));
  const primaryNameByPersonId = await fetchPrimaryNameMap(
    tx,
    selectedPersonIds,
  );
  const relationRows = await db
    .select(relationColumns)
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, projectId),
        inArray(personRelation.fromPersonId, selectedPersonIds),
        inArray(personRelation.toPersonId, selectedPersonIds),
      ),
    )
    .orderBy(asc(personRelation.id));
  const parentCountRows = await db
    .select({
      personId: personRelation.toPersonId,
      cnt: sql<number>`count(${personRelation.id})::int`,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, projectId),
        inArray(personRelation.toPersonId, selectedPersonIds),
        inArray(personRelation.kind, [...PARENT_KINDS]),
      ),
    )
    .groupBy(personRelation.toPersonId);
  const childCountExecuted = await db.execute(sql`
    SELECT parent_lp.person_id, count(child_lp.person_id)::int AS cnt
      FROM lineage_projection parent_lp
      JOIN lineage_projection child_lp
        ON child_lp.project_id = ${projectId}::uuid
       AND child_lp.primary_path::text ~>=~ (parent_lp.primary_path::text || '.')
       AND child_lp.primary_path::text ~<~ (parent_lp.primary_path::text || '/')
       AND nlevel(child_lp.primary_path) = nlevel(parent_lp.primary_path) + 1
     WHERE parent_lp.project_id = ${projectId}::uuid
       AND parent_lp.person_id = ANY(${idArraySql})
     GROUP BY parent_lp.person_id
  `);
  const generationExecuted = await db.execute(sql`
    SELECT p.id AS person_id,
           lin.start_generation::int AS start_generation,
           lp.generation::int AS generation,
           (
             lp.primary_path IS NOT NULL
             AND EXISTS (
               SELECT 1
                 FROM lineage_projection clp
                WHERE clp.project_id = ${projectId}::uuid
                  AND clp.primary_path::text ~>=~ (lp.primary_path::text || '.')
                  AND clp.primary_path::text ~<~ (lp.primary_path::text || '/')
             )
           ) AS has_projection_children,
           (
             SELECT max(slp.generation)::int
               FROM person_relation sr
               JOIN lineage_projection slp
                 ON slp.project_id = ${projectId}::uuid
                AND slp.person_id = CASE
                      WHEN sr.from_person_id = p.id THEN sr.to_person_id
                      ELSE sr.from_person_id
                    END
              WHERE sr.project_id = ${projectId}::uuid
                AND sr.kind IN ('spouse', 'partner')
                AND p.id IN (sr.from_person_id, sr.to_person_id)
                AND slp.generation > 0
           ) AS max_positive_spouse_generation
      FROM person p
      LEFT JOIN lineage lin
        ON lin.project_id = p.project_id
       AND lin.id = p.lineage_id
      LEFT JOIN lineage_projection lp
        ON lp.project_id = p.project_id
       AND lp.person_id = p.id
     WHERE p.project_id = ${projectId}::uuid
       AND p.id = ANY(${idArraySql})
  `);

  const parentCounts: Record<string, number> = {};
  for (const row of parentCountRows) {
    parentCounts[row.personId] = Number(row.cnt);
  }

  const childCounts: Record<string, number> = {};
  for (const row of (
    childCountExecuted as unknown as SqlRows<{ person_id: string; cnt: number }>
  ).rows) {
    childCounts[row.person_id] = Number(row.cnt);
  }

  type GenSqlRow = {
    person_id: string;
    start_generation: number | null;
    generation: number | null;
    has_projection_children: boolean;
    max_positive_spouse_generation: number | null;
  };
  const generations = computeAbsoluteGenerations(
    (generationExecuted as unknown as SqlRows<GenSqlRow>).rows.map((row) => ({
      personId: row.person_id,
      startGeneration:
        row.start_generation === null ? null : Number(row.start_generation),
      generation: row.generation === null ? null : Number(row.generation),
      hasProjectionChildren: Boolean(row.has_projection_children),
      maxPositiveSpouseGeneration:
        row.max_positive_spouse_generation === null
          ? null
          : Number(row.max_positive_spouse_generation),
    })),
  );

  const avatarKeyByAssetId = await fetchPersonAvatarMap(
    tx,
    personRows.map((row) => row.avatarAssetId),
  );

  const persons = await applyAccountPrivacyToPersons(
    tx,
    applyPrimaryDisplayNames(
      personRows.map(mapPersonRow),
      primaryNameByPersonId,
      avatarKeyByAssetId,
    ),
  );

  return {
    persons,
    relations: relationRows,
    parentCounts,
    childCounts,
    generations,
  };
}
