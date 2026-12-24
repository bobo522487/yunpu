import type { BookChartMemberScope } from '@yunpu/shared';
import type { PersonDto } from '../../lineage/api';
import {
  getPrimaryParentId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGivenName } from '../../lineage/utils/personDisplay';
import {
  buildBookLineagePlan,
  type BookLineagePlan,
  type BuildBookLineagePlanParams,
  type PlannedChildRef,
} from './bookLineageOrdering';

/**
 * 标准化世系前置拓扑规整层（ADR-0182）：
 * 在进入任何体例策略（欧式 / 苏式 / 现代式 / 宝塔式 / 牒记式）之前，
 * 统一完成收录范围过滤、出嗣/兼祧/养继终端注记节点生成、缺世「失考」占位补齐
 * 与可选字辈（generationWord）预留槽位透传。
 */

const SPECIAL_PRIMARY_ROLE_LABELS = new Set([
  '养子',
  '继子',
  '义子',
  '抚子',
  '抱子',
]);

export interface CanonicalChartNode {
  id: string;
  /** 若为出嗣/兼祧引用节点，指向主房对应人物 ID；普通节点等于自身 ID */
  targetPersonId: string | null;
  person?: PersonDto;
  name: string;
  sex?: PersonDto['sex'];
  generation: number;
  fatherId: string | null;
  isMissingPlaceholder?: boolean;
  isDualHeirRef?: boolean;
  isAdoptedOutRef?: boolean;
  kinshipNote?: string;
  generationWord?: string;
}

export interface CanonicalLineageGraph {
  /** 上游排序与宗法计划（世系表与世系目录继续复用） */
  plan: BookLineagePlan;
  /** 规整后的世系图节点列表（拓扑序，含失考占位与出嗣/兼祧引用节点） */
  chartNodes: CanonicalChartNode[];
  /** 世系表人物序列 */
  registerPersons: PersonDto[];
  /** 按父母索引的有序子女引用（保留全部男女，不受仅男丁入图影响） */
  childrenRefsByParentId: Map<string, PlannedChildRef[]>;
  branchHeaderByPersonId: Map<string, string>;
  resolvedGenByPersonId: Map<string, number>;
  /** 节点 ID → 主房目标人物 ID（供跨页互见页码精确回填） */
  refTargetByNodeId: Map<string, string>;
  /** 字辈预留槽位 */
  generationWordsByGen?: Map<number, string>;
}

export interface BuildCanonicalLineageGraphParams
  extends BuildBookLineagePlanParams {
  chartMemberScope?: BookChartMemberScope;
  /** 预留可选字辈映射（ADR-0182，暂不扩展 DB schema） */
  generationWordsByGen?: Map<number, string>;
}

function getPrimaryKinshipNote(
  graphIndex: LineageGraphIndex | undefined,
  personId: string,
): string | undefined {
  if (!graphIndex) return undefined;
  const edge = graphIndex.primaryParentByChild.get(personId);
  const roleLabel = edge?.relation?.toRoleLabel?.trim();
  if (roleLabel && SPECIAL_PRIMARY_ROLE_LABELS.has(roleLabel)) {
    return roleLabel;
  }
  return undefined;
}

export function buildCanonicalLineageGraph(
  params: BuildCanonicalLineageGraphParams,
): CanonicalLineageGraph {
  const {
    chartMemberScope = 'all_members',
    generationWordsByGen,
    graphIndex,
  } = params;

  const plan = buildBookLineagePlan(params);
  const refTargetByNodeId = new Map<string, string>();
  const chartNodes: CanonicalChartNode[] = [];

  if (plan.dfsPersons.length === 0) {
    return {
      plan,
      chartNodes,
      registerPersons: [],
      childrenRefsByParentId: plan.childrenRefsByParentId,
      branchHeaderByPersonId: plan.branchHeaderByPersonId,
      resolvedGenByPersonId: plan.resolvedGenByPersonId,
      refTargetByNodeId,
      generationWordsByGen,
    };
  }

  const dfsIdSet = new Set(plan.dfsPersons.map((p) => p.id));

  // 判断主脉人物在图内是否有主脉直系后代（用于识别入赘/招赘等沿女方继续承脉的情况）
  const hasPrimaryDescendantInDfs = new Set<string>();
  if (graphIndex) {
    for (const p of plan.dfsPersons) {
      const pid = graphIndex.personById.has(p.id)
        ? getPrimaryParentId(graphIndex, p.id)
        : null;
      if (pid && dfsIdSet.has(pid)) {
        hasPrimaryDescendantInDfs.add(pid);
      }
    }
  }

  const resolveGen = (id: string): number =>
    plan.resolvedGenByPersonId.get(id) ?? 1;

  // 第一步：筛出主图人物节点（支持仅男丁入图，同时保留入赘承脉女丁）
  const includedMainIds = new Set<string>();
  const mainNodeById = new Map<string, CanonicalChartNode>();
  const pendingSecondaryRefs: Array<{
    parentId: string;
    parentGen: number;
    child: PlannedChildRef;
  }> = [];

  for (const p of plan.dfsPersons) {
    const isFemale = p.sex === 'female';
    const hasPrimaryKids = hasPrimaryDescendantInDfs.has(p.id);

    if (chartMemberScope === 'male_only_in_chart' && isFemale && !hasPrimaryKids) {
      continue;
    }

    const rawParentId =
      graphIndex && graphIndex.personById.has(p.id)
        ? getPrimaryParentId(graphIndex, p.id)
        : null;
    const effectiveFatherId =
      rawParentId && includedMainIds.has(rawParentId) ? rawParentId : null;
    const gen = resolveGen(p.id);
    const kinshipNote = getPrimaryKinshipNote(graphIndex, p.id);

    const node: CanonicalChartNode = {
      id: p.id,
      targetPersonId: p.id,
      person: p,
      name: getPersonGivenName(p),
      sex: p.sex,
      generation: gen,
      fatherId: effectiveFatherId,
      ...(kinshipNote ? { kinshipNote } : {}),
      ...(generationWordsByGen?.has(gen)
        ? { generationWord: generationWordsByGen.get(gen) }
        : {}),
    };
    includedMainIds.add(p.id);
    mainNodeById.set(p.id, node);
    chartNodes.push(node);

    // 收集该父母名下的出嗣/兼祧终端引用节点
    const refs = plan.childrenRefsByParentId.get(p.id) ?? [];
    for (const child of refs) {
      if (!child.isSecondary) continue;
      if (
        chartMemberScope === 'male_only_in_chart' &&
        child.sex === 'female'
      ) {
        continue;
      }
      if (
        child.kinshipKind === 'dual_heir' ||
        child.kinshipKind === 'adopted_out'
      ) {
        pendingSecondaryRefs.push({ parentId: p.id, parentGen: gen, child });
      }
    }
  }

  // 第二步：针对主脉父子跨代断层（k >= 2），自动插入虚线「失考」占位节点串联
  const nodesWithPlaceholders: CanonicalChartNode[] = [];
  for (const node of chartNodes) {
    if (node.fatherId) {
      const father = mainNodeById.get(node.fatherId);
      if (father && node.generation - father.generation >= 2) {
        let prevId = father.id;
        for (let g = father.generation + 1; g < node.generation; g += 1) {
          const gapId = `${father.id}::gap::${node.id}::${g}`;
          const gapNode: CanonicalChartNode = {
            id: gapId,
            targetPersonId: null,
            name: '失考',
            generation: g,
            fatherId: prevId,
            isMissingPlaceholder: true,
            ...(generationWordsByGen?.has(g)
              ? { generationWord: generationWordsByGen.get(g) }
              : {}),
          };
          nodesWithPlaceholders.push(gapNode);
          prevId = gapId;
        }
        node.fatherId = prevId;
      }
    }
    nodesWithPlaceholders.push(node);
  }

  // 第三步：挂载出嗣/出继与兼祧次房的终端注记节点（挂在各自亲生/次承嗣父节点后）
  const secondaryByParent = new Map<string, CanonicalChartNode[]>();
  for (const item of pendingSecondaryRefs) {
    const isDual = item.child.kinshipKind === 'dual_heir';
    const refId = `${item.parentId}::${isDual ? 'dual' : 'adopted_out'}::${item.child.id}`;
    const refGen = item.parentGen + 1;
    const defaultNote = isDual ? '兼祧' : '出继';
    refTargetByNodeId.set(refId, item.child.id);
    const refNode: CanonicalChartNode = {
      id: refId,
      targetPersonId: item.child.id,
      name: item.child.name,
      sex: item.child.sex,
      generation: refGen,
      fatherId: item.parentId,
      ...(isDual ? { isDualHeirRef: true } : { isAdoptedOutRef: true }),
      kinshipNote: item.child.annotation || defaultNote,
      ...(generationWordsByGen?.has(refGen)
        ? { generationWord: generationWordsByGen.get(refGen) }
        : {}),
    };
    const bucket = secondaryByParent.get(item.parentId) ?? [];
    bucket.push(refNode);
    secondaryByParent.set(item.parentId, bucket);
  }

  const finalChartNodes: CanonicalChartNode[] = [];
  for (const node of nodesWithPlaceholders) {
    finalChartNodes.push(node);
    const refs = secondaryByParent.get(node.id);
    if (refs && refs.length > 0) {
      finalChartNodes.push(...refs);
    }
  }

  return {
    plan,
    chartNodes: finalChartNodes,
    registerPersons: plan.orderedPersons,
    childrenRefsByParentId: plan.childrenRefsByParentId,
    branchHeaderByPersonId: plan.branchHeaderByPersonId,
    resolvedGenByPersonId: plan.resolvedGenByPersonId,
    refTargetByNodeId,
    generationWordsByGen,
  };
}
