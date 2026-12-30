import {
  INVITE_KINDS,
  INVITE_STATUSES,
  JOIN_REQUEST_STATUSES,
  MEMBER_INVITE_POLICIES,
  MEMBER_ROLES,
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

/** 家族表（ADR-0078：唯一顶层隔离单元，无 organization 层）。 */
export const project = pgTable(
  "project",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    name: text("name").notNull(),
    status: text("status", { enum: PROJECT_STATUSES })
      .notNull()
      .default("planning"),
    surname: text("surname"),
    ancestor: text("ancestor"),
    junwang: text("junwang"),
    hallName: text("hall_name"),
    generationWords: text("generation_words")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    originText: text("origin_text"),
    description: text("description"),
    projectLevel: smallint("project_level").notNull().default(1),
    iconKey: text("icon_key"),
    memberInvitePolicy: text("member_invite_policy", {
      enum: MEMBER_INVITE_POLICIES,
    })
      .notNull()
      .default("invite_only"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    index("idx_project_active_updated")
      .on(table.updatedAt, table.id)
      .where(sql`${table.deletedAt} IS NULL`),
    check("ck_project_version_positive", sql`${table.version} > 0`),
    check(
      "ck_project_ancestor_not_blank",
      sql`${table.ancestor} IS NULL OR btrim(${table.ancestor}) <> ''`,
    ),
    check(
      "ck_project_junwang_not_blank",
      sql`${table.junwang} IS NULL OR btrim(${table.junwang}) <> ''`,
    ),
    check(
      "ck_project_icon_key_not_blank",
      sql`${table.iconKey} IS NULL OR btrim(${table.iconKey}) <> ''`,
    ),
  ],
);

/**
 * 家族成员单表（ADR-0078）：
 * 唯一权限真相源，统一承载三角色 owner | editor | viewer。
 */
export const projectMember = pgTable(
  "project_member",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    role: text("role", { enum: MEMBER_ROLES }).notNull(),
    invitedBy: uuid("invited_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId] }),
    index("idx_project_member_user").on(table.userId),
    check(
      "ck_project_member_role",
      sql`${table.role} IN ('owner', 'admin', 'editor', 'viewer')`,
    ),
  ],
);

/** 家族级邀请凭证（ADR-0078：纯 project_id）。 */
export const invite = pgTable(
  "invite",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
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
    uniqueIndex("uq_invite_pending_email_project")
      .on(table.projectId, table.email)
      .where(sql`status = 'pending' AND email IS NOT NULL`),
    uniqueIndex("uq_invite_pending_phone_project")
      .on(table.projectId, table.phone)
      .where(sql`status = 'pending' AND phone IS NOT NULL`),
    index("idx_invite_project_status").on(table.projectId, table.status),
    index("idx_invite_invited_by").on(table.invitedBy),
  ],
);

/** 家族链接邀请的待审批加入申请（ADR-0078：由 organization_join_request 重命名）。 */
export const projectJoinRequest = pgTable(
  "project_join_request",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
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
    applicantProfile: jsonb("applicant_profile").$type<Record<
      string,
      unknown
    > | null>(),
    reviewedBy: uuid("reviewed_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("uq_join_request_pending_project_user")
      .on(table.projectId, table.userId)
      .where(sql`status = 'pending'`),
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
    index("idx_audit_log_project_created").on(table.projectId, table.createdAt),
    index("idx_audit_log_entity").on(table.entityType, table.entityId),
  ],
);

export const familyActivity = pgTable(
  "family_activity",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: [
        "book_published",
        "article_published",
        "newborn_added",
        "person_added",
        "member_joined",
        "gedcom_imported",
      ] as const,
    }).notNull(),
    lineageId: uuid("lineage_id"),
    targetPersonId: uuid("target_person_id"),
    targetBookId: uuid("target_book_id"),
    targetEditionId: uuid("target_edition_id"),
    actorUserId: uuid("actor_user_id"),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_family_activity_project_created").on(
      table.projectId,
      table.createdAt,
    ),
  ],
);

export const reminderSubscription = pgTable(
  "reminder_subscription",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    channel: text("channel", {
      enum: ["calendar", "activity"] as const,
    }).notNull(),
    templateId: text("template_id").notNull(),
    wechatOpenid: text("wechat_openid").notNull(),
    remainingQuota: integer("remaining_quota").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_reminder_subscription_project_user_channel").on(
      table.projectId,
      table.userId,
      table.channel,
    ),
  ],
);

export const reminderDispatchLog = pgTable(
  "reminder_dispatch_log",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    channel: text("channel", {
      enum: ["calendar", "activity"] as const,
    }).notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status", {
      enum: ["pending", "sent", "skipped", "failed"] as const,
    }).notNull(),
    wechatErrcode: integer("wechat_errcode"),
    errorMessage: text("error_message"),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_reminder_dispatch_dedupe").on(
      table.projectId,
      table.userId,
      table.channel,
      table.dedupeKey,
    ),
  ],
);
export const familyAnnouncement = pgTable(
  "family_announcement",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    isPinned: boolean("is_pinned").notNull().default(false),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_family_announcement_project_pin_created").on(
      table.projectId,
      table.isPinned,
      table.createdAt,
    ),
  ],
);

export const reminderPersonSubscription = pgTable(
  "reminder_person_subscription",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    personId: uuid("person_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_reminder_person_sub").on(
      table.projectId,
      table.userId,
      table.personId,
    ),
    index("idx_reminder_person_sub_project_user").on(
      table.projectId,
      table.userId,
      table.createdAt,
    ),
  ],
);

export const reminderPersonSubscriptionState = pgTable(
  "reminder_person_subscription_state",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    wufuSeededAt: timestamp("wufu_seeded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userId] })],
);

export const reminderReadState = pgTable(
  "reminder_read_state",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    lastReadAt: timestamp("last_read_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userId] })],
);
