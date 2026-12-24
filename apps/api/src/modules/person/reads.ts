import {
  lineage,
  lineageProjection,
  person,
  personAttribute,
  personEvent,
  personName,
  personRelation,
  projectPersonBinding,
} from "@yunpu/db";
import type { PersonSex } from "@yunpu/shared";
import { and, asc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { parseUuidCursor, sliceCursorPage } from "../../lib/pagination";
import { maskSensitiveValue } from "../../lib/pii-crypto";
import { listPersonAttributes } from "./attributes";
import {
  applyPrimaryDisplayNames,
  fetchPersonAvatarMap,
  fetchPrimaryNameMap,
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
import {
  applyAccountPrivacyToPersons,
  filterCoupleEventsByRestrictedPersons,
  matchesVisiblePersonKeyword,
} from "./profile-privacy";
import { executeSubgraphQuery } from "./subgraph-engine";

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
    .select(personBaseColumns)
    .from(person)
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const base = mapPersonRow(row);
  const hydrated = await hydratePersonsDetails(tx, [base]);
  const resolved = hydrated[0] ?? base;
  const attributes = resolved.privacyRestricted
    ? []
    : await listPersonAttributes(tx, personId);
  return {
    ...resolved,
    attributes,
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
        coalesce(${person.displayName}, '') ILIKE ${pattern}
        OR coalesce(${person.surname}, '') ILIKE ${pattern}
        OR coalesce(${person.generationWord}, '') ILIKE ${pattern}
        OR coalesce(${person.relationTitle}, '') ILIKE ${pattern}
        OR EXISTS (
          SELECT 1
            FROM ${personName} pn
           WHERE pn.project_id = ${person.projectId}
             AND pn.person_id = ${person.id}
             AND (
               pn.value ILIKE ${pattern}
               OR (coalesce(${person.surname}, '') || coalesce(pn.value, '')) ILIKE ${pattern}
             )
        )
      )`,
    );
  }
  const rows = await tx.db
    .select(personBaseColumns)
    .from(person)
    .where(and(...conditions))
    .orderBy(person.id)
    .limit(options.limit + 1);
  const page = sliceCursorPage(rows, options.limit, (last) => last.id);
  const primaryNames = await fetchPrimaryNameMap(
    tx,
    page.items.map((item) => item.id),
  );
  const avatarMap = await fetchPersonAvatarMap(
    tx,
    page.items.map((item) => item.avatarAssetId),
  );
  const lineageIds = [...new Set(page.items.map((item) => item.lineageId))];
  const lineageRows =
    lineageIds.length > 0
      ? await tx.db
          .select({ id: lineage.id, name: lineage.name })
          .from(lineage)
          .where(
            and(
              eq(lineage.projectId, tx.projectId),
              inArray(lineage.id, lineageIds),
            ),
          )
      : [];
  const lineageNameMap = new Map(lineageRows.map((row) => [row.id, row.name]));
  const redactedPersons = (
    await applyAccountPrivacyToPersons(
      tx,
      applyPrimaryDisplayNames(
        page.items.map(mapPersonRow),
        primaryNames,
        avatarMap,
      ),
    )
  ).map((item) => ({
    ...item,
    lineageName: lineageNameMap.get(item.lineageId) ?? null,
  }));
  const persons = keyword
    ? redactedPersons.filter((item) =>
        matchesVisiblePersonKeyword(item, keyword),
      )
    : redactedPersons;
  return {
    persons,
    nextCursor: page.nextCursor,
  };
}

export async function queryLineageGraphData(
  tx: ProjectTx,
  lineageId: string,
  options: { includeEvents?: boolean; includeAttributes?: boolean } = {},
): Promise<{
  persons: PersonView[];
  relations: RelationView[];
  projections: ProjectionView[];
  coupleEvents: PersonEventView[];
}> {
  const includeEvents = options.includeEvents ?? false;
  const includeAttributes = options.includeAttributes ?? false;
  // Query person rows without joining person_name in SQL to avoid O(N^2) RLS nested-loop
  // plans on un-analyzed tables; hydratePersonsDetails resolves primary displayName & names.
  const personRows = await tx.db
    .select(personBaseColumns)
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    )
    .orderBy(asc(person.createdAt), asc(person.id));

  const persons = await hydratePersonsDetails(
    tx,
    personRows.map(mapPersonRow),
    { includeNames: true, includeEvents, includeAttributes },
  );
  if (persons.length === 0) {
    return { persons: [], relations: [], projections: [], coupleEvents: [] };
  }

  const personIds = persons.map((item) => item.id);
  const relations = await tx.db
    .select(relationColumns)
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.fromPersonId, personIds),
        inArray(personRelation.toPersonId, personIds),
      ),
    )
    .orderBy(asc(personRelation.sortOrder), asc(personRelation.createdAt));

  const projectionRows = await tx.db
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
    );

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
      const roleFilteredCouple = tx.role
        ? filterVisibleItems(mappedCouple, tx.role)
        : mappedCouple;
      const restrictedPersonIds = new Set(
        persons
          .filter(
            (p) =>
              p.privacyRestricted === "partial" ||
              p.privacyRestricted === "private",
          )
          .map((p) => p.id),
      );
      coupleEvents = filterCoupleEventsByRestrictedPersons(
        roleFilteredCouple,
        relations,
        restrictedPersonIds,
      );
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
  return executeSubgraphQuery(tx, {
    effectiveRootPersonId: resolved.rootPersonId,
    lineageId: options.lineageId,
    mode: options.mode ?? "window",
    upDepth: options.upDepth,
    downDepth: options.downDepth,
    limit: options.limit,
  });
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

export interface LineagePersonDirectoryEntry {
  id: string;
  displayName: string;
  sex: PersonSex;
  generationWord: string | null;
  courtesyName: string | null;
  artName: string | null;
  isLiving: boolean;
  birthYear: number | null;
  deathYear: number | null;
  education: string | null;
  occupation: string | null;
  currentResidence: string | null;
  biography: string | null;
  phoneMasked: string | null;
  avatarAssetId: string | null;
}

/**
 * 事务内读取单条世系下的未合并人物目录（含字/号、核心属性与脱敏手机号）。
 * 供采丁审核查重、父辈下拉等跨模块只读场景复用，避免调用方直连 person* 表。
 */
export async function loadLineagePersonDirectoryInTx(
  tx: ProjectTx,
  lineageId: string,
): Promise<LineagePersonDirectoryEntry[]> {
  const personRows = await tx.db
    .select({
      id: person.id,
      displayName: person.displayName,
      sex: person.sex,
      generationWord: person.generationWord,
      isLiving: person.isLiving,
      birthYear: person.birthYear,
      deathYear: person.deathYear,
      biography: person.biography,
      avatarAssetId: person.avatarAssetId,
    })
    .from(person)
    .where(
      and(
        eq(person.projectId, tx.projectId),
        eq(person.lineageId, lineageId),
        isNull(person.mergedIntoId),
      ),
    )
    .orderBy(asc(person.displayName), asc(person.createdAt));

  if (personRows.length === 0) return [];

  const personIds = personRows.map((p) => p.id);
  const nameRows = await tx.db
    .select({
      personId: personName.personId,
      kind: personName.kind,
      value: personName.value,
    })
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        inArray(personName.personId, personIds),
        inArray(personName.kind, ["courtesy", "art"]),
      ),
    );
  const attrRows = await tx.db
    .select({
      personId: personAttribute.personId,
      kind: personAttribute.kind,
      valuePlain: personAttribute.valuePlain,
    })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        inArray(personAttribute.personId, personIds),
        inArray(personAttribute.kind, ["phone", "address"]),
      ),
    )
    .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt));
  const eventRows = await tx.db
    .select({
      personId: personEvent.personId,
      type: personEvent.type,
      description: personEvent.description,
    })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
        inArray(personEvent.personId, personIds),
        inArray(personEvent.type, ["education", "career"]),
      ),
    )
    .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt));

  const courtesyMap = new Map<string, string>();
  const artMap = new Map<string, string>();
  for (const row of nameRows) {
    if (row.kind === "courtesy" && !courtesyMap.has(row.personId)) {
      courtesyMap.set(row.personId, row.value);
    } else if (row.kind === "art" && !artMap.has(row.personId)) {
      artMap.set(row.personId, row.value);
    }
  }

  const eduMap = new Map<string, string>();
  const occMap = new Map<string, string>();
  for (const row of eventRows) {
    if (!row.personId || !row.description) continue;
    if (row.type === "education" && !eduMap.has(row.personId)) {
      eduMap.set(row.personId, row.description);
    } else if (row.type === "career" && !occMap.has(row.personId)) {
      occMap.set(row.personId, row.description);
    }
  }

  const phoneMap = new Map<string, string>();
  const addrMap = new Map<string, string>();
  for (const row of attrRows) {
    if (!row.valuePlain) continue;
    if (row.kind === "phone" && !phoneMap.has(row.personId)) {
      phoneMap.set(row.personId, maskSensitiveValue("phone", row.valuePlain));
    } else if (row.kind === "address" && !addrMap.has(row.personId)) {
      addrMap.set(row.personId, row.valuePlain);
    }
  }

  return personRows.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    sex: p.sex,
    generationWord: p.generationWord ?? null,
    courtesyName: courtesyMap.get(p.id) ?? null,
    artName: artMap.get(p.id) ?? null,
    isLiving: p.isLiving,
    birthYear: p.birthYear ?? null,
    deathYear: p.deathYear ?? null,
    education: eduMap.get(p.id) ?? null,
    occupation: occMap.get(p.id) ?? null,
    currentResidence: addrMap.get(p.id) ?? null,
    biography: p.biography ?? null,
    phoneMasked: phoneMap.get(p.id) ?? null,
    avatarAssetId: p.avatarAssetId ?? null,
  }));
}

/** 事务内返回某人物及其所有直接亲属邻接 ID 集合（不含其他跨表细节）。 */
export async function loadPersonNeighborIdsInTx(
  tx: ProjectTx,
  anchorPersonId: string | null,
): Promise<Set<string>> {
  const set = new Set<string>();
  if (!anchorPersonId) return set;
  set.add(anchorPersonId);
  const rels = await tx.db
    .select({
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        or(
          eq(personRelation.fromPersonId, anchorPersonId),
          eq(personRelation.toPersonId, anchorPersonId),
        ),
      ),
    );
  for (const rel of rels) {
    set.add(rel.fromPersonId);
    set.add(rel.toPersonId);
  }
  return set;
}

/** 事务内校验人物是否存在于指定世系且未被合并。 */
export async function personExistsInLineageInTx(
  tx: ProjectTx,
  lineageId: string,
  personId: string,
): Promise<boolean> {
  const rows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(
        eq(person.projectId, tx.projectId),
        eq(person.lineageId, lineageId),
        eq(person.id, personId),
        isNull(person.mergedIntoId),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

/** 事务内批量读取人物 displayName 映射，避免其他模块直连 person 表做 LEFT JOIN。 */
export async function loadPersonDisplayNamesInTx(
  tx: ProjectTx,
  personIds: readonly string[],
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(personIds.filter(Boolean)));
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;
  const rows = await tx.db
    .select({
      id: person.id,
      displayName: person.displayName,
    })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), inArray(person.id, uniqueIds)),
    );
  for (const row of rows) {
    map.set(row.id, row.displayName);
  }
  return map;
}

export async function countLineagePersons(
  tx: ProjectTx,
  lineageId: string,
): Promise<number> {
  const rows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    );
  return rows.length;
}
