import {
  mediaAsset,
  person,
  personAttribute,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  MemberRole,
  PersonAttributeDto,
  PersonAttributeKind,
  PersonDto,
  PersonEventDto,
  PersonNameDto,
  ProjectionDto,
  RelationDto,
  SubgraphPayload,
} from "@yunpu/shared";
import { PERSON_ATTRIBUTE_KINDS } from "@yunpu/shared";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { filterVisibleItems, isViewerSensitiveAttributeKind } from "./pii";
import { applyAccountPrivacyToPersons } from "./profile-privacy";

export type ProjectTx = {
  db: TxDatabase;
  projectId: string;
  userId?: string;
  role?: MemberRole;
};

export type PersonNameView = PersonNameDto;
export type PersonEventView = PersonEventDto;
export type PersonView = PersonDto;
export type RelationView = RelationDto;
export type ProjectionView = ProjectionDto;
export type SubgraphResult = SubgraphPayload;

export const personBaseColumns = {
  id: person.id,
  projectId: person.projectId,
  lineageId: person.lineageId,
  sex: person.sex,
  surname: person.surname,
  displayName: person.displayName,
  birthYear: person.birthYear,
  deathYear: person.deathYear,
  isLiving: person.isLiving,
  generationWord: person.generationWord,
  relationTitle: person.relationTitle,
  biography: person.biography,
  biographyManual: person.biographyManual,
  notes: person.notes,
  avatarAssetId: person.avatarAssetId,
  privacyLevel: person.privacyLevel,
  mergedIntoId: person.mergedIntoId,
  extras: person.extras,
  version: person.version,
  createdAt: timestamp(person.createdAt),
  updatedAt: timestamp(person.updatedAt),
};

export const personNameColumns = {
  id: personName.id,
  projectId: personName.projectId,
  personId: personName.personId,
  kind: personName.kind,
  value: personName.value,
  surname: personName.surname,
  label: personName.label,
  isPrimary: personName.isPrimary,
  sortOrder: personName.sortOrder,
  createdAt: timestamp(personName.createdAt),
  updatedAt: timestamp(personName.updatedAt),
};

export const personEventColumns = {
  id: personEvent.id,
  projectId: personEvent.projectId,
  personId: personEvent.personId,
  relationId: personEvent.relationId,
  type: personEvent.type,
  subType: personEvent.subType,
  structuredDate: personEvent.structuredDate,
  sortDate: personEvent.sortDate,
  place: personEvent.place,
  structuredPlace: personEvent.structuredPlace,
  cause: personEvent.cause,
  agency: personEvent.agency,
  source: personEvent.source,
  description: personEvent.description,
  visibility: personEvent.visibility,
  origin: personEvent.origin,
  extras: personEvent.extras,
  sortOrder: personEvent.sortOrder,
  createdAt: timestamp(personEvent.createdAt),
  updatedAt: timestamp(personEvent.updatedAt),
};

export const personAttributeColumns = {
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

/** 批量图谱水合仅允许的非敏感属性类型（与 pii.ts 敏感判定单一真相源对齐，数据库层硬性排除 phone/wechat/email/address）。 */
export const NON_SENSITIVE_GRAPH_ATTRIBUTE_KINDS: readonly PersonAttributeKind[] =
  PERSON_ATTRIBUTE_KINDS.filter(
    (kind) => !isViewerSensitiveAttributeKind(kind),
  );

export const relationColumns = {
  id: personRelation.id,
  projectId: personRelation.projectId,
  fromPersonId: personRelation.fromPersonId,
  toPersonId: personRelation.toPersonId,
  kind: personRelation.kind,
  fromRoleLabel: personRelation.fromRoleLabel,
  toRoleLabel: personRelation.toRoleLabel,
  sortOrder: personRelation.sortOrder,
  isPrimary: personRelation.isPrimary,
  note: personRelation.note,
  createdAt: timestamp(personRelation.createdAt),
  updatedAt: timestamp(personRelation.updatedAt),
};

export type PersonRawRow = Omit<PersonView, "names" | "events">;
export type PersonDbRow = Omit<PersonRawRow, "avatarKey"> & {
  avatarKey?: string | null;
};

export function mapPersonRow(row: PersonDbRow): PersonView {
  return {
    ...row,
    avatarKey: row.avatarKey ?? null,
  };
}

/** 从受限 `media_asset` 记录提取人物头像文件名（仅允许 `projects/<projectId>/`，对 viewer 防御性隐匿 `census-` 暂存图）。 */
export function extractProjectAvatarKey(
  projectId: string,
  objectKey: string,
  namespace: string,
  role?: MemberRole,
): string | null {
  if (namespace !== "projects") return null;
  const prefix = `projects/${projectId}/`;
  if (!objectKey.startsWith(prefix)) return null;
  const fileName = objectKey.slice(prefix.length).trim();
  if (!fileName || fileName.includes("/")) return null;
  if (role === "viewer" && fileName.startsWith("census-")) return null;
  return fileName;
}

/**
 * 按 `avatarAssetId` 集合批量读取受 RLS 保护的 `media_asset`，派生只读 `avatarKey`。
 * 无非空 `avatarAssetId` 时零查询跳过；对 `viewer` 不可见的资产不返回映射，后续同步置空指针。
 */
export async function fetchPersonAvatarMap(
  tx: Pick<ProjectTx, "db" | "projectId" | "role">,
  avatarAssetIds: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const avatarMap = new Map<string, string>();
  const uniqueIds = Array.from(
    new Set(avatarAssetIds.filter((id): id is string => Boolean(id))),
  );
  if (uniqueIds.length === 0) return avatarMap;

  const assetRows = await tx.db
    .select({
      id: mediaAsset.id,
      namespace: mediaAsset.namespace,
      objectKey: mediaAsset.objectKey,
    })
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        inArray(mediaAsset.id, uniqueIds),
      ),
    );

  for (const asset of assetRows) {
    const fileName = extractProjectAvatarKey(
      tx.projectId,
      asset.objectKey,
      asset.namespace,
      tx.role,
    );
    if (fileName) {
      avatarMap.set(asset.id, fileName);
    }
  }
  return avatarMap;
}

export function applyPersonAvatars<
  T extends { avatarAssetId?: string | null; avatarKey?: string | null },
>(rows: readonly T[], avatarKeyByAssetId: ReadonlyMap<string, string>): T[] {
  return rows.map((row) => {
    const assetId = row.avatarAssetId ?? null;
    if (!assetId) {
      return { ...row, avatarAssetId: null, avatarKey: null };
    }
    const resolvedKey = avatarKeyByAssetId.get(assetId);
    if (!resolvedKey) {
      return { ...row, avatarAssetId: null, avatarKey: null };
    }
    return { ...row, avatarAssetId: assetId, avatarKey: resolvedKey };
  });
}

export async function hydratePersonsAvatars(
  tx: Pick<ProjectTx, "db" | "projectId" | "role">,
  persons: PersonView[],
): Promise<PersonView[]> {
  if (persons.length === 0) return [];
  const avatarMap = await fetchPersonAvatarMap(
    tx,
    persons.map((item) => item.avatarAssetId),
  );
  return applyPersonAvatars(persons, avatarMap);
}

/** Resolves person displayName with primary person_name taking precedence over stored person.displayName and surname. */
export function resolvePersonDisplayName(
  primaryNameValue: string | null | undefined,
  storedDisplayName: string | null | undefined,
  surname: string | null | undefined,
): string {
  const primary = primaryNameValue?.trim();
  if (primary) return primary;
  const stored = storedDisplayName?.trim();
  if (stored) return stored;
  return surname?.trim() ?? "";
}

/**
 * Batch-fetches primary person_name values for the given person IDs without joining person_name
 * inside person SELECTs (avoiding correlated subqueries and O(N^2) RLS nested-loop plans).
 */
export async function fetchPrimaryNameMap(
  tx: Pick<ProjectTx, "db" | "projectId">,
  personIds: readonly string[],
): Promise<Map<string, string>> {
  const primaryNames = new Map<string, string>();
  if (personIds.length === 0) return primaryNames;
  const nameRows = await tx.db
    .select({ personId: personName.personId, value: personName.value })
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.isPrimary, true),
        inArray(personName.personId, [...personIds]),
      ),
    );
  for (const row of nameRows) {
    primaryNames.set(row.personId, row.value);
  }
  return primaryNames;
}

export function applyPrimaryDisplayNames(
  rows: readonly PersonRawRow[],
  primaryNames: ReadonlyMap<string, string>,
  avatarKeyByAssetId?: ReadonlyMap<string, string>,
): PersonView[] {
  const withNames = rows.map((row) =>
    mapPersonRow({
      ...row,
      displayName: resolvePersonDisplayName(
        primaryNames.get(row.id),
        row.displayName,
        row.surname,
      ),
    }),
  );
  return avatarKeyByAssetId
    ? applyPersonAvatars(withNames, avatarKeyByAssetId)
    : withNames;
}

export function mapEventRow(row: PersonEventView): PersonEventView {
  return {
    ...row,
    structuredDate: row.structuredDate ?? null,
    place: row.place ?? null,
    structuredPlace: row.structuredPlace ?? null,
    cause: row.cause ?? null,
    agency: row.agency ?? null,
    source: row.source ?? null,
  };
}

export async function hydratePersonsDetails(
  tx: Pick<ProjectTx, "db" | "projectId" | "role" | "userId">,
  persons: PersonView[],
  options: {
    includeNames?: boolean;
    includeEvents?: boolean;
    includeAttributes?: boolean;
  } = {},
): Promise<PersonView[]> {
  if (persons.length === 0) return [];
  const personsWithAvatars = await hydratePersonsAvatars(tx, persons);
  const includeNames = options.includeNames ?? true;
  const includeEvents = options.includeEvents ?? true;
  const includeAttributes = options.includeAttributes ?? false;
  if (!includeNames && !includeEvents && !includeAttributes) {
    return applyAccountPrivacyToPersons(tx, personsWithAvatars);
  }

  const { db, projectId } = tx;
  const personIds = personsWithAvatars.map((item) => item.id);

  // Run sequentially on the transaction's single pg.Client connection rather
  // than Promise.all: PG executes them serially anyway, and sequential awaits
  // prevent cascading 25P02 aborted-transaction errors if one query fails.
  const nameRows = includeNames
    ? await db
        .select(personNameColumns)
        .from(personName)
        .where(
          and(
            eq(personName.projectId, projectId),
            inArray(personName.personId, personIds),
          ),
        )
        .orderBy(asc(personName.createdAt), asc(personName.id))
    : [];

  const personalEventRows = includeEvents
    ? await db
        .select(personEventColumns)
        .from(personEvent)
        .where(
          and(
            eq(personEvent.projectId, projectId),
            inArray(personEvent.personId, personIds),
          ),
        )
        .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt))
    : [];

  const attributeRows = includeAttributes
    ? await db
        .select(personAttributeColumns)
        .from(personAttribute)
        .where(
          and(
            eq(personAttribute.projectId, projectId),
            inArray(personAttribute.personId, personIds),
            inArray(personAttribute.kind, [
              ...NON_SENSITIVE_GRAPH_ATTRIBUTE_KINDS,
            ]),
          ),
        )
        .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt))
    : [];

  const coupleRelations = includeEvents
    ? await db
        .select({
          id: personRelation.id,
          fromPersonId: personRelation.fromPersonId,
          toPersonId: personRelation.toPersonId,
        })
        .from(personRelation)
        .where(
          and(
            eq(personRelation.projectId, projectId),
            inArray(personRelation.kind, ["spouse", "partner"]),
            or(
              inArray(personRelation.fromPersonId, personIds),
              inArray(personRelation.toPersonId, personIds),
            ),
          ),
        )
    : [];

  const coupleRelationIds = coupleRelations.map((r) => r.id);
  const relationEventRows =
    includeEvents && coupleRelationIds.length > 0
      ? await db
          .select(personEventColumns)
          .from(personEvent)
          .where(
            and(
              eq(personEvent.projectId, projectId),
              inArray(personEvent.relationId, coupleRelationIds),
            ),
          )
          .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt))
      : [];

  const namesByPerson = new Map<string, PersonNameView[]>();
  for (const row of nameRows) {
    const list = namesByPerson.get(row.personId) ?? [];
    list.push(row);
    namesByPerson.set(row.personId, list);
  }

  const personIdSet = new Set(personIds);
  const eventsByPerson = new Map<string, PersonEventView[]>();
  for (const row of personalEventRows) {
    if (!row.personId) continue;
    const list = eventsByPerson.get(row.personId) ?? [];
    list.push(mapEventRow(row));
    eventsByPerson.set(row.personId, list);
  }

  const relationEndpoints = new Map(
    coupleRelations.map((r) => [r.id, [r.fromPersonId, r.toPersonId] as const]),
  );
  for (const row of relationEventRows) {
    if (!row.relationId) continue;
    const endpoints = relationEndpoints.get(row.relationId);
    if (!endpoints) continue;
    const mapped = mapEventRow(row);
    for (const pid of endpoints) {
      if (!personIdSet.has(pid)) continue;
      const list = eventsByPerson.get(pid) ?? [];
      list.push(mapped);
      eventsByPerson.set(pid, list);
    }
  }

  const attributesByPerson = new Map<string, PersonAttributeDto[]>();
  for (const row of attributeRows) {
    const list = attributesByPerson.get(row.personId) ?? [];
    list.push(row);
    attributesByPerson.set(row.personId, list);
  }

  const hydrated = personsWithAvatars.map((item) => {
    const names = namesByPerson.get(item.id) ?? [];
    const rawEvents = eventsByPerson.get(item.id) ?? [];
    const events = tx.role ? filterVisibleItems(rawEvents, tx.role) : rawEvents;
    const rawAttributes = attributesByPerson.get(item.id) ?? [];
    // Fail-closed：缺少 tx.role 时按 viewer 过滤，避免漏传角色时放行 editors_only 属性。
    const attributes = filterVisibleItems(rawAttributes, tx.role ?? "viewer");
    const primary = names.find((name) => name.isPrimary);
    return {
      ...item,
      displayName: resolvePersonDisplayName(
        primary?.value,
        item.displayName,
        item.surname,
      ),
      ...(includeNames ? { names } : {}),
      ...(includeEvents ? { events } : {}),
      ...(includeAttributes ? { attributes } : {}),
    };
  });
  return applyAccountPrivacyToPersons(tx, hydrated);
}
