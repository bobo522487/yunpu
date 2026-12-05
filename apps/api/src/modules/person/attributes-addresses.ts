import { personAddress, personAttribute } from "@yunpu/db";
import type {
  CreatePersonAddressInput,
  CreatePersonAttributeInput,
  PersonAddressDto,
  PersonAttributeDto,
  UpdatePersonAddressInput,
  UpdatePersonAttributeInput,
  VisibilityLevel,
} from "@yunpu/shared";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { isUserBoundToPerson } from "../person-binding/service";
import type { ProjectTx } from "./person-views";
import {
  computeAttributeBlindIndex,
  decryptSensitiveValue,
  defaultVisibilityForAttributeKind,
  encryptSensitiveValue,
  filterAddressesForRole,
  filterAttributesForRole,
  isSensitiveAttributeKind,
  maskSensitiveValue,
} from "./pii";
import { derivePiiKeys, type PiiKeyMaterial } from "./pii-keys";
import { personExistsInProject } from "./reads";

const personAttributeColumns = {
  id: personAttribute.id,
  projectId: personAttribute.projectId,
  personId: personAttribute.personId,
  kind: personAttribute.kind,
  label: personAttribute.label,
  valuePlain: personAttribute.valuePlain,
  valueEncrypted: personAttribute.valueEncrypted,
  visibility: personAttribute.visibility,
  origin: personAttribute.origin,
  validPeriod: personAttribute.validPeriod,
  metadata: personAttribute.metadata,
  sortOrder: personAttribute.sortOrder,
  createdAt: timestamp(personAttribute.createdAt),
  updatedAt: timestamp(personAttribute.updatedAt),
};

const personAddressColumns = {
  id: personAddress.id,
  projectId: personAddress.projectId,
  personId: personAddress.personId,
  kind: personAddress.kind,
  place: personAddress.place,
  streetLine: personAddress.streetLine,
  postalCode: personAddress.postalCode,
  isPrimary: personAddress.isPrimary,
  visibility: personAddress.visibility,
  validFrom: personAddress.validFrom,
  validTo: personAddress.validTo,
  sortOrder: personAddress.sortOrder,
  createdAt: timestamp(personAddress.createdAt),
  updatedAt: timestamp(personAddress.updatedAt),
};

function mapAttributeRow(
  row: Omit<PersonAttributeDto, "isEncrypted"> & {
    valueEncrypted: Buffer | null;
  },
): PersonAttributeDto {
  const { valueEncrypted, ...rest } = row;
  return {
    ...rest,
    isEncrypted: valueEncrypted !== null,
  };
}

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

  const mapped = rows.map(mapAttributeRow);
  if (!tx.role) return mapped;
  const isSelfBound =
    tx.role === "viewer" && tx.userId
      ? await isUserBoundToPerson(tx.db, tx.projectId, tx.userId, personId)
      : false;
  return filterAttributesForRole(mapped, tx.role, { isSelfBound });
}

export async function createPersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonAttributeInput,
  keys: PiiKeyMaterial = derivePiiKeys(),
): Promise<PersonAttributeDto> {
  if (!(await personExistsInProject(tx, personId))) {
    throw notFound();
  }

  const sensitive = isSensitiveAttributeKind(input.kind);
  const visibility: VisibilityLevel = sensitive
    ? "editors_only"
    : (input.visibility ?? defaultVisibilityForAttributeKind(input.kind));

  const valuePlain = sensitive
    ? maskSensitiveValue(input.kind, input.value)
    : input.value;
  const valueEncrypted = sensitive
    ? encryptSensitiveValue(input.value, keys.encryptionKey)
    : null;
  const valueHash = sensitive
    ? computeAttributeBlindIndex(
        tx.projectId,
        input.kind,
        input.value,
        keys.blindIndexPepper,
      )
    : null;

  if (valueHash) {
    const dup = await tx.db
      .select({ id: personAttribute.id })
      .from(personAttribute)
      .where(
        and(
          eq(personAttribute.projectId, tx.projectId),
          eq(personAttribute.kind, input.kind),
          eq(personAttribute.valueHash, valueHash),
        ),
      )
      .limit(1);
    if (dup.length > 0) {
      throw conflict("该证件号在当前家族项目中已存在，请勿重复录入");
    }
  }

  const rows = await tx.db
    .insert(personAttribute)
    .values({
      projectId: tx.projectId,
      personId,
      kind: input.kind,
      label: input.label ?? null,
      valuePlain,
      valueEncrypted,
      valueHash,
      visibility,
      origin: input.origin ?? "asserted",
      validPeriod: input.validPeriod ?? null,
      metadata: input.metadata ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(personAttributeColumns);

  return mapAttributeRow(rows[0]);
}

export async function updatePersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  attributeId: string,
  input: UpdatePersonAttributeInput,
  keys: PiiKeyMaterial = derivePiiKeys(),
): Promise<PersonAttributeDto> {
  const existingRows = await tx.db
    .select(personAttributeColumns)
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.id, attributeId),
      ),
    )
    .limit(1);
  const existing = existingRows[0];
  if (!existing) throw notFound();

  const sensitive = isSensitiveAttributeKind(existing.kind);
  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
  };

  if (input.label !== undefined) set.label = input.label;
  if (input.validPeriod !== undefined) set.validPeriod = input.validPeriod;
  if (input.metadata !== undefined) set.metadata = input.metadata;
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;
  if (input.visibility !== undefined) {
    set.visibility = sensitive ? "editors_only" : input.visibility;
  }

  if (input.value !== undefined) {
    if (sensitive) {
      const valueHash = computeAttributeBlindIndex(
        tx.projectId,
        existing.kind,
        input.value,
        keys.blindIndexPepper,
      );
      const dup = await tx.db
        .select({ id: personAttribute.id })
        .from(personAttribute)
        .where(
          and(
            eq(personAttribute.projectId, tx.projectId),
            eq(personAttribute.kind, existing.kind),
            eq(personAttribute.valueHash, valueHash),
            ne(personAttribute.id, attributeId),
          ),
        )
        .limit(1);
      if (dup.length > 0) {
        throw conflict("该证件号在当前家族项目中已存在，请勿重复录入");
      }
      set.valuePlain = maskSensitiveValue(existing.kind, input.value);
      set.valueEncrypted = encryptSensitiveValue(
        input.value,
        keys.encryptionKey,
      );
      set.valueHash = valueHash;
      set.visibility = "editors_only";
    } else {
      set.valuePlain = input.value;
    }
  }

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
  return mapAttributeRow(rows[0]);
}

export async function deletePersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  attributeId: string,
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
}

export async function revealPersonAttributeMutation(
  tx: ProjectTx,
  personId: string,
  attributeId: string,
  keys: PiiKeyMaterial = derivePiiKeys(),
): Promise<{ id: string; kind: PersonAttributeDto["kind"]; value: string }> {
  if (tx.role === "viewer") {
    const isSelfBound = tx.userId
      ? await isUserBoundToPerson(tx.db, tx.projectId, tx.userId, personId)
      : false;
    if (!isSelfBound) {
      throw forbidden("仅允许查看自己已绑定人物的敏感证件明文");
    }
  }
  const rows = await tx.db
    .select(personAttributeColumns)
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.id, attributeId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw notFound();

  const value = row.valueEncrypted
    ? decryptSensitiveValue(Buffer.from(row.valueEncrypted), keys.encryptionKey)
    : (row.valuePlain ?? "");

  return { id: row.id, kind: row.kind, value };
}

// ---- PersonAddress ----

function defaultVisibilityForAddressKind(
  kind: PersonAddressDto["kind"],
): VisibilityLevel {
  return kind === "ancestral" ? "clan" : "editors_only";
}

export async function listPersonAddresses(
  tx: ProjectTx,
  personId: string,
): Promise<PersonAddressDto[]> {
  const rows = await tx.db
    .select(personAddressColumns)
    .from(personAddress)
    .where(
      and(
        eq(personAddress.projectId, tx.projectId),
        eq(personAddress.personId, personId),
      ),
    )
    .orderBy(asc(personAddress.sortOrder), asc(personAddress.createdAt));

  if (!tx.role) return rows;
  const isSelfBound =
    tx.role === "viewer" && tx.userId
      ? await isUserBoundToPerson(tx.db, tx.projectId, tx.userId, personId)
      : false;
  return filterAddressesForRole(rows, tx.role, { isSelfBound });
}

export async function createPersonAddressMutation(
  tx: ProjectTx,
  personId: string,
  input: CreatePersonAddressInput,
): Promise<PersonAddressDto> {
  if (!(await personExistsInProject(tx, personId))) {
    throw notFound();
  }

  if (input.isPrimary) {
    await tx.db
      .update(personAddress)
      .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(personAddress.projectId, tx.projectId),
          eq(personAddress.personId, personId),
          eq(personAddress.kind, input.kind),
          eq(personAddress.isPrimary, true),
        ),
      );
  }

  const rows = await tx.db
    .insert(personAddress)
    .values({
      projectId: tx.projectId,
      personId,
      kind: input.kind,
      place: input.place ?? null,
      streetLine: input.streetLine ?? null,
      postalCode: input.postalCode ?? null,
      isPrimary: input.isPrimary ?? false,
      visibility:
        input.visibility ?? defaultVisibilityForAddressKind(input.kind),
      validFrom: input.validFrom ?? null,
      validTo: input.validTo ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(personAddressColumns);

  return rows[0];
}

export async function updatePersonAddressMutation(
  tx: ProjectTx,
  personId: string,
  addressId: string,
  input: UpdatePersonAddressInput,
): Promise<PersonAddressDto> {
  const existingRows = await tx.db
    .select(personAddressColumns)
    .from(personAddress)
    .where(
      and(
        eq(personAddress.projectId, tx.projectId),
        eq(personAddress.personId, personId),
        eq(personAddress.id, addressId),
      ),
    )
    .limit(1);
  const existing = existingRows[0];
  if (!existing) throw notFound();

  const nextKind = input.kind ?? existing.kind;
  if (input.isPrimary) {
    await tx.db
      .update(personAddress)
      .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(personAddress.projectId, tx.projectId),
          eq(personAddress.personId, personId),
          eq(personAddress.kind, nextKind),
          eq(personAddress.isPrimary, true),
          ne(personAddress.id, addressId),
        ),
      );
  }

  const set: Record<string, unknown> = {
    updatedAt: sql`clock_timestamp()`,
  };
  if (input.kind !== undefined) set.kind = input.kind;
  if (input.place !== undefined) set.place = input.place;
  if (input.streetLine !== undefined) set.streetLine = input.streetLine;
  if (input.postalCode !== undefined) set.postalCode = input.postalCode;
  if (input.isPrimary !== undefined) set.isPrimary = input.isPrimary;
  if (input.visibility !== undefined) set.visibility = input.visibility;
  if (input.validFrom !== undefined) set.validFrom = input.validFrom;
  if (input.validTo !== undefined) set.validTo = input.validTo;
  if (input.sortOrder !== undefined) set.sortOrder = input.sortOrder;

  const rows = await tx.db
    .update(personAddress)
    .set(set)
    .where(
      and(
        eq(personAddress.projectId, tx.projectId),
        eq(personAddress.personId, personId),
        eq(personAddress.id, addressId),
      ),
    )
    .returning(personAddressColumns);
  if (!rows[0]) throw notFound();
  return rows[0];
}

export async function deletePersonAddressMutation(
  tx: ProjectTx,
  personId: string,
  addressId: string,
): Promise<void> {
  const rows = await tx.db
    .delete(personAddress)
    .where(
      and(
        eq(personAddress.projectId, tx.projectId),
        eq(personAddress.personId, personId),
        eq(personAddress.id, addressId),
      ),
    )
    .returning({ id: personAddress.id });
  if (rows.length === 0) throw notFound();
}
