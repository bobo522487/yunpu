import type {
  ApiRelationKind,
  GenealogyDateInput,
  GenealogyPlaceInput,
  PersonEventType,
  PersonNameKind,
  PersonSex,
} from "@yunpu/shared";
import type { LineageRecord } from "../lineage/service";
import type {
  PersonEventView,
  PersonView,
  RelationView,
  ReplaceLineageGraphInput,
} from "../person/service";
import type {
  GedcomExportBundle,
  GedcomExportEvent,
  GedcomExportPerson,
  GedcomImportResult,
} from "./codec";

export function toGedcomExportBundle(
  lineageRecord: Pick<
    LineageRecord,
    "name" | "surname" | "hallName" | "progenitor"
  >,
  graph: {
    persons: PersonView[];
    relations: RelationView[];
    coupleEvents: PersonEventView[];
  },
): GedcomExportBundle {
  const relationIdSet = new Set(graph.relations.map((r) => r.id));

  const persons: GedcomExportPerson[] = graph.persons.map((row) => ({
    id: row.id,
    surname: row.surname,
    displayName: row.displayName,
    sex: row.sex as PersonSex,
    isLiving: row.isLiving,
    generationWord: row.generationWord,
    relationTitle: row.relationTitle,
    biography: row.biography,
    notes: row.notes,
    birthYear: row.birthYear,
    deathYear: row.deathYear,
    names: (row.names ?? []).map((n) => ({
      kind: n.kind as PersonNameKind,
      value: n.value,
      label: n.label,
      isPrimary: n.isPrimary,
    })),
    events: (row.events ?? [])
      .filter((ev) => ev.type !== "marriage" && ev.type !== "divorce")
      .map(
        (ev): GedcomExportEvent => ({
          type: ev.type as PersonEventType,
          personId: ev.personId,
          relationId: ev.relationId,
          structuredDate: (ev.structuredDate ??
            null) as GenealogyDateInput | null,
          structuredPlace: (ev.structuredPlace ??
            null) as GenealogyPlaceInput | null,
          description: ev.description,
          metadata: (ev.metadata ?? null) as Record<string, unknown> | null,
          sortOrder: ev.sortOrder,
        }),
      ),
  }));

  const coupleEvents: GedcomExportEvent[] = graph.coupleEvents
    .filter(
      (ev) =>
        (ev.type === "marriage" || ev.type === "divorce") &&
        ev.relationId &&
        relationIdSet.has(ev.relationId),
    )
    .map((ev) => ({
      type: ev.type as PersonEventType,
      personId: ev.personId,
      relationId: ev.relationId,
      structuredDate: (ev.structuredDate ?? null) as GenealogyDateInput | null,
      structuredPlace: (ev.structuredPlace ??
        null) as GenealogyPlaceInput | null,
      description: ev.description,
      metadata: (ev.metadata ?? null) as Record<string, unknown> | null,
      sortOrder: ev.sortOrder,
    }));

  return {
    lineage: {
      name: lineageRecord.name,
      surname: lineageRecord.surname,
      hallName: lineageRecord.hallName,
      progenitor: lineageRecord.progenitor,
    },
    persons,
    relations: graph.relations.map((r) => ({
      id: r.id,
      fromPersonId: r.fromPersonId,
      toPersonId: r.toPersonId,
      kind: r.kind as ApiRelationKind,
      isPrimary: r.isPrimary,
      fromRoleLabel: r.fromRoleLabel,
      toRoleLabel: r.toRoleLabel,
      sortOrder: r.sortOrder ?? 0,
      notes: r.note,
    })),
    coupleEvents,
  };
}

export function toReplaceLineageGraphInput(
  parsed: GedcomImportResult,
): ReplaceLineageGraphInput {
  return {
    persons: parsed.persons.map((p) => ({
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
      },
      names: p.names.map((alias) => ({
        kind: alias.kind,
        value: alias.value.slice(0, 120),
        label: alias.label?.slice(0, 40),
      })),
      events: p.events.map((ev) => ({
        type: ev.type,
        structuredDate: ev.structuredDate ?? undefined,
        structuredPlace: ev.structuredPlace ?? undefined,
        description: ev.description?.slice(0, 2000),
        metadata: ev.metadata,
        sortOrder: ev.sortOrder,
      })),
    })),
    relations: parsed.relations.map((rel) => ({
      fromRefKey: rel.fromXref,
      toRefKey: rel.toXref,
      kind: rel.kind,
      isPrimary: rel.isPrimary,
      sortOrder: rel.sortOrder,
      note: rel.notes?.slice(0, 1000),
    })),
    coupleEvents: parsed.coupleEvents.map((cev) => ({
      husbandRefKey: cev.husbandXref,
      wifeRefKey: cev.wifeXref,
      type: cev.type,
      structuredDate: cev.structuredDate ?? undefined,
      structuredPlace: cev.structuredPlace ?? undefined,
      description: cev.description?.slice(0, 2000),
      sortOrder: cev.sortOrder,
    })),
  };
}
