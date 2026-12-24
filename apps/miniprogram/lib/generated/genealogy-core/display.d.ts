/**
 * 人物卡片 / 详情的基础展示文案：有效姓氏、卡片名、印章字、性别色调。
 * 双端共用同一套规则，避免「Web 省略宗族姓氏、小程序补全」这类割裂（ADR-0071 / ADR-0085）。
 */
import type { CorePerson, CoreSex } from "./types";
/** 去掉宗族姓氏后的名（陈元英 + 陈 → 元英；元英 → 元英）。 */
export declare function stripSurname(name?: string | null, clanSurname?: string): string;
export declare function formatGivenName(name?: string | null, clanSurname?: string): string;
export declare function composeDisplayName(surname?: string | null, name?: string | null): string;
/**
 * 世系人物卡片展示名（ADR-0071）：
 * - 依附配偶：保留自身姓氏 + 名，不补宗族姓氏，无姓名时回退「配偶」；
 * - 主脉人物：与宗族同姓（或未单独填姓）时仅展示名，异姓时保留自身姓氏。
 */
export declare function resolveCardName(person: Pick<CorePerson, "displayName" | "name" | "surname">, isAttachedSpouse: boolean, clanSurname?: string): {
    effectiveSurname: string;
    displayName: string;
};
/** 末字印章：取卡片名最后一个字，空名回退「族」。 */
export declare function resolveSealChar(displayName?: string | null): string;
/** 性别色调：不再因已故灰化（ADR-0082 修订）。 */
export declare function resolvePersonTone(sex?: CoreSex | null): "male" | "female" | "unknown";
