import type { PersonDto } from '../../api';
import {
  applyLineageHighlight,
  computeLineageHighlight,
  patchCanvasNodes,
} from './canvasHighlightAndPatch';
import { buildHorizontalGraph } from './canvasHorizontalLayout';
import {
  buildHorizontalSpouseBusPath,
  type CanvasActions,
  type CanvasBuildOptions,
  type CanvasGraphResult,
  type CanvasPatchOptions,
  type CanvasSignatureOptions,
  computeCanvasSignature,
  FS_CARD_H,
  FS_CARD_W,
  FS_GEN_STEP_Y,
  FS_SIBLING_GAP,
  FS_SPOUSE_STEP_X,
  H_CARD_H,
  H_CARD_W,
  H_COLLAPSE_OFFSET_X,
  H_COLLAPSE_SIZE,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ROW_STEP_Y,
  H_SPOUSE_BUS_OFFSET_X,
  H_SPOUSE_GAP_X,
  H_SPOUSE_INDENT_X,
  H_TRUNK_OFFSET_X,
  type VisibleFamilyTree,
} from './canvasLayoutTypes';
import { buildVerticalGraph } from './canvasVerticalLayout';
import { buildVisibleFamilyTree } from './canvasVisibleTree';

/**
 * 谱系画布布局引擎统一门面（ADR-0085 / P4-1）：
 * 保留既有全部常量、契约类型与渲染函数导出，内部按无环 DAG 拆分为
 * `canvasLayoutTypes`、`canvasVisibleTree`、`canvasVerticalLayout`、
 * `canvasHorizontalLayout` 与 `canvasHighlightAndPatch`。
 */

export {
  applyLineageHighlight,
  buildHorizontalSpouseBusPath,
  buildVisibleFamilyTree,
  computeCanvasSignature,
  computeLineageHighlight,
  FS_CARD_H,
  FS_CARD_W,
  FS_GEN_STEP_Y,
  FS_SIBLING_GAP,
  FS_SPOUSE_STEP_X,
  H_CARD_H,
  H_CARD_W,
  H_COLLAPSE_OFFSET_X,
  H_COLLAPSE_SIZE,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ROW_STEP_Y,
  H_SPOUSE_BUS_OFFSET_X,
  H_SPOUSE_GAP_X,
  H_SPOUSE_INDENT_X,
  H_TRUNK_OFFSET_X,
  patchCanvasNodes,
  type CanvasActions,
  type CanvasBuildOptions,
  type CanvasGraphResult,
  type CanvasPatchOptions,
  type CanvasSignatureOptions,
  type VisibleFamilyTree,
};

/**
 * 构建谱系画布图（统一竖向与横向双视图入口）。
 */
export function buildCanvasGraph(
  persons: PersonDto[],
  options: CanvasBuildOptions,
): CanvasGraphResult {
  if (!persons || persons.length === 0) {
    const baseGen = Math.max(
      1,
      Math.trunc(options.graphIndex.startGeneration || 1),
    );
    return {
      nodes: [],
      edges: [],
      minGeneration: baseGen,
      maxGeneration: baseGen,
    };
  }
  const tree = buildVisibleFamilyTree(
    persons,
    options.graphIndex,
    options.collapsedNodeIds,
    { visibleRootId: options.visibleRootId ?? null },
  );
  return options.viewDirection === 'horizontal'
    ? buildHorizontalGraph(persons, tree, options)
    : buildVerticalGraph(tree, options);
}
