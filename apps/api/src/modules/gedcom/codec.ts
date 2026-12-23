/**
 * GEDCOM 7.0 编解码门面导出模块（P3-2C / ADR-0040）：
 * 统一对外重导出类型定义、序列化器与解析器，内部按无环 DAG 拆分维护。
 */

export {
  canonicalAttributeKey,
  canonicalEventKey,
  canonicalJson,
  canonicalNameKey,
  projectExportEvent,
  projectImportAttributeFields,
  projectImportEventFields,
  projectImportNameFields,
  projectImportPersonSpec,
} from "./gedcomCanonicalCodec";
export { parseGedcomV7 } from "./gedcomParser";
export { serializeGedcomV7 } from "./gedcomSerializer";
export type {
  GedcomExportBundle,
  GedcomExportEvent,
  GedcomExportLineage,
  GedcomExportPerson,
  GedcomExportPersonName,
  GedcomExportRelation,
  GedcomImportCoupleEvent,
  GedcomImportPerson,
  GedcomImportRelation,
  GedcomImportResult,
} from "./gedcomTypes";
