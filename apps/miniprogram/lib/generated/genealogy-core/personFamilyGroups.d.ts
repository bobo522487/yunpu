import { type CoreParentChildRelationKind, type CorePersonEvent, type DetailDateFormatter } from "./personDetailTypes";
import { type Topology } from "./topology";
import type { CorePerson, CoreRelation } from "./types";
/** 家庭行紧凑生卒文案：`1950–2020` / `1985–存` / `1985–歿` / `–2010` / 空串。 */
export declare function formatCompactFamilyLifespan(person: Pick<CorePerson, "birthYear" | "deathYear" | "isLiving"> | null | undefined): string;
/** 计算兄妹 2 字称谓（`兄长` / `弟弟` / `姐姐` / `妹妹` / `同胞`）。 */
export declare function resolveSiblingLabel(sibling: Pick<CorePerson, "birthYear" | "sex">, focus: Pick<CorePerson, "birthYear">, siblingSortOrder: number | null, focusSortOrder: number | null): string;
/**
 * 为同父母全部子女（需包含当前焦点人物自身）计算排行标签：
 * - 优先使用显式 `relationTitle`；
 * - 否则按已排好序的子女列表分别按男/女计数生成排行：同性别仅 1 人时为「之子/之女」
 *   （一儿一女时各自仍为之子、之女），≥2 人时为「长子/次子/三子…」「长女/次女/三女…」，未知性别回退「第N」。
 */
export declare function resolveSiblingRankMap(orderedAllChildren: ReadonlyArray<Pick<CorePerson, "id" | "sex" | "relationTitle">>): Map<string, string>;
/**
 * 以主脉父辈的全部子女为一组，派生某人的排行标签（之子/之女/长子/次子…），规则见 ADR-0123。
 * 依附配偶、无主父、未知/其他性别返回空串；显式 relationTitle 优先，由 resolveSiblingRankMap 处理。
 * 小程序身份卡调用本函数；Web 自行按出生区间排序后调用 resolveSiblingRankMap，二者共用同一套命名规则。
 */
export declare function resolvePersonRankLabel(topology: Topology, personId: string): string;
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
