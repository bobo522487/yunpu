import {
  INVITE_KINDS,
  INVITE_STATUSES,
  JOIN_REQUEST_STATUSES,
  MEMBER_ROLES,
  ORGANIZATION_STATUSES,
  PROJECT_STATUSES,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

const createdAt = timestamp("created_at", { withTimezone: true })
  .notNull()
  .defaultNow();
const updatedAt = timestamp("updated_at", { withTimezone: true })
  .notNull()
  .defaultNow();

export const organization = pgTable(
  "organization",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    name: text("name").notNull(),
    status: text("status", { enum: ORGANIZATION_STATUSES })
      .notNull()
      .default("active"),
    ownerUserId: uuid("owner_user_id").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [index("idx_organization_owner").on(table.ownerUserId)],
);

export const organizationMember = pgTable(
  "organization_member",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "restrict" }),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index("idx_organization_member_user").on(table.userId),
  ],
);

export const project = pgTable(
  "project",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    status: text("status", { enum: PROJECT_STATUSES })
      .notNull()
      .default("planning"),
    surname: text("surname"),
    ancestor: text("ancestor"),
    hallName: text("hall_name"),
    originText: text("origin_text"),
    description: text("description"),
    projectLevel: smallint("project_level").notNull().default(1),
    iconKey: text("icon_key"),
    version: integer("version").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("uq_project_org_id").on(table.organizationId, table.id),
    index("idx_project_org_status").on(table.organizationId, table.status),
    check("ck_project_version_positive", sql`${table.version} > 0`),
    check(
      "ck_project_ancestor_not_blank",
      sql`${table.ancestor} IS NULL OR btrim(${table.ancestor}) <> ''`,
    ),
    check(
      "ck_project_icon_key_not_blank",
      sql`${table.iconKey} IS NULL OR btrim(${table.iconKey}) <> ''`,
    ),
  ],
);

export const projectMember = pgTable(
  "project_member",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("idx_project_member_user").on(table.userId),
    index("idx_project_member_org_user").on(table.organizationId, table.userId),
  ],
);

export const invite = pgTable(
  "invite",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").references(() => project.id, {
      onDelete: "cascade",
    }),
    kind: text("kind", { enum: INVITE_KINDS }).notNull().default("targeted"),
    email: text("email"),
    phone: text("phone"),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    tokenHash: bytea("token_hash").notNull(),
    status: text("status", { enum: INVITE_STATUSES })
      .notNull()
      .default("pending"),
    maxUses: integer("max_uses").default(1),
    usedCount: integer("used_count").notNull().default(0),
    requireApproval: boolean("require_approval").notNull().default(false),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => authUser.id, { onDelete: "restrict" }),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("uk_invite_token_hash").on(table.tokenHash),
    uniqueIndex("uq_invite_pending_email_org")
      .on(table.organizationId, table.email)
      .where(
        sql`status = 'pending' AND email IS NOT NULL AND project_id IS NULL`,
      ),
    uniqueIndex("uq_invite_pending_phone_org")
      .on(table.organizationId, table.phone)
      .where(
        sql`status = 'pending' AND phone IS NOT NULL AND project_id IS NULL`,
      ),
    uniqueIndex("uq_invite_pending_email_project")
      .on(table.projectId, table.email)
      .where(
        sql`status = 'pending' AND email IS NOT NULL AND project_id IS NOT NULL`,
      ),
    uniqueIndex("uq_invite_pending_phone_project")
      .on(table.projectId, table.phone)
      .where(
        sql`status = 'pending' AND phone IS NOT NULL AND project_id IS NOT NULL`,
      ),
    index("idx_invite_org_status").on(table.organizationId, table.status),
    index("idx_invite_project_status").on(table.projectId, table.status),
    index("idx_invite_invited_by").on(table.invitedBy),
  ],
);

export const organizationJoinRequest = pgTable(
  "organization_join_request",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").references(() => project.id, {
      onDelete: "cascade",
    }),
    inviteId: uuid("invite_id")
      .notNull()
      .references(() => invite.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    status: text("status", { enum: JOIN_REQUEST_STATUSES })
      .notNull()
      .default("pending"),
    note: text("note"),
    reviewedBy: uuid("reviewed_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("uq_join_request_pending_org_user")
      .on(table.organizationId, table.userId)
      .where(sql`status = 'pending' AND project_id IS NULL`),
    uniqueIndex("uq_join_request_pending_project_user")
      .on(table.projectId, table.userId)
      .where(sql`status = 'pending' AND project_id IS NOT NULL`),
    index("idx_join_request_org_status").on(
      table.organizationId,
      table.status,
      table.createdAt,
    ),
    index("idx_join_request_project_status").on(
      table.projectId,
      table.status,
      table.createdAt,
    ),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    organizationId: uuid("organization_id").notNull(),
    projectId: uuid("project_id"),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_audit_log_org_created").on(
      table.organizationId,
      table.createdAt,
    ),
    index("idx_audit_log_project_created").on(table.projectId, table.createdAt),
    index("idx_audit_log_entity").on(
      table.organizationId,
      table.entityType,
      table.entityId,
    ),
  ],
);
