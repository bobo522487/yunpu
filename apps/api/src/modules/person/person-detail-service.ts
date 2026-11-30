import type { UpdatePersonNameInput, UpdateRelationInput } from "@yunpu/shared";
import { LINEAGE_PARENT_RELATION_KINDS } from "@yunpu/shared";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { conflict, notFound, validationError } from "../../lib/errors";
import {
  clearPrimaryPersonName,
  deletePersonName,
  getPersonName,
  hasEventsForRelation,
  updatePersonName,
} from "./name-event-queries";
import type { PersonNameView, RelationView } from "./person-views";
import {
  clearPrimaryParentRelation,
  getRelation,
  updateRelation,
} from "./relation-queries";

// Private helper shard for the Person public service interface. The helpers
// here run inside a transaction owned by the caller (the public `service`
// interface); they never open, commit or roll back a transaction themselves.

export function isSymmetricRelationKind(kind: string): boolean {
  return kind === "spouse" || kind === "partner";
}

export function normalizeSymmetricPair(
  fromPersonId: string,
  toPersonId: string,
  fromRoleLabel?: string | null,
  toRoleLabel?: string | null,
): {
  fromPersonId: string;
  toPersonId: string;
  fromRoleLabel: string | null | undefined;
  toRoleLabel: string | null | undefined;
} {
  if (fromPersonId < toPersonId) {
    return { fromPersonId, toPersonId, fromRoleLabel, toRoleLabel };
  }
  return {
    fromPersonId: toPersonId,
    toPersonId: fromPersonId,
    fromRoleLabel: toRoleLabel,
    toRoleLabel: fromRoleLabel,
  };
}

export async function updatePersonNameInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  const existing = await getPersonName(db, projectId, personId, nameId);
  if (!existing) throw notFound();

  if (input.isPrimary === false && existing.isPrimary) {
    throw conflict("不能取消人物唯一主名，请改设其他名号为主名");
  }
  if (input.isPrimary === true && !existing.isPrimary) {
    await clearPrimaryPersonName(db, projectId, personId);
  }

  const updated = await updatePersonName(
    db,
    projectId,
    personId,
    nameId,
    input,
  );
  if (!updated) throw notFound();
  return updated;
}

export async function deletePersonNameInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  nameId: string,
): Promise<void> {
  const existing = await getPersonName(db, projectId, personId, nameId);
  if (!existing) throw notFound();
  if (existing.isPrimary) {
    throw conflict("不能删除人物主名");
  }
  const deleted = await deletePersonName(db, projectId, personId, nameId);
  if (!deleted) throw notFound();
}

export async function updateRelationInTx(
  db: TxDatabase,
  projectId: string,
  relationId: string,
  input: UpdateRelationInput,
  scopedPersonId?: string,
): Promise<RelationView> {
  const existing = await getRelation(db, projectId, relationId);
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
    (await hasEventsForRelation(db, projectId, relationId))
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
      fieldErrors: { isPrimary: ["仅血缘/收养/过继亲子关系可设为主脉边"] },
    });
  }
  const nextIsPrimary =
    input.isPrimary !== undefined
      ? input.isPrimary
      : !canBePrimary && existing.isPrimary
        ? false
        : undefined;
  if (nextIsPrimary === true && !existing.isPrimary) {
    await clearPrimaryParentRelation(db, projectId, toPersonId);
  }

  const updated = await updateRelation(db, projectId, relationId, {
    fromPersonId,
    toPersonId,
    kind: nextKind,
    fromRoleLabel,
    toRoleLabel,
    sortOrder: input.sortOrder,
    isPrimary: nextIsPrimary,
    note: input.note,
  });
  if (!updated) throw notFound();
  return updated;
}
