import {
  requireMember,
  requireOrgOrCollaboratorAccess,
  requireProjectAction,
} from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { notFound, versionConflict } from "../../lib/errors";
import { createLineageInTx } from "../lineage/service";
import { getMyPersonBindingMapForProjects } from "../person-binding/service";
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
    // ADR-0076：仅本人组织管理者（owner/admin）可在组织下新建家族。
    await requireMember(db, organizationId, userId, "admin");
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
    const access = await requireProjectAction(db, projectId, userId, "read");
    const bindingMap = await getMyPersonBindingMapForProjects(db, userId, [
      projectId,
    ]);
    const binding = bindingMap.get(projectId);
    return {
      ...existing,
      myRole: access.role,
      isOrgAdmin: access.isOrgManager,
      organizationStatus: "active",
      myBoundPerson: binding?.boundPerson ?? null,
      suggestedBindPerson: binding?.suggestedBindPerson ?? null,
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
    const access = await requireProjectAction(db, projectId, userId, "write");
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
      isOrgAdmin: access.isOrgManager,
    };
  });
}

export async function removeProject(
  userId: string,
  projectId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    // ADR-0076：仅家族所有者（delete_project 动作）可软删家族，并同事务写入 project.delete 审计。
    const access = await requireProjectAction(
      db,
      projectId,
      userId,
      "delete_project",
    );
    const deleted = await deleteProject(db, projectId, access.organizationId);
    if (!deleted) throw notFound();
    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId: userId,
      action: "project.delete",
      entityType: "project",
      entityId: projectId,
    });
  });
}
