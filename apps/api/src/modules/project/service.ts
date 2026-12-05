import { projectMember } from "@yunpu/db";
import type { ProjectRecord } from "@yunpu/shared";
import { requireProjectAction } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { notFound, versionConflict } from "../../lib/errors";
import { getMyPersonBindingMapForProjects } from "../person-binding/service";
import {
  type CreateProjectValues,
  casUpdateProject,
  deleteProject,
  getProject,
  insertProject,
  type UpdateProjectValues,
} from "./queries";

export async function createProjectInTx(
  db: TxDatabase,
  userId: string,
  values: CreateProjectValues,
) {
  const projectId = await insertProject(db, values);
  await db.insert(projectMember).values({
    projectId,
    userId,
    role: "owner",
  });
  const created = await getProject(db, projectId);
  if (!created) throw notFound();
  return created;
}

export async function createProject(
  userId: string,
  values: CreateProjectValues,
): Promise<ProjectRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    const projectId = await insertProject(db, values);
    await db.insert(projectMember).values({
      projectId,
      userId,
      role: "owner",
    });
    const created = await getProject(db, projectId);
    if (!created) throw notFound();
    return {
      ...created,
      myRole: "owner",
      myBoundPerson: null,
      suggestedBindPerson: null,
    };
  });
}

export async function getProjectById(
  userId: string,
  projectId: string,
): Promise<ProjectRecord> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const access = await requireProjectAction(db, projectId, userId, "read");
    const existing = await getProject(db, projectId);
    if (!existing) throw notFound();
    const bindingMap = await getMyPersonBindingMapForProjects(db, userId, [
      projectId,
    ]);
    const binding = bindingMap.get(projectId);
    return {
      ...existing,
      myRole: access.role,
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
      expectedVersion,
      values,
    );
    if (!updated) {
      const current = await getProject(db, projectId);
      if (!current) throw notFound();
      throw versionConflict();
    }
    const bindingMap = await getMyPersonBindingMapForProjects(db, userId, [
      projectId,
    ]);
    const binding = bindingMap.get(projectId);
    return {
      ...updated,
      myRole: access.role,
      myBoundPerson: binding?.boundPerson ?? null,
      suggestedBindPerson: binding?.suggestedBindPerson ?? null,
    };
  });
}

export async function removeProject(
  userId: string,
  projectId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await requireProjectAction(db, projectId, userId, "delete_project");
    // Write the audit row while the project is still active: app.project_role()
    // stops seeing the project as soon as deleted_at is set.
    await recordAuditLog(db, {
      projectId,
      actorUserId: userId,
      action: "project.delete",
      entityType: "project",
      entityId: projectId,
      payload: { softDelete: true },
    });
    const deleted = await deleteProject(db, projectId);
    if (!deleted) throw notFound();
  });
}
