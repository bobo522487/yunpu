import type {
  GedcomDiagnostic,
  GedcomMergeDecision,
  GedcomMergePreview,
  GedcomUnknownTagSummary,
  ImportGedcomInput,
  ImportGedcomStats,
  MergeGedcomInput,
  PreviewGedcomInput,
  PreviewGedcomPayload,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
import { notFound, validationError } from "../../lib/errors";
import {
  createLineageInTx,
  getLineageInTx,
  type LineageRecord,
} from "../lineage/service";
import {
  mergeLineageGraphMutation,
  replaceLineageGraphMutation,
} from "../person/mutations";
import { countLineagePersons, queryLineageGraphData } from "../person/reads";
import { recordGedcomImportedActivity } from "../project/family-reminders";
import { toGedcomExportBundle, toReplaceLineageGraphInput } from "./adapter";
import { parseGedcomV7, serializeGedcomV7 } from "./codec";
import type { GedcomImportStageEvent } from "./gedcomTypes";
import {
  type ExistingLineageGraphSnapshot,
  planLineageGedcomMerge,
} from "./mergePlanner";

export const MAX_DISPLAY_DIAGNOSTICS = 500;
const MAX_SAMPLE_PERSONS = 10;

export interface GedcomImportSummary {
  lineage: LineageRecord;
  stats: ImportGedcomStats;
  warnings: string[];
  diagnostics: GedcomDiagnostic[];
  diagnosticsTruncated: boolean;
  totalDiagnosticCount: number;
  unknownTagSummary: GedcomUnknownTagSummary[];
}

export interface GedcomImportOptions {
  onStage?: (event: GedcomImportStageEvent) => void;
}

function capDiagnostics(all: GedcomDiagnostic[]): {
  diagnostics: GedcomDiagnostic[];
  diagnosticsTruncated: boolean;
  totalDiagnosticCount: number;
} {
  const totalDiagnosticCount = all.length;
  if (totalDiagnosticCount <= MAX_DISPLAY_DIAGNOSTICS) {
    return {
      diagnostics: all,
      diagnosticsTruncated: false,
      totalDiagnosticCount,
    };
  }
  // 优先保留 error 与 warning，再补齐 info
  const errors = all.filter((d) => d.severity === "error");
  const warnings = all.filter((d) => d.severity === "warning");
  const infos = all.filter((d) => d.severity === "info");
  const ordered = [...errors, ...warnings, ...infos].slice(
    0,
    MAX_DISPLAY_DIAGNOSTICS,
  );
  return {
    diagnostics: ordered,
    diagnosticsTruncated: true,
    totalDiagnosticCount,
  };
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

export async function previewLineageGedcom(
  userId: string,
  projectId: string,
  input: PreviewGedcomInput,
): Promise<PreviewGedcomPayload> {
  // 校验写权限；覆盖模式统计现有人数，合并模式读取只读图谱快照计算合并预检
  const targetContext = await withProjectAction(
    userId,
    projectId,
    "write",
    async (
      tx,
    ): Promise<{
      targetLineagePersonCount?: number;
      existingGraph?: ExistingLineageGraphSnapshot;
    }> => {
      if (!input.targetLineageId) return {};
      if (input.mode === "merge") {
        const existingLineage = await getLineageInTx(
          tx.db,
          projectId,
          input.targetLineageId,
        );
        if (!existingLineage) throw notFound();
        const existingGraph = await queryLineageGraphData(
          tx,
          input.targetLineageId,
          { includeEvents: true },
        );
        return {
          targetLineagePersonCount: existingGraph.persons.length,
          existingGraph,
        };
      }
      return {
        targetLineagePersonCount: await countLineagePersons(
          tx,
          input.targetLineageId,
        ),
      };
    },
  );

  const parsed = parseGedcomV7(input.gedcomText);
  let mergePreview: GedcomMergePreview | undefined;
  let mergeDiagnostics: GedcomDiagnostic[] = [];

  if (input.mode === "merge" && targetContext.existingGraph) {
    const plan = planLineageGedcomMerge(parsed, targetContext.existingGraph);
    mergePreview = plan.preview;
    mergeDiagnostics = plan.diagnostics;
  }

  const allDiagnostics: GedcomDiagnostic[] = [
    ...(input.encoding
      ? [
          {
            severity: "info" as const,
            code: "ENCODING_DETECTED" as const,
            message: `使用编码 ${input.encoding} 解码文件`,
          },
        ]
      : []),
    ...parsed.diagnostics,
    ...mergeDiagnostics,
  ];

  const errorCount = allDiagnostics.filter(
    (d) => d.severity === "error",
  ).length;
  const warningCount = allDiagnostics.filter(
    (d) => d.severity === "warning",
  ).length;
  const infoCount = allDiagnostics.filter((d) => d.severity === "info").length;

  const { diagnostics, diagnosticsTruncated, totalDiagnosticCount } =
    capDiagnostics(allDiagnostics);

  const personalEventCount = parsed.persons.reduce(
    (acc, p) => acc + p.events.length,
    0,
  );
  const totalEventCount = personalEventCount + parsed.coupleEvents.length;

  return {
    canImport: errorCount === 0 && parsed.persons.length > 0,
    meta: {
      sourceVersion: parsed.sourceVersion,
      declaredCharset: parsed.declaredCharset,
      lineCount: parsed.lineCount,
      surname: parsed.surname,
    },
    stats: {
      personCount: parsed.persons.length,
      relationCount: parsed.relations.length,
      eventCount: totalEventCount,
      rootCount: parsed.rootCount,
      estimatedGenerations: parsed.estimatedGenerations,
      errorCount,
      warningCount,
      infoCount,
    },
    samplePersons: parsed.persons.slice(0, MAX_SAMPLE_PERSONS).map((p) => ({
      xref: p.xref,
      displayName: p.displayName,
      surname: p.surname,
      sex: p.sex,
      isLiving: p.isLiving,
      birthYear: p.birthYear ?? null,
      deathYear: p.deathYear ?? null,
      eventCount: p.events.length,
    })),
    diagnostics,
    diagnosticsTruncated,
    totalDiagnosticCount,
    unknownTagSummary: parsed.unknownTagSummary,
    targetLineagePersonCount: targetContext.targetLineagePersonCount,
    mergePreview,
  };
}

export async function importLineageGedcom(
  userId: string,
  projectId: string,
  input: ImportGedcomInput,
  options?: GedcomImportOptions,
): Promise<GedcomImportSummary> {
  const emit = options?.onStage;
  const parseStart = Date.now();
  emit?.({
    phase: "parse",
    status: "started",
    message: "正在解析 GEDCOM 文件并执行图完整性校验…",
  });

  const parsed = parseGedcomV7(input.gedcomText);
  if (parsed.persons.length === 0) {
    emit?.({
      phase: "parse",
      status: "failed",
      message: "GEDCOM 文件中未找到有效的人物记录（INDI）",
      durationMs: Date.now() - parseStart,
    });
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  emit?.({
    phase: "parse",
    status: "completed",
    message: `解析完成：${parsed.persons.length} 位人物、${parsed.relations.length} 条关系、${parsed.warnings.length} 条告警`,
    durationMs: Date.now() - parseStart,
  });

  const lineageName = (input.name?.trim() || "导入谱系").slice(0, 120);
  const { diagnostics, diagnosticsTruncated, totalDiagnosticCount } =
    capDiagnostics(parsed.diagnostics);

  const authStart = Date.now();
  emit?.({
    phase: "auth",
    status: "started",
    message: "正在校验家族写入权限并开启事务…",
  });

  return withProjectAction(userId, projectId, "write", async (tx) => {
    emit?.({
      phase: "auth",
      status: "completed",
      message: "权限校验通过，事务已开启",
      durationMs: Date.now() - authStart,
    });

    const { lineage: createdLineage } = await createLineageInTx(
      tx.db,
      projectId,
      {
        name: lineageName,
        folderId: input.folderId ?? null,
        surname: parsed.surname?.slice(0, 50),
        ...(parsed.inferredStartGeneration !== undefined
          ? { startGeneration: parsed.inferredStartGeneration }
          : {}),
      },
      { skipStarterProgenitor: true },
    );

    const stats = await replaceLineageGraphMutation(
      tx,
      createdLineage.id,
      toReplaceLineageGraphInput(parsed),
      { onStage: emit },
    );

    const actStart = Date.now();
    emit?.({
      phase: "activity",
      status: "started",
      message: "正在写入家族导入动态…",
    });
    await recordGedcomImportedActivity(tx.db, {
      projectId,
      lineageId: createdLineage.id,
      lineageName: createdLineage.name,
      personCount: parsed.persons.length,
      actorUserId: userId,
    });
    emit?.({
      phase: "activity",
      status: "completed",
      message: "家族动态记录完成",
      durationMs: Date.now() - actStart,
    });

    emit?.({
      phase: "commit",
      status: "completed",
      message: `事务提交完成：共导入 ${stats.personCount} 位人物、${stats.relationCount} 条关系、${stats.eventCount} 条生平事件`,
    });

    return {
      lineage: createdLineage,
      stats,
      warnings: parsed.warnings,
      diagnostics,
      diagnosticsTruncated,
      totalDiagnosticCount,
      unknownTagSummary: parsed.unknownTagSummary,
    };
  });
}

function validateMergeDecisions(
  decisions: readonly GedcomMergeDecision[] | undefined,
  existingGraph: ExistingLineageGraphSnapshot,
): void {
  if (!decisions || decisions.length === 0) return;
  const existingIds = new Set(existingGraph.persons.map((p) => p.id));
  const seenXrefs = new Set<string>();
  const seenTargets = new Map<string, string>();
  const errors: string[] = [];

  for (const dec of decisions) {
    if (seenXrefs.has(dec.xref)) {
      errors.push(`人物 ${dec.xref} 存在重复的合并决策`);
      continue;
    }
    seenXrefs.add(dec.xref);
    if (dec.action !== "merge") continue;
    if (!dec.targetPersonId || !existingIds.has(dec.targetPersonId)) {
      errors.push(`人物 ${dec.xref} 指定的合并目标不存在于当前目标谱系`);
      continue;
    }
    const prevXref = seenTargets.get(dec.targetPersonId);
    if (prevXref && prevXref !== dec.xref) {
      errors.push(
        `多位导入人物（${prevXref}、${dec.xref}）不能同时合并到同一位已有族人`,
      );
      continue;
    }
    seenTargets.set(dec.targetPersonId, dec.xref);
  }

  if (errors.length > 0) {
    throw validationError({ decisions: errors });
  }
}

/**
 * 专属追加合并服务（ADR-0145 修订）：物理隔离于整谱覆盖替换，
 * 绝不调用 replaceLineageGraphMutation，支持用户方案决策（decisions）与单事务原子落库。
 */
export async function mergeLineageGedcom(
  userId: string,
  projectId: string,
  lineageId: string,
  input: MergeGedcomInput,
  options?: GedcomImportOptions,
): Promise<GedcomImportSummary> {
  const emit = options?.onStage;
  const parseStart = Date.now();
  emit?.({
    phase: "parse",
    status: "started",
    message: "正在解析 GEDCOM 文件并执行图完整性校验…",
  });

  const parsed = parseGedcomV7(input.gedcomText);
  if (parsed.persons.length === 0) {
    emit?.({
      phase: "parse",
      status: "failed",
      message: "GEDCOM 文件中未找到有效的人物记录（INDI）",
      durationMs: Date.now() - parseStart,
    });
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  emit?.({
    phase: "parse",
    status: "completed",
    message: `解析完成：${parsed.persons.length} 位人物、${parsed.relations.length} 条关系、${parsed.warnings.length} 条告警`,
    durationMs: Date.now() - parseStart,
  });

  const authStart = Date.now();
  emit?.({
    phase: "auth",
    status: "started",
    message: "正在校验家族写入权限并开启合并事务…",
  });

  return withProjectAction(userId, projectId, "write", async (tx) => {
    const existingLineage = await getLineageInTx(tx.db, projectId, lineageId);
    if (!existingLineage) throw notFound();

    emit?.({
      phase: "auth",
      status: "completed",
      message: `权限校验通过，准备按确认方案追加合并至「${existingLineage.name}」`,
      durationMs: Date.now() - authStart,
    });

    const existingGraph = await queryLineageGraphData(tx, lineageId, {
      includeEvents: true,
    });
    validateMergeDecisions(input.decisions, existingGraph);

    const plan = planLineageGedcomMerge(parsed, existingGraph, input.decisions);

    const mergeStats = await mergeLineageGraphMutation(tx, lineageId, plan, {
      onStage: emit,
    });

    const combinedWarnings = [...parsed.warnings, ...plan.warningMessages];
    const { diagnostics, diagnosticsTruncated, totalDiagnosticCount } =
      capDiagnostics([...parsed.diagnostics, ...plan.diagnostics]);

    const actStart = Date.now();
    emit?.({
      phase: "activity",
      status: "started",
      message: "正在写入家族导入动态…",
    });
    await recordGedcomImportedActivity(tx.db, {
      projectId,
      lineageId,
      lineageName: existingLineage.name,
      personCount: mergeStats.newPersonCount,
      actorUserId: userId,
    });
    emit?.({
      phase: "activity",
      status: "completed",
      message: "家族动态记录完成",
      durationMs: Date.now() - actStart,
    });

    const stats: ImportGedcomStats = {
      personCount: mergeStats.personCount,
      relationCount: mergeStats.relationCount,
      eventCount: mergeStats.eventCount,
      newPersonCount: mergeStats.newPersonCount,
      matchedPersonCount: mergeStats.matchedPersonCount,
      skippedPersonCount: plan.skippedPersonCount,
      skippedDuplicateRelationCount: plan.preview.duplicateRelationCount,
      skippedCycleRelationCount: plan.preview.cycleSkippedCount,
      skippedByUserRelationCount: plan.skippedByUserRelationCount,
    };

    const skipSuffix =
      plan.skippedPersonCount > 0 ? `、跳过 ${plan.skippedPersonCount} 人` : "";
    emit?.({
      phase: "commit",
      status: "completed",
      message: `事务提交完成：已合并至「${existingLineage.name}」（新增 ${mergeStats.newPersonCount} 人、复用 ${mergeStats.matchedPersonCount} 人${skipSuffix}、新增 ${mergeStats.relationCount} 条关系、${mergeStats.eventCount} 条生平事件）`,
    });

    return {
      lineage: existingLineage,
      stats,
      warnings: combinedWarnings,
      diagnostics,
      diagnosticsTruncated,
      totalDiagnosticCount,
      unknownTagSummary: parsed.unknownTagSummary,
    };
  });
}

export async function replaceLineageGedcom(
  userId: string,
  projectId: string,
  lineageId: string,
  input: ImportGedcomInput,
  options?: GedcomImportOptions,
): Promise<GedcomImportSummary> {
  const emit = options?.onStage;
  const effectiveMode = input.mode ?? "replace";
  const parseStart = Date.now();
  emit?.({
    phase: "parse",
    status: "started",
    message: "正在解析 GEDCOM 文件并执行图完整性校验…",
  });

  const parsed = parseGedcomV7(input.gedcomText);
  if (parsed.persons.length === 0) {
    emit?.({
      phase: "parse",
      status: "failed",
      message: "GEDCOM 文件中未找到有效的人物记录（INDI）",
      durationMs: Date.now() - parseStart,
    });
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  emit?.({
    phase: "parse",
    status: "completed",
    message: `解析完成：${parsed.persons.length} 位人物、${parsed.relations.length} 条关系、${parsed.warnings.length} 条告警`,
    durationMs: Date.now() - parseStart,
  });

  const authStart = Date.now();
  emit?.({
    phase: "auth",
    status: "started",
    message: "正在校验家族写入权限并开启事务…",
  });

  return withProjectAction(userId, projectId, "write", async (tx) => {
    const existingLineage = await getLineageInTx(tx.db, projectId, lineageId);
    if (!existingLineage) throw notFound();

    emit?.({
      phase: "auth",
      status: "completed",
      message:
        effectiveMode === "merge"
          ? `权限校验通过，准备追加合并至「${existingLineage.name}」`
          : `权限校验通过，准备覆盖「${existingLineage.name}」`,
      durationMs: Date.now() - authStart,
    });

    if (effectiveMode === "merge") {
      const existingGraph = await queryLineageGraphData(tx, lineageId, {
        includeEvents: true,
      });
      const plan = planLineageGedcomMerge(parsed, existingGraph);

      const mergeStats = await mergeLineageGraphMutation(tx, lineageId, plan, {
        onStage: emit,
      });

      const combinedWarnings = [...parsed.warnings, ...plan.warningMessages];
      const { diagnostics, diagnosticsTruncated, totalDiagnosticCount } =
        capDiagnostics([...parsed.diagnostics, ...plan.diagnostics]);

      const actStart = Date.now();
      emit?.({
        phase: "activity",
        status: "started",
        message: "正在写入家族导入动态…",
      });
      await recordGedcomImportedActivity(tx.db, {
        projectId,
        lineageId,
        lineageName: existingLineage.name,
        personCount: mergeStats.newPersonCount,
        actorUserId: userId,
      });
      emit?.({
        phase: "activity",
        status: "completed",
        message: "家族动态记录完成",
        durationMs: Date.now() - actStart,
      });

      const stats: ImportGedcomStats = {
        personCount: mergeStats.personCount,
        relationCount: mergeStats.relationCount,
        eventCount: mergeStats.eventCount,
        newPersonCount: mergeStats.newPersonCount,
        matchedPersonCount: mergeStats.matchedPersonCount,
        skippedDuplicateRelationCount: plan.preview.duplicateRelationCount,
        skippedCycleRelationCount: plan.preview.cycleSkippedCount,
      };

      emit?.({
        phase: "commit",
        status: "completed",
        message: `事务提交完成：已合并至「${existingLineage.name}」（新增 ${mergeStats.newPersonCount} 人、复用 ${mergeStats.matchedPersonCount} 人、新增 ${mergeStats.relationCount} 条关系、${mergeStats.eventCount} 条生平事件）`,
      });

      return {
        lineage: existingLineage,
        stats,
        warnings: combinedWarnings,
        diagnostics,
        diagnosticsTruncated,
        totalDiagnosticCount,
        unknownTagSummary: parsed.unknownTagSummary,
      };
    }

    const { diagnostics, diagnosticsTruncated, totalDiagnosticCount } =
      capDiagnostics(parsed.diagnostics);

    const stats = await replaceLineageGraphMutation(
      tx,
      lineageId,
      toReplaceLineageGraphInput(parsed),
      { onStage: emit },
    );

    const actStart = Date.now();
    emit?.({
      phase: "activity",
      status: "started",
      message: "正在写入家族导入动态…",
    });
    await recordGedcomImportedActivity(tx.db, {
      projectId,
      lineageId,
      lineageName: existingLineage.name,
      personCount: parsed.persons.length,
      actorUserId: userId,
    });
    emit?.({
      phase: "activity",
      status: "completed",
      message: "家族动态记录完成",
      durationMs: Date.now() - actStart,
    });

    emit?.({
      phase: "commit",
      status: "completed",
      message: `事务提交完成：已替换「${existingLineage.name}」（${stats.personCount} 位人物、${stats.relationCount} 条关系、${stats.eventCount} 条生平事件）`,
    });

    return {
      lineage: existingLineage,
      stats,
      warnings: parsed.warnings,
      diagnostics,
      diagnosticsTruncated,
      totalDiagnosticCount,
      unknownTagSummary: parsed.unknownTagSummary,
    };
  });
}
