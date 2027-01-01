import { type CorePersonDetailInput, type DetailDateFormatter, type DetailPlaceFormatter } from "./personDetailTypes";
import { type Topology } from "./topology";
import type { CorePerson, CoreRelation } from "./types";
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
 * 出生 → 夫妻 / 个人生平事件 → 去世 → 火葬 → 安葬 → 迁葬。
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
