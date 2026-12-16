"use strict";
/**
 * 人物聚合（Person Aggregate）双端统一写命令模块（ADR-0097 §1）。
 *
 * 零运行时依赖，纯 TypeScript：收拢 Web 与小程序的
 * 1) 人物聚合更新（姓名/性别/行传/生卒葬/基本资料/事件）
 * 2) 新增亲属（createRelative）
 * 3) 创建始祖（createProgenitor）
 * 4) 年份（-5000..9999）/日期/地点文本归一化
 *
 * 所有命令统一返回非抛出式结果 `{ ok: true, payload } | { ok: false, code, message }`，
 * 无变更的空操作返回 `{ ok: true, payload: null }`。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseOptionalYear = parseOptionalYear;
exports.extractYearFromDateText = extractYearFromDateText;
exports.buildStructuredDateFromText = buildStructuredDateFromText;
exports.buildStructuredPlaceFromText = buildStructuredPlaceFromText;
exports.buildVitalNameCommand = buildVitalNameCommand;
exports.buildVitalGenderCommand = buildVitalGenderCommand;
exports.buildBiographySaveCommand = buildBiographySaveCommand;
exports.buildInlinePersonAggregateCommand = buildInlinePersonAggregateCommand;
exports.buildEditPersonAggregateCommand = buildEditPersonAggregateCommand;
exports.buildCreateRelativeCommand = buildCreateRelativeCommand;
exports.buildCreateProgenitorCommand = buildCreateProgenitorCommand;
const display_1 = require("./display");
const RELATIVE_ROLE_DEFAULTS = {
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
function buildVitalEventOps(eventType, existingId, dateText, placeText, descText) {
    if (!dateText && !placeText && !descText) {
        return existingId ? { deleteIds: [existingId] } : null;
    }
    const structuredDate = buildStructuredDateFromText(dateText);
    const structuredPlace = buildStructuredPlaceFromText(placeText);
    if (existingId) {
        return {
            update: [
                {
                    id: existingId,
                    structuredDate,
                    structuredPlace,
                    description: descText || null,
                },
            ],
        };
    }
    const item = {
        type: eventType,
        structuredDate,
        structuredPlace,
    };
    if (descText)
        item.description = descText;
    return { create: [item] };
}
/** 校验并解析可选年份（-5000..9999 整数），非法或空白返回 null。 */
function parseOptionalYear(raw) {
    if (raw === undefined || raw === null)
        return null;
    const trimmed = String(raw).trim();
    if (!trimmed)
        return null;
    const num = Number(trimmed);
    if (!Number.isInteger(num) || num < -5000 || num > 9999)
        return null;
    return num;
}
/** 从日期文本中提取前导年份（-3000..2200），无法识别返回 null。 */
function extractYearFromDateText(rawText) {
    const text = String(rawText !== null && rawText !== void 0 ? rawText : "").trim();
    if (!text)
        return null;
    const match = text.match(/^(-?\d{1,4})(?:\D|$)/);
    if (!match)
        return null;
    const year = Number(match[1]);
    return Number.isInteger(year) && year >= -3000 && year <= 2200 ? year : null;
}
/** 将自由文本归一化为结构化日期（精确公历 YYYY[-/.MM[-/.DD]] 或历史短语）。 */
function buildStructuredDateFromText(rawText) {
    const text = String(rawText !== null && rawText !== void 0 ? rawText : "").trim();
    if (!text)
        return null;
    const isoMatch = text.match(/^(-?\d{1,4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
    if (isoMatch) {
        const year = Number(isoMatch[1]);
        const month = isoMatch[2] ? Number(isoMatch[2]) : undefined;
        const day = isoMatch[3] ? Number(isoMatch[3]) : undefined;
        if (Number.isInteger(year) &&
            year >= -3000 &&
            year <= 2200 &&
            (month === undefined || (month >= 1 && month <= 12)) &&
            (day === undefined || (day >= 1 && day <= 31))) {
            const precision = day !== undefined ? "day" : month !== undefined ? "month" : "year";
            const parts = { year };
            if (month !== undefined)
                parts.month = month;
            if (day !== undefined)
                parts.day = day;
            return {
                schemaVersion: 1,
                kind: "date",
                qualifier: "exact",
                calendar: "gregorian",
                precision,
                parts,
                originalText: text,
            };
        }
    }
    return {
        schemaVersion: 1,
        kind: "phrase",
        originalText: text,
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
/** 构造姓名（及可选字辈/排行/性别/在世）聚合更新载荷，统一主名创建与 surname 同步。 */
function buildVitalNameCommand(person, input, opts) {
    var _a, _b, _c, _d, _e, _f;
    const cleanDisplayName = String((_a = input.displayName) !== null && _a !== void 0 ? _a : "").trim();
    const cleanName = String((_b = input.name) !== null && _b !== void 0 ? _b : "").trim();
    const cleanSurname = String((_c = input.surname) !== null && _c !== void 0 ? _c : "").trim();
    if (!cleanDisplayName && !cleanName && !cleanSurname) {
        return {
            ok: false,
            code: "missing_display_name",
            message: (_d = opts === null || opts === void 0 ? void 0 : opts.emptyNameMessage) !== null && _d !== void 0 ? _d : "请填写姓氏或名字",
        };
    }
    const displayName = cleanDisplayName ||
        (0, display_1.composeDisplayName)(cleanSurname || undefined, cleanName || cleanSurname);
    const personPatch = {
        surname: cleanSurname || null,
    };
    if (input.sex !== undefined) {
        personPatch.sex = normalizeSex(input.sex);
    }
    if (input.isLiving !== undefined) {
        personPatch.isLiving = input.isLiving;
    }
    if (input.generationWord !== undefined) {
        personPatch.generationWord =
            String((_e = input.generationWord) !== null && _e !== void 0 ? _e : "").trim() || null;
    }
    if (input.relationTitle !== undefined) {
        personPatch.relationTitle =
            String((_f = input.relationTitle) !== null && _f !== void 0 ? _f : "").trim() || null;
    }
    const payload = { person: personPatch };
    const primary = findPrimaryName(person);
    if (primary === null || primary === void 0 ? void 0 : primary.id) {
        payload.names = {
            update: [
                {
                    id: primary.id,
                    value: displayName,
                    surname: cleanSurname || null,
                },
            ],
        };
    }
    else if (!(opts === null || opts === void 0 ? void 0 : opts.isViewerSelf)) {
        const createItem = {
            kind: "formal",
            value: displayName,
            isPrimary: true,
        };
        if (cleanSurname) {
            createItem.surname = cleanSurname;
        }
        payload.names = { create: [createItem] };
    }
    return { ok: true, payload };
}
/** 构造性别聚合更新载荷。 */
function buildVitalGenderCommand(sex) {
    return {
        ok: true,
        payload: {
            person: { sex: normalizeSex(sex, "unknown") },
        },
    };
}
/** 构造行传保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
function buildBiographySaveCommand(person, draft, opts) {
    var _a;
    var _b;
    const trimmed = String(draft !== null && draft !== void 0 ? draft : "").trim();
    const isManual = (opts === null || opts === void 0 ? void 0 : opts.autoBiography) !== undefined
        ? trimmed.length > 0 && trimmed !== opts.autoBiography.trim()
        : trimmed.length > 0;
    const currentManual = resolveCurrentBiographyManual(person);
    if (!(opts === null || opts === void 0 ? void 0 : opts.skipNoOpCheck) &&
        trimmed === ((_b = (_a = person === null || person === void 0 ? void 0 : person.biography) === null || _a === void 0 ? void 0 : _a.trim()) !== null && _b !== void 0 ? _b : "") &&
        isManual === currentManual) {
        return { ok: true, payload: null };
    }
    return {
        ok: true,
        payload: {
            person: {
                biography: trimmed || null,
                biographyManual: isManual,
            },
        },
    };
}
/**
 * 构造就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6 / ADR-0097 §1）。
 * 无变更（如未修改行传）返回 `{ ok: true, payload: null }`；校验失败返回 `{ ok: false, code, message }`。
 */
function buildInlinePersonAggregateCommand(fullPerson, mode, form, opts) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1, _2, _3, _4;
    const detail = fullPerson !== null && fullPerson !== void 0 ? fullPerson : {};
    const input = form !== null && form !== void 0 ? form : {};
    const options = opts !== null && opts !== void 0 ? opts : {};
    const version = resolveVersion(detail.version);
    const isViewerSelf = Boolean(options.isViewerSelf);
    if (mode === "name") {
        const displayName = String((_a = input.displayName) !== null && _a !== void 0 ? _a : "").trim();
        if (!displayName) {
            return {
                ok: false,
                code: "missing_display_name",
                message: "请输入姓名",
            };
        }
        const nameResult = buildVitalNameCommand(detail, {
            displayName,
            surname: (_b = input.surname) !== null && _b !== void 0 ? _b : "",
            generationWord: (_c = input.generationWord) !== null && _c !== void 0 ? _c : "",
            relationTitle: (_d = input.relationTitle) !== null && _d !== void 0 ? _d : "",
        }, { isViewerSelf, emptyNameMessage: "请输入姓名" });
        if (!nameResult.ok)
            return nameResult;
        const payload = {
            version,
            person: nameResult.payload.person,
        };
        const primary = findPrimaryName(detail);
        const cleanSurname = String((_e = input.surname) !== null && _e !== void 0 ? _e : "").trim();
        const currentSurname = String((_g = (_f = primary === null || primary === void 0 ? void 0 : primary.surname) !== null && _f !== void 0 ? _f : detail.surname) !== null && _g !== void 0 ? _g : "").trim();
        const shouldWriteName = !(primary === null || primary === void 0 ? void 0 : primary.id) ||
            displayName !== detail.displayName ||
            cleanSurname !== currentSurname;
        if (nameResult.payload.names && shouldWriteName) {
            payload.names = nameResult.payload.names;
        }
        return { ok: true, payload };
    }
    if (mode === "gender") {
        const genderResult = buildVitalGenderCommand((_h = input.sex) !== null && _h !== void 0 ? _h : "unknown");
        if (!genderResult.ok)
            return genderResult;
        return {
            ok: true,
            payload: { version, ...genderResult.payload },
        };
    }
    if (mode === "biography") {
        const bioResult = buildBiographySaveCommand(detail, (_j = input.biography) !== null && _j !== void 0 ? _j : "", {
            autoBiography: options.autoBiography,
        });
        if (!bioResult.ok)
            return bioResult;
        if (bioResult.payload === null) {
            return { ok: true, payload: null };
        }
        return {
            ok: true,
            payload: { version, ...bioResult.payload },
        };
    }
    if (mode === "birth") {
        const dateText = String((_k = input.dateText) !== null && _k !== void 0 ? _k : "").trim();
        const placeText = String((_l = input.placeText) !== null && _l !== void 0 ? _l : "").trim();
        const descText = String((_m = input.descText) !== null && _m !== void 0 ? _m : "").trim();
        const parsedYear = extractYearFromDateText(dateText);
        if (isViewerSelf) {
            return {
                ok: true,
                payload: { version, person: { birthYear: parsedYear } },
            };
        }
        const existingId = String((_o = input.eventId) !== null && _o !== void 0 ? _o : "").trim();
        const payload = {
            version,
            person: { birthYear: parsedYear },
        };
        const eventOps = buildVitalEventOps("birth", existingId, dateText, placeText, descText);
        if (eventOps)
            payload.events = eventOps;
        return { ok: true, payload };
    }
    if (mode === "death") {
        const isLiving = input.isLiving !== false;
        const events = Array.isArray(detail.events) ? detail.events : [];
        const deathEv = events.find((e) => e && e.type === "death");
        const burialEv = events.find((e) => e && e.type === "burial");
        if (isLiving) {
            const deleteIds = [deathEv === null || deathEv === void 0 ? void 0 : deathEv.id, burialEv === null || burialEv === void 0 ? void 0 : burialEv.id].filter((id) => Boolean(id));
            const payload = {
                version,
                person: { isLiving: true, deathYear: null },
            };
            if (deleteIds.length > 0)
                payload.events = { deleteIds };
            return { ok: true, payload };
        }
        const dateText = String((_p = input.dateText) !== null && _p !== void 0 ? _p : "").trim();
        const placeText = String((_q = input.placeText) !== null && _q !== void 0 ? _q : "").trim();
        const descText = String((_r = input.descText) !== null && _r !== void 0 ? _r : "").trim();
        const parsedYear = extractYearFromDateText(dateText);
        const payload = {
            version,
            person: { isLiving: false, deathYear: parsedYear },
        };
        const existingId = String((_t = (_s = input.eventId) !== null && _s !== void 0 ? _s : deathEv === null || deathEv === void 0 ? void 0 : deathEv.id) !== null && _t !== void 0 ? _t : "").trim();
        const eventOps = buildVitalEventOps("death", existingId, dateText, placeText, descText);
        if (eventOps)
            payload.events = eventOps;
        return { ok: true, payload };
    }
    if (mode === "burial") {
        const existingId = String((_u = input.eventId) !== null && _u !== void 0 ? _u : "").trim();
        if (options.isDelete) {
            if (!existingId) {
                return {
                    ok: false,
                    code: "missing_record_id",
                    message: "无可删除的埋葬记录",
                };
            }
            return {
                ok: true,
                payload: { version, events: { deleteIds: [existingId] } },
            };
        }
        const dateText = String((_v = input.dateText) !== null && _v !== void 0 ? _v : "").trim();
        const placeText = String((_w = input.placeText) !== null && _w !== void 0 ? _w : "").trim();
        const descText = String((_x = input.descText) !== null && _x !== void 0 ? _x : "").trim();
        if (!dateText && !placeText && !descText) {
            if (existingId) {
                return {
                    ok: true,
                    payload: { version, events: { deleteIds: [existingId] } },
                };
            }
            return {
                ok: false,
                code: "missing_event_content",
                message: "请填写埋葬时间、地点或说明",
            };
        }
        const eventOps = buildVitalEventOps("burial", existingId, dateText, placeText, descText);
        return {
            ok: true,
            payload: {
                version,
                ...(eventOps ? { events: eventOps } : {}),
            },
        };
    }
    if (mode === "basicInfo") {
        const group = input.group === "name" ? "name" : "attribute";
        const rawId = String((_y = input.rawId) !== null && _y !== void 0 ? _y : "").trim();
        if (options.isDelete) {
            if (!rawId) {
                return {
                    ok: false,
                    code: "missing_record_id",
                    message: "无可删除的记录",
                };
            }
            return {
                ok: true,
                payload: group === "name"
                    ? { version, names: { deleteIds: [rawId] } }
                    : { version, attributes: { deleteIds: [rawId] } },
            };
        }
        const value = String((_z = input.value) !== null && _z !== void 0 ? _z : "").trim();
        if (!value) {
            return {
                ok: false,
                code: "missing_value",
                message: "请填写内容",
            };
        }
        const code = String(input.code || (group === "name" ? "courtesy" : "occupation")).trim();
        const customLabel = String((_0 = input.customLabel) !== null && _0 !== void 0 ? _0 : "").trim();
        if (group === "name") {
            if (rawId) {
                return {
                    ok: true,
                    payload: {
                        version,
                        names: { update: [{ id: rawId, kind: code, value }] },
                    },
                };
            }
            return {
                ok: true,
                payload: {
                    version,
                    names: { create: [{ kind: code, value, isPrimary: false }] },
                },
            };
        }
        if (code === "custom" && !customLabel) {
            return {
                ok: false,
                code: "missing_custom_label",
                message: "请填写自定义资料名称",
            };
        }
        if (rawId) {
            const patch = { id: rawId, value };
            if (code === "custom")
                patch.label = customLabel;
            return {
                ok: true,
                payload: { version, attributes: { update: [patch] } },
            };
        }
        const createItem = { kind: code, value };
        if (code === "custom")
            createItem.label = customLabel;
        return {
            ok: true,
            payload: { version, attributes: { create: [createItem] } },
        };
    }
    if (mode === "event") {
        const eventId = String((_1 = input.eventId) !== null && _1 !== void 0 ? _1 : "").trim();
        if (options.isDelete) {
            if (!eventId) {
                return {
                    ok: false,
                    code: "missing_record_id",
                    message: "无可删除的事件",
                };
            }
            return {
                ok: true,
                payload: { version, events: { deleteIds: [eventId] } },
            };
        }
        const eventType = String(input.eventType || "career").trim();
        const dateText = String((_2 = input.dateText) !== null && _2 !== void 0 ? _2 : "").trim();
        const placeText = String((_3 = input.placeText) !== null && _3 !== void 0 ? _3 : "").trim();
        const descText = String((_4 = input.descText) !== null && _4 !== void 0 ? _4 : "").trim();
        if (!dateText && !placeText && !descText) {
            return {
                ok: false,
                code: "missing_event_content",
                message: "请至少填写时间、地点或事件描述之一",
            };
        }
        const structuredDate = buildStructuredDateFromText(dateText);
        const structuredPlace = buildStructuredPlaceFromText(placeText);
        if (eventId) {
            return {
                ok: true,
                payload: {
                    version,
                    events: {
                        update: [
                            {
                                id: eventId,
                                type: eventType,
                                structuredDate,
                                structuredPlace,
                                description: descText || null,
                            },
                        ],
                    },
                },
            };
        }
        const createItem = {
            type: eventType,
            structuredDate,
            structuredPlace,
        };
        if (descText)
            createItem.description = descText;
        return {
            ok: true,
            payload: {
                version,
                events: { create: [createItem] },
            },
        };
    }
    return {
        ok: false,
        code: "unsupported_edit_mode",
        message: "不支持的编辑模式",
    };
}
/**
 * 构造全量编辑 PUT /persons/:id/aggregate 请求体。
 * 同步写入 surname、主名自动补建（非 viewerSelf）及显式 biographyManual。
 */
function buildEditPersonAggregateCommand(personDetail, form, opts) {
    var _a, _b, _c, _d, _e, _f, _g;
    const detail = personDetail !== null && personDetail !== void 0 ? personDetail : {};
    const input = form !== null && form !== void 0 ? form : {};
    const options = opts !== null && opts !== void 0 ? opts : {};
    const version = resolveVersion(detail.version);
    const displayName = String((_a = input.displayName) !== null && _a !== void 0 ? _a : "").trim();
    if (!displayName) {
        return {
            ok: false,
            code: "missing_display_name",
            message: "请输入姓名",
        };
    }
    const surname = String((_b = input.surname) !== null && _b !== void 0 ? _b : "").trim();
    const generationWord = String((_c = input.generationWord) !== null && _c !== void 0 ? _c : "").trim();
    const relationTitle = String((_d = input.relationTitle) !== null && _d !== void 0 ? _d : "").trim();
    const biography = String((_e = input.biography) !== null && _e !== void 0 ? _e : "").trim();
    const biographyManual = options.autoBiography !== undefined
        ? biography.length > 0 && biography !== options.autoBiography.trim()
        : biography.length > 0;
    const fallbackSex = normalizeSex(detail.sex, "unknown");
    const sex = normalizeSex(input.sex, fallbackSex);
    const isLiving = input.isLiving !== false;
    const birthYear = parseOptionalYear(input.birthYear);
    const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
    const payload = {
        version,
        person: {
            sex,
            surname: surname || null,
            birthYear,
            deathYear,
            isLiving,
            generationWord: generationWord || null,
            relationTitle: relationTitle || null,
            biography: biography || null,
            biographyManual,
        },
    };
    const primaryName = findPrimaryName(detail);
    const currentSurname = String((_g = (_f = primaryName === null || primaryName === void 0 ? void 0 : primaryName.surname) !== null && _f !== void 0 ? _f : detail.surname) !== null && _g !== void 0 ? _g : "").trim();
    if (primaryName === null || primaryName === void 0 ? void 0 : primaryName.id) {
        if (displayName !== detail.displayName || surname !== currentSurname) {
            payload.names = {
                update: [
                    {
                        id: primaryName.id,
                        value: displayName,
                        surname: surname || null,
                    },
                ],
            };
        }
    }
    else if (!options.isViewerSelf) {
        const createItem = {
            kind: "formal",
            value: displayName,
            isPrimary: true,
        };
        if (surname)
            createItem.surname = surname;
        payload.names = { create: [createItem] };
    }
    return { ok: true, payload };
}
/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `fromRoleLabel` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
function buildCreateRelativeCommand(input) {
    var _a, _b, _c, _d, _e;
    const anchorPersonId = String((_a = input.anchorPersonId) !== null && _a !== void 0 ? _a : "").trim();
    if (!anchorPersonId) {
        return {
            ok: false,
            code: "missing_anchor_person_id",
            message: "缺少关联人物",
        };
    }
    const roleConfig = (_b = RELATIVE_ROLE_DEFAULTS[input.role]) !== null && _b !== void 0 ? _b : null;
    if (!roleConfig) {
        return {
            ok: false,
            code: "unsupported_relation_role",
            message: `不支持的亲属关系：${String(input.role)}`,
        };
    }
    const personRes = buildCreatePersonBody(input.form, roleConfig.defaultSex, input.lineageId);
    if (!personRes.ok)
        return personRes;
    const relation = {
        direction: roleConfig.direction,
        kind: (_c = input.kind) !== null && _c !== void 0 ? _c : roleConfig.kind,
    };
    const fromRoleLabel = String((_d = input.fromRoleLabel) !== null && _d !== void 0 ? _d : "").trim();
    if (fromRoleLabel)
        relation.fromRoleLabel = fromRoleLabel;
    const toRoleLabel = String((_e = input.toRoleLabel) !== null && _e !== void 0 ? _e : "").trim();
    if (toRoleLabel)
        relation.toRoleLabel = toRoleLabel;
    return {
        ok: true,
        payload: {
            anchorPersonId,
            person: personRes.payload,
            relations: [relation],
        },
    };
}
/** 构造空谱系创建始祖 POST /persons 请求体。 */
function buildCreateProgenitorCommand(input) {
    return buildCreatePersonBody(input.form, "male", input.lineageId);
}
