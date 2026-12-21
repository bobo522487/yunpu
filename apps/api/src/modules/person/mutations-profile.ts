import {
  person,
  personAttribute,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  GenealogyDateInput,
  GenealogyPlaceInput,
  PersonSex,
} from "@yunpu/shared";
import { and, asc, eq } from "drizzle-orm";
import { notFound } from "../../lib/errors";
import {
  createPersonAttributeMutation,
  updatePersonAttributeMutation,
} from "./attributes";
import { normalizeSymmetricPair } from "./mutation-helpers";
import {
  casUpdatePersonCore,
  createPersonMutation,
  createPersonNameMutation,
  type UpdatePersonValues,
  updatePersonNameMutation,
} from "./mutations-person";
import {
  createPersonEventMutation,
  createRelationMutation,
  updatePersonEventMutation,
} from "./mutations-relation-event";
import type { ProjectTx } from "./person-views";

export interface CreatePersonProfileInput {
  lineageId: string;
  displayName: string;
  sex: PersonSex;
  surname?: string | null;
  generationWord?: string | null;
  isLiving: boolean;
  birthYear?: number | null;
  deathYear?: number | null;
  biography?: string | null;
  alias?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  birthDateStructured?: GenealogyDateInput | null;
  birthPlaceStructured?: GenealogyPlaceInput | null;
  deathDateStructured?: GenealogyDateInput | null;
  education?: string | null;
  occupation?: string | null;
  phone?: string | null;
  email?: string | null;
  wechat?: string | null;
  currentResidence?: string | null;
}

export type MergeablePersonAttributeKind =
  | "education_level"
  | "occupation"
  | "phone"
  | "email"
  | "wechat"
  | "address"
  | "id_card";

export interface MergePersonProfilePatch {
  corePatch: Pick<
    UpdatePersonValues,
    | "surname"
    | "sex"
    | "generationWord"
    | "isLiving"
    | "birthYear"
    | "deathYear"
    | "biography"
  >;
  primaryNameValue?: string | null;
  alias?: string | null;
  courtesyName?: string | null;
  artName?: string | null;
  birthDateStructured?: GenealogyDateInput | null;
  birthPlaceStructured?: GenealogyPlaceInput | null;
  deathDateStructured?: GenealogyDateInput | null;
  attributes?: ReadonlyArray<{
    kind: MergeablePersonAttributeKind;
    value: string;
  }>;
  currentResidence?: string | null;
}

const PROFILE_ATTRIBUTE_FIELDS: ReadonlyArray<{
  field: keyof Pick<
    CreatePersonProfileInput,
    "phone" | "email" | "wechat" | "currentResidence"
  >;
  kind: "phone" | "email" | "wechat" | "address";
  visibility?: "editors_only";
}> = [
  { field: "phone", kind: "phone", visibility: "editors_only" },
  { field: "email", kind: "email", visibility: "editors_only" },
  { field: "wechat", kind: "wechat", visibility: "editors_only" },
  { field: "currentResidence", kind: "address", visibility: "editors_only" },
];

async function upsertProfileEventInTx(
  tx: ProjectTx,
  personId: string,
  type: "education" | "career",
  description: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personEvent.id })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
        eq(personEvent.personId, personId),
        eq(personEvent.type, type),
      ),
    )
    .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt))
    .limit(1);

  if (existingRows[0]) {
    await updatePersonEventMutation(tx, personId, existingRows[0].id, {
      description,
    });
  } else {
    await createPersonEventMutation(tx, personId, {
      type,
      description,
      origin: "asserted",
      sortOrder: 0,
    });
  }
}

async function upsertPersonAttributeInTx(
  tx: ProjectTx,
  personId: string,
  kind: MergeablePersonAttributeKind,
  value: string,
): Promise<void> {
  // ADR-0086：person_attribute 不再持久化明文证件号，身份证仅保留于采丁加密提交记录中
  if (kind === "id_card") return;
  // ADR-0147：学历与职业统一写入 person_event（education / career），不再写入 person_attribute
  if (kind === "education_level") {
    await upsertProfileEventInTx(tx, personId, "education", value);
    return;
  }
  if (kind === "occupation") {
    await upsertProfileEventInTx(tx, personId, "career", value);
    return;
  }
  const existingRows = await tx.db
    .select({ id: personAttribute.id })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.kind, kind),
      ),
    )
    .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt))
    .limit(1);

  if (existingRows[0]) {
    await updatePersonAttributeMutation(tx, personId, existingRows[0].id, {
      value,
    });
  } else {
    await createPersonAttributeMutation(tx, personId, {
      kind,
      value,
      origin: "asserted",
      sortOrder: 0,
    });
  }
}

async function upsertSecondaryNameInTx(
  tx: ProjectTx,
  personId: string,
  kind: "aka" | "courtesy" | "art",
  value: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personName.id })
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.kind, kind),
      ),
    )
    .limit(1);

  if (existingRows[0]) {
    await updatePersonNameMutation(tx, personId, existingRows[0].id, { value });
  } else {
    await createPersonNameMutation(tx, personId, {
      kind,
      value,
      isPrimary: false,
    });
  }
}

/** 事务内一次性创建人物及其字/号、生卒事件与扩展属性。 */
export async function createPersonWithProfileInTx(
  tx: ProjectTx,
  input: CreatePersonProfileInput,
): Promise<{ id: string }> {
  const created = await createPersonMutation(tx, {
    lineageId: input.lineageId,
    displayName: input.displayName,
    surname: input.surname ?? undefined,
    sex: input.sex,
    generationWord: input.generationWord ?? undefined,
    isLiving: input.isLiving,
    birthYear: input.birthYear ?? undefined,
    deathYear: input.deathYear ?? undefined,
    biography: input.biography ?? undefined,
  });

  if (input.alias) {
    await createPersonNameMutation(tx, created.id, {
      kind: "aka",
      value: input.alias,
      isPrimary: false,
    });
  }
  if (input.courtesyName) {
    await createPersonNameMutation(tx, created.id, {
      kind: "courtesy",
      value: input.courtesyName,
      isPrimary: false,
    });
  }
  if (input.artName) {
    await createPersonNameMutation(tx, created.id, {
      kind: "art",
      value: input.artName,
      isPrimary: false,
    });
  }
  if (input.birthDateStructured || input.birthPlaceStructured) {
    await createPersonEventMutation(tx, created.id, {
      type: "birth",
      structuredDate: input.birthDateStructured ?? undefined,
      structuredPlace: input.birthPlaceStructured ?? undefined,
    });
  }
  if (input.deathDateStructured) {
    await createPersonEventMutation(tx, created.id, {
      type: "death",
      structuredDate: input.deathDateStructured,
    });
  }

  if (input.education) {
    await createPersonEventMutation(tx, created.id, {
      type: "education",
      description: input.education,
      origin: "asserted",
      sortOrder: 0,
    });
  }
  if (input.occupation) {
    await createPersonEventMutation(tx, created.id, {
      type: "career",
      description: input.occupation,
      origin: "asserted",
      sortOrder: 0,
    });
  }

  for (const spec of PROFILE_ATTRIBUTE_FIELDS) {
    const value = input[spec.field];
    if (!value) continue;
    await createPersonAttributeMutation(tx, created.id, {
      kind: spec.kind,
      value,
      ...(spec.visibility ? { visibility: spec.visibility } : {}),
      origin: "asserted",
      sortOrder: 0,
    });
  }

  return { id: created.id };
}

/** 事务内按补丁合并既有档案：CAS 更新标量、upsert 主/副名号、补录生卒事件与属性（遵循 ADR-0086）。 */
export async function mergePersonProfileInTx(
  tx: ProjectTx,
  targetPersonId: string,
  patch: MergePersonProfilePatch,
): Promise<void> {
  const [existingRow] = await tx.db
    .select({ version: person.version })
    .from(person)
    .where(
      and(eq(person.projectId, tx.projectId), eq(person.id, targetPersonId)),
    )
    .limit(1);
  if (!existingRow) throw notFound();

  if (Object.keys(patch.corePatch).length > 0) {
    await casUpdatePersonCore(
      tx,
      targetPersonId,
      existingRow.version,
      patch.corePatch,
      { hydrate: false },
    );
  }

  if (patch.primaryNameValue) {
    const primaryRows = await tx.db
      .select({ id: personName.id })
      .from(personName)
      .where(
        and(
          eq(personName.projectId, tx.projectId),
          eq(personName.personId, targetPersonId),
          eq(personName.isPrimary, true),
        ),
      )
      .limit(1);
    if (primaryRows[0]) {
      await updatePersonNameMutation(tx, targetPersonId, primaryRows[0].id, {
        value: patch.primaryNameValue,
      });
    } else {
      await createPersonNameMutation(tx, targetPersonId, {
        kind: "formal",
        value: patch.primaryNameValue,
        isPrimary: true,
      });
    }
  }

  if (patch.alias) {
    await upsertSecondaryNameInTx(tx, targetPersonId, "aka", patch.alias);
  }
  if (patch.courtesyName) {
    await upsertSecondaryNameInTx(
      tx,
      targetPersonId,
      "courtesy",
      patch.courtesyName,
    );
  }
  if (patch.artName) {
    await upsertSecondaryNameInTx(tx, targetPersonId, "art", patch.artName);
  }
  if (patch.birthDateStructured || patch.birthPlaceStructured) {
    const existingBirth = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, targetPersonId),
          eq(personEvent.type, "birth"),
        ),
      )
      .limit(1);
    if (existingBirth[0]) {
      await updatePersonEventMutation(tx, targetPersonId, existingBirth[0].id, {
        ...(patch.birthDateStructured !== undefined
          ? { structuredDate: patch.birthDateStructured }
          : {}),
        ...(patch.birthPlaceStructured !== undefined
          ? { structuredPlace: patch.birthPlaceStructured }
          : {}),
      });
    } else {
      await createPersonEventMutation(tx, targetPersonId, {
        type: "birth",
        structuredDate: patch.birthDateStructured ?? undefined,
        structuredPlace: patch.birthPlaceStructured ?? undefined,
      });
    }
  }
  if (patch.deathDateStructured) {
    await createPersonEventMutation(tx, targetPersonId, {
      type: "death",
      structuredDate: patch.deathDateStructured,
    });
  }

  for (const attr of patch.attributes ?? []) {
    await upsertPersonAttributeInTx(tx, targetPersonId, attr.kind, attr.value);
  }
  if (patch.currentResidence) {
    await upsertPersonAttributeInTx(
      tx,
      targetPersonId,
      "address",
      patch.currentResidence,
    );
  }
}

/** 事务内幂等建立亲子关系，若子辈已存在主父/主母则自动将 preferPrimary 回退为 false。 */
export async function ensureParentRelationInTx(
  tx: ProjectTx,
  parentPersonId: string,
  childPersonId: string,
  kind: "biological_parent" | "adoptive_parent" | "ritual_heir",
  preferPrimary: boolean,
): Promise<boolean> {
  if (parentPersonId === childPersonId) return false;
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, parentPersonId),
        eq(personRelation.toPersonId, childPersonId),
      ),
    )
    .limit(1);
  if (existing.length > 0) return false;

  let isPrimary = preferPrimary;
  if (preferPrimary) {
    const existingPrimary = await tx.db
      .select({ id: personRelation.id })
      .from(personRelation)
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          eq(personRelation.toPersonId, childPersonId),
          eq(personRelation.isPrimary, true),
        ),
      )
      .limit(1);
    if (existingPrimary.length > 0) {
      isPrimary = false;
    }
  }

  await createRelationMutation(tx, {
    fromPersonId: parentPersonId,
    toPersonId: childPersonId,
    kind,
    isPrimary,
  });
  return true;
}

/** 事务内幂等建立对称配偶关系（自动归一化端点顺序）。 */
export async function ensureSpouseRelationInTx(
  tx: ProjectTx,
  personAId: string,
  personBId: string,
): Promise<boolean> {
  if (personAId === personBId) return false;
  const pair = normalizeSymmetricPair(personAId, personBId);
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, pair.fromPersonId),
        eq(personRelation.toPersonId, pair.toPersonId),
        eq(personRelation.kind, "spouse"),
      ),
    )
    .limit(1);
  if (existing.length > 0) return false;

  await createRelationMutation(tx, {
    fromPersonId: pair.fromPersonId,
    toPersonId: pair.toPersonId,
    kind: "spouse",
    isPrimary: false,
  });
  return true;
}
