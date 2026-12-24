import type {
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
} from '@yunpu/shared';
import type { PersonDto } from '../../lineage/api';
import {
  getChildren,
  getPrimaryParentId,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  resolveOrderedChildren,
  toChineseNumber,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import {
  getPersonGeneration,
  getPersonGivenName,
} from '../../lineage/utils/personDisplay';
import type { CatalogLineageNode } from '../types';

export type SecondaryKinshipKind = 'adopted_out' | 'dual_heir';

export interface PlannedChildRef {
  id: string;
  name: string;
  sex?: PersonDto['sex'];
  /** True when child's primary lineage belongs to another branch (出继 / 兼祧次房). */
  isSecondary: boolean;
  kinshipKind?: SecondaryKinshipKind;
  /** Human-readable annotation e.g. '出嗣二房' or '兼祧'. */
  annotation?: string;
}

export interface BookLineagePlan {
  /** Pre-order DFS sequence along primary lineage edges (used by diaoxian & as DFS baseline). */
  dfsPersons: PersonDto[];
  /** Final entry sequence for lineage table & index table (by_branch or by_generation). */
  orderedPersons: PersonDto[];
  /** Per-parent ordered children refs including primary children and secondary 出继/兼祧 cross-refs. */
  childrenRefsByParentId: Map<string, PlannedChildRef[]>;
  /** First-level branch divider labels (only populated in by_branch mode when root has >= 2 branches). */
  branchHeaderByPersonId: Map<string, string>;
  /** Resolved generation per included person (consistent even on projectionless graphs). */
  resolvedGenByPersonId: Map<string, number>;
}

export interface BuildBookLineagePlanParams {
  allPersons: PersonDto[];
  node: CatalogLineageNode;
  graphIndex?: LineageGraphIndex;
  lineageEntryOrder?: BookLineageEntryOrder;
  childrenOrderPolicy?: BookChildrenOrderPolicy;
}

function isSpousePair(
  graphIndex: LineageGraphIndex,
  personA: string,
  personB: string,
): boolean {
  return getSpouses(graphIndex, personA).some((s) => s.spouseId === personB);
}

function formatBranchOrdinal(indexZeroBased: number): string {
  if (indexZeroBased === 0) return '长房';
  if (indexZeroBased === 1) return '二房';
  return `${toChineseNumber(indexZeroBased + 1)}房`;
}

/**
 * Order a parent's children by chronological/rank order (`resolveOrderedChildren`),
 * optionally partitioning sons before daughters (`sons_first`).
 */
export function orderChildrenByPolicy(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  parentId: string,
  policy: BookChildrenOrderPolicy,
): PersonDto[] {
  const ordered = resolveOrderedChildren(personById, graphIndex, parentId);
  if (policy === 'birth_mixed') return ordered;
  const sons = ordered.filter((c) => c.sex !== 'female');
  const daughters = ordered.filter((c) => c.sex === 'female');
  return [...sons, ...daughters];
}

/**
 * Deep module compiling the canonical ordering, branch dividers, and special kinship
 * (出继 / 兼祧) annotations for a single book lineage node (ADR-0141).
 */
export function buildBookLineagePlan(
  params: BuildBookLineagePlanParams,
): BookLineagePlan {
  const {
    allPersons,
    node,
    graphIndex,
    lineageEntryOrder = 'by_branch',
    childrenOrderPolicy = 'sons_first',
  } = params;

  const empty: BookLineagePlan = {
    dfsPersons: [],
    orderedPersons: [],
    childrenRefsByParentId: new Map(),
    branchHeaderByPersonId: new Map(),
    resolvedGenByPersonId: new Map(),
  };
  if (!allPersons.length) return empty;

  // 禁止在起始族人被删除后静默回退到 allPersons[0] 导致整棵谱系错编（见 ADR-0108 2026-12-24 修订）。
  const startPerson = allPersons.find((p) => p.id === node.startMemberId);
  if (!startPerson) return empty;

  const getGen = (id: string) =>
    graphIndex ? getPersonGeneration(id, graphIndex) : 1;
  const startGen = getGen(startPerson.id);
  const personById = new Map(allPersons.map((p) => [p.id, p]));

  const primaryChildrenByParent = new Map<string, PersonDto[]>();
  const secondaryMetaByParentAndChild = new Map<
    string,
    { kinshipKind: SecondaryKinshipKind; annotation: string }
  >();

  if (graphIndex) {
    for (const parent of allPersons) {
      if (resolveAttachedSpouseAnchorId(graphIndex, parent.id)) continue;
      const ordered = orderChildrenByPolicy(
        personById,
        graphIndex,
        parent.id,
        childrenOrderPolicy,
      );
      const edgeByChildId = new Map(
        getChildren(graphIndex, parent.id).map((e) => [e.childId, e]),
      );

      const primaryList: PersonDto[] = [];
      for (const child of ordered) {
        if (resolveAttachedSpouseAnchorId(graphIndex, child.id)) continue;
        const primaryParentId = graphIndex.personById.has(child.id)
          ? getPrimaryParentId(graphIndex, child.id)
          : null;

        if (!primaryParentId || primaryParentId === parent.id) {
          primaryList.push(child);
          continue;
        }

        // Skip ordinary mother/father spouse pair: secondary parent is just primary parent's spouse
        if (isSpousePair(graphIndex, parent.id, primaryParentId)) continue;

        const edge = edgeByChildId.get(child.id);
        if (!edge) continue;
        const primaryEdge = graphIndex.primaryParentByChild.get(child.id);
        const primaryFather = personById.get(primaryParentId);
        const primaryFatherName = primaryFather
          ? getPersonGivenName(primaryFather)
          : '';

        const isDualHeir =
          edge.relation.toRoleLabel === '兼祧' ||
          edge.kind === 'ritual_heir';

        const isAdoptedOut =
          edge.kind === 'biological_parent' &&
          (edge.relation.toRoleLabel === '出嗣' ||
            edge.relation.toRoleLabel === '出祧' ||
            primaryEdge?.kind === 'adoptive_parent' ||
            primaryEdge?.kind === 'ritual_heir');

        if (isAdoptedOut) {
          secondaryMetaByParentAndChild.set(`${parent.id}::${child.id}`, {
            kinshipKind: 'adopted_out',
            annotation: primaryFatherName ? `出嗣${primaryFatherName}` : '出继',
          });
        } else if (isDualHeir) {
          secondaryMetaByParentAndChild.set(`${parent.id}::${child.id}`, {
            kinshipKind: 'dual_heir',
            annotation: '兼祧',
          });
        }
      }

      if (primaryList.length > 0) {
        primaryChildrenByParent.set(parent.id, primaryList);
      }
    }
  }

  // Pre-order DFS strictly along primary lineage edges
  const dfsPersons: PersonDto[] = [];
  const visited = new Set<string>();
  const resolvedGenByPersonId = new Map<string, number>();

  const resolveGen = (id: string, depth: number): number => {
    if (graphIndex?.projectionByPerson.has(id)) {
      return getGen(id);
    }
    return startGen + depth;
  };

  const traverse = (person: PersonDto, depth: number) => {
    if (visited.has(person.id)) return;

    const currentGen = resolveGen(person.id, depth);
    if (
      node.descendantScope === 'generations' &&
      node.maxGenerations &&
      currentGen - startGen + 1 > node.maxGenerations
    ) {
      return;
    }

    if (
      node.descendantScope === 'member' &&
      node.endMemberId &&
      person.id === node.endMemberId
    ) {
      return;
    }

    visited.add(person.id);
    resolvedGenByPersonId.set(person.id, currentGen);
    dfsPersons.push(person);

    if (
      node.descendantScope === 'member_inclusive' &&
      node.endMemberId &&
      person.id === node.endMemberId
    ) {
      return;
    }

    const kids = primaryChildrenByParent.get(person.id) || [];
    for (const child of kids) {
      traverse(child, depth + 1);
    }
  };

  traverse(startPerson, 0);

  const includedIds = new Set(dfsPersons.map((p) => p.id));

  // Build ordered children refs per parent (including primary + secondary 出继/兼祧 cross-refs)
  const childrenRefsByParentId = new Map<string, PlannedChildRef[]>();
  if (graphIndex) {
    for (const parent of dfsPersons) {
      const ordered = orderChildrenByPolicy(
        personById,
        graphIndex,
        parent.id,
        childrenOrderPolicy,
      );
      const refs: PlannedChildRef[] = [];
      for (const child of ordered) {
        if (!includedIds.has(child.id)) continue;
        const secondary = secondaryMetaByParentAndChild.get(
          `${parent.id}::${child.id}`,
        );
        if (secondary) {
          refs.push({
            id: child.id,
            name: getPersonGivenName(child),
            sex: child.sex,
            isSecondary: true,
            kinshipKind: secondary.kinshipKind,
            annotation: secondary.annotation,
          });
          continue;
        }
        const primaryParentId = graphIndex.personById.has(child.id)
          ? getPrimaryParentId(graphIndex, child.id)
          : null;
        if (!primaryParentId || primaryParentId === parent.id) {
          refs.push({
            id: child.id,
            name: getPersonGivenName(child),
            sex: child.sex,
            isSecondary: false,
          });
        }
      }
      if (refs.length > 0) {
        childrenRefsByParentId.set(parent.id, refs);
      }
    }
  }

  // First-level branch divider headers (only in by_branch mode when root has >= 2 branches)
  const branchHeaderByPersonId = new Map<string, string>();
  if (lineageEntryOrder === 'by_branch') {
    const rootBranches = (primaryChildrenByParent.get(startPerson.id) || []).filter(
      (child) => includedIds.has(child.id),
    );
    if (rootBranches.length >= 2) {
      rootBranches.forEach((branchHead, idx) => {
        const given = getPersonGivenName(branchHead);
        const label =
          branchHead.sex === 'female'
            ? `${given}支`
            : `${formatBranchOrdinal(idx)} · ${given}支`;
        branchHeaderByPersonId.set(branchHead.id, label);
      });
    }
  }

  // Final ordered sequence: by_branch preserves DFS; by_generation stably buckets by generation
  let orderedPersons: PersonDto[];
  if (lineageEntryOrder === 'by_generation') {
    const byGen = new Map<number, PersonDto[]>();
    for (const person of dfsPersons) {
      const gen = resolvedGenByPersonId.get(person.id) ?? getGen(person.id);
      const bucket = byGen.get(gen);
      if (bucket) {
        bucket.push(person);
      } else {
        byGen.set(gen, [person]);
      }
    }
    const sortedGens = Array.from(byGen.keys()).sort((a, b) => a - b);
    orderedPersons = sortedGens.flatMap((gen) => byGen.get(gen) ?? []);
  } else {
    orderedPersons = dfsPersons;
  }

  return {
    dfsPersons,
    orderedPersons,
    childrenRefsByParentId,
    branchHeaderByPersonId,
    resolvedGenByPersonId,
  };
}

export function isPersonDeceased(person: Pick<PersonDto, 'isLiving' | 'events'>): boolean {
  if (person.isLiving === false) return true;
  if (person.isLiving === true) return false;
  return Boolean(person.events?.some((e) => e.type === 'death'));
}

/**
 * ADR-0141 §3: Auto-append「无传」ONLY for deceased male members with zero
 * biological/adoptive/ritual_heir children when biography is not manually edited.
 */
export function shouldAppendNoHeirNote(params: {
  person: Pick<PersonDto, 'sex' | 'isLiving' | 'events'>;
  hasAnyChild: boolean;
  useManualBio: boolean;
  summaryText: string;
}): boolean {
  const { person, hasAnyChild, useManualBio, summaryText } = params;
  if (useManualBio) return false;
  if (person.sex !== 'male') return false;
  if (!isPersonDeceased(person)) return false;
  if (hasAnyChild) return false;
  if (/(?:无传|无嗣|绝嗣)/.test(summaryText)) return false;
  return true;
}

export function appendNoHeirNoteIfNeeded(
  summaryText: string,
  shouldAppend: boolean,
): string {
  if (!shouldAppend) return summaryText;
  const trimmed = summaryText.trim();
  if (!trimmed) return '无传。';
  if (/[。！？；;]$/.test(trimmed)) return `${trimmed}无传。`;
  return `${trimmed}，无传。`;
}
