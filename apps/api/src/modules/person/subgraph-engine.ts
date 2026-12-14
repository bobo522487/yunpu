import { person, personName, personRelation } from "@yunpu/db";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import {
  mapPersonRow,
  type PersonView,
  type ProjectTx,
  personBaseColumns,
  type RelationView,
  relationColumns,
  type SubgraphResult,
} from "./person-views";

export type SubgraphMode = "window" | "wufu";
export type SubgraphDirection = "up" | "down" | "spouse" | "disconnected";

export type SubgraphProjectionNode = {
  personId: string;
  primaryPath: string;
  generation: number;
  hasChildren: boolean;
};

export type SubgraphAncestorCandidate = {
  personId: string;
  depth: number;
};

export type SubgraphDescendantCandidate = {
  personId: string;
  depth: number;
  hasChildrenAtBoundary?: boolean;
};

export type SubgraphSpouseEdge = {
  fromPersonId: string;
  toPersonId: string;
};

export type SubgraphSliceInput = {
  rootPersonId: string;
  mode: SubgraphMode;
  upDepth: number;
  downDepth: number;
  limit: number;
  ancestors: SubgraphAncestorCandidate[];
  descendants: SubgraphDescendantCandidate[];
  directDescendantIds: ReadonlySet<string>;
  spouseEdges: SubgraphSpouseEdge[];
  disconnectedPersonIds: string[];
  hasParentBeyondUpDepth: boolean;
  hasChildBeyondDownDepth: boolean;
};

export type SubgraphSliceOutput = {
  selectedPersonIds: string[];
  hasMoreAncestors: boolean;
  hasMoreDescendants: boolean;
};

export type GenerationInputRow = {
  personId: string;
  startGeneration: number | null;
  generation: number | null;
  hasProjectionChildren: boolean;
  maxPositiveSpouseGeneration: number | null;
};

export type SubgraphEngineQueryOptions = {
  effectiveRootPersonId: string;
  lineageId?: string;
  mode: SubgraphMode;
  upDepth: number;
  downDepth: number;
  limit: number;
};

const PARENT_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
] as const;
const SPOUSE_KINDS = ["spouse", "partner"] as const;

const DIRECTION_RANK: Record<SubgraphDirection, number> = {
  up: 0,
  down: 1,
  spouse: 2,
  disconnected: 3,
};

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function computeEffectiveDownDepth(
  mode: SubgraphMode,
  upDepth: number,
  downDepth: number,
): number {
  return mode === "wufu"
    ? Math.min(20, Math.max(0, upDepth + downDepth))
    : downDepth;
}

/**
 * 确定五服模式上溯的主干节点：
 * 1. 本人有主干祖先（generation > 0）或名下有直系后代，优先以本人主干上溯；
 * 2. 若本人为外姓入嫁/入赘配偶，借道伴侣的 primary_path 上溯高祖父；
 * 3. 兜底回退到本人 projection。
 */
export function resolveWufuTrunk(input: {
  rootProjection: SubgraphProjectionNode | null;
  spouseProjections: SubgraphProjectionNode[];
  isWufu: boolean;
}): SubgraphProjectionNode | null {
  type TrunkCandidate = {
    node: SubgraphProjectionNode;
    prio: number;
  };
  const candidates: TrunkCandidate[] = [];
  const { rootProjection, spouseProjections, isWufu } = input;

  if (rootProjection) {
    if (rootProjection.generation > 0 || rootProjection.hasChildren) {
      candidates.push({ node: rootProjection, prio: 0 });
    }
    candidates.push({ node: rootProjection, prio: 2 });
  }

  if (isWufu) {
    for (const sp of spouseProjections) {
      if (sp.generation > 0 || sp.hasChildren) {
        candidates.push({ node: sp, prio: 1 });
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.prio !== b.prio) return a.prio - b.prio;
    if (a.node.generation !== b.node.generation) {
      return b.node.generation - a.node.generation;
    }
    return compareLex(a.node.personId, b.node.personId);
  });

  return candidates[0]?.node ?? null;
}

type OrderedCandidate = {
  personId: string;
  depth: number;
  direction: SubgraphDirection;
  prio: number;
};

/**
 * 纯内存子图切片引擎：统一处理 window / wufu 双模式候选优先级、
 * 配偶挂载与边界裁剪、LIMIT 截断、游离配偶清理及 hasMore 标志计算。
 */
export function selectSubgraphSlice(
  input: SubgraphSliceInput,
): SubgraphSliceOutput {
  const isWufu = input.mode === "wufu";
  const effectiveDownDepth = computeEffectiveDownDepth(
    input.mode,
    input.upDepth,
    input.downDepth,
  );

  // 1. 聚合祖先 / 后代最小深度
  const ancestorMinDepth = new Map<string, number>();
  for (const a of input.ancestors) {
    const prev = ancestorMinDepth.get(a.personId);
    if (prev === undefined || a.depth < prev) {
      ancestorMinDepth.set(a.personId, a.depth);
    }
  }

  const descendantMinDepth = new Map<string, number>();
  for (const d of input.descendants) {
    const prev = descendantMinDepth.get(d.personId);
    if (prev === undefined || d.depth < prev) {
      descendantMinDepth.set(d.personId, d.depth);
    }
  }

  // 2. 构建 spouse_of_core 邻接表（仅核心节点触发配偶挂载，并遵守 window 下边界规则）
  const spouseAdjacency = new Map<string, string[]>();
  for (const edge of input.spouseEdges) {
    const fromList = spouseAdjacency.get(edge.fromPersonId);
    if (fromList) {
      fromList.push(edge.toPersonId);
    } else {
      spouseAdjacency.set(edge.fromPersonId, [edge.toPersonId]);
    }
    const toList = spouseAdjacency.get(edge.toPersonId);
    if (toList) {
      toList.push(edge.fromPersonId);
    } else {
      spouseAdjacency.set(edge.toPersonId, [edge.fromPersonId]);
    }
  }

  const spouseAgg = new Map<string, { depth: number; isPriority: boolean }>();
  const registerSpousesForCore = (
    corePersonId: string,
    depth: number,
    isPriority: boolean,
  ) => {
    const partners = spouseAdjacency.get(corePersonId);
    if (!partners) return;
    for (const partnerId of partners) {
      const prev = spouseAgg.get(partnerId);
      if (!prev) {
        spouseAgg.set(partnerId, { depth, isPriority });
      } else {
        if (depth < prev.depth) prev.depth = depth;
        if (isPriority) prev.isPriority = true;
      }
    }
  };

  for (const a of input.ancestors) {
    registerSpousesForCore(a.personId, a.depth, true);
  }
  for (const d of input.descendants) {
    const skipAtWindowBoundary =
      !isWufu &&
      effectiveDownDepth > 0 &&
      d.depth === effectiveDownDepth &&
      Boolean(d.hasChildrenAtBoundary);
    if (skipAtWindowBoundary) continue;
    registerSpousesForCore(
      d.personId,
      d.depth,
      input.directDescendantIds.has(d.personId),
    );
  }

  // 3. 合并四类候选并按 (prio, direction, depth) 去重
  const bestByPerson = new Map<string, OrderedCandidate>();
  const consider = (candidate: OrderedCandidate) => {
    const prev = bestByPerson.get(candidate.personId);
    if (!prev) {
      bestByPerson.set(candidate.personId, candidate);
      return;
    }
    if (candidate.prio !== prev.prio) {
      if (candidate.prio < prev.prio) {
        bestByPerson.set(candidate.personId, candidate);
      }
      return;
    }
    const rankDiff =
      DIRECTION_RANK[candidate.direction] - DIRECTION_RANK[prev.direction];
    if (rankDiff !== 0) {
      if (rankDiff < 0) bestByPerson.set(candidate.personId, candidate);
      return;
    }
    if (candidate.depth < prev.depth) {
      bestByPerson.set(candidate.personId, candidate);
    }
  };

  for (const [personId, depth] of ancestorMinDepth) {
    consider({
      personId,
      depth,
      direction: "up",
      prio: isWufu ? 0 : 1,
    });
  }

  for (const [personId, depth] of descendantMinDepth) {
    consider({
      personId,
      depth,
      direction: "down",
      prio: isWufu && input.directDescendantIds.has(personId) ? 1 : 2,
    });
  }

  for (const [personId, agg] of spouseAgg) {
    consider({
      personId,
      depth: agg.depth,
      direction: "spouse",
      prio: isWufu && agg.isPriority ? 1 : 2,
    });
  }

  if (!isWufu) {
    for (const personId of input.disconnectedPersonIds) {
      consider({
        personId,
        depth: 999,
        direction: "disconnected",
        prio: 3,
      });
    }
  }

  // 4. 排序并按 limit 截断
  const ordered = Array.from(bestByPerson.values());
  ordered.sort((a, b) => {
    const aRoot = a.personId === input.rootPersonId ? 0 : 1;
    const bRoot = b.personId === input.rootPersonId ? 0 : 1;
    if (aRoot !== bRoot) return aRoot - bRoot;

    const aPrio = isWufu ? a.prio : 1;
    const bPrio = isWufu ? b.prio : 1;
    if (aPrio !== bPrio) return aPrio - bPrio;

    if (a.depth !== b.depth) return a.depth - b.depth;

    const dirDiff = DIRECTION_RANK[a.direction] - DIRECTION_RANK[b.direction];
    if (dirDiff !== 0) return dirDiff;

    return compareLex(a.personId, b.personId);
  });

  const limit = Math.max(0, input.limit);
  const limitedRaw = ordered.slice(0, limit);
  const nonSpouseRawIds = new Set(
    limitedRaw
      .filter((item) => item.direction !== "spouse")
      .map((item) => item.personId),
  );

  // 5. 裁剪因 LIMIT 截断导致伴侣缺失的游离配偶节点
  const limited = limitedRaw.filter((item) => {
    if (item.direction !== "spouse") return true;
    if (item.personId === input.rootPersonId) return true;
    const partners = spouseAdjacency.get(item.personId);
    if (!partners) return false;
    return partners.some((partnerId) => nonSpouseRawIds.has(partnerId));
  });

  const limitedIdSet = new Set(limited.map((item) => item.personId));
  const truncated = ordered.length > limit;

  const hasMoreAncestors =
    input.hasParentBeyondUpDepth ||
    (truncated &&
      ordered.some(
        (item) => item.direction === "up" && !limitedIdSet.has(item.personId),
      ));

  const hasMoreDescendants =
    input.hasChildBeyondDownDepth ||
    (truncated &&
      ordered.some(
        (item) => item.direction === "down" && !limitedIdSet.has(item.personId),
      ));

  return {
    selectedPersonIds: limited.map((item) => item.personId),
    hasMoreAncestors,
    hasMoreDescendants,
  };
}

/**
 * 计算每个谱系人物的绝对世次：
 * 本身有主干世次或名下有直系后代时直接用自身 generation，
 * 否则（入嫁/入赘配偶）回退取其伴侣的正世次最大值。
 */
export function computeAbsoluteGenerations(
  rows: GenerationInputRow[],
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const row of rows) {
    const startGen = row.startGeneration ?? 1;
    const selfGen = row.generation ?? 0;
    const offset =
      selfGen > 0
        ? selfGen
        : row.hasProjectionChildren
          ? selfGen
          : (row.maxPositiveSpouseGeneration ?? selfGen);
    result[row.personId] = Math.max(1, startGen + offset);
  }
  return result;
}

// ---- PostgreSQL 窄查询适配层 ----

type SqlRows<T> = { rows: T[] };

function toUuidArraySql(ids: string[]) {
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;
}

async function fetchRootContext(
  tx: ProjectTx,
  rootPersonId: string,
  isWufu: boolean,
): Promise<{
  rootOk: boolean;
  rootProjection: SubgraphProjectionNode | null;
  spouseProjections: SubgraphProjectionNode[];
}> {
  const { db, projectId } = tx;

  const [rootExistsRows, rootProjExecuted, spouseProjExecuted] =
    await Promise.all([
      db
        .select({ id: person.id })
        .from(person)
        .where(
          and(eq(person.projectId, projectId), eq(person.id, rootPersonId)),
        )
        .limit(1),
      db.execute(sql`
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
      `),
      isWufu
        ? db.execute(sql`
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
        : Promise.resolve({ rows: [] }),
    ]);

  if (rootExistsRows.length === 0) {
    return { rootOk: false, rootProjection: null, spouseProjections: [] };
  }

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

async function fetchWufuAnchor(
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

async function fetchAncestors(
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

async function fetchDescendants(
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

async function fetchDirectDescendantIds(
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

async function fetchDisconnectedPersonIds(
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

/** Resolves subgraph person displayName with primary person_name taking precedence over person.displayName and surname. */
export function resolveSubgraphDisplayName(
  primaryNameValue: string | null | undefined,
  storedDisplayName: string | null | undefined,
  surname: string | null | undefined,
): string {
  const primary = primaryNameValue?.trim();
  if (primary) return primary;
  const stored = storedDisplayName?.trim();
  if (stored) return stored;
  return surname?.trim() ?? "";
}

async function hydrateSubgraphPayload(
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

  const [
    personRows,
    primaryNameRows,
    relationRows,
    parentCountRows,
    childCountExecuted,
    generationExecuted,
  ] = await Promise.all([
    db
      .select(personBaseColumns)
      .from(person)
      .where(
        and(
          eq(person.projectId, projectId),
          inArray(person.id, selectedPersonIds),
        ),
      )
      .orderBy(asc(person.id)),
    // Batch-fetch primary names instead of a correlated subquery inside .select(),
    // because Drizzle strips table qualifiers in single-table SELECT expressions
    // (turning `person.id` into unqualified `"id"`, which resolves to `pn.id`).
    db
      .select({
        personId: personName.personId,
        value: personName.value,
      })
      .from(personName)
      .where(
        and(
          eq(personName.projectId, projectId),
          eq(personName.isPrimary, true),
          inArray(personName.personId, selectedPersonIds),
        ),
      ),
    db
      .select(relationColumns)
      .from(personRelation)
      .where(
        and(
          eq(personRelation.projectId, projectId),
          inArray(personRelation.fromPersonId, selectedPersonIds),
          inArray(personRelation.toPersonId, selectedPersonIds),
        ),
      )
      .orderBy(asc(personRelation.id)),
    db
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
      .groupBy(personRelation.toPersonId),
    db.execute(sql`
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
    `),
    db.execute(sql`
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
    `),
  ]);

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

  const primaryNameByPersonId = new Map<string, string>();
  for (const row of primaryNameRows) {
    primaryNameByPersonId.set(row.personId, row.value);
  }

  return {
    persons: personRows.map((row) =>
      mapPersonRow({
        ...row,
        displayName: resolveSubgraphDisplayName(
          primaryNameByPersonId.get(row.id),
          row.displayName,
          row.surname,
        ),
      }),
    ),
    relations: relationRows,
    parentCounts,
    childCounts,
    generations,
  };
}

export async function executeSubgraphQuery(
  tx: ProjectTx,
  options: SubgraphEngineQueryOptions,
): Promise<SubgraphResult | null> {
  const { effectiveRootPersonId, mode, upDepth, downDepth, limit, lineageId } =
    options;
  const isWufu = mode === "wufu";
  const effectiveDownDepth = computeEffectiveDownDepth(
    mode,
    upDepth,
    downDepth,
  );

  const rootCtx = await fetchRootContext(tx, effectiveRootPersonId, isWufu);
  if (!rootCtx.rootOk) return null;

  const wufuTrunk = resolveWufuTrunk({
    rootProjection: rootCtx.rootProjection,
    spouseProjections: rootCtx.spouseProjections,
    isWufu,
  });

  const wufuAnchor =
    isWufu && wufuTrunk ? await fetchWufuAnchor(tx, wufuTrunk, upDepth) : null;

  const descendantRoot =
    isWufu && wufuAnchor ? wufuAnchor : rootCtx.rootProjection;

  const [
    ancestorRes,
    descendantRes,
    directDescendantIds,
    disconnectedPersonIds,
  ] = await Promise.all([
    fetchAncestors(tx, {
      rootPersonId: effectiveRootPersonId,
      isWufu,
      upDepth,
      wufuTrunk,
      wufuAnchor,
    }),
    fetchDescendants(tx, descendantRoot, effectiveDownDepth),
    isWufu
      ? fetchDirectDescendantIds(tx, wufuTrunk, effectiveDownDepth)
      : Promise.resolve(new Set<string>()),
    !isWufu && lineageId
      ? fetchDisconnectedPersonIds(tx, lineageId, wufuTrunk)
      : Promise.resolve([]),
  ]);

  const coreIds = Array.from(
    new Set([
      ...ancestorRes.ancestors.map((a) => a.personId),
      ...descendantRes.descendants.map((d) => d.personId),
    ]),
  );

  const spouseEdges: SubgraphSpouseEdge[] =
    coreIds.length > 0
      ? await tx.db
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
          )
      : [];

  const slice = selectSubgraphSlice({
    rootPersonId: effectiveRootPersonId,
    mode,
    upDepth,
    downDepth,
    limit,
    ancestors: ancestorRes.ancestors,
    descendants: descendantRes.descendants,
    directDescendantIds,
    spouseEdges,
    disconnectedPersonIds,
    hasParentBeyondUpDepth: ancestorRes.hasParentBeyondUpDepth,
    hasChildBeyondDownDepth: descendantRes.hasChildBeyondDownDepth,
  });

  const hydrated = await hydrateSubgraphPayload(tx, slice.selectedPersonIds);

  return {
    rootPersonId: effectiveRootPersonId,
    persons: hydrated.persons,
    relations: hydrated.relations,
    hasMoreAncestors: slice.hasMoreAncestors,
    hasMoreDescendants: slice.hasMoreDescendants,
    parentCounts: hydrated.parentCounts,
    childCounts: hydrated.childCounts,
    generations: hydrated.generations,
  };
}
