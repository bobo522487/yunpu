import {
  lineage,
  person,
  personEvent,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  ApiRelationKind,
  CreatePersonEventInput,
  CreateRelativeEventInput,
  GenealogyDateInput,
} from "@yunpu/shared";
import { COUPLE_EVENT_TYPES } from "@yunpu/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { notFound, validationError } from "../../lib/errors";
import type { ProjectTx, RelationView } from "./person-views";
import { getRelation } from "./reads";

export const ALL_PARENT_CHILD_RELATION_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
] as const;

// ---- pure write-invariant helpers (exported for direct unit testing) ----

function parseIsoYearFromNormalized(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const match = /^(-?\d+)-/.exec(iso.trim());
  if (!match) return null;
  const yr = Number.parseInt(match[1], 10);
  return Number.isInteger(yr) ? yr : null;
}

/**
 * Single authoritative year-extraction rule shared by `POST /persons`,
 * `PUT /persons/:id/aggregate`, and vital-event year sync.
 *
 * Extracts an integer year from `kind: "date"` (`parts.year`) or `kind: "range"`
 * (`start.parts.year`). Returns `null` for `phrase`, `regnal`/`sexagenary` without
 * a numeric year, or non-integer values.
 */
export function extractYearFromDate(
  date: GenealogyDateInput | null | undefined,
): number | null {
  if (!date || typeof date !== "object") return null;
  if (date.kind === "date") {
    const normalized = (date as { normalized?: { start?: unknown } | null })
      .normalized;
    const normYear = parseIsoYearFromNormalized(normalized?.start);
    if (normYear !== null) return normYear;
    const parts = date.parts as { year?: unknown };
    return typeof parts.year === "number" && Number.isInteger(parts.year)
      ? parts.year
      : null;
  }
  if (date.kind === "range") {
    const normalized = (date as { normalized?: { start?: unknown } | null })
      .normalized;
    const normYear = parseIsoYearFromNormalized(normalized?.start);
    if (normYear !== null) return normYear;
    const parts = date.start.parts as { year?: unknown };
    return typeof parts.year === "number" && Number.isInteger(parts.year)
      ? parts.year
      : null;
  }
  if (date.kind === "phrase") {
    const text = (date as { originalText?: unknown }).originalText;
    if (typeof text === "string") {
      const match = /(?<!\d)(-?\d{4})(?!\d)/.exec(text);
      if (match) {
        const yr = Number.parseInt(match[1], 10);
        if (Number.isInteger(yr)) return yr;
      }
    }
  }
  return null;
}

export function isSymmetricRelationKind(kind: ApiRelationKind): boolean {
  return kind === "spouse" || kind === "partner";
}

export function normalizeSymmetricPair(
  fromPersonId: string,
  toPersonId: string,
  fromRoleLabel?: string | null,
  toRoleLabel?: string | null,
): {
  fromPersonId: string;
  toPersonId: string;
  fromRoleLabel: string | null | undefined;
  toRoleLabel: string | null | undefined;
} {
  if (fromPersonId < toPersonId) {
    return { fromPersonId, toPersonId, fromRoleLabel, toRoleLabel };
  }
  return {
    fromPersonId: toPersonId,
    toPersonId: fromPersonId,
    fromRoleLabel: toRoleLabel,
    toRoleLabel: fromRoleLabel,
  };
}

/** POST /relatives creates spouse relations and couple events in one transaction. */
export function bindCoupleEventRelation(
  event: CreateRelativeEventInput,
  personId: string,
  relations: RelationView[],
): CreatePersonEventInput {
  const isCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
    event.type,
  );
  if (!isCouple || event.relationId) {
    return event as CreatePersonEventInput;
  }
  const relation = relations.find(
    (item) =>
      isSymmetricRelationKind(item.kind) &&
      (item.fromPersonId === personId || item.toPersonId === personId),
  );
  if (!relation) {
    throw validationError({
      relationId: ["结婚/离婚事件必须绑定配偶关系 relationId"],
    });
  }
  return { ...event, relationId: relation.id };
}

// ---- internal SQL helpers ----

export async function resolveOrCreateDefaultLineageId(
  tx: ProjectTx,
): Promise<string> {
  const existing = await tx.db
    .select({ id: lineage.id })
    .from(lineage)
    .where(eq(lineage.projectId, tx.projectId))
    .orderBy(asc(lineage.seq), asc(lineage.createdAt), asc(lineage.id))
    .limit(1);
  if (existing[0]) return existing[0].id;

  const inserted = await tx.db
    .insert(lineage)
    .values({
      projectId: tx.projectId,
      name: "主谱系",
    })
    .returning({ id: lineage.id });
  return inserted[0].id;
}

export async function clearPrimaryPersonName(
  tx: ProjectTx,
  personId: string,
): Promise<void> {
  await tx.db
    .update(personName)
    .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.isPrimary, true),
      ),
    );
}

export async function clearPrimaryParentRelation(
  tx: ProjectTx,
  toPersonId: string,
): Promise<void> {
  await tx.db
    .update(personRelation)
    .set({ isPrimary: false, updatedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.toPersonId, toPersonId),
        eq(personRelation.isPrimary, true),
      ),
    );
}

export async function assertCoupleRelationForPerson(
  tx: ProjectTx,
  personId: string,
  relationId: string,
): Promise<void> {
  const rel = await getRelation(tx, relationId);
  if (!rel) throw notFound();
  if (rel.fromPersonId !== personId && rel.toPersonId !== personId) {
    throw notFound();
  }
  if (!isSymmetricRelationKind(rel.kind)) {
    throw validationError({
      relationId: ["仅配偶/伴侣关系可挂载结婚或离婚事件"],
    });
  }
}

export async function syncPersonVitalYearForType(
  tx: ProjectTx,
  personId: string,
  vitalType: "birth" | "death",
  options: { markDeceased?: boolean } = {},
): Promise<void> {
  const rows = await tx.db
    .select({ structuredDate: personEvent.structuredDate })
    .from(personEvent)
    .where(
      and(
        eq(personEvent.projectId, tx.projectId),
        eq(personEvent.personId, personId),
        eq(personEvent.type, vitalType),
      ),
    )
    .limit(1);
  const year = rows[0] ? extractYearFromDate(rows[0].structuredDate) : null;
  await tx.db
    .update(person)
    .set({
      ...(vitalType === "birth" ? { birthYear: year } : { deathYear: year }),
      ...(options.markDeceased ? { isLiving: false } : {}),
      updatedAt: sql`clock_timestamp()`,
    })
    .where(and(eq(person.projectId, tx.projectId), eq(person.id, personId)));
}
