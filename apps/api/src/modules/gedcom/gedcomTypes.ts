import {
  type ApiRelationKind,
  type CoupleEventType,
  type GedcomDiagnostic,
  type GedcomProvenance,
  type GedcomUnknownTagSummary,
  type GenealogyDateInput,
  type GenealogyPlaceInput,
  LABEL_TO_PERSON_NAME_KIND,
  PERSON_NAME_KIND_LABELS,
  PERSON_NAME_KINDS,
  type PersonEventType,
  type PersonNameKind,
  type PersonSex,
  RELATION_KINDS,
  resolvePersonNameLabel,
  type VisibilityLevel,
} from "@yunpu/shared";

/**
 * GEDCOM 7.0 编解码基础契约类型与映射常量（P3-2C / ADR-0040）。
 */

// ---- 导出输入模型（与数据库解耦的纯数据结构） ----

export interface GedcomExportLineage {
  name: string;
  surname?: string | null;
  hallName?: string | null;
  progenitor?: string | null;
}

export interface GedcomExportPersonName {
  kind: PersonNameKind;
  value: string;
  label?: string | null;
  isPrimary: boolean;
}

export interface GedcomExportEvent {
  type: PersonEventType;
  subType?: string | null;
  personId?: string | null;
  relationId?: string | null;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string | null;
  place?: string | null;
  structuredPlace?: GenealogyPlaceInput | null;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  description?: string | null;
  extras?: Record<string, unknown> | null;
  visibility?: VisibilityLevel | null;
  sortOrder?: number;
}

export interface GedcomExportPerson {
  id: string;
  surname?: string | null;
  displayName: string;
  sex: PersonSex;
  isLiving: boolean;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
  notes?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  names: GedcomExportPersonName[];
  events: GedcomExportEvent[];
  attributes?: Array<{
    kind: "custom" | "phone";
    label?: string | null;
    value: string;
    visibility?: VisibilityLevel | null;
  }>;
  extras?: Record<string, unknown> | null;
}

export interface GedcomExportRelation {
  id: string;
  fromPersonId: string;
  toPersonId: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
  fromRoleLabel?: string | null;
  toRoleLabel?: string | null;
  sortOrder: number;
  notes?: string | null;
}

export interface GedcomExportPortraitMedia {
  /** 归档包内相对路径，如 media/portraits/陈文祥-12345678.jpg */
  filePath: string;
  /** 标准 MIME 类型，如 image/jpeg、image/png、image/webp */
  mimeType: string;
  /** 可选肖像标题（对应 OBJE.FILE.TITL） */
  title?: string;
}

export interface GedcomExportBundle {
  lineage: GedcomExportLineage;
  persons: GedcomExportPerson[];
  relations: GedcomExportRelation[];
  coupleEvents: GedcomExportEvent[];
  exportedAt?: Date;
  /** 是否包含 editors_only 事件（开启时会输出 2 RESN CONFIDENTIAL，默认 false 裁剪） */
  includePrivate?: boolean;
  /** 可选：归档导出时为人物挂载 GEDCOM 7.0 OBJE/FILE 相对路径肖像引用（ADR-0246） */
  portraitMediaByPersonId?: Map<string, GedcomExportPortraitMedia>;
}

// ---- 导入解析输出模型 ----

export interface GedcomImportPerson {
  xref: string;
  surname?: string;
  displayName: string;
  sex: PersonSex;
  isLiving: boolean;
  generationWord?: string;
  relationTitle?: string;
  biography?: string;
  notes?: string;
  birthYear?: number | null;
  deathYear?: number | null;
  names: Array<{
    kind: PersonNameKind;
    value: string;
    label?: string;
  }>;
  events: Array<{
    type: Exclude<PersonEventType, CoupleEventType>;
    subType?: string;
    structuredDate?: GenealogyDateInput | null;
    sortDate?: string;
    place?: string;
    structuredPlace?: GenealogyPlaceInput | null;
    cause?: string;
    agency?: string;
    source?: string;
    description?: string;
    extras?: Record<string, unknown>;
    visibility?: VisibilityLevel;
    sortOrder: number;
  }>;
  attributes?: Array<{
    kind: "custom" | "phone";
    label: string;
    value: string;
  }>;
  provenance?: GedcomProvenance;
}

export interface GedcomImportRelation {
  fromXref: string;
  toXref: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
  sortOrder: number;
  notes?: string;
}

export interface GedcomImportCoupleEvent {
  husbandXref: string;
  wifeXref: string;
  type: CoupleEventType | "other";
  subType?: string;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string;
  place?: string;
  structuredPlace?: GenealogyPlaceInput | null;
  cause?: string;
  agency?: string;
  source?: string;
  description?: string;
  extras?: Record<string, unknown>;
  visibility?: VisibilityLevel;
  sortOrder: number;
}

export interface GedcomImportResult {
  surname?: string;
  persons: GedcomImportPerson[];
  relations: GedcomImportRelation[];
  coupleEvents: GedcomImportCoupleEvent[];
  warnings: string[];
  diagnostics: GedcomDiagnostic[];
  unknownTagSummary: GedcomUnknownTagSummary[];
  sourceSystem?: string;
  sourceVersion?: string;
  declaredCharset?: string;
  lineCount: number;
  rootCount: number;
  estimatedGenerations: number;
  inferredStartGeneration?: number;
}

export interface GedcomImportStageEvent {
  phase:
    | "auth"
    | "parse"
    | "clearing"
    | "persons"
    | "relations"
    | "couple_events"
    | "activity"
    | "commit";
  status: "started" | "progress" | "completed" | "failed";
  message: string;
  current?: number;
  total?: number;
  durationMs?: number;
}

// ---- 内部 AST 与共享常量 ----

export interface GedcomNode {
  level: number;
  xref?: string;
  tag: string;
  value: string;
  lineNumber: number;
  rawLine: string;
  children: GedcomNode[];
}

export const GEDCOM_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

export const GEDCOM_MONTH_INDEX = new Map<string, number>(
  GEDCOM_MONTHS.map((m, i) => [m, i + 1]),
);

export const SCHMA_TAGS: ReadonlyArray<readonly [string, string]> = [
  ["_YUNPU_NAME_KIND", "https://yunpu.app/gedcom/v1/name-kind"],
  ["_YUNPU_PRIMARY", "https://yunpu.app/gedcom/v1/primary-parent"],
  ["_YUNPU_PLACE", "https://yunpu.app/gedcom/v1/place"],
  ["_DEG", "https://yunpu.app/gedcom/v1/degree"],
];

export const PARENT_RELATION_SET = new Set<ApiRelationKind>([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);

export const SPOUSE_RELATION_SET = new Set<ApiRelationKind>([
  "spouse",
  "partner",
]);

export const COUPLE_EVENT_SET = new Set<string>([
  "engagement",
  "marriage",
  "divorce",
]);

export const NAME_KIND_SET = new Set<string>(PERSON_NAME_KINDS);
export const RELATION_KIND_SET = new Set<string>(RELATION_KINDS);

export const NAME_KIND_LABEL: Readonly<Record<PersonNameKind, string>> =
  PERSON_NAME_KIND_LABELS;

export const LABEL_TO_NAME_KIND: ReadonlyMap<string, PersonNameKind> =
  LABEL_TO_PERSON_NAME_KIND;

export { resolvePersonNameLabel };

export const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]/;

function readTrimmedString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function extractGedcomProvenance(
  extras: Record<string, unknown> | null | undefined,
): GedcomProvenance | undefined {
  if (!extras || typeof extras !== "object") return undefined;
  const raw = extras.gedcom;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const g = raw as Record<string, unknown>;
  const out: GedcomProvenance = {};

  const uid = readTrimmedString(g.uid);
  const sourceSystem = readTrimmedString(g.sourceSystem);
  const lastXref = readTrimmedString(g.lastXref);
  const lastChan = readTrimmedString(g.lastChan);
  const namePrefix = readTrimmedString(g.namePrefix);
  const nameSuffix = readTrimmedString(g.nameSuffix);
  if (uid) out.uid = uid;
  if (sourceSystem) out.sourceSystem = sourceSystem;
  if (lastXref) out.lastXref = lastXref;
  if (lastChan) out.lastChan = lastChan;
  if (namePrefix) out.namePrefix = namePrefix;
  if (nameSuffix) out.nameSuffix = nameSuffix;

  if (Array.isArray(g.exids)) {
    const valid = g.exids
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const value = readTrimmedString(rec.value);
        if (!value) return null;
        const type = readTrimmedString(rec.type);
        return type ? { value, type } : { value };
      })
      .filter((x): x is { value: string; type?: string } => x !== null);
    if (valid.length > 0) out.exids = valid;
  }
  if (Array.isArray(g.citations)) {
    const validCitations = g.citations
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const source = readTrimmedString(rec.source);
        if (!source) return null;
        const page = readTrimmedString(rec.page);
        const text = readTrimmedString(rec.text);
        return {
          source,
          ...(page ? { page } : {}),
          ...(text ? { text } : {}),
        };
      })
      .filter(
        (x): x is { source: string; page?: string; text?: string } =>
          x !== null,
      );
    if (validCitations.length > 0) out.citations = validCitations;
  }
  if (Array.isArray(g.extensions)) {
    const validExtensions = g.extensions
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rec = item as Record<string, unknown>;
        const tag = readTrimmedString(rec.tag);
        if (!tag || typeof rec.value !== "string") return null;
        const uri = readTrimmedString(rec.uri);
        return {
          tag,
          value: rec.value,
          ...(uri ? { uri } : {}),
        };
      })
      .filter(
        (x): x is { tag: string; value: string; uri?: string } => x !== null,
      );
    if (validExtensions.length > 0) out.extensions = validExtensions;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
