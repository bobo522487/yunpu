import {
  lineageProjection,
  person,
  personAttribute,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  ApiRelationKind,
  CoupleEventType,
  CreatePersonAttributeInput,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  GenealogyDateInput,
  VisibilityLevel,
} from "@yunpu/shared";
import {
  COUPLE_EVENT_TYPES,
  LINEAGE_PARENT_RELATION_KINDS,
  normalizeEventWritePatch,
} from "@yunpu/shared";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { notFound, validationError } from "../../lib/errors";
import { cascadePruneBookSectionsInTx } from "../book/service";
import {
  extractYearFromDate,
  isSymmetricRelationKind,
  normalizeSymmetricPair,
  syncPersonVitalYearForType,
} from "./mutation-helpers";
import {
  casUpdatePersonCore,
  type UpdatePersonValues,
} from "./mutations-person";
import type { ProjectTx } from "./person-views";
import { defaultVisibilityForAttributeKind } from "./pii";
import { lineageExistsInProject } from "./reads";

const PERSON_CHUNK_SIZE = 500;
const NAME_CHUNK_SIZE = 1000;
const EVENT_CHUNK_SIZE = 500;
const ATTRIBUTE_CHUNK_SIZE = 500;
/**
 * 4,000 rows × 9 bound columns = 36,000 bind params (< 65,535 PG limit).
 * Ensures bulk GEDCOM imports hit the statement-level trigger fast-path
 * (`count(*) > 64 -> app.rebuild_project_lineage(project_id)`) in a single
 * pass instead of triggering O(N^2) per-row subtree reflows.
 */
const RELATION_CHUNK_SIZE = 4000;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  if (items.length <= size) return items.length > 0 ? [[...items]] : [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function pairIdKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function buildPersonalEventRow(
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
) {
  const isCouple =
    (COUPLE_EVENT_TYPES as readonly string[]).includes(input.type) ||
    (input.type === "other" && Boolean(input.relationId));
  if (isCouple || input.relationId) {
    throw validationError({
      relationId: ["个人事件不得绑定 relationId"],
    });
  }
  const placePatch = normalizeEventWritePatch({
    place: input.place,
    structuredPlace: input.structuredPlace,
  });
  return {
    projectId,
    personId,
    relationId: null,
    type: input.type,
    subType: input.subType ?? null,
    structuredDate: input.structuredDate ?? null,
    sortDate: input.sortDate ?? null,
    place: placePatch.hasPlace ? (placePatch.place ?? null) : null,
    structuredPlace: placePatch.hasStructuredPlace
      ? (placePatch.structuredPlace ?? null)
      : null,
    cause: input.cause ?? null,
    agency: input.agency ?? null,
    source: input.source ?? null,
    description: input.description ?? null,
    visibility: input.visibility ?? ("clan" as VisibilityLevel),
    origin: input.origin ?? ("asserted" as const),
    extras: input.extras ?? null,
    sortOrder: input.sortOrder ?? 0,
  };
}

function buildCoupleEventRow(
  projectId: string,
  relationId: string,
  cev: Omit<ReplaceLineageGraphCoupleEventSpec, "husbandRefKey" | "wifeRefKey">,
) {
  const placePatch = normalizeEventWritePatch({
    place: cev.place,
    structuredPlace: cev.structuredPlace,
  });
  return {
    projectId,
    personId: null,
    relationId,
    type: cev.type,
    subType: cev.subType ?? null,
    structuredDate: cev.structuredDate ?? null,
    sortDate: cev.sortDate ?? null,
    place: placePatch.hasPlace ? (placePatch.place ?? null) : null,
    structuredPlace: placePatch.hasStructuredPlace
      ? (placePatch.structuredPlace ?? null)
      : null,
    cause: cev.cause ?? null,
    agency: cev.agency ?? null,
    source: cev.source ?? null,
    description: cev.description ?? null,
    visibility: cev.visibility ?? ("clan" as VisibilityLevel),
    origin: "imported" as const,
    extras: cev.extras ?? null,
    sortOrder: cev.sortOrder ?? 0,
  };
}

async function bulkInsertNewPersons(
  tx: ProjectTx,
  lineageId: string,
  specs: readonly ReplaceLineageGraphPersonSpec[],
  options?: {
    totalPersons?: number;
    onProgress?: (done: number) => void;
  },
): Promise<{
  personIdByRef: Map<string, string>;
  eventCount: number;
}> {
  const personIdByRef = new Map<string, string>();
  if (specs.length === 0) {
    return { personIdByRef, eventCount: 0 };
  }

  if (!(await lineageExistsInProject(tx, lineageId))) {
    throw notFound();
  }

  const allNameRows: Array<typeof personName.$inferInsert> = [];
  const allEventRows: Array<typeof personEvent.$inferInsert> = [];
  const allAttributeRows: Array<typeof personAttribute.$inferInsert> = [];

  let insertedSoFar = 0;
  const totalForProgress = options?.totalPersons ?? specs.length;

  for (const chunk of chunkArray(specs, PERSON_CHUNK_SIZE)) {
    const personValues: Array<typeof person.$inferInsert> = chunk.map(
      (spec) => {
        let birthYear = spec.input.birthYear ?? null;
        let deathYear = spec.input.deathYear ?? null;
        let isLiving = spec.input.isLiving ?? true;

        const firstBirth = spec.events.find((ev) => ev.type === "birth");
        if (firstBirth) {
          birthYear = extractYearFromDate(firstBirth.structuredDate);
        }
        const firstDeath = spec.events.find((ev) => ev.type === "death");
        if (firstDeath) {
          deathYear = extractYearFromDate(firstDeath.structuredDate);
          isLiving = false;
        }

        return {
          projectId: tx.projectId,
          lineageId,
          sex: spec.input.sex ?? "unknown",
          surname: spec.input.surname ?? null,
          birthYear,
          deathYear,
          isLiving,
          generationWord: spec.input.generationWord ?? null,
          relationTitle: spec.input.relationTitle ?? null,
          biography: spec.input.biography ?? null,
          notes: spec.input.notes ?? null,
          extras: spec.input.extras ?? null,
        };
      },
    );

    const inserted = await tx.db
      .insert(person)
      .values(personValues)
      .returning({ id: person.id });

    for (let i = 0; i < chunk.length; i += 1) {
      const spec = chunk[i];
      const row = inserted[i];
      if (!spec || !row) throw new Error("person bulk insert mismatch");
      const personId = row.id;
      personIdByRef.set(spec.refKey, personId);

      // Build primary + alias names; resolve last isPrimary in memory so
      // unique partial index uq_person_name_primary is never violated.
      const candidateNames: Array<{
        kind: CreatePersonNameInput["kind"];
        value: string;
        surname: string | null;
        label: string | null;
        isPrimary: boolean;
      }> = [
        {
          kind: "formal",
          value: spec.input.displayName,
          surname: spec.input.surname ?? null,
          label: null,
          isPrimary: true,
        },
        ...spec.names.map((n) => ({
          kind: n.kind,
          value: n.value,
          surname: n.surname ?? null,
          label: n.label ?? null,
          isPrimary: Boolean(n.isPrimary),
        })),
      ];
      let primaryIdx = 0;
      for (let k = 0; k < candidateNames.length; k += 1) {
        if (candidateNames[k]?.isPrimary) primaryIdx = k;
      }
      for (let k = 0; k < candidateNames.length; k += 1) {
        const cn = candidateNames[k];
        if (!cn) continue;
        allNameRows.push({
          projectId: tx.projectId,
          personId,
          kind: cn.kind,
          value: cn.value,
          surname: cn.surname,
          label: cn.label,
          isPrimary: k === primaryIdx,
        });
      }

      for (const evInput of spec.events) {
        allEventRows.push(
          buildPersonalEventRow(tx.projectId, personId, evInput),
        );
      }

      for (const attrInput of spec.attributes ?? []) {
        const visibility: VisibilityLevel =
          attrInput.visibility ??
          defaultVisibilityForAttributeKind(attrInput.kind);
        allAttributeRows.push({
          projectId: tx.projectId,
          personId,
          kind: attrInput.kind,
          label: attrInput.label ?? null,
          valuePlain: attrInput.value,
          visibility,
          origin: attrInput.origin ?? "asserted",
          validPeriod: attrInput.validPeriod ?? null,
          metadata: attrInput.metadata ?? null,
          sortOrder: attrInput.sortOrder ?? 0,
        });
      }
    }

    insertedSoFar += chunk.length;
    if (insertedSoFar < totalForProgress) {
      options?.onProgress?.(insertedSoFar);
    }
  }

  for (const nameChunk of chunkArray(allNameRows, NAME_CHUNK_SIZE)) {
    await tx.db.insert(personName).values(nameChunk);
  }
  for (const eventChunk of chunkArray(allEventRows, EVENT_CHUNK_SIZE)) {
    await tx.db.insert(personEvent).values(eventChunk);
  }
  for (const attrChunk of chunkArray(allAttributeRows, ATTRIBUTE_CHUNK_SIZE)) {
    await tx.db.insert(personAttribute).values(attrChunk);
  }

  return { personIdByRef, eventCount: allEventRows.length };
}

interface ResolvedRelationRow {
  fromPersonId: string;
  toPersonId: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
  sortOrder: number | null;
  note: string | null;
}

async function bulkInsertRelations(
  tx: ProjectTx,
  resolved: ResolvedRelationRow[],
  options?: { existingTargetPersonIds?: Set<string> },
): Promise<{
  relationCount: number;
  spouseRelIdByPair: Map<string, string>;
}> {
  const spouseRelIdByPair = new Map<string, string>();
  if (resolved.length === 0) {
    return { relationCount: 0, spouseRelIdByPair };
  }

  // Validate isPrimary and deduplicate primary parent per toPersonId in memory
  // (last isPrimary=true wins, matching sequential clearPrimaryParentRelation).
  const lastPrimaryIdxByChild = new Map<string, number>();
  for (let i = 0; i < resolved.length; i += 1) {
    const rel = resolved[i];
    if (!rel) continue;
    if (rel.isPrimary) {
      if (
        !(LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(rel.kind)
      ) {
        throw validationError({
          isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"],
        });
      }
      lastPrimaryIdxByChild.set(rel.toPersonId, i);
    }
  }

  const normalizedRows: Array<typeof personRelation.$inferInsert> = [];
  const existingChildrenToClearPrimary: string[] = [];

  for (let i = 0; i < resolved.length; i += 1) {
    const rel = resolved[i];
    if (!rel) continue;
    let fromPersonId = rel.fromPersonId;
    let toPersonId = rel.toPersonId;
    if (isSymmetricRelationKind(rel.kind)) {
      ({ fromPersonId, toPersonId } = normalizeSymmetricPair(
        fromPersonId,
        toPersonId,
      ));
    }
    const isPrimary =
      rel.isPrimary && lastPrimaryIdxByChild.get(rel.toPersonId) === i;
    if (isPrimary && options?.existingTargetPersonIds?.has(rel.toPersonId)) {
      existingChildrenToClearPrimary.push(rel.toPersonId);
    }
    normalizedRows.push({
      projectId: tx.projectId,
      fromPersonId,
      toPersonId,
      kind: rel.kind,
      fromRoleLabel: null,
      toRoleLabel: null,
      sortOrder: rel.sortOrder,
      isPrimary,
      note: rel.note,
    });
  }

  if (existingChildrenToClearPrimary.length > 0) {
    for (const idChunk of chunkArray(existingChildrenToClearPrimary, 1000)) {
      await tx.db
        .update(personRelation)
        .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
        .where(
          and(
            eq(personRelation.projectId, tx.projectId),
            inArray(personRelation.toPersonId, idChunk),
            eq(personRelation.isPrimary, true),
          ),
        );
    }
  }

  let relationCount = 0;
  for (const relChunk of chunkArray(normalizedRows, RELATION_CHUNK_SIZE)) {
    const inserted = await tx.db
      .insert(personRelation)
      .values(relChunk)
      .returning({
        id: personRelation.id,
        fromPersonId: personRelation.fromPersonId,
        toPersonId: personRelation.toPersonId,
        kind: personRelation.kind,
      });
    relationCount += inserted.length;
    for (const row of inserted) {
      if (row.kind === "spouse" || row.kind === "partner") {
        spouseRelIdByPair.set(
          pairIdKey(row.fromPersonId, row.toPersonId),
          row.id,
        );
      }
    }
  }

  return { relationCount, spouseRelIdByPair };
}

export interface ReplaceLineageGraphPersonSpec {
  refKey: string;
  input: Omit<CreatePersonInput, "lineageId">;
  names: CreatePersonNameInput[];
  events: CreatePersonEventInput[];
  attributes?: CreatePersonAttributeInput[];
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
  type: CoupleEventType | "other";
  subType?: string;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string;
  place?: string | null;
  structuredPlace?: CreatePersonEventInput["structuredPlace"];
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  description?: string;
  extras?: CreatePersonEventInput["extras"];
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
export interface ReplaceLineageGraphStageEvent {
  phase: "clearing" | "persons" | "relations" | "couple_events";
  status: "started" | "progress" | "completed" | "failed";
  message: string;
  current?: number;
  total?: number;
  durationMs?: number;
}

export async function replaceLineageGraphMutation(
  tx: ProjectTx,
  lineageId: string,
  bundle: ReplaceLineageGraphInput,
  options?: { onStage?: (event: ReplaceLineageGraphStageEvent) => void },
): Promise<{ personCount: number; relationCount: number; eventCount: number }> {
  const emit = options?.onStage;
  const existingRows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    );
  const existingIds = existingRows.map((row) => row.id);

  if (existingIds.length > 0) {
    const clearStart = Date.now();
    emit?.({
      phase: "clearing",
      status: "started",
      message: `正在清空原世系数据（${existingIds.length} 位人物及相关关系/事件）…`,
    });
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
    await cascadePruneBookSectionsInTx(tx.db, tx.projectId, {
      personIds: existingIds,
    });
    emit?.({
      phase: "clearing",
      status: "completed",
      message: `原世系旧数据清空完成（${existingIds.length} 位人物）`,
      durationMs: Date.now() - clearStart,
    });
  }

  const personsStart = Date.now();
  const totalPersons = bundle.persons.length;
  emit?.({
    phase: "persons",
    status: "started",
    message: `正在写入人物、称谓与个人生平（共 ${totalPersons} 人）…`,
    current: 0,
    total: totalPersons,
  });

  const { personIdByRef, eventCount: personalEventCount } =
    await bulkInsertNewPersons(tx, lineageId, bundle.persons, {
      totalPersons,
      onProgress: (done) => {
        emit?.({
          phase: "persons",
          status: "progress",
          message: `已写入 ${done} / ${totalPersons} 位人物…`,
          current: done,
          total: totalPersons,
        });
      },
    });
  let eventCount = personalEventCount;

  emit?.({
    phase: "persons",
    status: "completed",
    message: `人物与个人生平写入完成（${personIdByRef.size} 人、${eventCount} 条个人事件）`,
    current: totalPersons,
    total: totalPersons,
    durationMs: Date.now() - personsStart,
  });

  const relationsStart = Date.now();
  const totalRelations = bundle.relations.length;
  emit?.({
    phase: "relations",
    status: "started",
    message: `正在写入亲属关系并重建世系投影（共 ${totalRelations} 条）…`,
    current: 0,
    total: totalRelations,
  });

  const resolvedRelations: ResolvedRelationRow[] = [];
  for (const rel of bundle.relations) {
    const fromPersonId = personIdByRef.get(rel.fromRefKey);
    const toPersonId = personIdByRef.get(rel.toRefKey);
    if (!fromPersonId || !toPersonId) continue;
    resolvedRelations.push({
      fromPersonId,
      toPersonId,
      kind: rel.kind,
      isPrimary: rel.isPrimary ?? false,
      sortOrder: rel.sortOrder ?? null,
      note: rel.note ?? null,
    });
  }

  const { relationCount, spouseRelIdByPair } = await bulkInsertRelations(
    tx,
    resolvedRelations,
  );

  emit?.({
    phase: "relations",
    status: "completed",
    message: `亲属关系与世系投影重建完成（${relationCount} 条关系）`,
    current: relationCount,
    total: totalRelations,
    durationMs: Date.now() - relationsStart,
  });

  const coupleStart = Date.now();
  const totalCoupleEvents = bundle.coupleEvents.length;
  if (totalCoupleEvents > 0) {
    emit?.({
      phase: "couple_events",
      status: "started",
      message: `正在写入婚姻/配偶事件（共 ${totalCoupleEvents} 条）…`,
      current: 0,
      total: totalCoupleEvents,
    });
  }

  const coupleEventRows: Array<typeof personEvent.$inferInsert> = [];
  for (const cev of bundle.coupleEvents) {
    const husbandId = personIdByRef.get(cev.husbandRefKey);
    const wifeId = personIdByRef.get(cev.wifeRefKey);
    if (!husbandId || !wifeId) continue;
    const relationId = spouseRelIdByPair.get(pairIdKey(husbandId, wifeId));
    if (!relationId) continue;
    coupleEventRows.push(buildCoupleEventRow(tx.projectId, relationId, cev));
  }

  for (const evChunk of chunkArray(coupleEventRows, EVENT_CHUNK_SIZE)) {
    await tx.db.insert(personEvent).values(evChunk);
  }
  eventCount += coupleEventRows.length;

  if (totalCoupleEvents > 0) {
    emit?.({
      phase: "couple_events",
      status: "completed",
      message: `婚姻/配偶事件写入完成（${totalCoupleEvents} 条）`,
      current: totalCoupleEvents,
      total: totalCoupleEvents,
      durationMs: Date.now() - coupleStart,
    });
  }

  return {
    personCount: personIdByRef.size,
    relationCount,
    eventCount,
  };
}

export interface MergeLineageGraphEndpoint {
  existingPersonId?: string;
  refKey?: string;
}

export interface MergeLineageGraphMatchedPersonSpec {
  refKey: string;
  existingPersonId: string;
  existingVersion: number;
  scalarPatch: UpdatePersonValues | null;
  namesToAdd: CreatePersonNameInput[];
  eventsToAdd: CreatePersonEventInput[];
  attributesToAdd?: CreatePersonAttributeInput[];
}

export interface MergeLineageGraphRelationSpec {
  from: MergeLineageGraphEndpoint;
  to: MergeLineageGraphEndpoint;
  kind: ApiRelationKind;
  isPrimary?: boolean;
  sortOrder?: number;
  note?: string;
}

export interface MergeLineageGraphCoupleEventSpec
  extends Omit<
    ReplaceLineageGraphCoupleEventSpec,
    "husbandRefKey" | "wifeRefKey"
  > {
  husband: MergeLineageGraphEndpoint;
  wife: MergeLineageGraphEndpoint;
  existingRelationId?: string;
}

export interface MergeLineageGraphInput {
  newPersons: ReplaceLineageGraphPersonSpec[];
  matchedPersons: MergeLineageGraphMatchedPersonSpec[];
  relationsToCreate: MergeLineageGraphRelationSpec[];
  coupleEventsToCreate: MergeLineageGraphCoupleEventSpec[];
}

/**
 * Single-transaction incremental merge of persons, names, relations, and events
 * into an existing lineage (ADR-0145). Preserves all existing personIds and
 * project_person_binding records; only fills empty scalar fields on matched persons.
 */
export async function mergeLineageGraphMutation(
  tx: ProjectTx,
  lineageId: string,
  plan: MergeLineageGraphInput,
  options?: { onStage?: (event: ReplaceLineageGraphStageEvent) => void },
): Promise<{
  personCount: number;
  newPersonCount: number;
  matchedPersonCount: number;
  relationCount: number;
  eventCount: number;
}> {
  const emit = options?.onStage;

  const personsStart = Date.now();
  const totalPersons = plan.newPersons.length + plan.matchedPersons.length;
  emit?.({
    phase: "persons",
    status: "started",
    message: `正在合并人物数据（新增 ${plan.newPersons.length} 人、复用补齐 ${plan.matchedPersons.length} 人）…`,
    current: 0,
    total: totalPersons,
  });

  const { personIdByRef, eventCount: newPersonEventCount } =
    await bulkInsertNewPersons(tx, lineageId, plan.newPersons, {
      totalPersons,
      onProgress: (done) => {
        emit?.({
          phase: "persons",
          status: "progress",
          message: `已处理 ${done} / ${totalPersons} 位人物…`,
          current: done,
          total: totalPersons,
        });
      },
    });
  let eventCount = newPersonEventCount;

  const existingPersonIds = new Set<string>();
  const matchedNameRows: Array<typeof personName.$inferInsert> = [];
  const matchedPrimaryNameClearIds: string[] = [];
  const matchedEventRows: Array<typeof personEvent.$inferInsert> = [];
  const matchedAttributeRows: Array<typeof personAttribute.$inferInsert> = [];
  const matchedAttributeBumpIds = new Set<string>();
  const birthVitalSyncIds = new Set<string>();
  const deathVitalSyncIds = new Set<string>();

  let processed = plan.newPersons.length;
  for (const match of plan.matchedPersons) {
    personIdByRef.set(match.refKey, match.existingPersonId);
    existingPersonIds.add(match.existingPersonId);

    if (match.scalarPatch && Object.keys(match.scalarPatch).length > 0) {
      await casUpdatePersonCore(
        tx,
        match.existingPersonId,
        match.existingVersion,
        match.scalarPatch,
        { hydrate: false },
      );
    }

    if (match.namesToAdd.length > 0) {
      let lastPrimaryIdx = -1;
      for (let k = 0; k < match.namesToAdd.length; k += 1) {
        if (match.namesToAdd[k]?.isPrimary) lastPrimaryIdx = k;
      }
      if (lastPrimaryIdx >= 0) {
        matchedPrimaryNameClearIds.push(match.existingPersonId);
      }
      for (let k = 0; k < match.namesToAdd.length; k += 1) {
        const nameInput = match.namesToAdd[k];
        if (!nameInput) continue;
        matchedNameRows.push({
          projectId: tx.projectId,
          personId: match.existingPersonId,
          kind: nameInput.kind,
          value: nameInput.value,
          surname: nameInput.surname ?? null,
          label: nameInput.label ?? null,
          isPrimary: k === lastPrimaryIdx,
        });
      }
    }

    for (const evInput of match.eventsToAdd) {
      matchedEventRows.push(
        buildPersonalEventRow(tx.projectId, match.existingPersonId, evInput),
      );
      if (evInput.type === "birth") {
        birthVitalSyncIds.add(match.existingPersonId);
      } else if (evInput.type === "death") {
        deathVitalSyncIds.add(match.existingPersonId);
      }
    }

    const attrs = match.attributesToAdd ?? [];
    if (attrs.length > 0) {
      matchedAttributeBumpIds.add(match.existingPersonId);
      for (const attrInput of attrs) {
        const visibility: VisibilityLevel =
          attrInput.visibility ??
          defaultVisibilityForAttributeKind(attrInput.kind);
        matchedAttributeRows.push({
          projectId: tx.projectId,
          personId: match.existingPersonId,
          kind: attrInput.kind,
          label: attrInput.label ?? null,
          valuePlain: attrInput.value,
          visibility,
          origin: attrInput.origin ?? "asserted",
          validPeriod: attrInput.validPeriod ?? null,
          metadata: attrInput.metadata ?? null,
          sortOrder: attrInput.sortOrder ?? 0,
        });
      }
    }

    processed += 1;
    if (processed % 50 === 0 && processed < totalPersons) {
      emit?.({
        phase: "persons",
        status: "progress",
        message: `已处理 ${processed} / ${totalPersons} 位人物…`,
        current: processed,
        total: totalPersons,
      });
    }
  }

  if (matchedPrimaryNameClearIds.length > 0) {
    for (const idChunk of chunkArray(matchedPrimaryNameClearIds, 1000)) {
      await tx.db
        .update(personName)
        .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
        .where(
          and(
            eq(personName.projectId, tx.projectId),
            inArray(personName.personId, idChunk),
            eq(personName.isPrimary, true),
          ),
        );
    }
  }
  for (const nameChunk of chunkArray(matchedNameRows, NAME_CHUNK_SIZE)) {
    await tx.db.insert(personName).values(nameChunk);
  }
  for (const evChunk of chunkArray(matchedEventRows, EVENT_CHUNK_SIZE)) {
    await tx.db.insert(personEvent).values(evChunk);
  }
  eventCount += matchedEventRows.length;

  for (const personId of birthVitalSyncIds) {
    await syncPersonVitalYearForType(tx, personId, "birth");
  }
  for (const personId of deathVitalSyncIds) {
    await syncPersonVitalYearForType(tx, personId, "death", {
      markDeceased: true,
    });
  }

  for (const attrChunk of chunkArray(
    matchedAttributeRows,
    ATTRIBUTE_CHUNK_SIZE,
  )) {
    await tx.db.insert(personAttribute).values(attrChunk);
  }
  if (matchedAttributeBumpIds.size > 0) {
    for (const idChunk of chunkArray([...matchedAttributeBumpIds], 1000)) {
      await tx.db
        .update(person)
        .set({
          version: sql`${person.version} + 1`,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(eq(person.projectId, tx.projectId), inArray(person.id, idChunk)),
        );
    }
  }

  emit?.({
    phase: "persons",
    status: "completed",
    message: `人物合并完成（新增 ${plan.newPersons.length} 人、复用 ${plan.matchedPersons.length} 人、新增 ${eventCount} 条个人事件）`,
    current: totalPersons,
    total: totalPersons,
    durationMs: Date.now() - personsStart,
  });

  const resolveEndpointId = (ep: MergeLineageGraphEndpoint): string | null => {
    if (ep.existingPersonId) return ep.existingPersonId;
    if (ep.refKey) return personIdByRef.get(ep.refKey) ?? null;
    return null;
  };

  const relationsStart = Date.now();
  const totalRelations = plan.relationsToCreate.length;
  emit?.({
    phase: "relations",
    status: "started",
    message: `正在增量写入亲属关系并同步世系投影（新增 ${totalRelations} 条）…`,
    current: 0,
    total: totalRelations,
  });

  const resolvedRelations: ResolvedRelationRow[] = [];
  for (const rel of plan.relationsToCreate) {
    const fromPersonId = resolveEndpointId(rel.from);
    const toPersonId = resolveEndpointId(rel.to);
    if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) continue;
    resolvedRelations.push({
      fromPersonId,
      toPersonId,
      kind: rel.kind,
      isPrimary: rel.isPrimary ?? false,
      sortOrder: rel.sortOrder ?? null,
      note: rel.note ?? null,
    });
  }

  const { relationCount, spouseRelIdByPair: newSpouseRelIdByPair } =
    await bulkInsertRelations(tx, resolvedRelations, {
      existingTargetPersonIds: existingPersonIds,
    });

  emit?.({
    phase: "relations",
    status: "completed",
    message: `亲属关系与世系投影同步完成（新增 ${relationCount} 条关系）`,
    current: relationCount,
    total: totalRelations,
    durationMs: Date.now() - relationsStart,
  });

  const coupleStart = Date.now();
  const totalCoupleEvents = plan.coupleEventsToCreate.length;
  if (totalCoupleEvents > 0) {
    emit?.({
      phase: "couple_events",
      status: "started",
      message: `正在增量写入婚姻/配偶事件（共 ${totalCoupleEvents} 条）…`,
      current: 0,
      total: totalCoupleEvents,
    });
  }

  const coupleEventRows: Array<typeof personEvent.$inferInsert> = [];
  for (const cev of plan.coupleEventsToCreate) {
    const husbandId = resolveEndpointId(cev.husband);
    const wifeId = resolveEndpointId(cev.wife);
    if (!husbandId || !wifeId) continue;
    const relationId =
      cev.existingRelationId ??
      newSpouseRelIdByPair.get(pairIdKey(husbandId, wifeId));
    if (!relationId) continue;
    coupleEventRows.push(buildCoupleEventRow(tx.projectId, relationId, cev));
  }

  for (const evChunk of chunkArray(coupleEventRows, EVENT_CHUNK_SIZE)) {
    await tx.db.insert(personEvent).values(evChunk);
  }
  eventCount += coupleEventRows.length;

  if (totalCoupleEvents > 0) {
    emit?.({
      phase: "couple_events",
      status: "completed",
      message: `婚姻/配偶事件写入完成（${totalCoupleEvents} 条）`,
      current: totalCoupleEvents,
      total: totalCoupleEvents,
      durationMs: Date.now() - coupleStart,
    });
  }

  return {
    personCount: plan.newPersons.length + plan.matchedPersons.length,
    newPersonCount: plan.newPersons.length,
    matchedPersonCount: plan.matchedPersons.length,
    relationCount,
    eventCount,
  };
}
