/**
 * 人物聚合（Person Aggregate）双端统一写命令模块（ADR-0097 §1）。
 *
 * 零运行时依赖，纯 TypeScript：收拢 Web 与小程序的
 * 1) 人物聚合更新（姓名/性别/传记/生卒葬/基本资料/事件）
 * 2) 新增亲属（createRelative）
 * 3) 创建始祖（createProgenitor）
 * 4) 年份（-5000..9999）/日期/地点文本归一化
 *
 * 所有命令统一返回非抛出式结果 `{ ok: true, payload } | { ok: false, code, message }`，
 * 无变更的空操作返回 `{ ok: true, payload: null }`。
 */
import type { CoreRelationKind, CoreSex } from "./types";
export type PersonCommandErrorCode = "missing_display_name" | "missing_anchor_person_id" | "unsupported_relation_role" | "missing_record_id" | "missing_value" | "missing_custom_label" | "missing_event_content" | "unsupported_edit_mode" | "viewer_self_restricted";
export type PersonCommandResult<T> = {
    ok: true;
    payload: T;
} | {
    ok: false;
    code: PersonCommandErrorCode;
    message: string;
};
export interface CoreCommandStructuredDate {
    schemaVersion: 1;
    kind: "date" | "phrase";
    qualifier?: "exact";
    calendar?: "gregorian";
    precision?: "year" | "month" | "day";
    parts?: {
        year: number;
        month?: number;
        day?: number;
    };
    originalText: string;
}
export interface CoreCommandStructuredPlace {
    schemaVersion: 1;
    kind: "phrase";
    originalText: string;
}
export interface CorePersonNameRecord {
    id?: string | null;
    kind?: string | null;
    value?: string | null;
    surname?: string | null;
    isPrimary?: boolean | null;
}
export interface CorePersonEventRecord {
    id?: string | null;
    type?: string | null;
}
export interface CorePersonCommandTarget {
    id?: string | null;
    version?: number | null;
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    biography?: string | null;
    biographyManual?: boolean | null;
    extras?: Record<string, unknown> | null;
    names?: readonly (CorePersonNameRecord | null | undefined)[] | null;
    events?: readonly (CorePersonEventRecord | null | undefined)[] | null;
}
export interface CorePersonScalarPatch {
    sex?: CoreSex;
    surname?: string | null;
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
    biographyManual?: boolean;
}
export interface CorePersonNameCreateInput {
    kind: string;
    value: string;
    surname?: string;
    isPrimary?: boolean;
}
export interface CorePersonNameUpdateInput {
    id: string;
    kind?: string;
    value?: string;
    surname?: string | null;
}
export interface CorePersonEventCreateInput {
    type: string;
    structuredDate?: CoreCommandStructuredDate | null;
    structuredPlace?: CoreCommandStructuredPlace | null;
    description?: string;
}
export interface CorePersonEventUpdateInput {
    id: string;
    type?: string;
    structuredDate?: CoreCommandStructuredDate | null;
    structuredPlace?: CoreCommandStructuredPlace | null;
    description?: string | null;
}
export interface CorePersonAttributeCreateInput {
    kind: string;
    value: string;
    label?: string;
}
export interface CorePersonAttributeUpdateInput {
    id: string;
    value?: string;
    label?: string;
}
export interface CorePersonAggregatePatch {
    person?: CorePersonScalarPatch;
    names?: {
        create?: CorePersonNameCreateInput[];
        update?: CorePersonNameUpdateInput[];
        deleteIds?: string[];
    };
    events?: {
        create?: CorePersonEventCreateInput[];
        update?: CorePersonEventUpdateInput[];
        deleteIds?: string[];
    };
    attributes?: {
        create?: CorePersonAttributeCreateInput[];
        update?: CorePersonAttributeUpdateInput[];
        deleteIds?: string[];
    };
}
export interface CoreUpdatePersonAggregatePayload extends CorePersonAggregatePatch {
    version: number;
}
export interface VitalNameCommandInput {
    displayName?: string | null;
    surname?: string | null;
    name?: string | null;
    sex?: CoreSex;
    isLiving?: boolean;
    generationWord?: string | null;
    relationTitle?: string | null;
}
export interface VitalNameCommandOptions {
    isViewerSelf?: boolean;
    emptyNameMessage?: string;
}
export interface BiographySaveCommandOptions {
    autoBiography?: string;
}
export type InlinePersonEditMode = "name" | "gender" | "biography" | "birth" | "death" | "burial" | "basicInfo" | "event";
export interface InlinePersonEditForm {
    displayName?: string | null;
    surname?: string | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    sex?: CoreSex | string | null;
    biography?: string | null;
    isLiving?: boolean | null;
    dateText?: string | null;
    placeText?: string | null;
    descText?: string | null;
    eventId?: string | null;
    group?: "name" | "attribute" | string | null;
    rawId?: string | null;
    code?: string | null;
    value?: string | null;
    customLabel?: string | null;
    eventType?: string | null;
}
export interface InlinePersonEditOptions {
    isViewerSelf?: boolean;
    isDelete?: boolean;
    autoBiography?: string;
}
export interface EditPersonAggregateForm {
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    isLiving?: boolean | null;
    birthYear?: string | number | null;
    deathYear?: string | number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
}
export interface EditPersonAggregateOptions {
    isViewerSelf?: boolean;
    autoBiography?: string;
}
export type CoreRelativeRole = "father" | "mother" | "spouse" | "son" | "daughter";
export interface CoreCreatePersonForm {
    displayName?: string | null;
    surname?: string | null;
    sex?: CoreSex | string | null;
    isLiving?: boolean | null;
    birthYear?: string | number | null;
    deathYear?: string | number | null;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
}
export interface CoreCreatePersonPayload {
    lineageId?: string;
    displayName: string;
    sex: CoreSex;
    isLiving: boolean;
    surname?: string;
    generationWord?: string;
    relationTitle?: string;
    biography?: string;
    birthYear?: number;
    deathYear?: number;
}
export interface CoreCreateRelativeRelationPayload {
    direction: "new_to_other" | "other_to_new";
    kind: CoreRelationKind;
    toRoleLabel?: string;
}
export interface CoreCreateRelativePayload {
    anchorPersonId: string;
    person: CoreCreatePersonPayload;
    relations: [CoreCreateRelativeRelationPayload];
}
export interface BuildCreateRelativeCommandInput {
    anchorPersonId?: string | null;
    role: CoreRelativeRole | string;
    form: CoreCreatePersonForm | null | undefined;
    lineageId?: string | null;
    kind?: CoreRelationKind;
    toRoleLabel?: string | null;
}
export interface BuildCreateProgenitorCommandInput {
    lineageId?: string | null;
    form: CoreCreatePersonForm | null | undefined;
}
export declare function normalizeSex(raw: unknown, fallback?: CoreSex): CoreSex;
/** 校验并解析可选年份（-5000..9999 整数），非法或空白返回 null。 */
export declare function parseOptionalYear(raw: unknown): number | null;
/** 从日期文本中提取前导年份（-5000..9999），无法识别返回 null。 */
export declare function extractYearFromDateText(rawText?: string | null): number | null;
/** 将自由文本归一化为结构化日期（精确公历 YYYY[-/.MM[-/.DD]] 或历史短语，年份统一 -5000..9999）。 */
export declare function buildStructuredDateFromText(rawText?: string | null): CoreCommandStructuredDate | null;
/** 将地点文本归一化为短语结构化地点，空白返回 null。 */
export declare function buildStructuredPlaceFromText(rawText?: string | null): CoreCommandStructuredPlace | null;
/** 构造姓名（及可选字辈/排行/性别/在世）聚合更新载荷，统一主名创建与 surname 同步。 */
export declare function buildVitalNameCommand(person: Pick<CorePersonCommandTarget, "names" | "displayName" | "surname"> | null | undefined, input: VitalNameCommandInput, opts?: VitalNameCommandOptions): PersonCommandResult<CorePersonAggregatePatch>;
/** 构造性别聚合更新载荷。 */
export declare function buildVitalGenderCommand(sex: CoreSex | string): PersonCommandResult<CorePersonAggregatePatch>;
/** 构造传记保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
export declare function buildBiographySaveCommand(person: Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras"> | null | undefined, draft: string | null | undefined, opts?: BiographySaveCommandOptions): PersonCommandResult<CorePersonAggregatePatch | null>;
/**
 * 构造就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6 / ADR-0097 §1）。
 * 无变更（如未修改传记）返回 `{ ok: true, payload: null }`；校验失败或违反 viewerSelf 白名单返回 `{ ok: false, code, message }`。
 */
export declare function buildInlinePersonAggregateCommand(fullPerson: CorePersonCommandTarget | null | undefined, mode: InlinePersonEditMode, form: InlinePersonEditForm | null | undefined, opts?: InlinePersonEditOptions): PersonCommandResult<CoreUpdatePersonAggregatePayload | null>;
/**
 * 构造全量编辑 PUT /persons/:id/aggregate 请求体。
 * 同步写入 surname、主名自动补建（非 viewerSelf）及显式 biographyManual。
 */
export declare function buildEditPersonAggregateCommand(personDetail: CorePersonCommandTarget | null | undefined, form: EditPersonAggregateForm | null | undefined, opts?: EditPersonAggregateOptions): PersonCommandResult<CoreUpdatePersonAggregatePayload>;
/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
export declare function buildCreateRelativeCommand(input: BuildCreateRelativeCommandInput): PersonCommandResult<CoreCreateRelativePayload>;
/** 构造空谱系创建始祖 POST /persons 请求体。 */
export declare function buildCreateProgenitorCommand(input: BuildCreateProgenitorCommandInput): PersonCommandResult<CoreCreatePersonPayload>;
