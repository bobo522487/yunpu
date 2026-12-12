import {
  CENSUS_TASK_STATUSES,
  type CensusTaskFieldConfig,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";
import { lineage, person } from "./genealogy";
import { project } from "./tenant";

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
    lineageId: uuid("lineage_id")
      .notNull()
      .references(() => lineage.id, { onDelete: "cascade" }),
    anchorPersonId: uuid("anchor_person_id").references(() => person.id, {
      onDelete: "set null",
    }),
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
    index("idx_census_task_project_updated").on(
      table.projectId,
      table.updatedAt,
    ),
    index("idx_census_task_project_lineage").on(
      table.projectId,
      table.lineageId,
    ),
    check("ck_census_task_title_not_blank", sql`btrim(${table.title}) <> ''`),
  ],
);
