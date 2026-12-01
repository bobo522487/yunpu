import {
  lineageProjection,
  person,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  ApiRelationKind,
  GenealogyDateInput,
  GenealogyPlaceInput,
  ImportGedcomInput,
  PersonEventType,
  PersonNameKind,
  PersonSex,
} from "@yunpu/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { requireProjectMember } from "../../access";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { notFound, validationError } from "../../lib/errors";
import {
  createLineageInTx,
  getLineageInTx,
  type LineageRecord,
} from "../lineage/service";
import {
  createPersonEventInTx,
  createPersonInTx,
  createPersonNameInTx,
  createRelationInTx,
} from "../person/service";
import {
  type GedcomExportEvent,
  type GedcomExportPerson,
  type GedcomImportResult,
  parseGedcomV7,
  serializeGedcomV7,
} from "./codec";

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

    const personRows = await db
      .select({
        id: person.id,
        surname: person.surname,
        displayName: person.displayName,
        sex: person.sex,
        isLiving: person.isLiving,
        generationWord: person.generationWord,
        relationTitle: person.relationTitle,
        biography: person.biography,
        notes: person.notes,
        birthYear: person.birthYear,
        deathYear: person.deathYear,
      })
      .from(person)
      .where(
        and(
          eq(person.organizationId, organizationId),
          eq(person.projectId, projectId),
          eq(person.lineageId, lineageId),
        ),
      )
      .orderBy(asc(person.createdAt), asc(person.id));

    const personIds = personRows.map((p) => p.id);

    const [nameRows, relationRows, eventRows] =
      personIds.length > 0
        ? await Promise.all([
            db
              .select({
                personId: personName.personId,
                kind: personName.kind,
                value: personName.value,
                label: personName.label,
                isPrimary: personName.isPrimary,
              })
              .from(personName)
              .where(
                and(
                  eq(personName.organizationId, organizationId),
                  eq(personName.projectId, projectId),
                  inArray(personName.personId, personIds),
                ),
              )
              .orderBy(asc(personName.createdAt), asc(personName.id)),
            db
              .select({
                id: personRelation.id,
                fromPersonId: personRelation.fromPersonId,
                toPersonId: personRelation.toPersonId,
                kind: personRelation.kind,
                isPrimary: personRelation.isPrimary,
                fromRoleLabel: personRelation.fromRoleLabel,
                toRoleLabel: personRelation.toRoleLabel,
                sortOrder: personRelation.sortOrder,
                notes: personRelation.note,
              })
              .from(personRelation)
              .where(
                and(
                  eq(personRelation.organizationId, organizationId),
                  eq(personRelation.projectId, projectId),
                  inArray(personRelation.fromPersonId, personIds),
                  inArray(personRelation.toPersonId, personIds),
                ),
              )
              .orderBy(
                asc(personRelation.sortOrder),
                asc(personRelation.createdAt),
              ),
            db
              .select({
                personId: personEvent.personId,
                relationId: personEvent.relationId,
                type: personEvent.type,
                structuredDate: personEvent.structuredDate,
                structuredPlace: personEvent.structuredPlace,
                description: personEvent.description,
                metadata: personEvent.metadata,
                sortOrder: personEvent.sortOrder,
              })
              .from(personEvent)
              .where(
                and(
                  eq(personEvent.organizationId, organizationId),
                  eq(personEvent.projectId, projectId),
                  inArray(personEvent.personId, personIds),
                ),
              )
              .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt)),
          ])
        : [[], [], []];

    const relationIdSet = new Set(relationRows.map((r) => r.id));

    const namesByPerson = new Map<string, GedcomExportPerson["names"]>();
    for (const row of nameRows) {
      const list = namesByPerson.get(row.personId) ?? [];
      list.push({
        kind: row.kind as PersonNameKind,
        value: row.value,
        label: row.label,
        isPrimary: row.isPrimary,
      });
      namesByPerson.set(row.personId, list);
    }

    const eventsByPerson = new Map<string, GedcomExportEvent[]>();
    const coupleEvents: GedcomExportEvent[] = [];
    for (const row of eventRows) {
      const ev: GedcomExportEvent = {
        type: row.type as PersonEventType,
        personId: row.personId,
        relationId: row.relationId,
        structuredDate: (row.structuredDate ??
          null) as GenealogyDateInput | null,
        structuredPlace: (row.structuredPlace ??
          null) as GenealogyPlaceInput | null,
        description: row.description,
        metadata: (row.metadata ?? null) as Record<string, unknown> | null,
        sortOrder: row.sortOrder,
      };
      if (row.type === "marriage" || row.type === "divorce") {
        if (row.relationId && relationIdSet.has(row.relationId)) {
          coupleEvents.push(ev);
        }
      } else if (row.personId) {
        const list = eventsByPerson.get(row.personId) ?? [];
        list.push(ev);
        eventsByPerson.set(row.personId, list);
      }
    }

    const persons: GedcomExportPerson[] = personRows.map((row) => ({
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
      names: namesByPerson.get(row.id) ?? [],
      events: eventsByPerson.get(row.id) ?? [],
    }));

    const gedcomText = serializeGedcomV7({
      lineage: {
        name: lineageRecord.name,
        surname: lineageRecord.surname,
        hallName: lineageRecord.hallName,
        progenitor: lineageRecord.progenitor,
      },
      persons,
      relations: relationRows.map((r) => ({
        ...r,
        kind: r.kind as ApiRelationKind,
        sortOrder: r.sortOrder ?? 0,
      })),
      coupleEvents,
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    const safeName =
      lineageRecord.name.replace(/[/\\:*?"<>|]/g, "_").trim() || "lineage";
    const fileName = `${safeName}-${dateTag}.ged`;

    return { lineageName: lineageRecord.name, fileName, gedcomText };
  });
}

async function populateLineageFromParsedGedcomInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  lineageId: string,
  parsed: GedcomImportResult,
): Promise<{ personCount: number; relationCount: number; eventCount: number }> {
  const personIdByXref = new Map<string, string>();
  let eventCount = 0;

  for (const p of parsed.persons) {
    const createdPerson = await createPersonInTx(
      db,
      organizationId,
      projectId,
      {
        lineageId,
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
    );
    personIdByXref.set(p.xref, createdPerson.id);

    for (const alias of p.names) {
      await createPersonNameInTx(
        db,
        organizationId,
        projectId,
        createdPerson.id,
        {
          kind: alias.kind,
          value: alias.value.slice(0, 120),
          label: alias.label?.slice(0, 40),
        },
      );
    }

    for (const ev of p.events) {
      await createPersonEventInTx(
        db,
        organizationId,
        projectId,
        createdPerson.id,
        {
          type: ev.type,
          structuredDate: ev.structuredDate ?? undefined,
          structuredPlace: ev.structuredPlace ?? undefined,
          description: ev.description?.slice(0, 2000),
          metadata: ev.metadata,
          sortOrder: ev.sortOrder,
        },
      );
      eventCount += 1;
    }
  }

  const spouseRelationIdByPair = new Map<string, string>();
  let relationCount = 0;

  for (const rel of parsed.relations) {
    const fromId = personIdByXref.get(rel.fromXref);
    const toId = personIdByXref.get(rel.toXref);
    if (!fromId || !toId) continue;

    const createdRel = await createRelationInTx(db, organizationId, projectId, {
      fromPersonId: fromId,
      toPersonId: toId,
      kind: rel.kind,
      isPrimary: rel.isPrimary,
      sortOrder: rel.sortOrder,
      note: rel.notes?.slice(0, 1000),
    });
    relationCount += 1;

    if (rel.kind === "spouse" || rel.kind === "partner") {
      spouseRelationIdByPair.set(
        `${rel.fromXref}::${rel.toXref}`,
        createdRel.id,
      );
      spouseRelationIdByPair.set(
        `${rel.toXref}::${rel.fromXref}`,
        createdRel.id,
      );
    }
  }

  for (const cev of parsed.coupleEvents) {
    const relationId = spouseRelationIdByPair.get(
      `${cev.husbandXref}::${cev.wifeXref}`,
    );
    const husbandId = personIdByXref.get(cev.husbandXref);
    if (!relationId || !husbandId) continue;

    await createPersonEventInTx(db, organizationId, projectId, husbandId, {
      type: cev.type,
      relationId,
      structuredDate: cev.structuredDate ?? undefined,
      structuredPlace: cev.structuredPlace ?? undefined,
      description: cev.description?.slice(0, 2000),
      sortOrder: cev.sortOrder,
    });
    eventCount += 1;
  }

  return {
    personCount: personIdByXref.size,
    relationCount,
    eventCount,
  };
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

    const stats = await populateLineageFromParsedGedcomInTx(
      db,
      organizationId,
      projectId,
      createdLineage.id,
      parsed,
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

    // 事务内清理该谱系现有人物及其投影/名号/关系/事件
    const existingPersonRows = await db
      .select({ id: person.id })
      .from(person)
      .where(
        and(
          eq(person.organizationId, organizationId),
          eq(person.projectId, projectId),
          eq(person.lineageId, lineageId),
        ),
      );
    const existingIds = existingPersonRows.map((p) => p.id);
    if (existingIds.length > 0) {
      await db
        .delete(lineageProjection)
        .where(
          and(
            eq(lineageProjection.organizationId, organizationId),
            eq(lineageProjection.projectId, projectId),
            inArray(lineageProjection.personId, existingIds),
          ),
        );
      await db
        .delete(personEvent)
        .where(
          and(
            eq(personEvent.organizationId, organizationId),
            eq(personEvent.projectId, projectId),
            inArray(personEvent.personId, existingIds),
          ),
        );
      await db
        .delete(personRelation)
        .where(
          and(
            eq(personRelation.organizationId, organizationId),
            eq(personRelation.projectId, projectId),
            inArray(personRelation.fromPersonId, existingIds),
          ),
        );
      await db
        .delete(personName)
        .where(
          and(
            eq(personName.organizationId, organizationId),
            eq(personName.projectId, projectId),
            inArray(personName.personId, existingIds),
          ),
        );
      await db
        .delete(person)
        .where(
          and(
            eq(person.organizationId, organizationId),
            eq(person.projectId, projectId),
            eq(person.lineageId, lineageId),
          ),
        );
    }

    const stats = await populateLineageFromParsedGedcomInTx(
      db,
      organizationId,
      projectId,
      lineageId,
      parsed,
    );

    return {
      lineage: existingLineage,
      stats,
      warnings: parsed.warnings,
    };
  });
}
