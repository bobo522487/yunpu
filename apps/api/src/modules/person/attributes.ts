import { person, personAttribute } from "@yunpu/db";
import type {
  CreatePersonAttributeInput,
  PersonAttributeDto,
  UpdatePersonAttributeInput,
  VisibilityLevel,
} from "@yunpu/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { isUserBoundToPerson } from "../person-binding/service";
import type { ProjectTx } from "./person-views";
import {
  defaultVisibilityForAttributeKind,
  filterAttributesForRole,
} from "./pii";
import { personExistsInProject } from "./reads";

const personAttributeColumns = {
  id: personAttribute.id,
  projectId: personAttribute.projectId,
  personId: personAttribute.personId,
  kind: personAttribute.kind,
  label: personAttribute.label,
  valuePlain: personAttribute.valuePlain,
  visibility: personAttribute.visibility,
  origin: personAttribute.origin,
  validPeriod: personAttribute.validPeriod,
  metadata: personAttribute.metadata,
  sortOrder: personAttribute.sortOrder,
  createdAt: timestamp(personAttribute.createdAt),
  updatedAt: timestamp(personAttribute.updatedAt),
};

export async function listPersonAttributes(
  tx: ProjectTx,
  personId: string,
): Promise<PersonAttributeDto[]> {
  const rows = await tx.db
    .select(personAttributeColumns)
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
      ),
    )
    .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt));

  if (!tx.role) return rows;
  const isSelfBound =
    tx.role === "viewer" && tx.userId
      ? await isUserBoundToPerson(tx.db, tx.projectId, tx.userId, personId)
      : false;
  return filterAttributesForRole(rows, tx.role, { isSelfBound });
}

export async function createPersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonAttributeInput,
  options?: { bumpPersonVersion?: boolean },
): Promise<PersonAttributeDto> {
  if (!(await personExistsInProject(tx, personId))) {
    throw notFound();
  }

  const visibility: VisibilityLevel =
    input.visibility ?? defaultVisibilityForAttributeKind(input.kind);

  const rows = await tx.db
    .insert(personAttribute)
    .values({
      projectId: tx.projectId,
      personId,
      kind: input.kind,
      label: input.label ?? null,
      valuePlain: input.value,
      visibility,
      origin: input.origin ?? "asserted",
      validPeriod: input.validPeriod ?? null,
      metadata: input.metadata ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(personAttributeColumns);

  if (options?.bumpPersonVersion !== false) {
    await tx.db
      .update(person)
      .set({
        version: sql`${person.version} + 1`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)));
  }

  return rows[0];
}

export async function updatePersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  attributeId: string,
  input: UpdatePersonAttributeInput,
  options?: { bumpPersonVersion?: boolean },
): Promise<PersonAttributeDto> {
  const existingRows = await tx.db
    .select({ id: personAttribute.id })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.id, attributeId),
      ),
    )
    .limit(1);
  if (!existingRows[0]) throw notFound();

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
  };

  if (input.label !== undefined) set.label = input.label;
  if (input.validPeriod !== undefined) set.validPeriod = input.validPeriod;
  if (input.metadata !== undefined) set.metadata = input.metadata;
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;
  if (input.visibility !== undefined) set.visibility = input.visibility;
  if (input.value !== undefined) set.valuePlain = input.value;

  const rows = await tx.db
    .update(personAttribute)
    .set(set)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.id, attributeId),
      ),
    )
    .returning(personAttributeColumns);
  if (!rows[0]) throw notFound();

  if (options?.bumpPersonVersion !== false) {
    await tx.db
      .update(person)
      .set({
        version: sql`${person.version} + 1`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)));
  }

  return rows[0];
}

export async function deletePersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  attributeId: string,
  options?: { bumpPersonVersion?: boolean },
): Promise<void> {
  const rows = await tx.db
    .delete(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.id, attributeId),
      ),
    )
    .returning({ id: personAttribute.id });
  if (rows.length === 0) throw notFound();

  if (options?.bumpPersonVersion !== false) {
    await tx.db
      .update(person)
      .set({
        version: sql`${person.version} + 1`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)));
  }
}
