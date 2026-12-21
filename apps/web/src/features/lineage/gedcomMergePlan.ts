import type {
  GedcomMergeDecision,
  GedcomMergePreview,
} from '@yunpu/shared';

export type MergeDecisionMap = Record<string, GedcomMergeDecision>;

export interface MergeTargetConflict {
  targetPersonId: string;
  targetDisplayName: string;
  xrefs: string[];
}

export interface MergePlanSummary {
  finalNewCount: number;
  finalMatchedCount: number;
  finalSkippedCount: number;
  estimatedSkippedRelationCount: number;
  overrideCount: number;
  duplicateTargetConflicts: MergeTargetConflict[];
  decisionList: GedcomMergeDecision[];
}

/**
 * 纯函数：根据服务端返回的 `mergePreview` 与用户在「对比与合并方案」中的改判映射，
 * 实时计算最终新增/复用/跳过人数、连带忽略关系估算值与目标人物互斥冲突（ADR-0145 修订）。
 */
export function summarizeMergePlan(
  preview: GedcomMergePreview,
  decisions: MergeDecisionMap,
): MergePlanSummary {
  let finalNewCount = preview.newPersonCount;
  let finalMatchedCount = preview.matchedPersonCount;
  let finalSkippedCount = 0;
  let estimatedSkippedRelationCount = 0;

  // 记录最终映射至同一 existingPersonId 的所有 xref（涵盖未改判的自动复用 + 用户显式 merge）
  const xrefsByTargetId = new Map<string, string[]>();
  const targetNameById = new Map<string, string>();

  const registerTarget = (
    targetPersonId: string,
    xref: string,
    displayName: string,
  ) => {
    const list = xrefsByTargetId.get(targetPersonId) ?? [];
    list.push(xref);
    xrefsByTargetId.set(targetPersonId, list);
    if (!targetNameById.has(targetPersonId) && displayName) {
      targetNameById.set(targetPersonId, displayName);
    }
  };

  for (const m of preview.matchedPersons) {
    const dec = decisions[m.xref];
    if (!dec) {
      registerTarget(m.existingPersonId, m.xref, m.existingDisplayName);
      continue;
    }
    if (dec.action === 'create') {
      finalMatchedCount -= 1;
      finalNewCount += 1;
    } else if (dec.action === 'skip') {
      finalMatchedCount -= 1;
      finalSkippedCount += 1;
      estimatedSkippedRelationCount += m.relationCount;
    } else if (dec.action === 'merge' && dec.targetPersonId) {
      registerTarget(dec.targetPersonId, m.xref, m.existingDisplayName);
    }
  }

  for (const dup of preview.possibleDuplicates) {
    const dec = decisions[dup.xref];
    if (!dec) continue;
    if (dec.action === 'merge' && dec.targetPersonId) {
      finalNewCount -= 1;
      finalMatchedCount += 1;
      const cand = dup.candidates.find(
        (c) => c.existingPersonId === dec.targetPersonId,
      );
      registerTarget(
        dec.targetPersonId,
        dup.xref,
        cand?.displayName ?? dup.displayName,
      );
    } else if (dec.action === 'skip') {
      finalNewCount -= 1;
      finalSkippedCount += 1;
      estimatedSkippedRelationCount += dup.relationCount;
    }
  }

  for (const np of preview.newPersons) {
    const dec = decisions[np.xref];
    if (!dec) continue;
    if (dec.action === 'skip') {
      finalNewCount -= 1;
      finalSkippedCount += 1;
      estimatedSkippedRelationCount += np.relationCount;
    }
  }

  const duplicateTargetConflicts: MergeTargetConflict[] = [];
  for (const [targetPersonId, xrefs] of xrefsByTargetId.entries()) {
    if (xrefs.length > 1) {
      duplicateTargetConflicts.push({
        targetPersonId,
        targetDisplayName: targetNameById.get(targetPersonId) ?? targetPersonId,
        xrefs,
      });
    }
  }

  const decisionList = Object.values(decisions);

  return {
    finalNewCount: Math.max(0, finalNewCount),
    finalMatchedCount: Math.max(0, finalMatchedCount),
    finalSkippedCount,
    estimatedSkippedRelationCount,
    overrideCount: decisionList.length,
    duplicateTargetConflicts,
    decisionList,
  };
}
