import type { ApiRelationKind, PersonNameKind, PersonSex } from "@yunpu/shared";
import type { LineageRecord } from "../lineage/service";
import type { ReplaceLineageGraphInput } from "../person/mutations";
import type {
  PersonEventView,
  PersonView,
  RelationView,
} from "../person/person-views";
import {
  projectExportEvent,
  projectImportEventFields,
  projectImportPersonSpec,
} from "./gedcomCanonicalCodec";
import type {
  GedcomExportBundle,
  GedcomExportPerson,
  GedcomImportResult,
} from "./gedcomTypes";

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
      .filter((ev) => !ev.relationId)
      .map(projectExportEvent),
    extras: row.extras ?? null,
  }));

  const coupleEvents = graph.coupleEvents
    .filter((ev) => Boolean(ev.relationId && relationIdSet.has(ev.relationId)))
    .map(projectExportEvent);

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
    persons: parsed.persons.map(projectImportPersonSpec),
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
      ...projectImportEventFields(cev),
    })),
  };
}
