/**
 * 子图世系投影推导（ADR-0085）：
 * 将 `/subgraph` 返回的人物、关系与服务端权威绝对世次（`generations`）
 * 统一投影为以 `startGeneration` 为基准的 0-indexed 相对世次数组（`CoreProjection[]`），
 * 供 Web 工作台与微信小程序共用同一套拓扑排序、锚点偏移与入嫁/入赘配偶对齐规则。
 */
import type {
  CorePerson,
  CoreProjection,
  CoreRelation,
  CoreRelationKind,
} from "./types";

const PARENT_RELATION_KINDS = new Set<CoreRelationKind>([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);

const SPOUSE_RELATION_KINDS = new Set<CoreRelationKind>(["spouse", "partner"]);

export interface SubgraphProjectionInput {
  persons: readonly Pick<CorePerson, "id">[];
  relations: readonly Pick<
    CoreRelation,
    "fromPersonId" | "toPersonId" | "kind"
  >[];
  /** 世系起始世次（绝对世次基准，默认 1）。 */
  startGeneration?: number | null | undefined;
  /** 服务端返回的权威绝对世次映射（1 起）；缺失或部分缺失时按拓扑相对层对齐。 */
  serverGenerations?: Readonly<Record<string, number>> | null | undefined;
}

function readPositiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

/**
 * 推导子图内每位人物的相对世次投影（0 起，与 `TopologyInput.projections` 同构）：
 * 1. 先按亲子 DAG 做 Kahn 拓扑定层（无父辈节点为 0 层，环或孤立节点兜底为 0 层）。
 * 2. 对无本支父母的入嫁/入赘配偶对齐其伴侣相对层，避免兜底 `anchorOffset` 被配偶偏移。
 * 3. 若存在服务端权威绝对世次，优先选有亲子边的主干节点计算 `anchorOffset`，缺失节点按偏移补齐，
 *    并对 `absGen < startGeneration` 的异常数据统一钳制为 0。
 * 4. 终态再次对齐无本支父母的入嫁/入赘配偶至其伴侣世次（含顶层高祖夫妻），防止夫妻被拆框。
 */
export function resolveSubgraphProjections(
  input: SubgraphProjectionInput,
): CoreProjection[] {
  const personIds = new Set<string>();
  const childrenByParent = new Map<string, string[]>();
  const parentsByChild = new Map<string, string[]>();
  const spousesByPerson = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const person of input.persons) {
    personIds.add(person.id);
    inDegree.set(person.id, 0);
  }

  for (const rel of input.relations) {
    if (!personIds.has(rel.fromPersonId) || !personIds.has(rel.toPersonId)) {
      continue;
    }
    if (PARENT_RELATION_KINDS.has(rel.kind)) {
      const children = childrenByParent.get(rel.fromPersonId);
      if (children) children.push(rel.toPersonId);
      else childrenByParent.set(rel.fromPersonId, [rel.toPersonId]);

      const parents = parentsByChild.get(rel.toPersonId);
      if (parents) parents.push(rel.fromPersonId);
      else parentsByChild.set(rel.toPersonId, [rel.fromPersonId]);

      inDegree.set(rel.toPersonId, (inDegree.get(rel.toPersonId) ?? 0) + 1);
    } else if (SPOUSE_RELATION_KINDS.has(rel.kind)) {
      const fromSpouses = spousesByPerson.get(rel.fromPersonId);
      if (fromSpouses) fromSpouses.push(rel.toPersonId);
      else spousesByPerson.set(rel.fromPersonId, [rel.toPersonId]);

      const toSpouses = spousesByPerson.get(rel.toPersonId);
      if (toSpouses) toSpouses.push(rel.fromPersonId);
      else spousesByPerson.set(rel.toPersonId, [rel.fromPersonId]);
    }
  }

  // 1. Kahn 拓扑排序推导相对层（0 起）
  const relativeGen = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      relativeGen.set(id, 0);
      queue.push(id);
    }
  }

  for (let head = 0; head < queue.length; head += 1) {
    const currentId = queue[head];
    if (!currentId) continue;
    const currentGen = relativeGen.get(currentId) ?? 0;
    for (const childId of childrenByParent.get(currentId) ?? []) {
      const prevGen = relativeGen.get(childId) ?? 0;
      if (currentGen + 1 > prevGen) {
        relativeGen.set(childId, currentGen + 1);
      }
      const nextDeg = (inDegree.get(childId) ?? 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg === 0) {
        queue.push(childId);
      }
    }
  }

  // 2. 对齐无本支父母的入嫁/入赘配偶相对层，避免 anchorOffset 被配偶偏移
  for (const person of input.persons) {
    if ((parentsByChild.get(person.id)?.length ?? 0) > 0) continue;
    const curGen = relativeGen.get(person.id) ?? 0;
    if (curGen > 0) continue;
    for (const spouseId of spousesByPerson.get(person.id) ?? []) {
      const spouseGen = relativeGen.get(spouseId) ?? 0;
      if (spouseGen > 0) {
        relativeGen.set(person.id, spouseGen);
        break;
      }
    }
  }

  // 3. 结合服务端权威绝对世次计算 0-indexed 投影世次
  const rawStart = Number(input.startGeneration);
  const baseStartGen =
    Number.isFinite(rawStart) && rawStart >= 1 ? Math.trunc(rawStart) : 1;
  const serverGenerations =
    input.serverGenerations && typeof input.serverGenerations === "object"
      ? input.serverGenerations
      : null;

  let anchorOffset: number | null = null;
  if (serverGenerations) {
    const orderedCandidates = [
      ...input.persons.filter((p) => (relativeGen.get(p.id) ?? 0) > 0),
      ...input.persons.filter((p) => (relativeGen.get(p.id) ?? 0) === 0),
    ];
    for (const p of orderedCandidates) {
      const absGen = readPositiveInt(serverGenerations[p.id]);
      if (absGen !== null) {
        anchorOffset = absGen - baseStartGen - (relativeGen.get(p.id) ?? 0);
        break;
      }
    }
  }

  const finalGenById = new Map<string, number>();
  for (const p of input.persons) {
    const absGen = serverGenerations
      ? readPositiveInt(serverGenerations[p.id])
      : null;
    let generation: number;
    if (absGen !== null) {
      generation = Math.max(0, absGen - baseStartGen);
    } else if (anchorOffset !== null) {
      generation = Math.max(0, (relativeGen.get(p.id) ?? 0) + anchorOffset);
    } else {
      generation = relativeGen.get(p.id) ?? 0;
    }
    finalGenById.set(p.id, generation);
  }

  // 4. 终态配偶对齐：无本支父母的配偶始终跟随主脉伴侣（或更高权威世次的伴侣），防止夫妻跨世拆框
  for (const p of input.persons) {
    if ((parentsByChild.get(p.id)?.length ?? 0) > 0) continue;
    const curGen = finalGenById.get(p.id) ?? 0;
    for (const spouseId of spousesByPerson.get(p.id) ?? []) {
      const partnerHasParents = (parentsByChild.get(spouseId)?.length ?? 0) > 0;
      const partnerGen = finalGenById.get(spouseId) ?? 0;
      if (partnerHasParents || partnerGen > curGen) {
        if (partnerGen !== curGen) {
          finalGenById.set(p.id, partnerGen);
        }
        break;
      }
    }
  }

  return input.persons.map((p) => ({
    personId: p.id,
    generation: finalGenById.get(p.id) ?? 0,
  }));
}
