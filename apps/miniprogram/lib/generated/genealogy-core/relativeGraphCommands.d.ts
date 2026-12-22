/**
 * 多边图谱新增亲属与改换父母增量写命令（ADR-0097 §1）。
 *
 * 纯 TypeScript、零外部运行时依赖：
 * - 收敛 Web/小程序共用的多边新增亲属规则（子女双亲、同辈承父、配偶婚仪、父母补偶、生卒葬事件）；
 * - 收敛 `reparentPerson` 父边增量（增/改/删 `relations` diff）；
 * - 透传调用方的结构化日期/地点对象（`CoreOpaqueStructuredJson`），不耦合 `@yunpu/shared`。
 */
import type { CoreRelationKind, CoreSex } from "./types";
export type CoreRelativeGraphRelationRole = "child" | "spouse" | "sibling" | "parent";
export type CoreOpaqueStructuredJson = Record<string, unknown>;
export interface CoreRelativeGraphAnchorParent {
    parentId: string;
    roleLabel?: string | null;
    sex?: CoreSex | string | null;
    childrenCount?: number;
    spousesCount?: number;
}
export interface CoreRelativeGraphCommandInput {
    lineageId: string;
    relation: CoreRelativeGraphRelationRole;
    anchor: {
        id: string;
        sex?: CoreSex | string | null;
        isAttachedSpouse: boolean;
        displayName?: string | null;
        parents?: readonly CoreRelativeGraphAnchorParent[];
        childrenCount?: number;
        spousesCount?: number;
    };
    form: {
        surname?: string | null;
        name?: string | null;
        gender: CoreSex | string;
        isLiving: boolean;
        relationType?: string | null;
        fatherRelationType?: string | null;
        motherRelationType?: string | null;
        motherId?: string | null;
        motherChildrenCount?: number;
        birthDate?: CoreOpaqueStructuredJson | null;
        birthPlace?: string | CoreOpaqueStructuredJson | null;
        deathDate?: CoreOpaqueStructuredJson | null;
        deathPlace?: string | CoreOpaqueStructuredJson | null;
        deathCause?: string | null;
        burialPlace?: string | CoreOpaqueStructuredJson | null;
        marriageDate?: CoreOpaqueStructuredJson | null;
        marriagePlace?: string | CoreOpaqueStructuredJson | null;
    };
}
export interface CoreRelativeGraphPersonPayload {
    lineageId: string;
    displayName: string;
    surname?: string;
    sex: CoreSex;
    isLiving: boolean;
}
export interface CoreRelativeGraphRelationItem {
    otherPersonId?: string;
    direction: "new_to_other" | "other_to_new";
    kind: CoreRelationKind;
    fromRoleLabel?: string;
    toRoleLabel?: string;
    sortOrder?: number;
}
export interface CoreRelativeGraphEventItem {
    type: "birth" | "death" | "burial" | "marriage";
    structuredDate?: CoreOpaqueStructuredJson | null;
    place?: string | null;
    structuredPlace?: CoreOpaqueStructuredJson | null;
    cause?: string | null;
    description?: string;
}
export type CoreCreateRelativeGraphResult = {
    mode: "create_relative";
    payload: {
        anchorPersonId: string;
        person: CoreRelativeGraphPersonPayload;
        relations: CoreRelativeGraphRelationItem[];
        events?: CoreRelativeGraphEventItem[];
    };
} | {
    mode: "create_person";
    person: CoreRelativeGraphPersonPayload;
    events: CoreRelativeGraphEventItem[];
};
export interface CoreParentEdgeDiffTarget {
    relationId: string;
    parentId: string;
    kind: CoreRelationKind;
    toRoleLabel?: string | null;
}
export interface BuildParentEdgeDiffInput {
    childId: string;
    previousParentId: string | null;
    nextParentId: string | null;
    roleLabel?: string | null;
    parentEdges: readonly CoreParentEdgeDiffTarget[];
}
export interface CoreParentEdgeCreateItem {
    fromPersonId: string;
    toPersonId: string;
    kind: CoreRelationKind;
    toRoleLabel?: string;
}
export interface CoreParentEdgeUpdateItem {
    id: string;
    kind: CoreRelationKind;
    toRoleLabel: string | null;
}
export interface CoreParentEdgeDiff {
    create?: CoreParentEdgeCreateItem[];
    update?: CoreParentEdgeUpdateItem[];
    deleteIds?: string[];
}
/** 构造带完整图谱关系边与生卒/婚仪事件的「新增亲属」命令或无父孤立同胞兜底命令。 */
export declare function buildCreateRelativeGraphCommand(input: CoreRelativeGraphCommandInput): CoreCreateRelativeGraphResult;
/** 计算改换/清空父母边时 `UpdatePersonAggregateInput.relations` 所需的增量操作；无变化返回 null。 */
export declare function buildParentEdgeDiff(input: BuildParentEdgeDiffInput): CoreParentEdgeDiff | null;
