/**
 * 子图世系投影推导（ADR-0085）：
 * 将 `/subgraph` 返回的人物、关系与服务端权威绝对世次（`generations`）
 * 统一投影为以 `startGeneration` 为基准的 0-indexed 相对世次数组（`CoreProjection[]`），
 * 供 Web 工作台与微信小程序共用同一套拓扑排序、锚点偏移与入嫁/入赘配偶对齐规则。
 */
import type { CorePerson, CoreProjection, CoreRelation } from "./types";
export interface SubgraphProjectionInput {
    persons: readonly Pick<CorePerson, "id">[];
    relations: readonly Pick<CoreRelation, "fromPersonId" | "toPersonId" | "kind">[];
    /** 谱系起始世次（绝对世次基准，默认 1）。 */
    startGeneration?: number | null | undefined;
    /** 服务端返回的权威绝对世次映射（1 起）；缺失或部分缺失时按拓扑相对层对齐。 */
    serverGenerations?: Readonly<Record<string, number>> | null | undefined;
}
/**
 * 推导子图内每位人物的相对世次投影（0 起，与 `TopologyInput.projections` 同构）：
 * 1. 先按亲子 DAG 做 Kahn 拓扑定层（无父辈节点为 0 层，环或孤立节点兜底为 0 层）。
 * 2. 对无本支父母的入嫁/入赘配偶对齐其伴侣相对层，避免兜底 `anchorOffset` 被配偶偏移。
 * 3. 若存在服务端权威绝对世次，优先选有亲子边的主干节点计算 `anchorOffset`，缺失节点按偏移补齐，
 *    并对 `absGen < startGeneration` 的异常数据统一钳制为 0。
 * 4. 终态再次对齐无本支父母的入嫁/入赘配偶至其伴侣世次（含顶层高祖夫妻），防止夫妻被拆框。
 */
export declare function resolveSubgraphProjections(input: SubgraphProjectionInput): CoreProjection[];
