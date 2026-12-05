import type {
  CreateFolderInput,
  FolderKind,
  UpdateFolderInput,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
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
  return withProjectAction(userId, projectId, "read", ({ db }) =>
    listFolders(db, projectId, kind),
  );
}

export async function createFolderForProject(
  userId: string,
  projectId: string,
  input: CreateFolderInput,
): Promise<FolderRecord> {
  return withProjectAction(userId, projectId, "write", ({ db }) =>
    insertFolder(db, projectId, input),
  );
}

export async function updateFolderForProject(
  userId: string,
  projectId: string,
  folderId: string,
  input: UpdateFolderInput,
): Promise<FolderRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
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
  await withProjectAction(userId, projectId, "write", async ({ db }) => {
    const deleted = await deleteFolder(db, projectId, folderId);
    if (!deleted) throw notFound();
  });
}
