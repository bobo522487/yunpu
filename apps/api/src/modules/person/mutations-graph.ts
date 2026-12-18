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
export async function replaceLineageGraphMutation(
  tx: ProjectTx,
  lineageId: string,
  bundle: ReplaceLineageGraphInput,
): Promise<{ personCount: number; relationCount: number; eventCount: number }> {
  const existingRows = await tx.db
    .select({ id: person.id })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.lineageId, lineageId)),
    );
  const existingIds = existingRows.map((row) => row.id);

  if (existingIds.length > 0) {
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
  }

  const personIdByRef = new Map<string, string>();
  let eventCount = 0;

  for (const spec of bundle.persons) {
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
  }

  const spouseRelIdByPair = new Map<string, string>();
  let relationCount = 0;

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

  return {
    personCount: personIdByRef.size,
    relationCount,
    eventCount,
  };
}
