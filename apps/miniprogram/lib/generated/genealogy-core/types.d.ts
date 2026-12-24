/**
 * 双端共享世系核心的最小结构类型（ADR-0085）。
 *
 * 这里只声明「布局 / 世次 / 文案」真正需要的字段：
 * 端侧可以传入完整的 PersonDto / RelationDto，本包不会引用 React、DOM、wx 或数据库类型。
 */
export type CoreSex = "male" | "female" | "unknown" | "other";
/** 双端关系种类（与 API `ApiRelationKind` 等值，内联以保持核心包零运行时依赖）。 */
export type CoreRelationKind = "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
/** 世系核心最小人物视图。 */
export interface CorePerson {
    id: string;
    displayName?: string;
    name?: string | null;
    surname?: string | null;
    sex?: CoreSex | null;
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean;
    siblingOrder?: number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
}
/** 世系核心最小关系视图（亲子 + 配偶/伴侣）。 */
export interface CoreRelation {
    id?: string;
    fromPersonId: string;
    toPersonId: string;
    kind: CoreRelationKind;
    isPrimary?: boolean;
    sortOrder?: number | null;
    fromRoleLabel?: string | null;
    toRoleLabel?: string | null;
}
/** 世系投影：`generation` 为相对世次（0 起），绝对世次 = 投影世次 + 起始世次。 */
export interface CoreProjection {
    personId: string;
    generation: number;
    primaryPath?: string | null;
}
export interface TopologyInput {
    persons: readonly CorePerson[];
    relations: readonly CoreRelation[];
    projections?: readonly CoreProjection[] | undefined;
    /** 当前子图之外仍存在父辈的标记，供窗口化子图判定「是否真始祖」。 */
    parentCounts?: Readonly<Record<string, number>> | undefined;
    startGeneration?: number | null | undefined;
}
/** 视图范围：五服（以我为中心）与全谱。两端默认规则一致（已绑定→五服，否则→全谱）。 */
export type LineageScope = "wufu" | "full";
/** 布局方向：竖版世系树 / 横版大纲。 */
export type LayoutDirection = "vertical" | "horizontal";
