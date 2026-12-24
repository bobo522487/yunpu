import {
  lineageProjection,
  person,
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
} from "@yunpu/shared";
import { and, eq, inArray, or } from "drizzle-orm";
import { cascadePruneBookSectionsInTx } from "../book/service";
import { createPersonAttributeMutation } from "./attributes";
import {
  casUpdatePersonCore,
  createPersonMutation,
  createPersonNameMutation,
  type UpdatePersonValues,
} from "./mutations-person";
import {
  createPersonEventMutation,
  createRelationMutation,
} from "./mutations-relation-event";
import type { ProjectTx } from "./person-views";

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
      message: `正在清空原谱系数据（${existingIds.length} 位人物及相关关系/事件）…`,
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
      message: `原谱系旧数据清空完成（${existingIds.length} 位人物）`,
      durationMs: Date.now() - clearStart,
    });
  }

  const personIdByRef = new Map<string, string>();
  let eventCount = 0;
  const personsStart = Date.now();
  const totalPersons = bundle.persons.length;
  emit?.({
    phase: "persons",
    status: "started",
    message: `正在写入人物、称谓与个人生平（共 ${totalPersons} 人）…`,
    current: 0,
    total: totalPersons,
  });

  for (let i = 0; i < bundle.persons.length; i += 1) {
    const spec = bundle.persons[i]!;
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
    for (const attrInput of spec.attributes ?? []) {
      await createPersonAttributeMutation(tx, createdPerson.id, attrInput);
    }

    const done = i + 1;
    if (done % 50 === 0 && done < totalPersons) {
      emit?.({
        phase: "persons",
        status: "progress",
        message: `已写入 ${done} / ${totalPersons} 位人物…`,
        current: done,
        total: totalPersons,
      });
    }
  }
  emit?.({
    phase: "persons",
    status: "completed",
    message: `人物与个人生平写入完成（${personIdByRef.size} 人、${eventCount} 条个人事件）`,
    current: totalPersons,
    total: totalPersons,
    durationMs: Date.now() - personsStart,
  });

  const spouseRelIdByPair = new Map<string, string>();
  let relationCount = 0;
  const relationsStart = Date.now();
  const totalRelations = bundle.relations.length;
  emit?.({
    phase: "relations",
    status: "started",
    message: `正在写入亲属关系并重建世系投影（共 ${totalRelations} 条）…`,
    current: 0,
    total: totalRelations,
  });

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
      place: cev.place ?? undefined,
      structuredPlace: cev.structuredPlace ?? undefined,
      cause: cev.cause ?? undefined,
      agency: cev.agency ?? undefined,
      source: cev.source ?? undefined,
      description: cev.description,
      extras: cev.extras,
      visibility: cev.visibility,
      origin: "imported",
      sortOrder: cev.sortOrder,
    });
    eventCount += 1;
  }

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

function pairIdKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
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
  const personIdByRef = new Map<string, string>();
  let eventCount = 0;

  const personsStart = Date.now();
  const totalPersons = plan.newPersons.length + plan.matchedPersons.length;
  emit?.({
    phase: "persons",
    status: "started",
    message: `正在合并人物数据（新增 ${plan.newPersons.length} 人、复用补齐 ${plan.matchedPersons.length} 人）…`,
    current: 0,
    total: totalPersons,
  });

  let processed = 0;
  for (const spec of plan.newPersons) {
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
    for (const attrInput of spec.attributes ?? []) {
      await createPersonAttributeMutation(tx, createdPerson.id, attrInput);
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

  for (const match of plan.matchedPersons) {
    personIdByRef.set(match.refKey, match.existingPersonId);
    if (match.scalarPatch && Object.keys(match.scalarPatch).length > 0) {
      await casUpdatePersonCore(
        tx,
        match.existingPersonId,
        match.existingVersion,
        match.scalarPatch,
        { hydrate: false },
      );
    }
    for (const nameInput of match.namesToAdd) {
      await createPersonNameMutation(tx, match.existingPersonId, nameInput);
    }
    for (const evInput of match.eventsToAdd) {
      await createPersonEventMutation(tx, match.existingPersonId, evInput);
      eventCount += 1;
    }
    for (const attrInput of match.attributesToAdd ?? []) {
      await createPersonAttributeMutation(
        tx,
        match.existingPersonId,
        attrInput,
      );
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

  const newSpouseRelIdByPair = new Map<string, string>();
  let relationCount = 0;
  const relationsStart = Date.now();
  const totalRelations = plan.relationsToCreate.length;
  emit?.({
    phase: "relations",
    status: "started",
    message: `正在增量写入亲属关系并同步世系投影（新增 ${totalRelations} 条）…`,
    current: 0,
    total: totalRelations,
  });

  for (const rel of plan.relationsToCreate) {
    const fromPersonId = resolveEndpointId(rel.from);
    const toPersonId = resolveEndpointId(rel.to);
    if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) continue;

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
      newSpouseRelIdByPair.set(
        pairIdKey(fromPersonId, toPersonId),
        createdRel.id,
      );
    }
  }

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

  for (const cev of plan.coupleEventsToCreate) {
    const husbandId = resolveEndpointId(cev.husband);
    const wifeId = resolveEndpointId(cev.wife);
    if (!husbandId || !wifeId) continue;
    const relationId =
      cev.existingRelationId ??
      newSpouseRelIdByPair.get(pairIdKey(husbandId, wifeId));
    if (!relationId) continue;

    await createPersonEventMutation(tx, husbandId, {
      type: cev.type,
      subType: cev.subType,
      relationId,
      structuredDate: cev.structuredDate ?? undefined,
      sortDate: cev.sortDate,
      place: cev.place ?? undefined,
      structuredPlace: cev.structuredPlace ?? undefined,
      cause: cev.cause ?? undefined,
      agency: cev.agency ?? undefined,
      source: cev.source ?? undefined,
      description: cev.description,
      extras: cev.extras,
      visibility: cev.visibility,
      origin: "imported",
      sortOrder: cev.sortOrder,
    });
    eventCount += 1;
  }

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
