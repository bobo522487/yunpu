import type {
  CreatePersonAttributeInput,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  GenealogyDateInput,
  GenealogyPlaceInput,
  PersonEventType,
  PersonNameKind,
  VisibilityLevel,
} from "@yunpu/shared";
import type { ReplaceLineageGraphPersonSpec } from "../person/mutations-graph";
import type { PersonEventView } from "../person/person-views";
import { formatPlaceToGedcom } from "./gedcomMappings";
import type { GedcomExportEvent, GedcomImportPerson } from "./gedcomTypes";

/**
 * GEDCOM 7.0 规范投影与去重键单一真相源（Candidate 09 / ADR-0040 / ADR-0145）。
 * 收敛 adapter.ts 与 mergePlanner.ts 中的重复事件/人物映射及 canonicalJson 逻辑。
 */

export interface GedcomImportEventLike<
  TType extends PersonEventType = PersonEventType,
> {
  type: TType;
  subType?: string | null;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string | null;
  place?: string | null;
  structuredPlace?: GenealogyPlaceInput | null;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  description?: string | null;
  extras?: Record<string, unknown> | null;
  visibility?: VisibilityLevel;
  sortOrder?: number;
}

export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function normalizeGedcomNameToken(
  value: string | null | undefined,
): string {
  return (value ?? "").trim().replace(/\s+/g, "");
}

function resolveEventPlaceForDedup(ev: {
  place?: string | null;
  structuredPlace?: unknown;
}): string {
  const direct = (ev.place ?? "").trim();
  if (direct) return direct;
  if (ev.structuredPlace && typeof ev.structuredPlace === "object") {
    return formatPlaceToGedcom(
      ev.structuredPlace as GenealogyPlaceInput,
    ).trim();
  }
  return "";
}

export function canonicalNameKey(n: {
  kind: string;
  value: string;
  label?: string | null;
}): string {
  if (n.kind === "other") {
    return `other::${normalizeGedcomNameToken(n.label)}::${normalizeGedcomNameToken(n.value)}`;
  }
  return `${n.kind}::${normalizeGedcomNameToken(n.value)}`;
}

export function canonicalAttributeKey(attr: {
  kind: string;
  label?: string | null;
  value?: string | null;
  valuePlain?: string | null;
}): string {
  const normalizedValue = (attr.value ?? attr.valuePlain ?? "").trim();
  return `${attr.kind}::${(attr.label ?? "").trim()}::${normalizedValue}`;
}

export function canonicalEventKey(ev: {
  type: string;
  subType?: string | null;
  sortDate?: string | null;
  structuredDate?: unknown;
  place?: string | null;
  structuredPlace?: unknown;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  description?: string | null;
}): string {
  return [
    ev.type,
    (ev.subType ?? "").trim(),
    (ev.sortDate ?? "").trim(),
    canonicalJson(ev.structuredDate),
    resolveEventPlaceForDedup(ev),
    (ev.cause ?? "").trim(),
    (ev.agency ?? "").trim(),
    (ev.source ?? "").trim(),
    (ev.description ?? "").trim(),
  ].join("::");
}

export function projectExportEvent(ev: PersonEventView): GedcomExportEvent {
  return {
    type: ev.type as PersonEventType,
    subType: ev.subType ?? null,
    personId: ev.personId,
    relationId: ev.relationId,
    structuredDate: (ev.structuredDate ?? null) as GenealogyDateInput | null,
    sortDate: ev.sortDate ?? null,
    place: ev.place ?? null,
    structuredPlace: (ev.structuredPlace ?? null) as GenealogyPlaceInput | null,
    cause: ev.cause ?? null,
    agency: ev.agency ?? null,
    source: ev.source ?? null,
    description: ev.description,
    extras: (ev.extras ?? null) as Record<string, unknown> | null,
    visibility: ev.visibility ?? null,
    sortOrder: ev.sortOrder,
  };
}

export interface ProjectedGedcomEventFields<
  TType extends PersonEventType = PersonEventType,
> {
  type: TType;
  subType?: string;
  structuredDate?: GenealogyDateInput;
  sortDate?: string;
  place?: string;
  structuredPlace?: GenealogyPlaceInput;
  cause?: string;
  agency?: string;
  source?: string;
  description?: string;
  extras?: Record<string, unknown>;
  visibility?: VisibilityLevel;
  origin?: CreatePersonEventInput["origin"];
  sortOrder?: number;
}

export function projectImportEventFields<
  TType extends PersonEventType = PersonEventType,
>(
  ev: GedcomImportEventLike<TType>,
  options?: { origin?: CreatePersonEventInput["origin"] },
): ProjectedGedcomEventFields<TType> {
  return {
    type: ev.type,
    subType: ev.subType?.slice(0, 120),
    structuredDate: ev.structuredDate ?? undefined,
    sortDate: ev.sortDate ?? undefined,
    place: ev.place?.slice(0, 500),
    structuredPlace: ev.structuredPlace ?? undefined,
    cause: ev.cause?.slice(0, 500),
    agency: ev.agency?.slice(0, 200),
    source: ev.source?.slice(0, 500),
    description: ev.description?.slice(0, 2000),
    extras: ev.extras ?? undefined,
    visibility: ev.visibility,
    ...(options?.origin ? { origin: options.origin } : {}),
    sortOrder: ev.sortOrder,
  };
}

export function projectImportNameFields(alias: {
  kind: PersonNameKind;
  value: string;
  label?: string | null;
}): CreatePersonNameInput {
  return {
    kind: alias.kind,
    value: alias.value.slice(0, 120),
    label: alias.label?.slice(0, 40),
  };
}

export function projectImportAttributeFields(
  attr: {
    kind: CreatePersonAttributeInput["kind"];
    label: string;
    value: string;
  },
  sortOrder: number,
): CreatePersonAttributeInput {
  return {
    kind: attr.kind,
    label: attr.label.slice(0, 80),
    value: attr.value.slice(0, 500),
    origin: "imported" as const,
    sortOrder,
  };
}

export function projectImportPersonSpec(
  p: GedcomImportPerson,
): ReplaceLineageGraphPersonSpec {
  return {
    refKey: p.xref,
    input: {
      displayName: p.displayName.slice(0, 120),
      surname: p.surname?.slice(0, 50),
      sex: p.sex,
      isLiving: p.isLiving,
      generationWord: p.generationWord?.slice(0, 20),
      relationTitle: p.relationTitle?.slice(0, 80),
      biography: p.biography?.slice(0, 20000),
      notes: p.notes?.slice(0, 10000),
      birthYear: p.birthYear ?? undefined,
      deathYear: p.deathYear ?? undefined,
      ...(p.provenance ? { extras: { gedcom: p.provenance } } : {}),
    } satisfies Omit<CreatePersonInput, "lineageId">,
    names: p.names.map(projectImportNameFields),
    events: p.events.map((ev) =>
      projectImportEventFields(ev, { origin: "imported" }),
    ),
    ...(p.attributes && p.attributes.length > 0
      ? {
          attributes: p.attributes.map((attr, idx) =>
            projectImportAttributeFields(attr, idx),
          ),
        }
      : {}),
  };
}
