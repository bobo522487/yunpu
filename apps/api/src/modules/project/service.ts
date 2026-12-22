import { projectMember } from "@yunpu/db";
import {
  composeBookLayoutConfig,
  extractFamilyLayoutConfig,
  type ProjectRecord,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { forbidden, notFound, versionConflict } from "../../lib/errors";
import { getMyPersonBindingMapForProjects } from "../person-binding/service";
import { initFamilyLayoutConfigInTx } from "./layout-config";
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
  await initFamilyLayoutConfigInTx(
    db,
    projectId,
    userId,
    values.initialLayoutConfig,
  );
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
    await initFamilyLayoutConfigInTx(
      db,
      projectId,
      userId,
      values.initialLayoutConfig,
    );
    const created = await getProject(db, projectId);
    if (!created) throw notFound();
    const normalizedLayout = extractFamilyLayoutConfig(
      values.initialLayoutConfig,
    );
    return {
      ...created,
      myRole: "owner",
      myBoundPerson: null,
      suggestedBindPerson: null,
      latestBookCover: {
        bookName: created.name,
        hallName: created.hallName ?? "",
        compilationDate: "",
        layoutConfig: composeBookLayoutConfig(
          normalizedLayout,
          {},
          1,
        ) as unknown as Record<string, unknown>,
      },
    };
  });
}

export async function getProjectById(
  userId: string,
  projectId: string,
): Promise<ProjectRecord> {
  return withProjectAction(userId, projectId, "read", async ({ db, role }) => {
    const existing = await getProject(db, projectId);
    if (!existing) throw notFound();
    const bindingMap = await getMyPersonBindingMapForProjects(db, userId, [
      projectId,
    ]);
    const binding = bindingMap.get(projectId);
    return {
      ...existing,
      myRole: role,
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
  return withProjectAction(
    userId,
    projectId,
    "manage_members",
    async ({ db, role }) => {
      if (
        values.memberInvitePolicy !== undefined &&
        role !== "owner" &&
        role !== "admin"
      ) {
        throw forbidden("仅家族所有者或管理者可修改成员邀请策略");
      }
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
        myRole: role,
        myBoundPerson: binding?.boundPerson ?? null,
        suggestedBindPerson: binding?.suggestedBindPerson ?? null,
      };
    },
  );
}

export async function removeProject(
  userId: string,
  projectId: string,
): Promise<void> {
  await withProjectAction(
    userId,
    projectId,
    "delete_project",
    async ({ db }) => {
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
    },
  );
}
