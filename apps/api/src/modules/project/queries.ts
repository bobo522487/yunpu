import { randomUUID } from "node:crypto";
import { project } from "@yunpu/db";
import type {
  MemberInvitePolicy,
  PartialFamilyLayoutConfigInput,
  ProjectRecord,
  ProjectStatus,
} from "@yunpu/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { isoTimestamp as timestamp } from "../../lib/sql";

export type { ProjectRecord, ProjectStatus };

export const projectColumns = {
  id: project.id,
  name: project.name,
  status: project.status,
  surname: project.surname,
  ancestor: project.ancestor,
  junwang: project.junwang,
  hallName: project.hallName,
  generationWords: project.generationWords,
  originText: project.originText,
  description: project.description,
  projectLevel: project.projectLevel,
  iconKey: project.iconKey,
  memberInvitePolicy: project.memberInvitePolicy,
  version: project.version,
  createdAt: timestamp(project.createdAt),
  updatedAt: timestamp(project.updatedAt),
};

export type ProjectRow = Omit<
  ProjectRecord,
  "myRole" | "myBoundPerson" | "suggestedBindPerson"
>;

export async function getProject(
  db: TxDatabase,
  projectId: string,
): Promise<ProjectRow | null> {
  const rows = await db
    .select(projectColumns)
    .from(project)
    .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export type CreateProjectValues = {
  name: string;
  status?: ProjectStatus;
  surname?: string;
  ancestor?: string;
  junwang?: string;
  hallName?: string;
  generationWords?: string[];
  originText?: string;
  description?: string;
  projectLevel?: number;
  iconKey?: string;
  initialLayoutConfig?: PartialFamilyLayoutConfigInput;
};

/**
 * 先在应用层生成 id 再插入，避免 INSERT ... RETURNING 触发 project 的 SELECT RLS：
 * 新家族的 owner project_member 行要在插入之后才写入， RETURNING 此时会被
 * tenant_select(app.project_role(id) IS NOT NULL) 拒绝（42501）。
 * 调用方需在插入 project_member 后用 getProject 读取整行。
 */
export async function insertProject(
  db: TxDatabase,
  values: CreateProjectValues,
): Promise<string> {
  const id = randomUUID();
  await db.insert(project).values({
    id,
    name: values.name,
    status: values.status ?? "planning",
    surname: values.surname ?? null,
    ancestor: values.ancestor ?? null,
    junwang: values.junwang ?? null,
    hallName: values.hallName ?? null,
    generationWords: values.generationWords ?? [],
    originText: values.originText ?? null,
    description: values.description ?? null,
    projectLevel: values.projectLevel ?? 1,
    iconKey: values.iconKey ?? null,
  });
  return id;
}

export type UpdateProjectValues = Omit<
  Partial<CreateProjectValues>,
  | "surname"
  | "ancestor"
  | "junwang"
  | "hallName"
  | "originText"
  | "description"
  | "iconKey"
  | "initialLayoutConfig"
> & {
  surname?: string | null;
  ancestor?: string | null;
  junwang?: string | null;
  hallName?: string | null;
  originText?: string | null;
  description?: string | null;
  iconKey?: string | null;
  memberInvitePolicy?: MemberInvitePolicy;
};

/** CAS：`version` 令牌不匹配返回 null（路由映射 VERSION_CONFLICT），不静默覆盖。 */
export async function casUpdateProject(
  db: TxDatabase,
  projectId: string,
  expectedVersion: number,
  values: UpdateProjectValues,
): Promise<ProjectRow | null> {
  const set: Record<string, unknown> = {
    version: sql`${project.version} + 1`,
    updatedAt: sql`clock_timestamp()`,
  };
  if (values.name !== undefined) set.name = values.name;
  if (values.status !== undefined) set.status = values.status;
  if (values.surname !== undefined) set.surname = values.surname;
  if (values.ancestor !== undefined) set.ancestor = values.ancestor;
  if (values.junwang !== undefined) set.junwang = values.junwang;
  if (values.hallName !== undefined) set.hallName = values.hallName;
  if (values.generationWords !== undefined) {
    set.generationWords = values.generationWords;
  }
  if (values.originText !== undefined) set.originText = values.originText;
  if (values.description !== undefined) set.description = values.description;
  if (values.projectLevel !== undefined) set.projectLevel = values.projectLevel;
  if (values.iconKey !== undefined) set.iconKey = values.iconKey;
  if (values.memberInvitePolicy !== undefined) {
    set.memberInvitePolicy = values.memberInvitePolicy;
  }

  const rows = await db
    .update(project)
    .set(set)
    .where(
      and(
        eq(project.id, projectId),
        eq(project.version, expectedVersion),
        isNull(project.deletedAt),
      ),
    )
    .returning(projectColumns);
  return rows[0] ?? null;
}

/** 软删除家族（ADR-0076 / ADR-0078）：置 `deleted_at = now()`，不物理删除家谱数据。 */
export async function deleteProject(
  db: TxDatabase,
  projectId: string,
): Promise<boolean> {
  // A direct UPDATE cannot satisfy RLS: tenant_select deliberately hides rows
  // once deleted_at is set. The SECURITY DEFINER helper performs the soft delete.
  const executed = await db.execute(sql`
    SELECT app.soft_delete_project(${projectId}::uuid) AS deleted
  `);
  const rows = (executed as unknown as { rows: { deleted: boolean }[] }).rows;
  return rows[0]?.deleted === true;
}
