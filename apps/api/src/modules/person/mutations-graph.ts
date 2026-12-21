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
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  GenealogyDateInput,
} from "@yunpu/shared";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  createPersonMutation,
  createPersonNameMutation,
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
  type: CoupleEventType;
  subType?: string;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string;
  structuredPlace?: CreatePersonEventInput["structuredPlace"];
  description?: string;
  metadata?: CreatePersonEventInput["metadata"];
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
      structuredPlace: cev.structuredPlace ?? undefined,
      description: cev.description,
      metadata: cev.metadata,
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
