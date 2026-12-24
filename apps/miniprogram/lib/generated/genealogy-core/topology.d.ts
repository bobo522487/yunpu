/**
 * 世系拓扑索引：把人物、亲子关系、配偶关系、世系投影整理为 O(1) 邻接结构，
 * 并给出「依附配偶（入嫁/入赘）」「根节点」「折叠后可见家族树」的共享判定。
 *
 * 与 Web 端 `lineageGraphIndex` / `canvasLayoutEngine.buildVisibleFamilyTree`
 * 保持同一套规则（ADR-0084 折叠口径、ADR-0081 窗口化子图、#236 顶层夫妻锚点）。
 */
import type { CorePerson, CoreRelationKind, TopologyInput } from "./types";
export interface ParentEdge {
    relationId?: string;
    parentId: string;
    childId: string;
    kind: CoreRelationKind;
    isPrimary: boolean;
    sortOrder: number | null;
    toRoleLabel?: string | null;
}
export interface SpouseEdge {
    relationId?: string;
    personId: string;
    spouseId: string;
    kind: "spouse" | "partner";
    sortOrder: number | null;
    /** 原始关系方向，供无父辈夫妻的锚点判定使用稳定次序。 */
    fromPersonId: string;
    toPersonId: string;
}
export interface Topology {
    /** 世系起始世次（绝对世次基准）。 */
    readonly startGeneration: number;
    readonly personById: ReadonlyMap<string, CorePerson>;
    readonly parentsByChild: ReadonlyMap<string, readonly ParentEdge[]>;
    readonly primaryParentByChild: ReadonlyMap<string, ParentEdge>;
    readonly childrenByParent: ReadonlyMap<string, readonly ParentEdge[]>;
    readonly spousesByPerson: ReadonlyMap<string, readonly SpouseEdge[]>;
    readonly projectionByPerson: ReadonlyMap<string, {
        personId: string;
        generation: number;
    }>;
    readonly parentCountsByPerson: ReadonlyMap<string, number>;
}
/** 构建拓扑索引：同一世系图内只保留两端人物都存在的关系。 */
export declare function buildTopology(input: TopologyInput): Topology;
export declare function getParents(topology: Topology, personId: string): readonly ParentEdge[];
export declare function getChildren(topology: Topology, personId: string): readonly ParentEdge[];
export declare function getSpouses(topology: Topology, personId: string): readonly SpouseEdge[];
/** 主脉父辈：优先显式 `is_primary`，否则取第一位非依附配偶父辈。 */
export declare function getPrimaryParentId(topology: Topology, personId: string): string | null;
/**
 * 判定 `personId` 是否为依附配偶（入嫁 / 入赘）：
 * 图谱内无父辈，且配偶有父辈或严格赢得根级锚点比较。
 */
export declare function resolveAttachedSpouseAnchorId(topology: Topology, personId: string): string | null;
export declare function isAttachedSpouseNode(topology: Topology, personId: string): boolean;
/** 绝对世次：依附配偶继承主脉伴侣的投影世次，再叠加起始世次。 */
export declare function getPersonGeneration(topology: Topology, personId: string): number;
/** 双端一致的默认视图范围：已绑定本人 → 五服，否则 → 全谱。 */
export declare function resolveDefaultScope(hasBoundPerson: boolean): "wufu" | "full";
export interface FamilyTree {
    readonly topology: Topology;
    /** 主脉子女（仅 `is_primary` 主父），按 sortOrder 升序、ID 兜底。 */
    readonly childrenByParent: ReadonlyMap<string, readonly CorePerson[]>;
    /** 依附配偶：按配偶关系 sortOrder（缺省 50）升序、ID 兜底。 */
    readonly spousesByPartner: ReadonlyMap<string, readonly CorePerson[]>;
    readonly roots: readonly CorePerson[];
    countDescendants(personId: string): number;
}
/** 构建竖版 / 横版共享的规范家族树（未考虑折叠）。 */
export declare function buildFamilyTree(topology: Topology): FamilyTree;
export interface VisibleTreeOptions {
    /** 可选局部可见树顶（ADR-0092）：仅展示该节点及其下属子树，上方祖先隐藏并可逐级向上展开。 */
    visibleRootId?: string | null;
}
export interface VisibleTree extends FamilyTree {
    readonly visibleRootId: string | null;
    readonly hasHiddenAncestors: boolean;
    readonly hiddenParentId: string | null;
    readonly hiddenPersonIds: ReadonlySet<string>;
    readonly visiblePersons: readonly CorePerson[];
    readonly allVisibleIds: ReadonlySet<string>;
    readonly visibleSpousesByPartner: ReadonlyMap<string, readonly CorePerson[]>;
    readonly visibleRoots: readonly CorePerson[];
    readonly firstAncestorIds: ReadonlySet<string>;
    readonly minGeneration: number;
    readonly maxGeneration: number;
    getVisibleChildren(personId: string): readonly CorePerson[];
}
/**
 * 折叠裁剪后的可见家族树（ADR-0084 统一口径）：
 * - 主脉父辈折叠：隐藏其全部依附配偶与全部后代；
 * - 依附配偶折叠：只隐藏「该配偶所出」的子女分支，不影响其他配偶与主脉。
 */
export declare function buildVisibleTree(topology: Topology, collapsedPersonIds?: Iterable<string>, options?: VisibleTreeOptions): VisibleTree;
/**
 * 按子女实际记录的另一位父辈，把主脉子女拆成「各依附配偶所出」与「生母/生父不详」两组。
 * Web 画布引擎与核心结构布局共享同一实现（ADR-0085）。
 */
export declare function groupChildrenBySpouse<T extends {
    id: string;
}>(personId: string, children: readonly T[], attachedSpouses: readonly {
    id: string;
}[], topology: Topology): {
    childrenBySpouse: Map<string, T[]>;
    unassignedChildren: T[];
};
