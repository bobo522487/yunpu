import type { CoreCommandStructuredDate, CoreCommandStructuredPlace, CoreCreatePersonForm, CoreCreatePersonPayload, CorePersonAggregatePatch, CorePersonCommandTarget, CoreRelativeRole, PersonCommandResult } from "./personCommandTypes";
import type { CoreRelationKind, CoreSex } from "./types";
export declare const RELATIVE_ROLE_DEFAULTS: Record<CoreRelativeRole, {
    direction: "new_to_other" | "other_to_new";
    kind: CoreRelationKind;
    defaultSex: CoreSex;
}>;
export declare function normalizeSex(raw: unknown, fallback?: CoreSex): CoreSex;
export declare function resolveVersion(version: number | null | undefined): number;
export declare function resolveCurrentBiographyManual(person: Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras"> | null | undefined): boolean;
export declare function computeNextBiographyManual(trimmedBiography: string, autoBiography?: string): boolean;
export declare function buildPrimaryNameOps(person: Pick<CorePersonCommandTarget, "names" | "displayName" | "surname"> | null | undefined, displayName: string, cleanSurname: string, opts: {
    isViewerSelf?: boolean;
    onlyIfChanged?: boolean;
}): CorePersonAggregatePatch["names"] | undefined;
export declare function buildCreatePersonBody(form: CoreCreatePersonForm | null | undefined, defaultSex: CoreSex, lineageId?: string | null): PersonCommandResult<CoreCreatePersonPayload>;
export declare function buildEventMutationOps(eventType: string, existingId: string, dateText: string, placeText: string, descText: string, includeTypeOnUpdate?: boolean): CorePersonAggregatePatch["events"] | null;
/** 校验并解析可选年份（-5000..9999 整数），非法或空白返回 null。 */
export declare function parseOptionalYear(raw: unknown): number | null;
/** 从日期文本中提取前导年份（-5000..9999），无法识别返回 null。 */
export declare function extractYearFromDateText(rawText?: string | null): number | null;
/** 将自由文本归一化为结构化日期（精确公历 YYYY[-/.MM[-/.DD]] 或历史短语，年份统一 -5000..9999）。 */
export declare function buildStructuredDateFromText(rawText?: string | null): CoreCommandStructuredDate | null;
/** 将地点文本归一化为短语结构化地点，空白返回 null。 */
export declare function buildStructuredPlaceFromText(rawText?: string | null): CoreCommandStructuredPlace | null;
