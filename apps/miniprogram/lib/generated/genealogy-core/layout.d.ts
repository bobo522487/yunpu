/**
 * 双端共享的谱系布局：只产出结构与次序（世次 / 行 / 列 / 行内序），不产出像素。
 *
 * - 竖版（世系树）：`row` = 世次带，`lane` = 夫妻块列序，`order` = 行内序号；
 * - 横版（大纲）：`row` = 大纲行，`lane` = 世次列，`order` = 行内序号（每行仅一人）。
 *
 * 具体卡片宽高、间距、连线曲率由端侧按设计令牌决定（ADR-0085）。
 */
import { type Topology } from "./topology";
import type { LayoutDirection, LineageScope } from "./types";
export interface LayoutOptions {
    direction?: LayoutDirection;
    collapsedPersonIds?: Iterable<string>;
    /** 可选局部可见树顶（ADR-0092）。 */
    visibleRootId?: string | null;
    /** 视图视角标注（五服视角 / 全谱视角）。 */
    scope?: LineageScope;
}
export interface LayoutNode {
    personId: string;
    /** 绝对世次（X世）。 */
    generation: number;
    row: number;
    lane: number;
    order: number;
    /** 依附配偶所属的夫妻组合并 ID（= 主脉伴侣 personId）；主脉本人为 null。 */
    spouseGroupId: string | null;
    isAttachedSpouse: boolean;
    isFirstAncestor: boolean;
}
export type LayoutEdgeKind = "bloodline" | "marriage";
export interface LayoutEdge {
    from: string;
    to: string;
    kind: LayoutEdgeKind;
}
export interface LayoutResult {
    nodes: LayoutNode[];
    edges: LayoutEdge[];
    minGeneration: number;
    maxGeneration: number;
    rows: number;
    columns: number;
    direction: LayoutDirection;
    scope: LineageScope;
    visibleRootId: string | null;
    hasHiddenAncestors: boolean;
    hiddenParentId: string | null;
}
/** 计算给定拓扑（及其折叠状态）下的结构与次序布局。 */
export declare function layoutTree(topology: Topology, options?: LayoutOptions): LayoutResult;
