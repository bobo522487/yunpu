import {
  CENSUS_ANCHOR_RELATIONS,
  CENSUS_SUBMISSION_STATUSES,
  CENSUS_TASK_STATUSES,
  type CensusTaskFieldConfig,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";
import { lineage, person } from "./genealogy";
import { project } from "./tenant";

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

/** 采丁任务表（ADR-0079）：归属指定家族与谱系图，可选绑定锚点谱系人物。 */
export const censusTask = pgTable(
  "census_task",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    lineageId: uuid("lineage_id").notNull(),
    anchorPersonId: uuid("anchor_person_id"),
    code: text("code").notNull(),
    title: text("title").notNull(),
    status: text("status", { enum: CENSUS_TASK_STATUSES })
      .notNull()
      .default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    passcodeHash: text("passcode_hash"),
    fieldConfig: jsonb("field_config")
      .$type<CensusTaskFieldConfig>()
      .notNull()
      .default(sql`'{"collectIdCard":false}'::jsonb`),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => authUser.id, { onDelete: "restrict" }),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("uq_census_task_code").on(table.code),
    unique("uq_census_task_project_id").on(table.projectId, table.id),
    foreignKey({
      columns: [table.projectId, table.lineageId],
      foreignColumns: [lineage.projectId, lineage.id],
      name: "fk_census_task_lineage",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.anchorPersonId],
      foreignColumns: [person.projectId, person.id],
      name: "fk_census_task_anchor_person",
    }).onDelete("set null"),
    index("idx_census_task_project_updated").on(
      table.projectId,
      table.updatedAt,
    ),
    index("idx_census_task_project_lineage").on(
      table.projectId,
      table.lineageId,
    ),
    check(
      "ck_census_task_code_len",
      sql`char_length(${table.code}) BETWEEN 6 AND 32`,
    ),
    check("ck_census_task_title_not_blank", sql`btrim(${table.title}) <> ''`),
    check(
      "ck_census_task_status",
      sql`${table.status} IN ('active', 'paused', 'closed')`,
    ),
  ],
);

/** 采丁申报暂存表（ADR-0079）：宗亲扫码提交的整户结构化信息，经审核后入谱。 */
export const censusSubmission = pgTable(
  "census_submission",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    lineageId: uuid("lineage_id").notNull(),
    taskId: uuid("task_id").notNull(),
    submitterOpenid: text("submitter_openid").notNull(),
    submitterPhoneEnc: bytea("submitter_phone_enc"),
    submitterPhoneMasked: text("submitter_phone_masked"),
    relationToAnchor: text("relation_to_anchor", {
      enum: CENSUS_ANCHOR_RELATIONS,
    })
      .notNull()
      .default("child"),
    relationNote: text("relation_note"),
    householdPayload: jsonb("household_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    sensitivePayloadEnc: bytea("sensitive_payload_enc"),
    status: text("status", { enum: CENSUS_SUBMISSION_STATUSES })
      .notNull()
      .default("pending"),
    rejectReason: text("reject_reason"),
    reviewedBy: uuid("reviewed_by").references(() => authUser.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    resolvedPersonMap: jsonb("resolved_person_map")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt,
    updatedAt,
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.lineageId],
      foreignColumns: [lineage.projectId, lineage.id],
      name: "fk_census_submission_lineage",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId, table.taskId],
      foreignColumns: [censusTask.projectId, censusTask.id],
      name: "fk_census_submission_task",
    }).onDelete("cascade"),
    index("idx_census_submission_project_status_created").on(
      table.projectId,
      table.status,
      table.createdAt,
    ),
    index("idx_census_submission_task_status").on(table.taskId, table.status),
    index("idx_census_submission_openid_created").on(
      table.submitterOpenid,
      table.createdAt,
    ),
    check(
      "ck_census_submission_openid_not_blank",
      sql`btrim(${table.submitterOpenid}) <> ''`,
    ),
    check(
      "ck_census_submission_relation",
      sql`${table.relationToAnchor} IN ('child', 'grandchild', 'sibling', 'parent', 'self', 'other')`,
    ),
    check(
      "ck_census_submission_status",
      sql`${table.status} IN ('pending', 'approved', 'rejected', 'withdrawn')`,
    ),
  ],
);
