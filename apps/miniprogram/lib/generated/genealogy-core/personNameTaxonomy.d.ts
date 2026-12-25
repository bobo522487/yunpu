/**
 * 人物名号/称谓分类单一真相源（ADR-0160）：
 * 零 DOM / React / wx / 数据库依赖，供 @yunpu/genealogy-core、API GEDCOM、Web 与小程序共用。
 */
export type CorePersonNameKind = "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
export type PersonNameBioSlot = "header" | "title" | "temple" | "posthumous" | "other";
export interface PersonNameKindSpec {
    readonly kind: CorePersonNameKind;
    readonly label: string;
    readonly aliases: readonly string[];
    readonly bioSlot: PersonNameBioSlot;
    readonly stripPrefix?: string;
}
export declare const PERSON_NAME_KIND_SPECS: ReadonlyArray<PersonNameKindSpec>;
export declare const PERSON_NAME_KIND_LABELS: Readonly<Record<CorePersonNameKind, string>>;
export declare const LABEL_TO_PERSON_NAME_KIND: ReadonlyMap<string, CorePersonNameKind>;
/** 将中文称谓/别名类型解析为底层 `CorePersonNameKind`。 */
export declare function resolvePersonNameKind(typeOrLabel?: string | null): CorePersonNameKind;
/** 解析名号展示标签：优先非空自定义 `label`，否则回退标准中文名；若 `label` 为同类型历史别名（如 `title` 的「封号」），自动归一为标准中文名。 */
export declare function resolvePersonNameLabel(kind: string | null | undefined, label?: string | null): string;
export interface ResolvedPersonNameSemantics {
    kind: CorePersonNameKind;
    displayType: string;
    fullName: string;
    bioSlot: PersonNameBioSlot;
    strippedValue: string;
}
/**
 * 统一解析名号记录在行传/展示层的结构化语义，避免将 typed name 展平为中文后再正则反解。
 */
export declare function resolvePersonNameSemantics(item: {
    kind?: string | null;
    type?: string | null;
    label?: string | null;
    surname?: string | null;
    value?: string | null;
    name?: string | null;
}): ResolvedPersonNameSemantics | null;
