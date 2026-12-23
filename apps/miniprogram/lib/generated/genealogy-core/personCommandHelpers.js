"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RELATIVE_ROLE_DEFAULTS = void 0;
exports.normalizeSex = normalizeSex;
exports.resolveVersion = resolveVersion;
exports.resolveCurrentBiographyManual = resolveCurrentBiographyManual;
exports.computeNextBiographyManual = computeNextBiographyManual;
exports.buildPrimaryNameOps = buildPrimaryNameOps;
exports.buildCreatePersonBody = buildCreatePersonBody;
exports.buildEventMutationOps = buildEventMutationOps;
exports.parseOptionalYear = parseOptionalYear;
exports.extractYearFromDateText = extractYearFromDateText;
exports.buildStructuredDateFromText = buildStructuredDateFromText;
exports.buildStructuredPlaceFromText = buildStructuredPlaceFromText;
const MIN_GENEALOGY_YEAR = -5000;
const MAX_GENEALOGY_YEAR = 9999;
exports.RELATIVE_ROLE_DEFAULTS = {
    father: {
        direction: "new_to_other",
        kind: "biological_parent",
        defaultSex: "male",
    },
    mother: {
        direction: "new_to_other",
        kind: "biological_parent",
        defaultSex: "female",
    },
    spouse: {
        direction: "new_to_other",
        kind: "spouse",
        defaultSex: "unknown",
    },
    son: {
        direction: "other_to_new",
        kind: "biological_parent",
        defaultSex: "male",
    },
    daughter: {
        direction: "other_to_new",
        kind: "biological_parent",
        defaultSex: "female",
    },
};
function isValidGenealogyYear(year) {
    return (Number.isInteger(year) &&
        year >= MIN_GENEALOGY_YEAR &&
        year <= MAX_GENEALOGY_YEAR);
}
function normalizeSex(raw, fallback = "unknown") {
    if (raw === "male" ||
        raw === "female" ||
        raw === "unknown" ||
        raw === "other") {
        return raw;
    }
    return fallback;
}
function resolveVersion(version) {
    return Math.max(1, Number(version) || 1);
}
function findPrimaryName(person) {
    var _a;
    const namesList = Array.isArray(person === null || person === void 0 ? void 0 : person.names) ? person.names : [];
    return ((_a = namesList.find((n) => Boolean(n === null || n === void 0 ? void 0 : n.isPrimary))) !== null && _a !== void 0 ? _a : namesList.find((n) => Boolean(n)));
}
function resolveCurrentBiographyManual(person) {
    var _a, _b;
    if (!person)
        return false;
    if (typeof person.biographyManual === "boolean") {
        return person.biographyManual;
    }
    const flag = (_a = person.extras) === null || _a === void 0 ? void 0 : _a.biographyManual;
    if (flag === true)
        return true;
    if (flag === false)
        return false;
    return Boolean((_b = person.biography) === null || _b === void 0 ? void 0 : _b.trim());
}
function computeNextBiographyManual(trimmedBiography, autoBiography) {
    if (autoBiography !== undefined) {
        return (trimmedBiography.length > 0 && trimmedBiography !== autoBiography.trim());
    }
    return trimmedBiography.length > 0;
}
function buildPrimaryNameOps(person, displayName, cleanSurname, opts) {
    var _a, _b;
    const primary = findPrimaryName(person);
    if (primary === null || primary === void 0 ? void 0 : primary.id) {
        if (opts.onlyIfChanged) {
            const currentSurname = String((_b = (_a = primary.surname) !== null && _a !== void 0 ? _a : person === null || person === void 0 ? void 0 : person.surname) !== null && _b !== void 0 ? _b : "").trim();
            if (displayName === (person === null || person === void 0 ? void 0 : person.displayName) &&
                cleanSurname === currentSurname) {
                return undefined;
            }
        }
        return {
            update: [
                {
                    id: primary.id,
                    value: displayName,
                    surname: cleanSurname || null,
                },
            ],
        };
    }
    if (opts.isViewerSelf) {
        return undefined;
    }
    const createItem = {
        kind: "formal",
        value: displayName,
        isPrimary: true,
    };
    if (cleanSurname) {
        createItem.surname = cleanSurname;
    }
    return { create: [createItem] };
}
function buildCreatePersonBody(form, defaultSex, lineageId) {
    var _a, _b, _c, _d, _e;
    const input = form !== null && form !== void 0 ? form : {};
    const displayName = String((_a = input.displayName) !== null && _a !== void 0 ? _a : "").trim();
    if (!displayName) {
        return {
            ok: false,
            code: "missing_display_name",
            message: "请输入姓名",
        };
    }
    const sex = normalizeSex(input.sex, defaultSex);
    const isLiving = input.isLiving !== false;
    const person = {
        displayName,
        sex,
        isLiving,
    };
    const cleanLineageId = String(lineageId !== null && lineageId !== void 0 ? lineageId : "").trim();
    if (cleanLineageId)
        person.lineageId = cleanLineageId;
    const surname = String((_b = input.surname) !== null && _b !== void 0 ? _b : "").trim();
    if (surname)
        person.surname = surname;
    const generationWord = String((_c = input.generationWord) !== null && _c !== void 0 ? _c : "").trim();
    if (generationWord)
        person.generationWord = generationWord;
    const relationTitle = String((_d = input.relationTitle) !== null && _d !== void 0 ? _d : "").trim();
    if (relationTitle)
        person.relationTitle = relationTitle;
    const biography = String((_e = input.biography) !== null && _e !== void 0 ? _e : "").trim();
    if (biography)
        person.biography = biography;
    const birthYear = parseOptionalYear(input.birthYear);
    if (birthYear !== null)
        person.birthYear = birthYear;
    const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
    if (deathYear !== null)
        person.deathYear = deathYear;
    return { ok: true, payload: person };
}
function buildEventMutationOps(eventType, existingId, dateText, placeText, descText, includeTypeOnUpdate = false) {
    if (!dateText && !placeText && !descText) {
        return existingId ? { deleteIds: [existingId] } : null;
    }
    const structuredDate = buildStructuredDateFromText(dateText);
    const structuredPlace = buildStructuredPlaceFromText(placeText);
    if (existingId) {
        const updateItem = {
            id: existingId,
            place: placeText || null,
            structuredDate,
            structuredPlace,
            description: descText || null,
        };
        if (includeTypeOnUpdate) {
            updateItem.type = eventType;
        }
        return { update: [updateItem] };
    }
    const createItem = {
        type: eventType,
        place: placeText || null,
        structuredDate,
        structuredPlace,
    };
    if (descText)
        createItem.description = descText;
    return { create: [createItem] };
}
/** 校验并解析可选年份（-5000..9999 整数），非法或空白返回 null。 */
function parseOptionalYear(raw) {
    if (raw === undefined || raw === null)
        return null;
    const trimmed = String(raw).trim();
    if (!trimmed)
        return null;
    const num = Number(trimmed);
    if (!isValidGenealogyYear(num))
        return null;
    return num;
}
/** 从日期文本中提取前导年份（-5000..9999），无法识别返回 null。 */
function extractYearFromDateText(rawText) {
    const text = String(rawText !== null && rawText !== void 0 ? rawText : "").trim();
    if (!text)
        return null;
    const match = text.match(/^(-?\d{1,4})(?:\D|$)/);
    if (!match)
        return null;
    const year = Number(match[1]);
    return isValidGenealogyYear(year) ? year : null;
}
/** 将自由文本归一化为结构化日期（精确公历 YYYY[-/.MM[-/.DD]] 或历史短语，年份统一 -5000..9999）。 */
function buildStructuredDateFromText(rawText) {
    const text = String(rawText !== null && rawText !== void 0 ? rawText : "").trim();
    if (!text)
        return null;
    const isoMatch = text.match(/^(-?\d{1,4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
    if (isoMatch) {
        const year = Number(isoMatch[1]);
        const month = isoMatch[2] ? Number(isoMatch[2]) : undefined;
        const day = isoMatch[3] ? Number(isoMatch[3]) : undefined;
        if (isValidGenealogyYear(year) &&
            (month === undefined || (month >= 1 && month <= 12)) &&
            (day === undefined || (day >= 1 && day <= 31))) {
            const precision = day !== undefined ? "day" : month !== undefined ? "month" : "year";
            const yearStr = year < 0
                ? `-${String(Math.abs(year)).padStart(4, "0")}`
                : String(year).padStart(4, "0");
            const isoDate = precision === "day" && month !== undefined && day !== undefined
                ? `${yearStr}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                : precision === "month" && month !== undefined
                    ? `${yearStr}-${String(month).padStart(2, "0")}`
                    : yearStr;
            return {
                schemaVersion: 2,
                kind: "date",
                qualifier: "exact",
                calendar: "gregorian",
                precision,
                date: isoDate,
            };
        }
    }
    return {
        schemaVersion: 2,
        kind: "phrase",
        phrase: text,
    };
}
/** 将地点文本归一化为短语结构化地点，空白返回 null。 */
function buildStructuredPlaceFromText(rawText) {
    const text = String(rawText !== null && rawText !== void 0 ? rawText : "").trim();
    if (!text)
        return null;
    return {
        schemaVersion: 1,
        kind: "phrase",
        originalText: text,
    };
}
