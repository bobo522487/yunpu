import {
  lineage,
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
import { and, asc, eq } from "drizzle-orm";
import { requireMember, requireProjectMember } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { notFound, validationError } from "../../lib/errors";
import { createLineageInTx } from "../lineage/service";
import {
  createPersonEventInTx,
  createPersonInTx,
  createPersonNameInTx,
  createRelationInTx,
} from "../person/service";
import {
  createProjectInTx,
  getProjectInTx,
  type ProjectRecord,
} from "../project/service";
import {
  type GedcomExportEvent,
  type GedcomExportPerson,
  parseGedcomV7,
  serializeGedcomV7,
} from "./codec";

export interface GedcomImportSummary {
  project: ProjectRecord;
  stats: {
    lineageCount: number;
    personCount: number;
    relationCount: number;
    eventCount: number;
  };
  warnings: string[];
}

export async function exportProjectGedcom(
  userId: string,
  projectId: string,
): Promise<{ projectName: string; fileName: string; gedcomText: string }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      null,
    );

    const projectRecord = await getProjectInTx(db, projectId);
    if (!projectRecord) throw notFound();

    const [lineageRows, personRows, nameRows, relationRows, eventRows] =
      await Promise.all([
        db
          .select({
            id: lineage.id,
            name: lineage.name,
            surname: lineage.surname,
            hallName: lineage.hallName,
            progenitor: lineage.progenitor,
          })
          .from(lineage)
          .where(
            and(
              eq(lineage.organizationId, organizationId),
              eq(lineage.projectId, projectId),
            ),
          )
          .orderBy(asc(lineage.seq), asc(lineage.createdAt), asc(lineage.id)),
        db
          .select({
            id: person.id,
            lineageId: person.lineageId,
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
            ),
          )
          .orderBy(asc(person.createdAt), asc(person.id)),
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
            ),
          )
          .orderBy(asc(personEvent.sortOrder), asc(personEvent.createdAt)),
      ]);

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
        coupleEvents.push(ev);
      } else if (row.personId) {
        const list = eventsByPerson.get(row.personId) ?? [];
        list.push(ev);
        eventsByPerson.set(row.personId, list);
      }
    }

    const persons: GedcomExportPerson[] = personRows.map((row) => ({
      id: row.id,
      lineageId: row.lineageId,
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
      project: {
        name: projectRecord.name,
        surname: projectRecord.surname,
        ancestor: projectRecord.ancestor,
        hallName: projectRecord.hallName,
        originText: projectRecord.originText,
        description: projectRecord.description,
      },
      lineages: lineageRows,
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
      projectRecord.name.replace(/[/\\:*?"<>|]/g, "_").trim() || "family";
    const fileName = `${safeName}-${dateTag}.ged`;

    return { projectName: projectRecord.name, fileName, gedcomText };
  });
}

export async function importProjectGedcom(
  userId: string,
  organizationId: string,
  input: ImportGedcomInput,
): Promise<GedcomImportSummary> {
  const parsed = parseGedcomV7(input.gedcomText, {
    defaultLineageName: "主谱系",
  });

  if (parsed.persons.length === 0) {
    throw validationError({
      gedcomText: ["GEDCOM 文件中未找到有效的人物记录（INDI）"],
    });
  }

  const projectName = (
    input.name?.trim() ||
    parsed.project.name?.trim() ||
    "导入的家族项目"
  ).slice(0, 120);

  return withTenantTransaction({ userId }, async (db) => {
    await requireMember(db, organizationId, userId, "editor");

    const projectRecord = await createProjectInTx(
      db,
      organizationId,
      {
        name: projectName,
        status: "in_progress",
        surname: parsed.project.surname?.slice(0, 50),
        ancestor: parsed.project.ancestor?.slice(0, 120),
        hallName: parsed.project.hallName?.slice(0, 50),
        originText: parsed.project.originText?.slice(0, 200),
        description: parsed.project.description?.slice(0, 2000),
      },
      { skipStarterLineage: true },
    );

    // 1. 创建所有谱系
    const lineageIdByName = new Map<string, string>();
    for (let i = 0; i < parsed.lineages.length; i += 1) {
      const lin = parsed.lineages[i];
      if (!lin) continue;
      const { lineage: createdLin } = await createLineageInTx(
        db,
        organizationId,
        projectRecord.id,
        {
          name: lin.name.slice(0, 120),
          surname: lin.surname?.slice(0, 50),
          hallName: lin.hallName?.slice(0, 50),
          progenitor: lin.progenitor?.slice(0, 120),
          seq: i,
        },
        { skipStarterProgenitor: true },
      );
      lineageIdByName.set(lin.name, createdLin.id);
    }

    // 2. 创建人物、别名与个人事件
    const personIdByXref = new Map<string, string>();
    let eventCount = 0;

    for (const p of parsed.persons) {
      const lineageId = lineageIdByName.get(p.lineageName);
      if (!lineageId) continue;

      const createdPerson = await createPersonInTx(
        db,
        organizationId,
        projectRecord.id,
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
          projectRecord.id,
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
          projectRecord.id,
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

    // 3. 创建关系边（配偶与亲子，自动维护 LineageProjection）
    const spouseRelationIdByPair = new Map<string, string>();
    let relationCount = 0;
    const warnings = [...parsed.warnings];

    for (const rel of parsed.relations) {
      const fromId = personIdByXref.get(rel.fromXref);
      const toId = personIdByXref.get(rel.toXref);
      if (!fromId || !toId) continue;

      const createdRel = await createRelationInTx(
        db,
        organizationId,
        projectRecord.id,
        {
          fromPersonId: fromId,
          toPersonId: toId,
          kind: rel.kind,
          isPrimary: rel.isPrimary,
          sortOrder: rel.sortOrder,
          note: rel.notes?.slice(0, 1000),
        },
      );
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

    // 4. 创建夫妻事件（MARR / DIV）
    for (const cev of parsed.coupleEvents) {
      const relationId = spouseRelationIdByPair.get(
        `${cev.husbandXref}::${cev.wifeXref}`,
      );
      const husbandId = personIdByXref.get(cev.husbandXref);
      if (!relationId || !husbandId) continue;

      await createPersonEventInTx(
        db,
        organizationId,
        projectRecord.id,
        husbandId,
        {
          type: cev.type,
          relationId,
          structuredDate: cev.structuredDate ?? undefined,
          structuredPlace: cev.structuredPlace ?? undefined,
          description: cev.description?.slice(0, 2000),
          sortOrder: cev.sortOrder,
        },
      );
      eventCount += 1;
    }

    return {
      project: projectRecord,
      stats: {
        lineageCount: lineageIdByName.size,
        personCount: personIdByXref.size,
        relationCount,
        eventCount,
      },
      warnings,
    };
  });
}
