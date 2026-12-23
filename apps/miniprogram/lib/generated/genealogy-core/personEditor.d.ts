import { type BuildPersonTimelineContext, COUPLE_TIMELINE_TYPES, type CorePersonAttributeRow, type CoreStructuredDate, type CoreStructuredPlace } from "./personDetail";
/**
 * 跨端人物详情投影、表单字典与编辑期错误分类纯模块（ADR-0085 / ADR-0091 / ADR-0093 / P3-1）：
 * 零 DOM / React / wx 运行时依赖，供 @yunpu/genealogy-core 与小程序 CJS 产物共用。
 */
export declare const SEX_LABELS: Record<string, string>;
export declare const EDUCATION_LEVEL_OPTIONS: ReadonlyArray<string>;
export declare const SECONDARY_NAME_LABELS: Record<string, string>;
export interface InlineBasicInfoCategory {
    key: string;
    label: string;
    group: "name" | "attribute";
    code: string;
}
export declare const INLINE_BASIC_INFO_CATEGORIES: ReadonlyArray<InlineBasicInfoCategory>;
export interface InlineEventTypeOption {
    code: string;
    label: string;
}
export interface InlineEventTypeGroup {
    label: string;
    options: ReadonlyArray<InlineEventTypeOption>;
}
/**
 * 小程序个人详情页事件分类（与 Web 同源，取「生命周期 / 个人经历」两组；
 * 编辑存量历史兼容事件时原地追加回显）。
 */
export declare function buildInlineEventTypeGroups(currentType?: string | null): InlineEventTypeGroup[];
export declare const INLINE_EVENT_TYPE_GROUPS: ReadonlyArray<InlineEventTypeGroup>;
export declare const INLINE_EVENT_TYPE_OPTIONS: ReadonlyArray<InlineEventTypeOption>;
export { COUPLE_TIMELINE_TYPES as COUPLE_EVENT_TYPE_SET };
export interface EditorRelativeRoleOption {
    key: "father" | "mother" | "spouse" | "son" | "daughter";
    label: string;
    defaultSex: "male" | "female" | "unknown";
}
export declare const RELATIVE_ROLES: ReadonlyArray<EditorRelativeRoleOption>;
export interface EditorSexOption {
    key: "male" | "female" | "unknown";
    label: string;
}
export declare const SEX_OPTIONS: ReadonlyArray<EditorSexOption>;
export interface EditorVitalSlot {
    hasValue: boolean;
    dateText: string;
    placeText: string;
    descText: string;
    eventId: string;
    rawDate: string;
    rawPlace: string;
    rawDesc: string;
}
export interface EditorDetailVitals {
    displayName: string;
    generationWordText: string;
    sexLabel: string;
    isLiving: boolean;
    birth: EditorVitalSlot;
    death: EditorVitalSlot;
    burial: EditorVitalSlot;
}
export interface EditorBasicInfoRow {
    id: string;
    rawId: string;
    rawKind: string;
    rawLabel: string;
    label: string;
    value: string;
    kind: "name" | "attribute";
}
export interface EditorPhotoRow {
    id: string;
    url: string;
    caption: string;
}
export interface EditorPersonFormState {
    displayName: string;
    surname: string;
    sex: string;
    isLiving: boolean;
    birthYear: string;
    deathYear: string;
    generationWord: string;
    relationTitle: string;
    biography: string;
}
export interface EditorLifeSummary {
    sexLabel: string;
    detailLifeText: string;
    detailAgeLabel: string;
}
export interface EditorDateParts {
    year?: number | null;
    month?: number | null;
    day?: number | null;
}
export interface EditorEventLike {
    id?: string | null;
    type?: string | null;
    place?: string | null;
    description?: string | null;
    sortDate?: string | null;
    structuredDate?: (CoreStructuredDate & {
        parts?: EditorDateParts | null;
        year?: number | null;
        month?: number | null;
        day?: number | null;
    }) | null;
    structuredPlace?: (CoreStructuredPlace & {
        province?: string | null;
        city?: string | null;
        district?: string | null;
    }) | null;
}
export declare function extractEditorDateText(ev: EditorEventLike | null | undefined): string;
export declare function extractEditorPlaceText(ev: EditorEventLike | null | undefined): string;
export declare function emptyDetailVitals(): EditorDetailVitals;
export interface EditorPersonInput {
    id?: string;
    displayName?: string | null;
    surname?: string | null;
    sex?: string | null;
    isLiving?: boolean | null;
    birthYear?: number | null;
    deathYear?: number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
    events?: ReadonlyArray<EditorEventLike | null | undefined> | null;
    names?: ReadonlyArray<{
        id?: string | null;
        isPrimary?: boolean | null;
        value?: string | null;
        kind?: string | null;
        type?: string | null;
        label?: string | null;
    } | null> | null;
    attributes?: ReadonlyArray<{
        id?: string | null;
        kind?: string | null;
        label?: string | null;
    } | null> | null;
    media?: ReadonlyArray<Record<string, unknown> | null> | null;
    photos?: ReadonlyArray<Record<string, unknown> | null> | null;
}
export declare function buildDetailVitals(person: EditorPersonInput | null | undefined, fullPerson?: EditorPersonInput | null): EditorDetailVitals;
export declare function buildDetailLifeSummary(person: EditorPersonInput | null | undefined): EditorLifeSummary;
export declare function buildUnifiedBasicInfoRows(fullPerson: EditorPersonInput | null | undefined, attributeRows: ReadonlyArray<CorePersonAttributeRow | null | undefined> | null | undefined): EditorBasicInfoRow[];
export declare function resolveEditorMediaUrl(keyOrUrl: unknown, mediaBaseUrl?: string | null): string;
export declare function buildDetailPhotoRows(fullPerson: EditorPersonInput | null | undefined, mediaItems: ReadonlyArray<Record<string, unknown> | null> | null | undefined, mediaBaseUrl?: string | null): EditorPhotoRow[];
export declare function enrichEditorTimelineFacts<TFact extends {
    id: string;
}>(facts: ReadonlyArray<TFact>, rawEvents: ReadonlyArray<EditorEventLike | null | undefined> | null | undefined): Array<TFact & {
    editable: boolean;
    rawType: string;
}>;
export type EditorTimelineFactContext = BuildPersonTimelineContext;
export declare function emptyEditForm(): EditorPersonFormState;
export declare function emptyAddForm(): EditorPersonFormState;
export declare function toEditForm(person: EditorPersonInput | null | undefined): EditorPersonFormState;
export interface ApiErrorLike {
    code?: unknown;
    statusCode?: unknown;
    message?: unknown;
}
export declare function isUnauthorizedApiError(err: unknown): boolean;
export declare function isVersionConflictApiError(err: unknown): boolean;
