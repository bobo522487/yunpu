import { personEvent, personRelation } from "@yunpu/db";
import type {
  CreatePersonEventInput,
  CreateRelationInput,
  UpdatePersonEventInput,
  UpdateRelationInput,
} from "@yunpu/shared";
import {
  COUPLE_EVENT_TYPES,
  LINEAGE_PARENT_RELATION_KINDS,
  normalizeEventWritePatch,
} from "@yunpu/shared";
import { and, eq, ne, sql } from "drizzle-orm";
import { conflict, notFound, validationError } from "../../lib/errors";
import {
  assertCoupleRelationForPerson,
  clearPrimaryParentRelation,
  isSymmetricRelationKind,
  normalizeSymmetricPair,
  syncPersonVitalYearForType,
} from "./mutation-helpers";
import {
  mapEventRow,
  type PersonEventView,
  type ProjectTx,
  personEventColumns,
  type RelationView,
  relationColumns,
} from "./person-views";
import {
  countPersonsInProject,
  getPersonEventById,
  getRelation,
  hasEventsForRelation,
  personExistsInProject,
} from "./reads";

// ---- PersonRelation mutations ----

export async function createRelationMutation(
  tx: ProjectTx,
  input: CreateRelationInput,
): Promise<RelationView> {
  if (
    (await countPersonsInProject(tx, [
      input.fromPersonId,
      input.toPersonId,
    ])) !== 2
  ) {
    throw notFound();
  }

  let fromPersonId = input.fromPersonId;
  let toPersonId = input.toPersonId;
  let fromRoleLabel: string | null | undefined = input.fromRoleLabel;
  let toRoleLabel: string | null | undefined = input.toRoleLabel;
  const kind = input.kind;

  if (isSymmetricRelationKind(kind)) {
    ({ fromPersonId, toPersonId, fromRoleLabel, toRoleLabel } =
      normalizeSymmetricPair(
        fromPersonId,
        toPersonId,
        fromRoleLabel,
        toRoleLabel,
      ));
  }

  const isPrimary = input.isPrimary ?? false;
  if (isPrimary) {
    if (!(LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(kind)) {
      throw validationError({
        isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"],
      });
    }
    await clearPrimaryParentRelation(tx, toPersonId);
  }

  const rows = await tx.db
    .insert(personRelation)
    .values({
      projectId: tx.projectId,
      fromPersonId,
      toPersonId,
      kind,
      fromRoleLabel: fromRoleLabel ?? null,
      toRoleLabel: toRoleLabel ?? null,
      sortOrder: input.sortOrder ?? null,
      isPrimary,
      note: input.note ?? null,
    })
    .returning(relationColumns);
  return rows[0];
}

export async function updateRelationMutation(
  tx: ProjectTx,
  relationId: string,
  input: UpdateRelationInput,
  scopedPersonId?: string,
): Promise<RelationView> {
  const existing = await getRelation(tx, relationId);
  if (!existing) throw notFound();
  if (
    scopedPersonId &&
    existing.fromPersonId !== scopedPersonId &&
    existing.toPersonId !== scopedPersonId
  ) {
    throw notFound();
  }

  const nextKind = input.kind ?? existing.kind;
  if (
    isSymmetricRelationKind(existing.kind) &&
    !isSymmetricRelationKind(nextKind) &&
    (await hasEventsForRelation(tx, relationId))
  ) {
    throw conflict("该配偶关系下存在结婚或离婚事件，不能修改为非配偶关系");
  }
  let fromPersonId = existing.fromPersonId;
  let toPersonId = existing.toPersonId;
  let fromRoleLabel =
    input.fromRoleLabel === undefined
      ? existing.fromRoleLabel
      : input.fromRoleLabel;
  let toRoleLabel =
    input.toRoleLabel === undefined ? existing.toRoleLabel : input.toRoleLabel;

  if (isSymmetricRelationKind(nextKind)) {
    const normalized = normalizeSymmetricPair(
      fromPersonId,
      toPersonId,
      fromRoleLabel,
      toRoleLabel,
    );
    fromPersonId = normalized.fromPersonId;
    toPersonId = normalized.toPersonId;
    fromRoleLabel = normalized.fromRoleLabel ?? null;
    toRoleLabel = normalized.toRoleLabel ?? null;
  }

  const canBePrimary = (
    LINEAGE_PARENT_RELATION_KINDS as readonly string[]
  ).includes(nextKind);
  if (input.isPrimary === true && !canBePrimary) {
    throw validationError({
      isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"],
    });
  }
  const nextIsPrimary =
    input.isPrimary !== undefined
      ? input.isPrimary
      : !canBePrimary && existing.isPrimary
        ? false
        : undefined;
  if (nextIsPrimary === true && !existing.isPrimary) {
    await clearPrimaryParentRelation(tx, toPersonId);
  }

  if (
    !nextIsCouple &&
    nextType === "burial" &&
    existing.type !== "burial"
  ) {
    const existingBurials = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, personId),
          eq(personEvent.type, "burial"),
          ne(personEvent.id, eventId),
        ),
      )
      .limit(1);
    if (existingBurials.length > 0) {
      throw validationError({
        type: ["安葬事件最多只能记录一条，如需记录迁葬请使用「迁葬」类型"],
      });
    }
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
    fromPersonId,
    toPersonId,
    kind: nextKind,
    fromRoleLabel,
    toRoleLabel,
  };
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;
  if (nextIsPrimary !== undefined) set.isPrimary = nextIsPrimary;
  if (input.note !== undefined) set.note = input.note;

  const rows = await tx.db
    .update(personRelation)
    .set(set)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, relationId),
      ),
    )
    .returning(relationColumns);
  const updated = rows[0];
  if (!updated) throw notFound();
  return updated;
}

export async function deleteRelationMutation(
  tx: ProjectTx,
  relationId: string,
): Promise<void> {
  const rows = await tx.db
    .delete(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, relationId),
      ),
    )
    .returning({ id: personRelation.id });
  if (rows.length === 0) throw notFound();
}

// ---- PersonEvent mutations ----

export async function createPersonEventMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  if (!(await personExistsInProject(tx, personId))) {
    throw notFound();
  }
  const isCouple =
    (COUPLE_EVENT_TYPES as readonly string[]).includes(input.type) ||
    (input.type === "other" && Boolean(input.relationId));
  const placePatch = normalizeEventWritePatch({
    place: input.place,
    structuredPlace: input.structuredPlace,
  });
  if (isCouple) {
    if (!input.relationId) {
      throw validationError({
        relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
      });
    }
    await assertCoupleRelationForPerson(tx, personId, input.relationId);
    const rows = await tx.db
      .insert(personEvent)
      .values({
        projectId: tx.projectId,
        personId: null,
        relationId: input.relationId,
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
        visibility: input.visibility ?? "clan",
        origin: input.origin ?? "asserted",
        extras: input.extras ?? null,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning(personEventColumns);
    return mapEventRow(rows[0]);
  }
  if (input.relationId) {
    throw validationError({
      relationId: ["个人事件不得绑定 relationId"],
    });
  }
  if (input.type === "burial") {
    const existingBurials = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, personId),
          eq(personEvent.type, "burial"),
        ),
      )
      .limit(1);
    if (existingBurials.length > 0) {
      throw validationError({
        type: ["安葬事件最多只能记录一条，如需记录迁葬请使用「迁葬」类型"],
      });
    }
  }
  const rows = await tx.db
    .insert(personEvent)
    .values({
      projectId: tx.projectId,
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
      visibility: input.visibility ?? "clan",
      origin: input.origin ?? "asserted",
      extras: input.extras ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(personEventColumns);
  const created = mapEventRow(rows[0]);
  if (input.type === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  } else if (input.type === "death") {
    await syncPersonVitalYearForType(tx, personId, "death", {
      markDeceased: true,
    });
  }
  return created;
}

export async function updatePersonEventMutation(
  tx: ProjectTx,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  const existing = await getPersonEventById(tx, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(tx, personId, existing.relationId);
  }

  const nextType = input.type ?? existing.type;
  const nextRelationId =
    input.relationId !== undefined ? input.relationId : existing.relationId;
  const nextIsCouple =
    (COUPLE_EVENT_TYPES as readonly string[]).includes(nextType) ||
    (nextType === "other" && Boolean(nextRelationId));

  let ownerUpdates: { personId: string | null; relationId: string | null };
  if (nextIsCouple) {
    if (!nextRelationId) {
      throw validationError({
        relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
      });
    }
    await assertCoupleRelationForPerson(tx, personId, nextRelationId);
    ownerUpdates = { personId: null, relationId: nextRelationId };
  } else {
    if (input.relationId) {
      throw validationError({
        relationId: ["个人事件不得绑定 relationId"],
      });
    }
    ownerUpdates = { personId, relationId: null };
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
    personId: ownerUpdates.personId,
    relationId: ownerUpdates.relationId,
  };
  if (input.type !== undefined) set.type = input.type;
  if (input.subType !== undefined) set.subType = input.subType;
  if (input.structuredDate !== undefined)
    set.structuredDate = input.structuredDate;
  if (input.sortDate !== undefined) set.sortDate = input.sortDate;
  const placePatch = normalizeEventWritePatch({
    place: input.place,
    structuredPlace: input.structuredPlace,
  });
  if (placePatch.hasPlace) set.place = placePatch.place;
  if (placePatch.hasStructuredPlace) {
    set.structuredPlace = placePatch.structuredPlace;
  }
  if (input.cause !== undefined) set.cause = input.cause;
  if (input.agency !== undefined) set.agency = input.agency;
  if (input.source !== undefined) set.source = input.source;
  if (input.description !== undefined) set.description = input.description;
  if (input.visibility !== undefined) set.visibility = input.visibility;
  if (input.origin !== undefined) set.origin = input.origin;
  if (input.extras !== undefined) set.extras = input.extras;
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;

  const rows = await tx.db
    .update(personEvent)
    .set(set)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .returning(personEventColumns);
  const updated = rows[0] ? mapEventRow(rows[0]) : null;
  if (!updated) throw notFound();
  if (existing.type === "birth" || nextType === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  }
  if (existing.type === "death" || nextType === "death") {
    await syncPersonVitalYearForType(tx, personId, "death", {
      markDeceased: nextType === "death",
    });
  }
  return updated;
}

export async function deletePersonEventMutation(
  tx: ProjectTx,
  personId: string,
  eventId: string,
): Promise<void> {
  const existing = await getPersonEventById(tx, eventId);
  if (!existing) throw notFound();
  if (existing.personId) {
    if (existing.personId !== personId) throw notFound();
  } else if (existing.relationId) {
    await assertCoupleRelationForPerson(tx, personId, existing.relationId);
  }
  const rows = await tx.db
    .delete(personEvent)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .returning({ id: personEvent.id });
  if (rows.length === 0) throw notFound();
  if (existing.type === "birth") {
    await syncPersonVitalYearForType(tx, personId, "birth");
  } else if (existing.type === "death") {
    await syncPersonVitalYearForType(tx, personId, "death");
  }
}
