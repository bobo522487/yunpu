import { recordGedcomImportedActivity } from "../project/family-reminders";
import type { ImportGedcomInput } from "@yunpu/shared";
import { withProjectAction } from "../../access";
import { notFound, validationError } from "../../lib/errors";
import {
  createLineageInTx,
  getLineageInTx,
  type LineageRecord,
} from "../lineage/service";
import { replaceLineageGraphMutation } from "../person/mutations";
import { queryLineageGraphData } from "../person/reads";
import { toGedcomExportBundle, toReplaceLineageGraphInput } from "./adapter";
import { parseGedcomV7, serializeGedcomV7 } from "./codec";

export interface GedcomImportSummary {
  lineage: LineageRecord;
  stats: {
    personCount: number;
    relationCount: number;
    eventCount: number;
  };
  warnings: string[];
}

export async function exportLineageGedcom(
  userId: string,
  projectId: string,
  lineageId: string,
): Promise<{ lineageName: string; fileName: string; gedcomText: string }> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    const lineageRecord = await getLineageInTx(tx.db, projectId, lineageId);
    if (!lineageRecord) throw notFound();

    const graph = await queryLineageGraphData(tx, lineageId, {
      includeEvents: true,
    });

    const gedcomText = serializeGedcomV7(
      toGedcomExportBundle(lineageRecord, graph),
    );

    const dateTag = new Date().toISOString().slice(0, 10);
    const safeName =
      lineageRecord.name.replace(/[/\\:*?"<>|]/g, "_").trim() || "lineage";
    const fileName = `${safeName}-${dateTag}.ged`;

    return { lineageName: lineageRecord.name, fileName, gedcomText };
  });
}

export async function importLineageGedcom(
  userId: string,
  projectId: string,
  input: ImportGedcomInput,
): Promise<GedcomImportSummary> {
  const parsed = parseGedcomV7(input.gedcomText);
  if (parsed.persons.length === 0) {
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  const lineageName = (input.name?.trim() || "导入谱系").slice(0, 120);

  return withProjectAction(userId, projectId, "write", async (tx) => {
    const { lineage: createdLineage } = await createLineageInTx(
      tx.db,
      projectId,
      {
        name: lineageName,
        folderId: input.folderId ?? null,
        surname: parsed.surname?.slice(0, 50),
      },
      { skipStarterProgenitor: true },
    );

    const stats = await replaceLineageGraphMutation(
      tx,
      createdLineage.id,
      toReplaceLineageGraphInput(parsed),
    );

    await recordGedcomImportedActivity(tx.db, {
      projectId,
      lineageId: createdLineage.id,
      lineageName: createdLineage.name,
      personCount: parsed.persons.length,
      actorUserId: userId,
    });

    return {
      lineage: createdLineage,
      stats,
      warnings: parsed.warnings,
    };
  });
}

export async function replaceLineageGedcom(
  userId: string,
  projectId: string,
  lineageId: string,
  input: ImportGedcomInput,
): Promise<GedcomImportSummary> {
  const parsed = parseGedcomV7(input.gedcomText);
  if (parsed.persons.length === 0) {
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  return withProjectAction(userId, projectId, "write", async (tx) => {
    const existingLineage = await getLineageInTx(tx.db, projectId, lineageId);
    if (!existingLineage) throw notFound();

    const stats = await replaceLineageGraphMutation(
      tx,
      lineageId,
      toReplaceLineageGraphInput(parsed),
    );

    await recordGedcomImportedActivity(tx.db, {
      projectId,
      lineageId,
      lineageName: existingLineage.name,
      personCount: parsed.persons.length,
      actorUserId: userId,
    });

    return {
      lineage: existingLineage,
      stats,
      warnings: parsed.warnings,
    };
  });
}
