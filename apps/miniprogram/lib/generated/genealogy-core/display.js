"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripSurname = stripSurname;
exports.formatGivenName = formatGivenName;
exports.composeDisplayName = composeDisplayName;
exports.resolveCardName = resolveCardName;
exports.resolveSealChar = resolveSealChar;
exports.resolvePersonTone = resolvePersonTone;
/** 去掉宗族姓氏后的名（陈元英 + 陈 → 元英；元英 → 元英）。 */
function stripSurname(name, clanSurname = "") {
    if (!name)
        return "";
    const trimmed = name.trim();
    if (clanSurname &&
        trimmed.startsWith(clanSurname) &&
        trimmed.length > clanSurname.length) {
        return trimmed.slice(clanSurname.length);
    }
    return trimmed;
}
function formatGivenName(name, clanSurname = "") {
    return stripSurname(name, clanSurname);
}
function composeDisplayName(surname, name) {
    var _a, _b;
    const cleanSurname = (_a = surname === null || surname === void 0 ? void 0 : surname.trim()) !== null && _a !== void 0 ? _a : "";
    const cleanName = (_b = name === null || name === void 0 ? void 0 : name.trim()) !== null && _b !== void 0 ? _b : "";
    if (cleanSurname && cleanName && !cleanName.startsWith(cleanSurname)) {
        return `${cleanSurname}${cleanName}`;
    }
    return cleanName || cleanSurname || "未命名";
}
/**
 * 世系人物卡片展示名（ADR-0071）：
 * - 依附配偶：保留自身姓氏 + 名，不补宗族姓氏，无姓名时回退「配偶」；
 * - 主脉人物：与宗族同姓（或未单独填姓）时仅展示名，异姓时保留自身姓氏。
 */
function resolveCardName(person, isAttachedSpouse, clanSurname = "") {
    var _a, _b;
    var _c, _d;
    const ownSurname = ((_a = person.surname) === null || _a === void 0 ? void 0 : _a.trim()) || "";
    const cleanClanSurname = clanSurname.trim();
    const rawDisplay = ((_d = (_c = person.name) !== null && _c !== void 0 ? _c : person.displayName) !== null && _d !== void 0 ? _d : "").trim();
    const cleanName = ((_b = person.name) === null || _b === void 0 ? void 0 : _b.trim()) ||
        formatGivenName(rawDisplay, ownSurname || cleanClanSurname);
    const effectiveSurname = isAttachedSpouse
        ? ownSurname
        : ownSurname || cleanClanSurname;
    if (isAttachedSpouse) {
        const displayName = [
            effectiveSurname && !cleanName.startsWith(effectiveSurname)
                ? effectiveSurname
                : "",
            cleanName,
        ].join("") || "配偶";
        return { effectiveSurname, displayName };
    }
    const isDifferentSurname = Boolean(ownSurname && cleanClanSurname && ownSurname !== cleanClanSurname);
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
function resolveSealChar(displayName) {
    const trimmed = String(displayName !== null && displayName !== void 0 ? displayName : "").trim();
    return trimmed ? trimmed.slice(-1) : "族";
}
/** 性别色调：不再因已故灰化（ADR-0082 修订）。 */
function resolvePersonTone(sex) {
    if (sex === "male")
        return "male";
    if (sex === "female")
        return "female";
    return "unknown";
}
