import type {
  CreateFolderInput,
  FolderKind,
  UpdateFolderInput,
} from "@yunpu/shared";
import { requireProjectMember } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { notFound } from "../../lib/errors";
import {
  deleteFolder,
  type FolderRecord,
  insertFolder,
  listFolders,
  updateFolder,
} from "./queries";

export type { FolderRecord };
export {
  folderExists as folderExistsInTx,
  insertFolder as insertFolderInTx,
  listFoldersByKind as listFoldersInTx,
} from "./queries";

export async function listFoldersForProject(
  userId: string,
  projectId: string,
  kind?: FolderKind,
): Promise<FolderRecord[]> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireProjectMember(db, projectId, userId, null);
    return listFolders(db, projectId, kind);
  });
}

export async function createFolderForProject(
  userId: string,
  projectId: string,
  input: CreateFolderInput,
): Promise<FolderRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      "editor",
    );
    return insertFolder(db, organizationId, projectId, input);
  });
}

export async function updateFolderForProject(
  userId: string,
  projectId: string,
  folderId: string,
  input: UpdateFolderInput,
): Promise<FolderRecord> {
  return withTenantTransaction({ userId }, async (db) => {
    await requireProjectMember(db, projectId, userId, "editor");
    const updated = await updateFolder(db, projectId, folderId, input);
    if (!updated) throw notFound();
    return updated;
  });
}

export async function deleteFolderForProject(
  userId: string,
  projectId: string,
  folderId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    await requireProjectMember(db, projectId, userId, "editor");
    const deleted = await deleteFolder(db, projectId, folderId);
    if (!deleted) throw notFound();
  });
}
