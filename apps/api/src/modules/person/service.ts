import { personName } from "@yunpu/db";
import type {
  CreatePersonAttributeInput,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  CreateRelationInput,
  CreateRelativeInput,
  PersonAttributeDto,
  ReorderPersonChildrenInput,
  UpdatePersonAggregateInput,
  UpdatePersonAttributeInput,
  UpdatePersonEventInput,
  UpdatePersonNameInput,
  UpdateRelationInput,
} from "@yunpu/shared";
import { and, eq } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { forbidden, notFound } from "../../lib/errors";
import { isUserBoundToPerson } from "../person-binding/service";
import {
  createPersonAttributeMutation,
  deletePersonAttributeMutation,
  updatePersonAttributeMutation,
} from "./attributes";
import {
  createPersonEventMutation,
  createPersonMutation,
  createPersonNameMutation,
  createRelationMutation,
  createRelativeMutation,
  deletePersonEventMutation,
  deletePersonMutation,
  deletePersonNameMutation,
  deleteRelationMutation,
  reorderPersonChildrenMutation,
  updatePersonAggregateMutation,
  updatePersonEventMutation,
  updatePersonNameMutation,
  updateRelationMutation,
} from "./mutations";
import type {
  PersonEventView,
  PersonNameView,
  PersonView,
  ProjectTx,
  RelationView,
  SubgraphResult,
} from "./person-views";
import {
  getPerson,
  type ListPageOptions,
  listPersons,
  querySubgraph,
} from "./reads";
import {
  assertViewerSelfRelativeAllowed,
  loadViewerSelfRelativeContext,
} from "./self-relative-guard";

const ALLOWED_VIEWER_PERSON_KEYS = new Set([
  "sex",
  "surname",
  "birthYear",
  "deathYear",
  "isLiving",
  "generationWord",
  "relationTitle",
  "biography",
]);

const ALLOWED_VIEWER_NAME_UPDATE_KEYS = new Set(["id", "value"]);

/**
 * 校验查看者（viewer）修改已绑定本人资料的严格白名单（ADR-0082 修订二）：
 * 1. 仅允许更新白名单内的基础资料标量字段，严禁变更亲属关系、事件、人物属性、备注或扩展字段；
 * 2. 禁止查看者将已绑定的本人标记为已故（维护 project_person_binding 在世不变量）；
 * 3. 人物名号仅允许更新单条现有主姓名的 value，不得增删名号或篡改 isPrimary/kind/其他字段。
 */
function assertViewerSelfEditPayloadAllowed(
  body: UpdatePersonAggregateInput,
): void {
  if (body.relations !== undefined) {
    throw forbidden("查看者仅可修改本人基本资料，无权修改亲属关系");
  }
  if (body.events !== undefined) {
    throw forbidden("查看者仅可修改本人基本资料，无权修改生平事件");
  }
  if (body.attributes !== undefined) {
    throw forbidden("查看者仅可修改本人基本资料，无权修改人物属性");
  }
  if (body.person !== undefined) {
    for (const [key, value] of Object.entries(body.person)) {
      if (value === undefined) continue;
      if (!ALLOWED_VIEWER_PERSON_KEYS.has(key)) {
        throw forbidden(`查看者无权修改字段：${key}`);
      }
    }
    if (body.person.isLiving === false) {
      throw forbidden("查看者不可将已绑定的本人标记为已故");
    }
  }
  if (body.names !== undefined) {
    if (body.names.create && body.names.create.length > 0) {
      throw forbidden("查看者仅可更新现有主姓名，无权新增人物名号");
    }
    if (body.names.deleteIds && body.names.deleteIds.length > 0) {
      throw forbidden("查看者无权删除人物名号记录");
    }
    if (body.names.update && body.names.update.length > 1) {
      throw forbidden("查看者一次仅可更新主姓名");
    }
    if (body.names.update) {
      for (const item of body.names.update) {
        for (const [key, value] of Object.entries(item)) {
          if (value === undefined) continue;
          if (!ALLOWED_VIEWER_NAME_UPDATE_KEYS.has(key)) {
            throw forbidden("查看者仅可更新主姓名文本");
          }
        }
      }
    }
  }
}

export async function updatePersonAggregateInTx(
  tx: ProjectTx,
  personId: string,
  body: UpdatePersonAggregateInput,
): Promise<Awaited<ReturnType<typeof updatePersonAggregateMutation>>> {
  if (tx.role === "viewer") {
    const isSelf = tx.userId
      ? await isUserBoundToPerson(tx.db, tx.projectId, tx.userId, personId)
      : false;
    if (!isSelf) {
      throw forbidden("查看者仅可修改已绑定的本人资料");
    }
    assertViewerSelfEditPayloadAllowed(body);
    const targetName = body.names?.update?.[0];
    if (targetName) {
      const matched = await tx.db
        .select({ id: personName.id })
        .from(personName)
        .where(
          and(
            eq(personName.projectId, tx.projectId),
            eq(personName.personId, personId),
            eq(personName.id, targetName.id),
            eq(personName.isPrimary, true),
          ),
        )
        .limit(1);
      if (matched.length === 0) {
        throw forbidden("查看者仅可更新本人现有主姓名");
      }
    }
  }
  return updatePersonAggregateMutation(tx, personId, body);
}

export async function createPersonForProject(
  userId: string,
  projectId: string,
  input: CreatePersonInput,
): Promise<PersonView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createPersonMutation(tx, input),
  );
}

export async function listPersonsForProject(
  userId: string,
  projectId: string,
  options: ListPageOptions,
): Promise<{ persons: PersonView[]; nextCursor: string | null }> {
  return withProjectAction(userId, projectId, "read", (tx) =>
    listPersons(tx, options),
  );
}

export async function getPersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<PersonView> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    const found = await getPerson(tx, personId);
    if (!found) throw notFound();
    return found;
  });
}

export async function reorderPersonChildrenForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: ReorderPersonChildrenInput,
): Promise<{ updatedCount: number }> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    reorderPersonChildrenMutation(tx, personId, input),
  );
}

export async function updatePersonAggregateForProject(
  userId: string,
  projectId: string,
  personId: string,
  body: UpdatePersonAggregateInput,
): Promise<Awaited<ReturnType<typeof updatePersonAggregateMutation>>> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    (tx) => updatePersonAggregateInTx(tx, personId, body),
    { readOnly: false },
  );
}

export async function createRelativeForProject(
  userId: string,
  projectId: string,
  input: CreateRelativeInput,
): Promise<Awaited<ReturnType<typeof createRelativeMutation>>> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async (tx) => {
      if (tx.role === "viewer") {
        const ctx = tx.userId
          ? await loadViewerSelfRelativeContext(tx.db, tx.projectId, tx.userId)
          : null;
        if (!ctx) {
          throw forbidden("请先完成本人身份绑定后再添加父母、配偶、兄妹或儿女");
        }
        assertViewerSelfRelativeAllowed(ctx, input);
      }
      return createRelativeMutation(tx, input);
    },
    { readOnly: false },
  );
}

export async function deletePersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", (tx) =>
    deletePersonMutation(tx, personId),
  );
}

export async function createPersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createPersonNameMutation(tx, personId, input),
  );
}

export async function updatePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    updatePersonNameMutation(tx, personId, nameId, input),
  );
}

export async function deletePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", (tx) =>
    deletePersonNameMutation(tx, personId, nameId),
  );
}

export async function createRelationForProject(
  userId: string,
  projectId: string,
  input: CreateRelationInput,
): Promise<RelationView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createRelationMutation(tx, input),
  );
}

export async function updateRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
  input: UpdateRelationInput,
): Promise<RelationView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    updateRelationMutation(tx, relationId, input),
  );
}

export async function deleteRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", (tx) =>
    deleteRelationMutation(tx, relationId),
  );
}

export async function createPersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createPersonEventMutation(tx, personId, input),
  );
}

export async function updatePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    updatePersonEventMutation(tx, personId, eventId, input),
  );
}

export async function deletePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", (tx) =>
    deletePersonEventMutation(tx, personId, eventId),
  );
}

export async function querySubgraphForProject(
  userId: string,
  projectId: string,
  options: {
    rootPersonId?: string;
    lineageId?: string;
    mode?: "window" | "wufu";
    upDepth: number;
    downDepth: number;
    limit: number;
  },
): Promise<SubgraphResult> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    const graph = await querySubgraph(tx, {
      ...options,
      userId,
    });
    if (!graph) throw notFound();
    return graph;
  });
}

export async function createPersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonAttributeInput,
): Promise<PersonAttributeDto> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createPersonAttributeMutation(tx, personId, input),
  );
}

export async function updatePersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  attributeId: string,
  input: UpdatePersonAttributeInput,
): Promise<PersonAttributeDto> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    updatePersonAttributeMutation(tx, personId, attributeId, input),
  );
}

export async function deletePersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  attributeId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", (tx) =>
    deletePersonAttributeMutation(tx, personId, attributeId),
  );
}

export {
  type CreatePersonProfileInput,
  createPersonWithProfileInTx,
  ensureParentRelationInTx,
  ensureSpouseRelationInTx,
  type MergeablePersonAttributeKind,
  type MergePersonProfilePatch,
  mergePersonProfileInTx,
} from "./mutations";
export type { ProjectTx } from "./person-views";
export {
  type LineagePersonDirectoryEntry,
  loadLineagePersonDirectoryInTx,
  loadPersonDisplayNamesInTx,
  loadPersonNeighborIdsInTx,
  personExistsInLineageInTx,
} from "./reads";
