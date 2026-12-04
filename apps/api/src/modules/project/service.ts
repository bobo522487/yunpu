import { organization } from "@yunpu/db";
import { eq } from "drizzle-orm";
import {
  requireMember,
  requireOrgOrCollaboratorAccess,
  requireProjectMember,
} from "../../access";
import { canDeleteProjectByOrgRole } from "../../access-helpers";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { forbidden, notFound, versionConflict } from "../../lib/errors";
import { createLineageInTx } from "../lineage/service";
import {
  type CreateProjectValues,
  casUpdateProject,
  deleteProject,
  getProject,
  insertProject,
  listProjects,
  type ProjectRecord,
  type UpdateProjectValues,
} from "./queries";

export type { ProjectRecord };

export async function getProjectInTx(
  db: TxDatabase,
  projectId: string,
): Promise<ProjectRecord | null> {
  return getProject(db, projectId);
}

export async function createProjectInTx(
  db: TxDatabase,
  organizationId: string,
  values: CreateProjectValues,
  options?: { skipStarterLineage?: boolean },
): Promise<ProjectRecord> {
  const created = await insertProject(db, organizationId, values);
  const ancestorName = values.ancestor?.trim();
  if (!options?.skipStarterLineage && ancestorName) {
    await createLineageInTx(db, organizationId, created.id, {
      name: `${values.name}主谱系`,
      surname: values.surname,
      hallName: values.hallName,
      progenitor: ancestorName,
      seq: 0,
    });
  }
  return created;
}

export async function listProjectsForOrg(
  userId: string,
  organizationId: string,
  options: { cursor?: string; limit?: number },
): Promise<{ items: ProjectRecord[]; nextCursor: string | null }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    // 组织成员与单家族协作者均可访问；RLS 已将单家族协作者过滤为仅返回已授权家族（ADR-0075 Q2）。
    await requireOrgOrCollaboratorAccess(db, organizationId, userId);
    return listProjects(db, organizationId, {
      cursor: options.cursor,
      limit: options.limit ?? 50,
    });
  });
}

export async function createProject(
  userId: string,
  organizationId: string,
  values: CreateProjectValues,
): Promise<ProjectRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    // 仅组织核心成员（editor/admin）可新建家族，单家族协作者无权创建新家族（ADR-0075 Q5）。
    await requireMember(db, organizationId, userId, "editor");
    return createProjectInTx(db, organizationId, values);
  });
}

export async function getProjectById(
  userId: string,
  projectId: string,
): Promise<ProjectRecord> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const existing = await getProject(db, projectId);
    if (!existing) throw notFound();
    const access = await requireProjectMember(db, projectId, userId, null);
    const orgRows = await db
      .select({ status: organization.status })
      .from(organization)
      .where(eq(organization.id, access.organizationId))
      .limit(1);
    return {
      ...existing,
      myRole: access.role,
      isOrgAdmin: canDeleteProjectByOrgRole(access.orgRole),
      organizationStatus: orgRows[0]?.status,
    };
  });
}

export async function updateProject(
  userId: string,
  projectId: string,
  expectedVersion: number,
  values: UpdateProjectValues,
): Promise<ProjectRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectMember(db, projectId, userId, "editor");
    const updated = await casUpdateProject(
      db,
      projectId,
      access.organizationId,
      expectedVersion,
      values,
    );
    if (!updated) {
      throw versionConflict("项目已被他人修改，请刷新后重试");
    }
    return {
      ...updated,
      myRole: access.role,
      isOrgAdmin: canDeleteProjectByOrgRole(access.orgRole),
    };
  });
}

export async function removeProject(
  userId: string,
  projectId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectMember(db, projectId, userId, "admin");
    // ADR-0075 Q5：单家族管理员不可删除家族，仅组织管理员/所有者可删除。
    if (!canDeleteProjectByOrgRole(access.orgRole)) {
      throw forbidden("仅组织管理员可删除家族");
    }
    const deleted = await deleteProject(db, projectId, access.organizationId);
    if (!deleted) throw notFound();
  });
}
