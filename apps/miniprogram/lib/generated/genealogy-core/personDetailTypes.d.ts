import type { CorePerson, CoreRelationKind } from "./types";
export type CoreParentChildRelationKind = "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent";
export type ParentChildRelationKind = CoreParentChildRelationKind;
export interface ParentChildRelationOption {
    readonly label: string;
    readonly kind: CoreParentChildRelationKind;
}
/** 父母 / 儿女展示与维护的 13 项传统世系关系词表（ADR-0087 单一真相源）。 */
export declare const PARENT_CHILD_RELATION_OPTIONS: ReadonlyArray<ParentChildRelationOption>;
export declare const PARENT_CHILD_RELATION_LABELS: Readonly<Record<CoreParentChildRelationKind, string>>;
export declare function isParentChildRelationKind(kind: string): kind is CoreParentChildRelationKind;
/** 解析父母/儿女关系展示词：仅接受 13 项标准传统亲子关系词白名单，非标 `toRoleLabel` 按底层 `kind` 回退 5 类标准 2 字标签。 */
export declare function resolveParentChildRelationLabel(kind: string, toRoleLabel?: string | null): string;
/** 将中文关系词（含 13 项标准词与历史别名）映射为底层 `CoreRelationKind`。 */
export declare function resolveRelationKindFromChineseLabel(label?: string | null): CoreRelationKind;
/** 事件类型 2 字标签（6 组 19 种，ADR-0086）。 */
export type CorePersonEventType = "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "education" | "graduation" | "degree" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "engagement" | "marriage" | "divorce" | "other";
export type CorePersonAttributeKind = "phone" | "wechat" | "email" | "address" | "custom";
export declare const EVENT_TYPE_LABELS: Readonly<Record<CorePersonEventType, string>>;
export interface CoreEventTypeOption {
    value: CorePersonEventType;
    label: string;
    disabled?: boolean;
}
export interface CoreEventTypeGroup {
    label: string;
    options: ReadonlyArray<CoreEventTypeOption>;
}
/** 历史兼容事件类型（ADR-0148）：新建选择器默认隐藏，仅编辑存量/导入记录时显式回显。 */
export declare const COMPAT_EVENT_TYPES: ReadonlySet<CorePersonEventType>;
/** 每位族人最多允许 1 条记录的生命周期事件类型（迁葬 reburial 保持独立可重复）。 */
export declare const SINGLETON_LIFECYCLE_EVENT_TYPES: ReadonlySet<CorePersonEventType>;
/** 仅已故状态展示与允许添加的生命周期事件类型（在世时隐藏并禁止添加）。 */
export declare const DECEASED_ONLY_EVENT_TYPES: ReadonlySet<CorePersonEventType>;
/**
 * 构建个人详情页事件分类（ADR-0148 统一三大分类与纯 2 字词表）：
 * - 生命周期：安葬、火葬、收养（出生/去世统一在「重要资料」维护，不重复列出）
 * - 个人经历：教育、职业、退休、迁居、其他（编辑存量兼容类型时原地显式回显）
 * - 家庭事件：订婚、结婚、离婚（无配偶时置灰；编辑非伴侣个人事件时不露出）
 */
export declare function buildCoreEventTypeGroups(params: {
    mode: "create" | "edit";
    isEditingCouple?: boolean;
    hasSpouses?: boolean;
    includeCouple?: boolean;
    includeVitals?: boolean;
    isLiving?: boolean;
    existingSingletonTypes?: ReadonlyArray<CorePersonEventType> | ReadonlySet<CorePersonEventType>;
    currentType?: CorePersonEventType | "" | null;
}): CoreEventTypeGroup[];
/** 事件类型同日期排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
export declare const PERSONAL_TYPE_RANK: Readonly<Record<CorePersonEventType, number>>;
export declare const PERSONAL_TIMELINE_TYPES: ReadonlySet<string>;
export declare const COUPLE_TIMELINE_TYPES: ReadonlySet<string>;
/** 属性类型 2 字标签（5 种，ADR-0147）。 */
export declare const ATTRIBUTE_KIND_LABELS: Readonly<Record<CorePersonAttributeKind, string>>;
export interface CoreDatePoint {
    schemaVersion?: number;
    kind?: string;
    calendar?: string;
    qualifier?: string | null;
    precision?: string | null;
    date?: string | null;
    phrase?: string | null;
    lunar?: {
        year?: number | string | null;
        month?: number | string | null;
        day?: number | string | null;
        isLeapMonth?: boolean;
    } | null;
    time?: {
        type?: string;
        branch?: string;
        subPeriod?: string;
        hour?: number;
        minute?: number;
    } | null;
    parts?: {
        year?: number | string | null;
        month?: number | string | null;
        day?: number | string | null;
        isLeapMonth?: boolean;
        eraName?: string | null;
        yearInEra?: number | string | null;
        cycleYear?: string | null;
    } | null;
    originalText?: string | null;
}
export interface CoreStructuredDate extends CoreDatePoint {
    start?: CoreDatePoint | null;
    end?: CoreDatePoint | null;
}
export interface CoreStructuredPlace {
    kind?: string;
    country?: string | null;
    province?: string | null;
    city?: string | null;
    district?: string | null;
    originalText?: string | null;
}
export interface CorePersonEvent {
    id?: string;
    relationId?: string | null;
    type: string;
    subType?: string | null;
    place?: string | null;
    structuredDate?: CoreStructuredDate | null;
    structuredPlace?: CoreStructuredPlace | null;
    description?: string | null;
    sortOrder?: number | null;
}
export interface CorePersonAttribute {
    id?: string;
    kind?: string | null;
    label?: string | null;
    valuePlain?: string | null;
}
export interface CorePersonDetailInput extends CorePerson {
    events?: readonly CorePersonEvent[] | null;
    attributes?: readonly CorePersonAttribute[] | null;
}
export type DetailDateFormatter = (date: CoreStructuredDate | null | undefined) => string;
export type DetailPlaceFormatter = (place: CoreStructuredPlace | null | undefined) => string;
/** 事件标题：`other` 优先展示自定义子类型，其余回退 2 字标签。 */
export declare function resolveEventTitle(type: string, subType?: string | null): string;
/** 属性展示标签：非空自定义 label 优先，否则回退标准 2 字标签。 */
export declare function resolveAttributeLabel(kind?: string | null, label?: string | null): string;
