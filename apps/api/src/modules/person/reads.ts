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
