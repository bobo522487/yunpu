/**
 * 亲属称谓计算所需的最小图谱索引（ADR-0077）。
 * Web `LineageGraphIndex` 与本包 `Topology` 均满足该结构约束，两端共用同一套称谓表。
 */
export interface KinshipGraphIndex {
    readonly personById: ReadonlyMap<string, unknown>;
    readonly parentsByChild: ReadonlyMap<string, readonly {
        parentId: string;
    }[]>;
    readonly childrenByParent: ReadonlyMap<string, readonly {
        childId: string;
    }[]>;
    readonly spousesByPerson: ReadonlyMap<string, readonly {
        spouseId: string;
    }[]>;
}
export type KinshipSex = "male" | "female" | "unknown" | "other" | undefined;
export interface KinshipPersonInfo {
    id: string;
    sex?: KinshipSex;
    birthYear?: number | null;
    siblingOrder?: number | null;
}
export interface KinshipResult {
    /** 中文亲属称谓（如 祖父、叔父、堂兄、岳母、长两辈 · 宗亲） */
    title: string;
    /** 是否为精确称谓表命中（false 表示结构化回退描述） */
    isExact: boolean;
    /** 代数差：正数表示对方为长辈，负数表示晚辈，0 表示同辈 */
    generationDelta: number;
    /** 图谱最短跳数 */
    distance: number;
}
/**
 * 基于当前支系图谱索引计算「targetPersonId 相对于 selfPersonId 的中文亲属称谓」（ADR-0077）。
 * 同一人返回「本人」，图谱不可达（例如不同支系或孤立节点）返回 null。
 */
export declare function computeKinshipTitle(params: {
    graphIndex: KinshipGraphIndex;
    personsById: ReadonlyMap<string, KinshipPersonInfo>;
    selfPersonId: string;
    targetPersonId: string;
    maxDepth?: number;
}): KinshipResult | null;
