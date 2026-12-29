import { person, personEvent, personRelation } from "@yunpu/db";
import type {
  CreateRelativeInput,
  ReorderPersonChildrenInput,
  UpdatePersonAggregateInput,
} from "@yunpu/shared";
import {
  findBirthYearOrderConflict,
  needsManualRankReorder,
} from "@yunpu/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { notFound, validationError } from "../../lib/errors";
import {
  createPersonAttributeMutation,
  deletePersonAttributeMutation,
  updatePersonAttributeMutation,
} from "./attributes";
import { computeChildOrderUpdates } from "./childOrder";
import {
  ALL_PARENT_CHILD_RELATION_KINDS,
  bindCoupleEventRelation,
} from "./mutation-helpers";
import {
  casUpdatePersonCore,
  createPersonMutation,
  createPersonNameMutation,
  deletePersonNameMutation,
  updatePersonNameMutation,
} from "./mutations-person";
import {
  createPersonEventMutation,
  createRelationMutation,
  deletePersonEventMutation,
  deleteRelationMutation,
  updatePersonEventMutation,
  updateRelationMutation,
} from "./mutations-relation-event";
import type {
  PersonEventView,
  PersonView,
  ProjectionView,
  ProjectTx,
  RelationView,
} from "./person-views";
import {
  getPerson,
  getPersonAnchorInfo,
  getProjectionForPerson,
  getRelation,
  listRelationsForPerson,
  personExistsInProject,
} from "./reads";

export async function updatePersonAggregateMutation(
  tx: ProjectTx,
  personId: string,
  input: UpdatePersonAggregateInput,
): Promise<{
  person: PersonView;
  relations: RelationView[];
  projection: ProjectionView | null;
}> {
  const mutatesDeathEvent =
    (input.events?.create ?? []).some((ev) => ev.type === "death") ||
    (input.events?.update ?? []).some((ev) => ev.type === "death");
  if (input.person?.isLiving === true && mutatesDeathEvent) {
    throw validationError({
      isLiving: ["在世人物不能同时记录死亡事件"],
    });
  }

  const updatedBase = await casUpdatePersonCore(
    tx,
    personId,
    input.version,
    input.person ?? {},
    { hydrate: false },
  );

  if (input.names) {
    for (const nameId of input.names.deleteIds ?? []) {
      await deletePersonNameMutation(tx, personId, nameId);
    }
    for (const { id, ...patch } of input.names.update ?? []) {
      await updatePersonNameMutation(tx, personId, id, patch);
    }
    for (const item of input.names.create ?? []) {
      await createPersonNameMutation(tx, personId, item);
    }
  }

  if (input.attributes) {
    for (const attributeId of input.attributes.deleteIds ?? []) {
      await deletePersonAttributeMutation(tx, personId, attributeId, {
        bumpPersonVersion: false,
      });
    }
    for (const { id, ...patch } of input.attributes.update ?? []) {
      await updatePersonAttributeMutation(tx, personId, id, patch, {
        bumpPersonVersion: false,
      });
    }
    for (const item of input.attributes.create ?? []) {
      await createPersonAttributeMutation(tx, personId, item, {
        bumpPersonVersion: false,
      });
    }
  }

  if (input.events) {
    for (const eventId of input.events.deleteIds ?? []) {
      await deletePersonEventMutation(tx, personId, eventId);
    }
    for (const { id, ...patch } of input.events.update ?? []) {
      await updatePersonEventMutation(tx, personId, id, patch);
    }
    for (const item of input.events.create ?? []) {
      await createPersonEventMutation(tx, personId, item);
    }
  }

  // 在事件删改之后再核验最终在世状态与死亡事件一致性，确保 isLiving=true + deleteIds(death) 可单次原子完成
  if (input.person?.isLiving === true) {
    const remainingDeaths = await tx.db
      .select({ id: personEvent.id })
      .from(personEvent)
      .where(
        and(
          eq(personEvent.projectId, tx.projectId),
          eq(personEvent.personId, personId),
          eq(personEvent.type, "death"),
        ),
      )
      .limit(1);
    if (remainingDeaths.length > 0) {
      throw validationError({
        isLiving: ["在世人物不能保留死亡事件，请同时删除死亡事件"],
      });
    }
  }

  if (input.relations) {
    for (const relationId of input.relations.deleteIds ?? []) {
      const existing = await getRelation(tx, relationId);
      if (
        !existing ||
        (existing.fromPersonId !== personId && existing.toPersonId !== personId)
      ) {
        throw notFound();
      }
      await deleteRelationMutation(tx, relationId);
    }
    for (const { id, ...patch } of input.relations.update ?? []) {
      await updateRelationMutation(tx, id, patch, personId);
    }
    for (const item of input.relations.create ?? []) {
      if (item.fromPersonId !== personId && item.toPersonId !== personId) {
        throw validationError({
          relations: ["关系必须关联当前人物"],
        });
      }
      await createRelationMutation(tx, item);
    }
  }

  const hydratedPerson = await getPerson(tx, personId);
  const relations = await listRelationsForPerson(tx, personId);
  const projection = await getProjectionForPerson(tx, personId);

  return {
    person: hydratedPerson ?? updatedBase,
    relations,
    projection,
  };
}

export async function createRelativeMutation(
  tx: ProjectTx,
  input: CreateRelativeInput,
): Promise<{
  person: PersonView;
  companionPerson: PersonView | null;
  relations: RelationView[];
  anchorEvents: PersonEventView[];
}> {
  const anchor = await getPersonAnchorInfo(tx, input.anchorPersonId);
  if (!anchor) throw notFound();

  const primaryNameInput = (input.names ?? []).find((item) => item.isPrimary);
  const createdPerson = await createPersonMutation(
    tx,
    {
      ...input.person,
      lineageId: input.person.lineageId ?? anchor.lineageId,
    },
    primaryNameInput ? { primaryName: primaryNameInput } : undefined,
  );

  for (const item of input.names ?? []) {
    if (item === primaryNameInput) continue;
    await createPersonNameMutation(tx, createdPerson.id, item);
  }

  const createdRelations: RelationView[] = [];
  const childIdsGainingParent = new Set<string>();
  for (const rel of input.relations) {
    const otherPersonId = rel.otherPersonId ?? input.anchorPersonId;
    const fromPersonId =
      rel.direction === "new_to_other" ? createdPerson.id : otherPersonId;
    const toPersonId =
      rel.direction === "new_to_other" ? otherPersonId : createdPerson.id;
    createdRelations.push(
      await createRelationMutation(tx, {
        fromPersonId,
        toPersonId,
        kind: rel.kind,
        fromRoleLabel: rel.fromRoleLabel,
        toRoleLabel: rel.toRoleLabel,
        sortOrder: rel.sortOrder,
        note: rel.note,
      }),
    );
    if (
      rel.direction === "new_to_other" &&
      (ALL_PARENT_CHILD_RELATION_KINDS as readonly string[]).includes(rel.kind)
    ) {
      childIdsGainingParent.add(otherPersonId);
    }
  }

  // Adding a parent above a former root demotes that root; clear legacy "始祖" title so only the new root wears it (#665).
  for (const childId of childIdsGainingParent) {
    await tx.db
      .update(person)
      .set({ relationTitle: null, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(person.projectId, tx.projectId),
          eq(person.id, childId),
          eq(person.relationTitle, "始祖"),
        ),
      );
  }

  let companionPerson: PersonView | null = null;
  if (input.companion) {
    companionPerson = await createPersonMutation(tx, {
      ...input.companion.person,
      lineageId: input.companion.person.lineageId ?? createdPerson.lineageId,
    });
    if (input.companion.spouseRelation) {
      createdRelations.push(
        await createRelationMutation(tx, {
          fromPersonId: input.anchorPersonId,
          toPersonId: companionPerson.id,
          kind: "spouse",
          fromRoleLabel: input.companion.spouseRelation.fromRoleLabel,
          toRoleLabel: input.companion.spouseRelation.toRoleLabel,
          sortOrder: input.companion.spouseRelation.sortOrder,
        }),
      );
    }
    createdRelations.push(
      await createRelationMutation(tx, {
        fromPersonId: companionPerson.id,
        toPersonId: createdPerson.id,
        kind: input.companion.childRelation.kind,
        toRoleLabel: input.companion.childRelation.toRoleLabel,
      }),
    );
  }

  for (const item of input.events ?? []) {
    await createPersonEventMutation(
      tx,
      createdPerson.id,
      bindCoupleEventRelation(item, createdPerson.id, createdRelations),
    );
  }

  const anchorEvents: PersonEventView[] = [];
  for (const ev of input.anchorEvents ?? []) {
    anchorEvents.push(
      await createPersonEventMutation(
        tx,
        input.anchorPersonId,
        bindCoupleEventRelation(ev, input.anchorPersonId, createdRelations),
      ),
    );
  }

  const hydratedPerson =
    (await getPerson(tx, createdPerson.id)) ?? createdPerson;

  return {
    person: hydratedPerson,
    companionPerson,
    relations: createdRelations,
    anchorEvents,
  };
}

/**
 * 调整某位父母名下儿女的排行顺序（写入 person_relation.sort_order），
 * 并按槽位保持算法同步更新共享 >= 2 名儿女的配偶/共同父母名下排序。
 */
export async function reorderPersonChildrenMutation(
  tx: ProjectTx,
  personId: string,
  input: ReorderPersonChildrenInput,
): Promise<{ updatedCount: number }> {
  const exists = await personExistsInProject(tx, personId);
  if (!exists) throw notFound();

  const ownEdges = await tx.db
    .select({
      id: personRelation.id,
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
      sortOrder: personRelation.sortOrder,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, personId),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const ownChildIds = new Set(ownEdges.map((e) => e.toPersonId));
  const invalidIds = input.childIds.filter((id) => !ownChildIds.has(id));
  if (invalidIds.length > 0) {
    throw validationError({
      childIds: ["存在不属于当前人物的儿女 ID，无法调整排行"],
    });
  }
  if (ownChildIds.size < 2) {
    return { updatedCount: 0 };
  }

  const coParentRows = await tx.db
    .select({ fromPersonId: personRelation.fromPersonId })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.toPersonId, [...ownChildIds]),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const allParentIds = [
    ...new Set([personId, ...coParentRows.map((r) => r.fromPersonId)]),
  ];

  const allRelevantEdges = await tx.db
    .select({
      id: personRelation.id,
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
      sortOrder: personRelation.sortOrder,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        inArray(personRelation.fromPersonId, allParentIds),
        inArray(personRelation.kind, [...ALL_PARENT_CHILD_RELATION_KINDS]),
      ),
    );

  const allChildIds = [...new Set(allRelevantEdges.map((e) => e.toPersonId))];
  const childRows = allChildIds.length
    ? await tx.db
        .select({
          id: person.id,
          displayName: person.displayName,
          birthYear: person.birthYear,
        })
        .from(person)
        .where(
          and(
            eq(person.projectId, tx.projectId),
            inArray(person.id, allChildIds),
          ),
        )
    : [];
  const childMetaById = new Map(childRows.map((r) => [r.id, r]));
  const birthYearByChildId = new Map<string, number | null>(
    childRows.map((r) => [r.id, r.birthYear]),
  );

  // 兜底校验：全员有互不相同的出生年份时不允许手动调整；混合场景下禁止晚生排在早生之前
  const seenRequested = new Set<string>();
  const finalOwnChildIds: string[] = [];
  for (const cid of input.childIds) {
    if (ownChildIds.has(cid) && !seenRequested.has(cid)) {
      seenRequested.add(cid);
      finalOwnChildIds.push(cid);
    }
  }
  for (const edge of ownEdges) {
    if (!seenRequested.has(edge.toPersonId)) {
      seenRequested.add(edge.toPersonId);
      finalOwnChildIds.push(edge.toPersonId);
    }
  }
  const orderedEntries = finalOwnChildIds.map((id) => {
    const meta = childMetaById.get(id);
    return {
      id,
      displayName: meta?.displayName ?? "",
      birthYear: meta?.birthYear ?? null,
    };
  });
  if (!needsManualRankReorder(orderedEntries)) {
    throw validationError({
      childIds: [
        "所有成员均已记录不同出生年份，系统已按生年自动排行；如需调整请先修改出生日期",
      ],
    });
  }
  const birthConflict = findBirthYearOrderConflict(orderedEntries);
  if (birthConflict) {
    throw validationError({
      childIds: [birthConflict.message],
    });
  }

  const updates = computeChildOrderUpdates(
    personId,
    input.childIds,
    allRelevantEdges,
    birthYearByChildId,
  );

  for (const update of updates) {
    await tx.db
      .update(personRelation)
      .set({ sortOrder: update.sortOrder, updatedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          eq(personRelation.id, update.relationId),
        ),
      );
  }

  return { updatedCount: updates.length };
}
