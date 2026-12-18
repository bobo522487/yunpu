import { type Topology } from "./topology";
import type { CorePerson, CoreRelation, CoreRelationKind } from "./types";
export type CoreParentChildRelationKind = "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent";
export type ParentChildRelationKind = CoreParentChildRelationKind;
export interface ParentChildRelationOption {
    readonly label: string;
    readonly kind: CoreParentChildRelationKind;
}
/** 父母 / 儿女展示与维护的 13 项传统谱系关系词表（ADR-0087 单一真相源）。 */
export declare const PARENT_CHILD_RELATION_OPTIONS: ReadonlyArray<ParentChildRelationOption>;
export declare const PARENT_CHILD_RELATION_LABELS: Readonly<Record<CoreParentChildRelationKind, string>>;
export declare function isParentChildRelationKind(kind: string): kind is CoreParentChildRelationKind;
/** 解析父母/儿女关系展示词：优先非空 `toRoleLabel`，否则回退 5 类标准 2 字标签。 */
export declare function resolveParentChildRelationLabel(kind: string, toRoleLabel?: string | null): string;
/** 将中文关系词（含 13 项标准词与历史别名）映射为底层 `CoreRelationKind`。 */
export declare function resolveRelationKindFromChineseLabel(label?: string | null): CoreRelationKind;
/** 事件类型 2 字标签（6 组 19 种，ADR-0086）。 */
export type CorePersonEventType = "birth" | "death" | "burial" | "cremation" | "adoption" | "education" | "graduation" | "degree" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "engagement" | "marriage" | "divorce" | "annulment" | "other";
export type CorePersonAttributeKind = "education_level" | "occupation" | "phone" | "wechat" | "email" | "address" | "custom";
export declare const EVENT_TYPE_LABELS: Readonly<Record<CorePersonEventType, string>>;
/** 事件类型同日期排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
export declare const PERSONAL_TYPE_RANK: Readonly<Record<CorePersonEventType, number>>;
export declare const PERSONAL_TIMELINE_TYPES: ReadonlySet<string>;
export declare const COUPLE_TIMELINE_TYPES: ReadonlySet<string>;
/** 属性类型 2 字标签（7 种，ADR-0086）。 */
export declare const ATTRIBUTE_KIND_LABELS: Readonly<Record<CorePersonAttributeKind, string>>;
export interface CoreDatePoint {
    kind?: string;
    calendar?: string;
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
/** 结构化日期 → 公历年（仅公历 / 公历区间可信，其余历法不猜测公历年）。 */
export declare function extractDetailDateYear(date: CoreStructuredDate | null | undefined): number | null;
/** 结构化日期 → 轻量展示文案（单日 / 区间 / 语句式原样）。 */
export declare function formatDetailDateText(date: CoreStructuredDate | null | undefined): string;
/** 结构化日期 → 紧凑年份文案（用于配偶婚离列与生卒年份列对齐）。 */
export declare function formatDetailDateYear(date: CoreStructuredDate | null | undefined): string;
/** 结构化地点 → 展示文案（行政区自上而下拼接，语句式原样）。 */
export declare function formatDetailPlaceText(place: CoreStructuredPlace | null | undefined): string;
/** 精确到日的可比较键；仅知年份时回退 `年 × 10000`。 */
export declare function getDetailDateSortKey(date: CoreStructuredDate | null | undefined): number | null;
/** 家庭行紧凑生卒文案：`1950–2020` / `1985–存` / `1985–歿` / `–2010` / 空串。 */
export declare function formatCompactFamilyLifespan(person: Pick<CorePerson, "birthYear" | "deathYear" | "isLiving"> | null | undefined): string;
/** 计算兄妹 2 字称谓（`兄长` / `弟弟` / `姐姐` / `妹妹` / `同胞`）。 */
export declare function resolveSiblingLabel(sibling: Pick<CorePerson, "birthYear" | "sex">, focus: Pick<CorePerson, "birthYear">, siblingSortOrder: number | null, focusSortOrder: number | null): string;
/**
 * 为同父母全部子女（需包含当前焦点人物自身）计算排行标签：
 * - 优先使用显式 `relationTitle`；
 * - 否则按已排好序的子女列表分别按男/女计数生成「长子/次子/三子…」「长女/次女/三女…」，未知性别回退「第N」。
 */
export declare function resolveSiblingRankMap(orderedAllChildren: ReadonlyArray<Pick<CorePerson, "id" | "sex" | "relationTitle">>): Map<string, string>;
export interface SpouseRowInfo {
    marriageDate: string;
    relationLabel: string;
}
/**
 * 解析配偶行的婚离年份与状态：
 * - 末次事件为离婚：返回 `离婚`，日期为 `婚年 - 离年`（缺婚年则仅 `离年`，均缺为空）；
 * - 其余（在婚 / 复婚 / 无婚离事件）：返回 `结婚`，日期为最近一次结婚年份（无则为空）。
 */
export declare function resolveSpouseRowInfo(relationId: string | null | undefined, personEvents?: readonly CorePersonEvent[] | null, formatDate?: DetailDateFormatter): SpouseRowInfo;
export interface CoreFamilyRow {
    id: string;
    displayName: string;
    sealChar: string;
    tone: "male" | "female" | "unknown";
    lifespan: string;
    relationLabel: string;
    relationId?: string;
    kind?: CoreParentChildRelationKind;
}
export interface CorePersonFamilyGroups {
    parents: CoreFamilyRow[];
    siblings: CoreFamilyRow[];
    spouses: CoreFamilyRow[];
    children: CoreFamilyRow[];
}
export interface BuildPersonFamilyGroupsOptions {
    formatDate?: DetailDateFormatter;
}
/**
 * 提取人物详情抽屉的四组家庭行数据（父母 / 兄妹 / 配偶 / 儿女），Web 与小程序同序同口径。
 */
export declare function buildPersonFamilyGroups(personId: string, topology: Topology | null | undefined, clanSurname?: string, personEvents?: readonly CorePersonEvent[] | null, relations?: readonly CoreRelation[] | null, options?: BuildPersonFamilyGroupsOptions): CorePersonFamilyGroups;
export interface CoreTimelineFactRow {
    id: string;
    eventType: string;
    title: string;
    yearText: string;
    dateText: string;
    placeText: string;
    detailText: string;
    ageLabel: string;
    subLabel?: string;
    typeRank: number;
    order: number;
}
export interface BuildPersonTimelineContext {
    persons?: readonly CorePerson[];
    relations?: readonly CoreRelation[];
    topology?: Topology | null;
    clanSurname?: string;
    formatDate?: DetailDateFormatter;
    formatPlace?: DetailPlaceFormatter;
}
/**
 * 构造人物详情「基本资料与生卒纪事」时间线：
 * 出生 → 夫妻 / 个人生平事件 → 去世 → 埋葬 / 火葬。
 */
export declare function buildPersonTimelineFacts(person: CorePersonDetailInput | null | undefined, context?: BuildPersonTimelineContext): CoreTimelineFactRow[];
export interface CorePersonAttributeRow {
    id: string | undefined;
    kind: string;
    label: string;
    value: string;
}
export interface CorePersonDetailAttributes {
    rows: CorePersonAttributeRow[];
    totalCount: number;
}
/** 构造人物详情「属性」段只读行（7 类，地址已并入 attributes，ADR-0086）。 */
export declare function buildPersonDetailAttributes(person: Pick<CorePersonDetailInput, "attributes"> | null | undefined): CorePersonDetailAttributes;
