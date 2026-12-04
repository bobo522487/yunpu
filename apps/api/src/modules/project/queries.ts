import { authOrganization, project } from "@yunpu/db";
import type { ProjectRecord, ProjectStatus } from "@yunpu/shared";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import {
  parseTimestampUuidCursor,
  sliceCursorPage,
} from "../../lib/pagination";
import { isoTimestamp as timestamp } from "../../lib/sql";

export type { ProjectRecord };

export const projectColumns = {
  id: project.id,
  organizationId: project.organizationId,
  name: project.name,
  status: project.status,
  surname: project.surname,
  ancestor: project.ancestor,
  hallName: project.hallName,
  originText: project.originText,
  description: project.description,
  projectLevel: project.projectLevel,
  iconKey: project.iconKey,
  version: project.version,
  createdAt: timestamp(project.createdAt),
  updatedAt: timestamp(project.updatedAt),
};

export type { ProjectStatus };

export async function listProjects(
  db: TxDatabase,
  organizationId: string,
  options: { cursor?: string; limit: number },
): Promise<{ items: ProjectRecord[]; nextCursor: string | null }> {
  const conditions = [
    eq(project.organizationId, organizationId),
    isNull(project.deletedAt),
  ];
  if (options.cursor) {
    const { timestamp: updatedAt, id } = parseTimestampUuidCursor(
      options.cursor,
    );
    conditions.push(
      sql`(${project.updatedAt}, ${project.id}) < (${updatedAt}::timestamptz, ${id}::uuid)`,
    );
  }

  const rows = await db
    .select(projectColumns)
    .from(project)
    .where(and(...conditions))
    .orderBy(desc(project.updatedAt), desc(project.id))
    .limit(options.limit + 1);
  return sliceCursorPage(
    rows,
    options.limit,
    (last) => `${last.updatedAt}|${last.id}`,
  );
}

export async function getProject(
  db: TxDatabase,
  projectId: string,
): Promise<ProjectRecord | null> {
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
  hallName?: string;
  originText?: string;
  description?: string;
  projectLevel?: number;
  iconKey?: string;
};

export async function insertProject(
  db: TxDatabase,
  organizationId: string,
  values: CreateProjectValues,
): Promise<ProjectRecord> {
  const rows = await db
    .insert(project)
    .values({
      organizationId,
      name: values.name,
      status: values.status ?? "planning",
      surname: values.surname ?? null,
      ancestor: values.ancestor ?? null,
      hallName: values.hallName ?? null,
      originText: values.originText ?? null,
      description: values.description ?? null,
      projectLevel: values.projectLevel ?? 1,
      iconKey: values.iconKey ?? null,
    })
    .returning(projectColumns);
  return rows[0];
}

export type UpdateProjectValues = Omit<
  Partial<CreateProjectValues>,
  "surname" | "ancestor" | "hallName" | "originText" | "description" | "iconKey"
> & {
  surname?: string | null;
  ancestor?: string | null;
  hallName?: string | null;
  originText?: string | null;
  description?: string | null;
  iconKey?: string | null;
};

/** CAS：`version` 令牌不匹配返回 null（路由映射 VERSION_CONFLICT），不静默覆盖。 */
export async function casUpdateProject(
  db: TxDatabase,
  projectId: string,
  organizationId: string,
  expectedVersion: number,
  values: UpdateProjectValues,
): Promise<ProjectRecord | null> {
  const set: Record<string, unknown> = {
    version: sql`${project.version} + 1`,
    updatedAt: sql`clock_timestamp()`,
  };
  if (values.name !== undefined) set.name = values.name;
  if (values.status !== undefined) set.status = values.status;
  if (values.surname !== undefined) set.surname = values.surname;
  if (values.ancestor !== undefined) set.ancestor = values.ancestor;
  if (values.hallName !== undefined) set.hallName = values.hallName;
  if (values.originText !== undefined) set.originText = values.originText;
  if (values.description !== undefined) set.description = values.description;
  if (values.projectLevel !== undefined) set.projectLevel = values.projectLevel;
  if (values.iconKey !== undefined) set.iconKey = values.iconKey;

  const rows = await db
    .update(project)
    .set(set)
    .where(
      and(
        eq(project.id, projectId),
        eq(project.organizationId, organizationId),
        eq(project.version, expectedVersion),
        isNull(project.deletedAt),
      ),
    )
    .returning(projectColumns);
  return rows[0] ?? null;
}

export async function isOrganizationArchived(
  db: TxDatabase,
  organizationId: string,
): Promise<boolean> {
  const rows = await db
    .select({ metadata: authOrganization.metadata })
    .from(authOrganization)
    .where(eq(authOrganization.id, organizationId))
    .limit(1);
  const meta = rows[0]?.metadata;
  if (!meta) return false;
  try {
    const parsed = JSON.parse(meta) as { status?: string };
    return parsed.status === "archived";
  } catch {
    return false;
  }
}

/** 软删除家族（ADR-0076）：置 `deleted_at = now()`，不物理删除家谱数据。 */
export async function deleteProject(
  db: TxDatabase,
  projectId: string,
  organizationId: string,
): Promise<boolean> {
  const rows = await db
    .update(project)
    .set({
      deletedAt: sql`now()`,
      updatedAt: sql`clock_timestamp()`,
    })
    .where(
      and(
        eq(project.id, projectId),
        eq(project.organizationId, organizationId),
        isNull(project.deletedAt),
      ),
    )
    .returning({ id: project.id });
  return rows.length > 0;
}
