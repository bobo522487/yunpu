/**
 * 人物卡片 / 详情的基础展示文案：有效姓氏、卡片名、印章字、性别色调。
 * 双端共用同一套规则，避免「Web 省略宗族姓氏、小程序补全」这类割裂（ADR-0071 / ADR-0085）。
 */
import type { CorePerson, CoreSex } from "./types";

/** 去掉宗族姓氏后的名（陈元英 + 陈 → 元英；元英 → 元英）。 */
export function stripSurname(name?: string | null, clanSurname = ""): string {
  if (!name) return "";
  const trimmed = name.trim();
  if (
    clanSurname &&
    trimmed.startsWith(clanSurname) &&
    trimmed.length > clanSurname.length
  ) {
    return trimmed.slice(clanSurname.length);
  }
  return trimmed;
}

export function formatGivenName(
  name?: string | null,
  clanSurname = "",
): string {
  return stripSurname(name, clanSurname);
}

export function composeDisplayName(
  surname?: string | null,
  name?: string | null,
): string {
  const cleanSurname = surname?.trim() ?? "";
  const cleanName = name?.trim() ?? "";
  if (cleanSurname && cleanName && !cleanName.startsWith(cleanSurname)) {
    return `${cleanSurname}${cleanName}`;
  }
  return cleanName || cleanSurname || "未命名";
}

/**
 * 谱系人物卡片展示名（ADR-0071）：
 * - 依附配偶：保留自身姓氏 + 名，不补宗族姓氏，无姓名时回退「配偶」；
 * - 主脉人物：与宗族同姓（或未单独填姓）时仅展示名，异姓时保留自身姓氏。
 */
export function resolveCardName(
  person: Pick<CorePerson, "displayName" | "name" | "surname">,
  isAttachedSpouse: boolean,
  clanSurname = "",
): { effectiveSurname: string; displayName: string } {
  const ownSurname = person.surname?.trim() || "";
  const cleanClanSurname = clanSurname.trim();
  const rawDisplay = (person.name ?? person.displayName ?? "").trim();
  const cleanName =
    person.name?.trim() ||
    formatGivenName(rawDisplay, ownSurname || cleanClanSurname);
  const effectiveSurname = isAttachedSpouse
    ? ownSurname
    : ownSurname || cleanClanSurname;

  if (isAttachedSpouse) {
    const displayName =
      [
        effectiveSurname && !cleanName.startsWith(effectiveSurname)
          ? effectiveSurname
          : "",
        cleanName,
      ].join("") || "配偶";
    return { effectiveSurname, displayName };
  }

  const isDifferentSurname = Boolean(
    ownSurname && cleanClanSurname && ownSurname !== cleanClanSurname,
  );
  if (isDifferentSurname) {
    return {
      effectiveSurname,
      displayName: composeDisplayName(ownSurname, cleanName),
    };
  }

  const given = formatGivenName(cleanName, effectiveSurname);
  return {
    effectiveSurname,
    displayName: given || effectiveSurname || "未命名",
  };
}

/** 末字印章：取卡片名最后一个字，空名回退「族」。 */
export function resolveSealChar(displayName?: string | null): string {
  const trimmed = String(displayName ?? "").trim();
  return trimmed ? trimmed.slice(-1) : "族";
}

/** 性别色调：不再因已故灰化（ADR-0082 修订）。 */
export function resolvePersonTone(
  sex?: CoreSex | null,
): "male" | "female" | "unknown" {
  if (sex === "male") return "male";
  if (sex === "female") return "female";
  return "unknown";
}
