import {
  buildVisibleTree,
  getPersonGeneration as getCorePersonGeneration,
  resolveAttachedSpouseAnchorId as resolveCoreAttachedSpouseAnchorId,
  type CorePerson,
} from '@yunpu/genealogy-core';
import type { PersonDto } from '../../api';
import type { LineageGraphIndex } from '../../domain/lineageGraphIndex';
import type { VisibleFamilyTree } from './canvasLayoutTypes';

/**
 * 可见家族树映射层与统一折叠徽标计算器（ADR-0084 / ADR-0085 / P4-1）：
 * 结构事实直接复用 `@yunpu/genealogy-core` 的 `buildVisibleTree`，本模块负责 `PersonDto`
 * 回映及竖向/横向视图共用的主脉与多配偶分支折叠元数据计算。
 */

export interface CollapseBadgeMeta {
  hasExpandable: boolean;
  descendantsCount: number;
  collapseBadgeCount: number;
}

/**
 * 计算主脉族人的可折叠性与后代徽标数（ADR-0084）：
 * 非始祖且存在子女或配偶即可折叠；徽标优先统计后代总数，无后代时显示配偶数量。
 */
export function resolveMainLineCollapseMeta(
  personId: string,
  isFirstAncestor: boolean,
  childrenCount: number,
  spouseCount: number,
  countDescendants: (id: string) => number,
): CollapseBadgeMeta {
  const hasExpandable =
    !isFirstAncestor && (childrenCount > 0 || spouseCount > 0);
  const descendantsCount = childrenCount > 0 ? countDescendants(personId) : 0;
  return {
    hasExpandable,
    descendantsCount,
    collapseBadgeCount: descendantsCount > 0 ? descendantsCount : spouseCount,
  };
}

/**
 * 计算依附配偶的分支折叠元数据（ADR-0084）：
 * 单配偶家庭隐藏配偶折叠按钮；仅主脉存在 >=2 位配偶且该配偶确有归属子女时保留本地分房折叠。
 */
export function resolveSpouseBranchCollapseMeta(
  anchorSpouseCount: number,
  spouseOwnedChildren: readonly PersonDto[],
  countDescendants: (id: string) => number,
): CollapseBadgeMeta {
  const descendantsCount = spouseOwnedChildren.reduce(
    (acc, kid) => acc + 1 + countDescendants(kid.id),
    0,
  );
  const hasExpandable =
    anchorSpouseCount >= 2 && spouseOwnedChildren.length > 0;
  return {
    hasExpandable,
    descendantsCount,
    collapseBadgeCount: hasExpandable ? descendantsCount : 0,
  };
}

/**
 * 构建竖向/横向双引擎共享的规范化可见家族树（VisibleFamilyTree）。
 *
 * 结构事实（可见集、折叠裁剪、主脉子女次序、依附配偶归组、根节点、绝对世次、
 * 始祖判定、夫妻组）全部直接复用 `graphIndex.topology` + `@yunpu/genealogy-core` 的
 * `buildVisibleTree`；本函数只把核心的结构节点映射回 `PersonDto`，
 * 像素几何仍由端侧两套引擎打包（ADR-0085）。
 */
export function buildVisibleFamilyTree(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex,
  collapsedNodeIds: ReadonlySet<string> = new Set<string>(),
  options?: { visibleRootId?: string | null },
): VisibleFamilyTree {
  const personById = new Map(persons.map((p) => [p.id, p]));
  const topology = graphIndex.topology;
  const visible = buildVisibleTree(topology, collapsedNodeIds, {
    visibleRootId: options?.visibleRootId ?? null,
  });

  const toPersons = (list: readonly CorePerson[]): PersonDto[] => {
    const result: PersonDto[] = [];
    for (const person of list) {
      const dto = personById.get(person.id);
      if (dto) result.push(dto);
    }
    return result;
  };

  const childrenByParent = new Map<string, PersonDto[]>();
  visible.childrenByParent.forEach((kids, parentId) => {
    const mapped = toPersons(kids);
    if (mapped.length > 0) childrenByParent.set(parentId, mapped);
  });

  const spousesByPartner = new Map<string, PersonDto[]>();
  visible.spousesByPartner.forEach((spouses, partnerId) => {
    const mapped = toPersons(spouses);
    if (mapped.length > 0) spousesByPartner.set(partnerId, mapped);
  });

  const anchorByPerson = new Map<string, string | null>();
  for (const person of persons) {
    anchorByPerson.set(
      person.id,
      resolveCoreAttachedSpouseAnchorId(topology, person.id),
    );
  }

  const visiblePersons = toPersons(visible.visiblePersons);
  const allVisibleIds = new Set(visiblePersons.map((p) => p.id));
  const visibleSpousesByPartner = new Map<string, PersonDto[]>();
  visible.visibleSpousesByPartner.forEach((spouses, partnerId) => {
    const mapped = toPersons(spouses);
    if (mapped.length > 0) visibleSpousesByPartner.set(partnerId, mapped);
  });

  return {
    personById,
    childrenByParent,
    spousesByPartner,
    roots: (() => {
      const mapped = toPersons(visible.roots);
      if (mapped.length > 0) return mapped;
      return persons.filter((person) => {
        const anchor = anchorByPerson.get(person.id);
        return !(anchor && personById.has(anchor));
      });
    })(),
    countDescendants: visible.countDescendants,
    getGeneration: (personId: string) =>
      getCorePersonGeneration(topology, personId),
    getAttachedAnchorId: (personId: string) =>
      anchorByPerson.get(personId) ?? null,
    isFirstAncestor: (personId: string) =>
      visible.firstAncestorIds.has(personId),
    visibleRootId: visible.visibleRootId,
    hasHiddenAncestors: visible.hasHiddenAncestors,
    hiddenPersonIds: new Set(visible.hiddenPersonIds),
    visiblePersons,
    allVisibleIds,
    visibleSpousesByPartner,
    visibleRoots: (() => {
      const mapped = toPersons(visible.visibleRoots);
      if (mapped.length > 0) return mapped;
      return visiblePersons.filter((person) => {
        const anchor = anchorByPerson.get(person.id);
        return !(anchor && allVisibleIds.has(anchor));
      });
    })(),
    minGeneration: visible.minGeneration,
    maxGeneration: visible.maxGeneration,
    getVisibleChildren: (personId: string) =>
      toPersons(visible.getVisibleChildren(personId)),
  };
}
