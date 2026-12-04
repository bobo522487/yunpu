import {
  type CropRectInput,
  DATA_ORIGINS,
  FOLDER_KINDS,
  type GenealogyDateInput,
  type GenealogyPlaceInput,
  MEDIA_IMAGE_MIME_TYPES,
  MEDIA_LINK_ROLES,
  MEDIA_LINK_TARGET_TYPES,
  MEDIA_NAMESPACES,
  PERSON_ADDRESS_KINDS,
  PERSON_ATTRIBUTE_KINDS,
  PERSON_BINDING_VERIFICATION_METHODS,
  PERSON_EVENT_TYPES,
  PERSON_NAME_KINDS,
  PERSON_SEXES,
  type PersonEventMetadataInput,
  RELATION_KINDS,
  VISIBILITY_LEVELS,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authOrganization, authUser } from "./auth";
import { project } from "./tenant";

const createdAt = timestamp("created_at", { withTimezone: true })
  .notNull()
  .defaultNow();
const updatedAt = timestamp("updated_at", { withTimezone: true })
  .notNull()
  .defaultNow();

const ltree = customType<{ data: string; driverData: string }>({
  dataType() {
    return "ltree";
  },
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const folder = pgTable(
  "folder",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    kind: text("kind", { enum: FOLDER_KINDS }).notNull().default("lineage"),
    name: text("name").notNull(),
    seq: integer("seq").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.id], name: "pk_folder" }),
    unique("uq_folder_project_kind_id").on(
      table.projectId,
      table.kind,
      table.id,
    ),
    uniqueIndex("uq_folder_project_kind_name").on(
      table.projectId,
      table.kind,
      table.name,
    ),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_folder_project",
    }).onDelete("cascade"),
    check(
      "ck_folder_kind",
      sql`${table.kind} IN ('lineage', 'article', 'book', 'media')`,
    ),
    check("ck_folder_name_not_blank", sql`btrim(${table.name}) <> ''`),
    check("ck_folder_seq_non_negative", sql`${table.seq} >= 0`),
    index("idx_folder_org_project").on(table.organizationId, table.projectId),
    index("idx_folder_project_kind").on(table.projectId, table.kind),
  ],
);

export const lineage = pgTable(
  "lineage",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    folderKind: text("folder_kind", { enum: FOLDER_KINDS })
      .notNull()
      .generatedAlwaysAs(sql`'lineage'`),
    folderId: uuid("folder_id"),
    name: text("name").notNull(),
    surname: text("surname"),
    hallName: text("hall_name"),
    progenitor: text("progenitor"),
    region: jsonb("region").$type<GenealogyPlaceInput>(),
    seq: integer("seq").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.id], name: "pk_lineage" }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_lineage_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.folderKind, table.folderId],
      foreignColumns: [folder.projectId, folder.kind, folder.id],
      name: "fk_lineage_folder",
    }).onDelete("set null"),
    check("ck_lineage_name_not_blank", sql`btrim(${table.name}) <> ''`),
    check(
      "ck_lineage_surname_not_blank",
      sql`${table.surname} IS NULL OR btrim(${table.surname}) <> ''`,
    ),
    check(
      "ck_lineage_hall_name_not_blank",
      sql`${table.hallName} IS NULL OR btrim(${table.hallName}) <> ''`,
    ),
    check(
      "ck_lineage_progenitor_not_blank",
      sql`${table.progenitor} IS NULL OR btrim(${table.progenitor}) <> ''`,
    ),
    check("ck_lineage_seq_non_negative", sql`${table.seq} >= 0`),
    check("ck_lineage_version_positive", sql`${table.version} > 0`),
    index("idx_lineage_org_project").on(table.organizationId, table.projectId),
    index("idx_lineage_project_folder").on(table.projectId, table.folderId),
  ],
);

export const mediaAsset = pgTable(
  "media_asset",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    namespace: text("namespace", { enum: MEDIA_NAMESPACES })
      .notNull()
      .default("projects"),
    folderId: uuid("folder_id"),
    folderKind: text("folder_kind", { enum: FOLDER_KINDS })
      .notNull()
      .default("media"),
    objectKey: text("object_key").notNull(),
    mimeType: text("mime_type", { enum: MEDIA_IMAGE_MIME_TYPES }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    sha256: text("sha256"),
    title: text("title"),
    caption: text("caption"),
    takenAt: jsonb("taken_at").$type<GenealogyDateInput>(),
    takenPlace: jsonb("taken_place").$type<GenealogyPlaceInput>(),
    visibility: text("visibility", { enum: VISIBILITY_LEVELS })
      .notNull()
      .default("clan"),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_media_asset",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_media_asset_project",
    }).onDelete("cascade"),
    uniqueIndex("uq_media_asset_project_sha256")
      .on(table.projectId, table.sha256)
      .where(sql`sha256 IS NOT NULL`),
    check(
      "ck_media_asset_namespace",
      sql`${table.namespace} IN ('projects', 'article-assets')`,
    ),
    check(
      "ck_media_asset_mime_type",
      sql`${table.mimeType} IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')`,
    ),
    check("ck_media_asset_size_non_negative", sql`${table.sizeBytes} >= 0`),
    check(
      "ck_media_asset_visibility",
      sql`${table.visibility} IN ('public', 'clan', 'editors_only')`,
    ),
    foreignKey({
      columns: [table.projectId, table.folderKind, table.folderId],
      foreignColumns: [folder.projectId, folder.kind, folder.id],
      name: "fk_media_asset_folder",
    }).onDelete("set null"),
    check("ck_media_asset_folder_kind", sql`${table.folderKind} = 'media'`),
    index("idx_media_asset_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_media_asset_project_namespace_folder").on(
      table.projectId,
      table.namespace,
      table.folderId,
    ),
  ],
);

export const person = pgTable(
  "person",
  {
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    projectId: uuid("project_id").notNull(),
    lineageId: uuid("lineage_id").notNull(),
    sex: text("sex", { enum: PERSON_SEXES }).notNull().default("unknown"),
    surname: text("surname"),
    /** Read-only derived index, synced from the primary person_name in the same transaction. */
    displayName: text("display_name").notNull().default(""),
    birthYear: integer("birth_year"),
    deathYear: integer("death_year"),
    isLiving: boolean("is_living").notNull().default(true),
    privacyLevel: text("privacy_level", { enum: VISIBILITY_LEVELS })
      .notNull()
      .default("clan"),
    generationWord: text("generation_word"),
    relationTitle: text("relation_title"),
    biography: text("biography"),
    notes: text("notes"),
    avatarKey: text("avatar_key"),
    avatarAssetId: uuid("avatar_asset_id"),
    mergedIntoId: uuid("merged_into_id"),
    extras: jsonb("extras").$type<Record<string, unknown>>(),
    version: integer("version").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.id], name: "pk_person" }),
    uniqueIndex("uq_person_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.lineageId],
      foreignColumns: [lineage.projectId, lineage.id],
      name: "fk_person_lineage",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.avatarAssetId],
      foreignColumns: [mediaAsset.projectId, mediaAsset.id],
      name: "fk_person_avatar_asset",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.projectId, table.mergedIntoId],
      foreignColumns: [table.projectId, table.id],
      name: "fk_person_merged_into",
    }).onDelete("set null"),
    check(
      "ck_person_sex",
      sql`${table.sex} IN ('male', 'female', 'unknown', 'other')`,
    ),
    check(
      "ck_person_privacy_level",
      sql`${table.privacyLevel} IN ('public', 'clan', 'editors_only')`,
    ),
    check(
      "ck_person_not_self_merged",
      sql`${table.mergedIntoId} IS NULL OR ${table.mergedIntoId} <> ${table.id}`,
    ),
    check(
      "ck_person_surname_not_blank",
      sql`${table.surname} IS NULL OR btrim(${table.surname}) <> ''`,
    ),
    check("ck_person_version_positive", sql`${table.version} > 0`),
    check(
      "ck_person_life_years",
      sql`(${table.deathYear} IS NULL OR ${table.isLiving} = false) AND (${table.birthYear} IS NULL OR ${table.deathYear} IS NULL OR ${table.deathYear} >= ${table.birthYear})`,
    ),
    index("idx_person_org_project").on(table.organizationId, table.projectId),
    index("idx_person_project_lineage").on(table.projectId, table.lineageId),
    index("idx_person_project_surname")
      .on(table.projectId, table.surname)
      .where(sql`surname IS NOT NULL`),
  ],
);

export const personName = pgTable(
  "person_name",
  {
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    projectId: uuid("project_id").notNull(),
    personId: uuid("person_id").notNull(),
    kind: text("kind", { enum: PERSON_NAME_KINDS }).notNull(),
    value: text("value").notNull(),
    surname: text("surname"),
    romanizedSurname: text("romanized_surname"),
    romanizedName: text("romanized_name"),
    romanizedSuffix: text("romanized_suffix"),
    label: text("label"),
    isPrimary: boolean("is_primary").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_person_name",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_name_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_name_person",
    }).onDelete("cascade"),
    uniqueIndex("uq_person_name_kind_value").on(
      table.projectId,
      table.personId,
      table.kind,
      table.value,
    ),
    uniqueIndex("uq_person_name_primary")
      .on(table.projectId, table.personId)
      .where(sql`is_primary`),
    check(
      "ck_person_name_kind",
      sql`${table.kind} IN ('formal', 'courtesy', 'art', 'milk', 'genealogy', 'posthumous', 'former', 'other')`,
    ),
    check("ck_person_name_value_not_blank", sql`btrim(${table.value}) <> ''`),
    check("ck_person_name_sort_order", sql`${table.sortOrder} >= 0`),
    index("idx_person_name_org_project").on(
      table.organizationId,
      table.projectId,
    ),
  ],
);

export const personAttribute = pgTable(
  "person_attribute",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    personId: uuid("person_id").notNull(),
    kind: text("kind", { enum: PERSON_ATTRIBUTE_KINDS }).notNull(),
    label: text("label"),
    valuePlain: text("value_plain"),
    valueEncrypted: bytea("value_encrypted"),
    valueHash: text("value_hash"),
    visibility: text("visibility", { enum: VISIBILITY_LEVELS })
      .notNull()
      .default("clan"),
    origin: text("origin", { enum: DATA_ORIGINS })
      .notNull()
      .default("asserted"),
    validPeriod: jsonb("valid_period").$type<GenealogyDateInput>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_person_attribute",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_attribute_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_attribute_person",
    }).onDelete("cascade"),
    uniqueIndex("uq_person_attribute_hash")
      .on(table.projectId, table.kind, table.valueHash)
      .where(sql`value_hash IS NOT NULL`),
    check(
      "ck_person_attribute_kind",
      sql`${table.kind} IN ('id_card', 'passport', 'phone', 'wechat', 'email', 'ethnicity', 'religion', 'occupation', 'education_level', 'clan_code', 'custom')`,
    ),
    check(
      "ck_person_attribute_custom_label",
      sql`${table.kind} <> 'custom' OR btrim(coalesce(${table.label}, '')) <> ''`,
    ),
    check(
      "ck_person_attribute_sensitive_encrypted",
      sql`${table.kind} NOT IN ('id_card', 'passport') OR (${table.valueEncrypted} IS NOT NULL AND ${table.valueHash} IS NOT NULL AND ${table.visibility} = 'editors_only')`,
    ),
    check(
      "ck_person_attribute_visibility",
      sql`${table.visibility} IN ('public', 'clan', 'editors_only')`,
    ),
    check(
      "ck_person_attribute_origin",
      sql`${table.origin} IN ('asserted', 'imported', 'inferred')`,
    ),
    check("ck_person_attribute_sort_order", sql`${table.sortOrder} >= 0`),
    index("idx_person_attribute_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_person_attribute_project_person").on(
      table.projectId,
      table.personId,
    ),
  ],
);

export const personAddress = pgTable(
  "person_address",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    personId: uuid("person_id").notNull(),
    kind: text("kind", { enum: PERSON_ADDRESS_KINDS }).notNull(),
    place: jsonb("place").$type<GenealogyPlaceInput>(),
    streetLine: text("street_line"),
    postalCode: text("postal_code"),
    isPrimary: boolean("is_primary").notNull().default(false),
    visibility: text("visibility", { enum: VISIBILITY_LEVELS })
      .notNull()
      .default("editors_only"),
    validFrom: jsonb("valid_from").$type<GenealogyDateInput>(),
    validTo: jsonb("valid_to").$type<GenealogyDateInput>(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_person_address",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_address_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_address_person",
    }).onDelete("cascade"),
    uniqueIndex("uq_person_address_primary_kind")
      .on(table.projectId, table.personId, table.kind)
      .where(sql`is_primary`),
    check(
      "ck_person_address_kind",
      sql`${table.kind} IN ('current', 'hukou', 'ancestral', 'mailing', 'work', 'other')`,
    ),
    check(
      "ck_person_address_visibility",
      sql`${table.visibility} IN ('public', 'clan', 'editors_only')`,
    ),
    check("ck_person_address_sort_order", sql`${table.sortOrder} >= 0`),
    index("idx_person_address_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_person_address_project_person").on(
      table.projectId,
      table.personId,
    ),
  ],
);

export const personRelation = pgTable(
  "person_relation",
  {
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    projectId: uuid("project_id").notNull(),
    fromPersonId: uuid("from_person_id").notNull(),
    toPersonId: uuid("to_person_id").notNull(),
    kind: text("kind", { enum: RELATION_KINDS }).notNull(),
    fromRoleLabel: text("from_role_label"),
    toRoleLabel: text("to_role_label"),
    sortOrder: integer("sort_order"),
    isPrimary: boolean("is_primary").notNull().default(false),
    note: text("note"),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_person_relation",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_relation_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.fromPersonId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_relation_from",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.toPersonId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_relation_to",
    }).onDelete("cascade"),
    uniqueIndex("uk_person_relation_kind").on(
      table.projectId,
      table.fromPersonId,
      table.toPersonId,
      table.kind,
    ),
    check(
      "ck_person_relation_not_self",
      sql`${table.fromPersonId} <> ${table.toPersonId}`,
    ),
    check(
      "ck_person_relation_kind",
      sql`${table.kind} IN (
        'biological_parent', 'adoptive_parent', 'ritual_heir',
        'step_parent', 'foster_parent', 'spouse', 'partner'
      )`,
    ),
    check(
      "ck_person_relation_symmetric_order",
      sql`${table.kind} NOT IN ('spouse', 'partner') OR ${table.fromPersonId} < ${table.toPersonId}`,
    ),
    check(
      "ck_person_relation_from_role_not_blank",
      sql`${table.fromRoleLabel} IS NULL OR btrim(${table.fromRoleLabel}) <> ''`,
    ),
    check(
      "ck_person_relation_to_role_not_blank",
      sql`${table.toRoleLabel} IS NULL OR btrim(${table.toRoleLabel}) <> ''`,
    ),
    check(
      "ck_person_relation_sort_order",
      sql`${table.sortOrder} IS NULL OR ${table.sortOrder} >= 0`,
    ),
    check(
      "ck_person_relation_primary_kind",
      sql`NOT ${table.isPrimary} OR ${table.kind} IN ('biological_parent', 'adoptive_parent', 'ritual_heir')`,
    ),
    uniqueIndex("uq_person_relation_primary_parent")
      .on(table.projectId, table.toPersonId)
      .where(sql`is_primary`),
    index("idx_person_relation_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_person_relation_from").on(
      table.projectId,
      table.fromPersonId,
      table.kind,
    ),
    index("idx_person_relation_to").on(
      table.projectId,
      table.toPersonId,
      table.kind,
    ),
  ],
);

export const lineageProjection = pgTable(
  "lineage_projection",
  {
    organizationId: uuid("organization_id").notNull(),
    projectId: uuid("project_id").notNull(),
    personId: uuid("person_id").notNull(),
    primaryPath: ltree("primary_path").notNull(),
    generation: integer("generation").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.personId],
      name: "pk_lineage_projection",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_lineage_projection_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_lineage_projection_person",
    }).onDelete("cascade"),
    // text_pattern_ops index idx_lineage_projection_path_text on (project_id, primary_path::text) is created in SQL migration 0018.
    index("idx_lineage_projection_org_project").on(
      table.organizationId,
      table.projectId,
    ),
  ],
);

export const personEvent = pgTable(
  "person_event",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    personId: uuid("person_id"),
    relationId: uuid("relation_id"),
    type: text("type", { enum: PERSON_EVENT_TYPES }).notNull(),
    subType: text("sub_type"),
    structuredDate: jsonb("structured_date").$type<GenealogyDateInput>(),
    sortDate: date("sort_date", { mode: "string" }),
    structuredPlace: jsonb("structured_place").$type<GenealogyPlaceInput>(),
    description: text("description"),
    metadata: jsonb("metadata").$type<PersonEventMetadataInput>(),
    visibility: text("visibility", { enum: VISIBILITY_LEVELS })
      .notNull()
      .default("clan"),
    origin: text("origin", { enum: DATA_ORIGINS })
      .notNull()
      .default("asserted"),
    extras: jsonb("extras").$type<Record<string, unknown>>(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_person_event",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_person_event_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_person_event_person",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.relationId],
      foreignColumns: [personRelation.projectId, personRelation.id],
      name: "fk_person_event_relation",
    }).onDelete("cascade"),
    check(
      "ck_person_event_type",
      sql`${table.type} IN (
        'birth', 'death', 'burial', 'cremation', 'adoption', 'baptism',
        'education', 'graduation', 'degree',
        'career', 'military_service', 'retirement',
        'residence', 'emigration', 'immigration', 'census', 'will',
        'engagement', 'marriage', 'divorce', 'annulment', 'other'
      )`,
    ),
    check(
      "ck_person_event_owner_xor",
      sql`(${table.personId} IS NOT NULL) <> (${table.relationId} IS NOT NULL)`,
    ),
    check(
      "ck_person_event_type_owner",
      sql`(${table.type} IN ('engagement', 'marriage', 'divorce', 'annulment') AND ${table.relationId} IS NOT NULL) OR (${table.type} NOT IN ('engagement', 'marriage', 'divorce', 'annulment') AND ${table.personId} IS NOT NULL)`,
    ),
    check(
      "ck_person_event_visibility",
      sql`${table.visibility} IN ('public', 'clan', 'editors_only')`,
    ),
    check(
      "ck_person_event_origin",
      sql`${table.origin} IN ('asserted', 'imported', 'inferred')`,
    ),
    check("ck_person_event_sort_order", sql`${table.sortOrder} >= 0`),
    uniqueIndex("uq_person_event_singleton_vital")
      .on(table.projectId, table.personId, table.type)
      .where(
        sql`person_id IS NOT NULL AND type IN ('birth', 'death', 'burial', 'cremation')`,
      ),
    index("idx_person_event_project_person").on(
      table.projectId,
      table.personId,
    ),
    index("idx_person_event_project_relation")
      .on(table.projectId, table.relationId)
      .where(sql`relation_id IS NOT NULL`),
    index("idx_person_event_project_sort_date")
      .on(table.projectId, table.sortDate)
      .where(sql`sort_date IS NOT NULL`),
  ],
);

export const mediaLink = pgTable(
  "media_link",
  {
    projectId: uuid("project_id").notNull(),
    id: uuid("id").notNull().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    targetType: text("target_type", {
      enum: MEDIA_LINK_TARGET_TYPES,
    }).notNull(),
    targetId: uuid("target_id").notNull(),
    role: text("role", { enum: MEDIA_LINK_ROLES }).notNull().default("gallery"),
    cropRect: jsonb("crop_rect").$type<CropRectInput>(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.id],
      name: "pk_media_link",
    }),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_media_link_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.assetId],
      foreignColumns: [mediaAsset.projectId, mediaAsset.id],
      name: "fk_media_link_asset",
    }).onDelete("cascade"),
    uniqueIndex("uq_media_link_person_avatar")
      .on(table.projectId, table.targetId)
      .where(sql`target_type = 'person' AND role = 'avatar'`),
    check(
      "ck_media_link_target_type",
      sql`${table.targetType} IN ('person', 'person_event', 'person_relation')`,
    ),
    check(
      "ck_media_link_role",
      sql`${table.role} IN ('avatar', 'gallery', 'document', 'tombstone')`,
    ),
    check("ck_media_link_sort_order", sql`${table.sortOrder} >= 0`),
    index("idx_media_link_org_project").on(
      table.organizationId,
      table.projectId,
    ),
    index("idx_media_link_target").on(
      table.projectId,
      table.targetType,
      table.targetId,
    ),
  ],
);

/**
 * 账号绑定谱系人物表（ADR-0077）：
 * 独立于 project_member，覆盖 owner / admin / editor / viewer 全角色，
 * 同一家族内严格 1 对 1（PK(project_id, user_id) + UNIQUE(project_id, person_id)）。
 */
export const projectPersonBinding = pgTable(
  "project_person_binding",
  {
    projectId: uuid("project_id").notNull(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => authOrganization.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    verificationMethod: text("verification_method", {
      enum: PERSON_BINDING_VERIFICATION_METHODS,
    })
      .notNull()
      .default("direct"),
    boundBy: uuid("bound_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.userId],
      name: "pk_project_person_binding",
    }),
    uniqueIndex("uq_project_person_binding_person").on(
      table.projectId,
      table.personId,
    ),
    foreignKey({
      columns: [table.organizationId, table.projectId],
      foreignColumns: [project.organizationId, project.id],
      name: "fk_project_person_binding_project",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.personId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_project_person_binding_person",
    }).onDelete("cascade"),
    check(
      "ck_project_person_binding_verification_method",
      sql`${table.verificationMethod} IN ('direct', 'sms_phone')`,
    ),
    index("idx_project_person_binding_user").on(table.userId),
    index("idx_project_person_binding_org_user").on(
      table.organizationId,
      table.userId,
    ),
  ],
);
