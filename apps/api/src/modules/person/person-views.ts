import { person, personEvent, personName, personRelation } from "@yunpu/db";
import type {
  MemberRole,
  PersonDto,
  PersonEventDto,
  PersonNameDto,
  ProjectionDto,
  RelationDto,
  SubgraphPayload,
} from "@yunpu/shared";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { filterVisibleItems } from "./pii";

export type ProjectTx = {
  db: TxDatabase;
  organizationId: string;
  projectId: string;
  userId?: string;
  role?: MemberRole;
};

export type PersonNameView = PersonNameDto;
export type PersonEventView = PersonEventDto;
export type PersonView = PersonDto;
export type RelationView = RelationDto;
export type ProjectionView = ProjectionDto;
export type SubgraphResult = SubgraphPayload;

/** Correlated subquery deriving siblingOrder from the primary parent edge's sort_order. */
export const primarySiblingOrderSql = sql<number | null>`(
  SELECT pr.sort_order FROM person_relation pr
   WHERE pr.project_id = ${person.projectId}
     AND pr.to_person_id = ${person.id}
     AND pr.is_primary
   LIMIT 1
)`;

export const personBaseColumns = {
  id: person.id,
  projectId: person.projectId,
  lineageId: person.lineageId,
  sex: person.sex,
  surname: person.surname,
  displayName: person.displayName,
  birthYear: person.birthYear,
  deathYear: person.deathYear,
  isLiving: person.isLiving,
  generationWord: person.generationWord,
  relationTitle: person.relationTitle,
  // Legacy DTO field, now derived from the primary parent edge's sort_order.
  siblingOrder: primarySiblingOrderSql,
  biography: person.biography,
  notes: person.notes,
  avatarKey: person.avatarKey,
  avatarAssetId: person.avatarAssetId,
  privacyLevel: person.privacyLevel,
  mergedIntoId: person.mergedIntoId,
  extras: person.extras,
  version: person.version,
  createdAt: timestamp(person.createdAt),
  updatedAt: timestamp(person.updatedAt),
};

export const personNameColumns = {
  id: personName.id,
  projectId: personName.projectId,
  personId: personName.personId,
  kind: personName.kind,
  value: personName.value,
  surname: personName.surname,
  romanizedSurname: personName.romanizedSurname,
  romanizedName: personName.romanizedName,
  romanizedSuffix: personName.romanizedSuffix,
  label: personName.label,
  isPrimary: personName.isPrimary,
  sortOrder: personName.sortOrder,
  createdAt: timestamp(personName.createdAt),
  updatedAt: timestamp(personName.updatedAt),
};

export const personEventColumns = {
  id: personEvent.id,
  projectId: personEvent.projectId,
  personId: personEvent.personId,
  relationId: personEvent.relationId,
  type: personEvent.type,
  subType: personEvent.subType,
  structuredDate: personEvent.structuredDate,
  sortDate: personEvent.sortDate,
  structuredPlace: personEvent.structuredPlace,
  description: personEvent.description,
  metadata: personEvent.metadata,
  visibility: personEvent.visibility,
  origin: personEvent.origin,
  extras: personEvent.extras,
  sortOrder: personEvent.sortOrder,
  createdAt: timestamp(personEvent.createdAt),
  updatedAt: timestamp(personEvent.updatedAt),
};

export const relationColumns = {
  id: personRelation.id,
  projectId: personRelation.projectId,
  fromPersonId: personRelation.fromPersonId,
  toPersonId: personRelation.toPersonId,
  kind: personRelation.kind,
  fromRoleLabel: personRelation.fromRoleLabel,
  toRoleLabel: personRelation.toRoleLabel,
  sortOrder: personRelation.sortOrder,
  isPrimary: personRelation.isPrimary,
  note: personRelation.note,
  createdAt: timestamp(personRelation.createdAt),
  updatedAt: timestamp(personRelation.updatedAt),
};

type PersonRawRow = Omit<
  PersonView,
  | "givenName"
  | "romanizedSurname"
  | "romanizedName"
  | "romanizedSuffix"
  | "birthInfo"
  | "deathInfo"
  | "names"
  | "events"
>;

export function mapPersonRow(row: PersonRawRow): PersonView {
  return {
    ...row,
    birthInfo: null,
    deathInfo: null,
    givenName: null,
    romanizedSurname: null,
    romanizedName: null,
    romanizedSuffix: null,
  };
}

function deriveGivenName(value: string | undefined, surname?: string | null) {
  if (!value) return null;
  if (surname && value.startsWith(surname) && value.length > surname.length) {
    return value.slice(surname.length);
  }
  return value === surname ? null : value;
}

/** SSOT read adapter: legacy DTO fields are projected from names/events. */
function deriveLegacyFields(
  item: PersonView,
  names: PersonNameView[],
  events: PersonEventView[],
): PersonView {
  const primary = names.find((name) => name.isPrimary);
  const birth = events.find((event) => event.type === "birth");
  const death = events.find((event) => event.type === "death");
  const burial = events.find((event) => event.type === "burial");
  return {
    ...item,
    displayName: primary?.value ?? item.displayName ?? item.surname ?? "",
    givenName: deriveGivenName(
      primary?.value,
      primary?.surname ?? item.surname,
    ),
    romanizedSurname: primary?.romanizedSurname ?? null,
    romanizedName: primary?.romanizedName ?? null,
    romanizedSuffix: primary?.romanizedSuffix ?? null,
    birthInfo: birth
      ? {
          structuredDate: birth.structuredDate ?? undefined,
          structuredPlace: birth.structuredPlace ?? undefined,
          summary: birth.description ?? undefined,
        }
      : null,
    deathInfo: death
      ? {
          structuredDate: death.structuredDate ?? undefined,
          structuredPlace: death.structuredPlace ?? undefined,
          structuredBurialDate: burial?.structuredDate ?? undefined,
          structuredBurialPlace: burial?.structuredPlace ?? undefined,
          cause: death.metadata?.cause ?? undefined,
          manualAge: death.metadata?.manualAge ?? undefined,
          summary: death.description ?? undefined,
        }
      : null,
  };
}

export function mapEventRow(row: PersonEventView): PersonEventView {
  return {
    ...row,
    structuredDate: row.structuredDate ?? null,
    structuredPlace: row.structuredPlace ?? null,
    metadata: row.metadata ?? null,
  };
}

export async function hydratePersonsDetails(
  tx: Pick<ProjectTx, "db" | "projectId" | "role">,
  persons: PersonView[],
  options: {
    includeNames?: boolean;
    includeEvents?: boolean;
    /** When true (and includeEvents is false), still loads birth/death rows to project birthInfo/deathInfo for accurate card lifespans. */
    includeVitalEvents?: boolean;
  } = {},
): Promise<PersonView[]> {
  if (persons.length === 0) return [];
  const includeNames = options.includeNames ?? true;
  const includeEvents = options.includeEvents ?? true;
  const includeVitalEvents = options.includeVitalEvents ?? includeEvents;
  if (!includeNames && !includeEvents && !includeVitalEvents) return persons;

  const { db, projectId } = tx;
  const personIds = persons.map((item) => item.id);
  const [nameRows, personalEventRows, coupleRelations] = await Promise.all([
    includeNames
      ? db
          .select(personNameColumns)
          .from(personName)
          .where(
            and(
              eq(personName.projectId, projectId),
              inArray(personName.personId, personIds),
            ),
          )
          .orderBy(asc(personName.createdAt), asc(personName.id))
      : Promise.resolve([]),
    includeEvents || includeVitalEvents
      ? db
          .select(personEventColumns)
          .from(personEvent)
          .where(
            includeEvents
              ? and(
                  eq(personEvent.projectId, projectId),
                  inArray(personEvent.personId, personIds),
                )
              : and(
                  eq(personEvent.projectId, projectId),
                  inArray(personEvent.personId, personIds),
                  inArray(personEvent.type, ["birth", "death"]),
                ),
          )
          .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt))
      : Promise.resolve([]),
    includeEvents
      ? db
          .select({
            id: personRelation.id,
            fromPersonId: personRelation.fromPersonId,
            toPersonId: personRelation.toPersonId,
          })
          .from(personRelation)
          .where(
            and(
              eq(personRelation.projectId, projectId),
              inArray(personRelation.kind, ["spouse", "partner"]),
              or(
                inArray(personRelation.fromPersonId, personIds),
                inArray(personRelation.toPersonId, personIds),
              ),
            ),
          )
      : Promise.resolve([]),
  ]);

  const coupleRelationIds = coupleRelations.map((r) => r.id);
  const relationEventRows =
    includeEvents && coupleRelationIds.length > 0
      ? await db
          .select(personEventColumns)
          .from(personEvent)
          .where(
            and(
              eq(personEvent.projectId, projectId),
              inArray(personEvent.relationId, coupleRelationIds),
            ),
          )
          .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt))
      : [];

  const namesByPerson = new Map<string, PersonNameView[]>();
  for (const row of nameRows) {
    const list = namesByPerson.get(row.personId) ?? [];
    list.push(row);
    namesByPerson.set(row.personId, list);
  }

  const personIdSet = new Set(personIds);
  const eventsByPerson = new Map<string, PersonEventView[]>();
  for (const row of personalEventRows) {
    if (!row.personId) continue;
    const list = eventsByPerson.get(row.personId) ?? [];
    list.push(mapEventRow(row));
    eventsByPerson.set(row.personId, list);
  }

  const relationEndpoints = new Map(
    coupleRelations.map((r) => [r.id, [r.fromPersonId, r.toPersonId] as const]),
  );
  for (const row of relationEventRows) {
    if (!row.relationId) continue;
    const endpoints = relationEndpoints.get(row.relationId);
    if (!endpoints) continue;
    const mapped = mapEventRow(row);
    for (const pid of endpoints) {
      if (!personIdSet.has(pid)) continue;
      const list = eventsByPerson.get(pid) ?? [];
      list.push(mapped);
      eventsByPerson.set(pid, list);
    }
  }

  return persons.map((item) => {
    const names = namesByPerson.get(item.id) ?? [];
    const rawEvents = eventsByPerson.get(item.id) ?? [];
    const events = tx.role ? filterVisibleItems(rawEvents, tx.role) : rawEvents;
    const derived = deriveLegacyFields(item, names, events);
    return {
      ...derived,
      ...(includeNames ? { names } : {}),
      ...(includeEvents ? { events } : {}),
    };
  });
}
