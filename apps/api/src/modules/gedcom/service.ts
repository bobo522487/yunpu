import type { ImportGedcomInput } from "@yunpu/shared";
import { requireProjectMember } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { notFound, validationError } from "../../lib/errors";
import {
  createLineageInTx,
  getLineageInTx,
  type LineageRecord,
} from "../lineage/service";
import {
  loadLineageGraphDataInTx,
  replaceLineageGraphInTx,
} from "../person/service";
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
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      null,
    );

    const lineageRecord = await getLineageInTx(db, projectId, lineageId);
    if (!lineageRecord) throw notFound();

    const graph = await loadLineageGraphDataInTx(
      db,
      organizationId,
      projectId,
      lineageId,
      { includeEvents: true },
    );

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

  return withTenantTransaction({ userId }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      "editor",
    );

    const { lineage: createdLineage } = await createLineageInTx(
      db,
      organizationId,
      projectId,
      {
        name: lineageName,
        folderId: input.folderId ?? null,
        surname: parsed.surname?.slice(0, 50),
      },
      { skipStarterProgenitor: true },
    );

    const stats = await replaceLineageGraphInTx(
      db,
      organizationId,
      projectId,
      createdLineage.id,
      toReplaceLineageGraphInput(parsed),
    );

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

  return withTenantTransaction({ userId }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      "editor",
    );

    const existingLineage = await getLineageInTx(db, projectId, lineageId);
    if (!existingLineage) throw notFound();

    const stats = await replaceLineageGraphInTx(
      db,
      organizationId,
      projectId,
      lineageId,
      toReplaceLineageGraphInput(parsed),
    );

    return {
      lineage: existingLineage,
      stats,
      warnings: parsed.warnings,
    };
  });
}
