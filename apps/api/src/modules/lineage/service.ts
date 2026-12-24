import type { CreateLineageInput, UpdateLineageInput } from "@yunpu/shared";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { notFound, versionConflict } from "../../lib/errors";
import { cascadePruneBookSectionsInTx } from "../book/service";
import {
  type FolderRecord,
  folderExistsInTx,
  listFoldersInTx,
} from "../folder/service";
import { createPersonMutation } from "../person/mutations";
import type {
  PersonView,
  ProjectionView,
  RelationView,
} from "../person/person-views";
import { queryLineageGraphData } from "../person/reads";
import {
  casUpdateLineage,
  deleteLineage,
  getLineage,
  insertLineage,
  type LineageRecord,
  listLineages,
} from "./queries";

export type { LineageRecord };

export async function getLineageInTx(
  db: TxDatabase,
  projectId: string,
  lineageId: string,
): Promise<LineageRecord | null> {
  return getLineage(db, projectId, lineageId);
}

/** Create a lineage (and optional starter progenitor person) within an existing tenant transaction. */
export async function createLineageInTx(
  db: TxDatabase,
  projectId: string,
  input: CreateLineageInput,
  options?: { skipStarterProgenitor?: boolean },
): Promise<{ lineage: LineageRecord; progenitorPerson: PersonView | null }> {
  if (input.folderId) {
    const exists = await folderExistsInTx(
      db,
      projectId,
      input.folderId,
      "lineage",
    );
    if (!exists) throw notFound();
  }

  const created = await insertLineage(db, projectId, input);
  let progenitorPerson: PersonView | null = null;
  const progenitorName = input.progenitor?.trim();
  if (!options?.skipStarterProgenitor && progenitorName) {
    progenitorPerson = await createPersonMutation(
      { db, projectId },
      {
        lineageId: created.id,
        displayName: progenitorName,
        surname: input.surname,
        sex: "male",
        isLiving: false,
        relationTitle: "始祖",
      },
    );
  }

  return { lineage: created, progenitorPerson };
}

export async function listLineageDirectoryForProject(
  userId: string,
  projectId: string,
): Promise<{ folders: FolderRecord[]; lineages: LineageRecord[] }> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const folders = await listFoldersInTx(db, projectId, "lineage");
    const lineages = await listLineages(db, projectId);
    return { folders, lineages };
  });
}

export async function createLineageForProject(
  userId: string,
  projectId: string,
  input: CreateLineageInput,
): Promise<{ lineage: LineageRecord; progenitorPerson: PersonView | null }> {
  return withProjectAction(userId, projectId, "write", ({ db }) =>
    createLineageInTx(db, projectId, input),
  );
}

export async function updateLineageForProject(
  userId: string,
  projectId: string,
  lineageId: string,
  input: UpdateLineageInput,
): Promise<LineageRecord> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const { version, ...values } = input;
    if (values.folderId) {
      const exists = await folderExistsInTx(
        db,
        projectId,
        values.folderId,
        "lineage",
      );
      if (!exists) throw notFound();
    }

    const updated = await casUpdateLineage(
      db,
      projectId,
      lineageId,
      version,
      values,
    );
    if (updated) return updated;

    const existing = await getLineage(db, projectId, lineageId);
    if (existing) {
      throw versionConflict("世系图已被他人修改，请刷新后重试");
    }
    throw notFound();
  });
}

export async function deleteLineageForProject(
  userId: string,
  projectId: string,
  lineageId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", async ({ db }) => {
    const deleted = await deleteLineage(db, projectId, lineageId);
    if (!deleted) throw notFound();
    await cascadePruneBookSectionsInTx(db, projectId, { lineageId });
  });
}

export async function getLineageGraphForProject(
  userId: string,
  projectId: string,
  lineageId: string,
  options: { includeDetails?: boolean } = {},
): Promise<{
  lineage: LineageRecord;
  persons: PersonView[];
  relations: RelationView[];
  projections: ProjectionView[];
}> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    const found = await getLineage(tx.db, projectId, lineageId);
    if (!found) throw notFound();

    const includeDetails = Boolean(options.includeDetails);
    const graph = await queryLineageGraphData(tx, lineageId, {
      includeEvents: includeDetails,
      includeAttributes: includeDetails,
    });
    return {
      lineage: found,
      persons: graph.persons,
      relations: graph.relations,
      projections: graph.projections,
    };
  });
}
