import type {
  CommitExcelLineageInput,
  PreviewExcelLineageInput,
  PreviewExcelLineagePayload,
} from "@yunpu/shared";
import { withProjectAction } from "../../access";
import { validationError } from "../../lib/errors";
import {
  type GedcomImportSummary,
  importLineageGedcom,
  mergeLineageGedcom,
  previewLineageGedcom,
} from "../gedcom/service";
import { buildExcelTemplateBuffer } from "./ooxml-xlsx";
import { compileTabularFileBuffer } from "./tabular-compiler";

const MAX_EXCEL_FILE_BYTES = 5 * 1024 * 1024;
export const EXCEL_TEMPLATE_FILENAME = "天天族谱-人员批量导入模板.xlsx";

function decodeBase64File(fileName: string, contentBase64: string): Uint8Array {
  const lower = fileName.trim().toLowerCase();
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".csv")) {
    throw validationError({
      fileName: ["仅支持上传 .xlsx 或 .csv 格式的表格文件"],
    });
  }
  const normalized = contentBase64.replace(/^data:[^;]+;base64,/i, "").trim();
  if (!normalized) {
    throw validationError({
      contentBase64: ["表格文件内容不能为空"],
    });
  }
  const bytes = Buffer.from(normalized, "base64");
  if (bytes.byteLength === 0) {
    throw validationError({
      contentBase64: ["表格文件内容为空或 Base64 格式无效"],
    });
  }
  if (bytes.byteLength > MAX_EXCEL_FILE_BYTES) {
    throw validationError({
      contentBase64: ["表格文件不能超过 5MB"],
    });
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/**
 * 下载零依赖生成的标准单 Sheet Excel 人员导入模板（ADR-0243）。
 */
export async function downloadExcelImportTemplate(
  userId: string,
  projectId: string,
): Promise<{ fileName: string; bytes: Uint8Array }> {
  await withProjectAction(userId, projectId, "read", async () => undefined);
  return {
    fileName: EXCEL_TEMPLATE_FILENAME,
    bytes: buildExcelTemplateBuffer(),
  };
}

/**
 * 预检 Excel/CSV 表格：行级校验 + 编译为 GEDCOM 7.0 + 复用既有 GEDCOM 预览与合并计划。
 */
export async function previewExcelLineageImport(
  userId: string,
  projectId: string,
  input: PreviewExcelLineageInput,
): Promise<PreviewExcelLineagePayload> {
  const bytes = decodeBase64File(input.fileName, input.contentBase64);

  let compiled: ReturnType<typeof compileTabularFileBuffer>;
  try {
    compiled = compileTabularFileBuffer({
      fileName: input.fileName,
      content: bytes,
      lineageName: input.lineageName,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "表格解析失败，请确认文件未加密或损坏";
    throw validationError({ fileName: [message] });
  }

  if (compiled.hasBlockingErrors || !compiled.gedcomText) {
    await withProjectAction(userId, projectId, "write", async () => undefined);
    return {
      rowCount: compiled.rowCount,
      personCount: compiled.personCount,
      relationCount: compiled.relationCount,
      diagnostics: compiled.diagnostics,
      hasBlockingErrors: true,
      gedcomPreview: null,
    };
  }

  const gedcomPreview = await previewLineageGedcom(userId, projectId, {
    gedcomText: compiled.gedcomText,
    mode: input.mode === "merge" ? "merge" : "create",
    targetLineageId: input.mode === "merge" ? input.targetLineageId : undefined,
  });

  return {
    rowCount: compiled.rowCount,
    personCount: compiled.personCount,
    relationCount: compiled.relationCount,
    diagnostics: compiled.diagnostics,
    hasBlockingErrors: false,
    gedcomPreview,
  };
}

/**
 * 确认提交 Excel/CSV 批量导入：编译为标准 GEDCOM 7.0 后无缝复用既有世系新建或追加合并管线。
 */
export async function commitExcelLineageImport(
  userId: string,
  projectId: string,
  input: CommitExcelLineageInput,
): Promise<GedcomImportSummary> {
  const bytes = decodeBase64File(input.fileName, input.contentBase64);

  let compiled: ReturnType<typeof compileTabularFileBuffer>;
  try {
    compiled = compileTabularFileBuffer({
      fileName: input.fileName,
      content: bytes,
      lineageName: input.lineageName,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "表格解析失败，请确认文件未加密或损坏";
    throw validationError({ fileName: [message] });
  }

  if (compiled.hasBlockingErrors || !compiled.gedcomText) {
    const firstError =
      compiled.diagnostics.find((d) => d.severity === "error")?.message ??
      "表格存在校验错误，请修正后重新导入";
    throw validationError({
      fileName: [firstError],
    });
  }

  if (input.mode === "merge") {
    if (!input.targetLineageId) {
      throw validationError({
        targetLineageId: ["追加合并模式必须指定目标世系"],
      });
    }
    return mergeLineageGedcom(userId, projectId, input.targetLineageId, {
      gedcomText: compiled.gedcomText,
    });
  }

  return importLineageGedcom(userId, projectId, {
    name: input.lineageName,
    folderId: input.folderId,
    gedcomText: compiled.gedcomText,
  });
}
