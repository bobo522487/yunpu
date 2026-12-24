"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildVitalNameCommand = buildVitalNameCommand;
exports.buildVitalGenderCommand = buildVitalGenderCommand;
exports.buildBiographySaveCommand = buildBiographySaveCommand;
exports.buildInlinePersonAggregateCommand = buildInlinePersonAggregateCommand;
exports.buildEditPersonAggregateCommand = buildEditPersonAggregateCommand;
exports.buildCreateRelativeCommand = buildCreateRelativeCommand;
exports.buildCreateProgenitorCommand = buildCreateProgenitorCommand;
const display_1 = require("./display");
const personCommandHelpers_1 = require("./personCommandHelpers");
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
        personPatch.sex = (0, personCommandHelpers_1.normalizeSex)(input.sex);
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
    const nameOps = (0, personCommandHelpers_1.buildPrimaryNameOps)(person, displayName, cleanSurname, {
        isViewerSelf: opts === null || opts === void 0 ? void 0 : opts.isViewerSelf,
    });
    if (nameOps) {
        payload.names = nameOps;
    }
    return { ok: true, payload };
}
/** 构造性别聚合更新载荷。 */
function buildVitalGenderCommand(sex) {
    return {
        ok: true,
        payload: {
            person: { sex: (0, personCommandHelpers_1.normalizeSex)(sex, "unknown") },
        },
    };
}
/** 构造传记保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
function buildBiographySaveCommand(person, draft, opts) {
    var _a;
    var _b;
    const trimmed = String(draft !== null && draft !== void 0 ? draft : "").trim();
    const isManual = (0, personCommandHelpers_1.computeNextBiographyManual)(trimmed, opts === null || opts === void 0 ? void 0 : opts.autoBiography);
    const currentManual = (0, personCommandHelpers_1.resolveCurrentBiographyManual)(person);
    if (trimmed === ((_b = (_a = person === null || person === void 0 ? void 0 : person.biography) === null || _a === void 0 ? void 0 : _a.trim()) !== null && _b !== void 0 ? _b : "") &&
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
 * 无变更（如未修改传记）返回 `{ ok: true, payload: null }`；校验失败或违反 viewerSelf 白名单返回 `{ ok: false, code, message }`。
 */
function buildInlinePersonAggregateCommand(fullPerson, mode, form, opts) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1, _2;
    const detail = fullPerson !== null && fullPerson !== void 0 ? fullPerson : {};
    const input = form !== null && form !== void 0 ? form : {};
    const options = opts !== null && opts !== void 0 ? opts : {};
    const version = (0, personCommandHelpers_1.resolveVersion)(detail.version);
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
        const cleanSurname = String((_b = input.surname) !== null && _b !== void 0 ? _b : "").trim();
        const payload = {
            version,
            person: {
                surname: cleanSurname || null,
                generationWord: String((_c = input.generationWord) !== null && _c !== void 0 ? _c : "").trim() || null,
                relationTitle: String((_d = input.relationTitle) !== null && _d !== void 0 ? _d : "").trim() || null,
            },
        };
        const nameOps = (0, personCommandHelpers_1.buildPrimaryNameOps)(detail, displayName, cleanSurname, {
            isViewerSelf,
            onlyIfChanged: true,
        });
        if (nameOps)
            payload.names = nameOps;
        return { ok: true, payload };
    }
    if (mode === "gender") {
        const genderResult = buildVitalGenderCommand((_e = input.sex) !== null && _e !== void 0 ? _e : "unknown");
        if (!genderResult.ok)
            return genderResult;
        return {
            ok: true,
            payload: { version, ...genderResult.payload },
        };
    }
    if (mode === "biography") {
        const bioResult = buildBiographySaveCommand(detail, (_f = input.biography) !== null && _f !== void 0 ? _f : "", {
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
        const dateText = String((_g = input.dateText) !== null && _g !== void 0 ? _g : "").trim();
        const placeText = String((_h = input.placeText) !== null && _h !== void 0 ? _h : "").trim();
        const descText = String((_j = input.descText) !== null && _j !== void 0 ? _j : "").trim();
        const parsedYear = (0, personCommandHelpers_1.extractYearFromDateText)(dateText);
        if (isViewerSelf) {
            return {
                ok: true,
                payload: { version, person: { birthYear: parsedYear } },
            };
        }
        const existingId = String((_k = input.eventId) !== null && _k !== void 0 ? _k : "").trim();
        const payload = {
            version,
            person: { birthYear: parsedYear },
        };
        const eventOps = (0, personCommandHelpers_1.buildEventMutationOps)("birth", existingId, dateText, placeText, descText);
        if (eventOps)
            payload.events = eventOps;
        return { ok: true, payload };
    }
    if (mode === "death") {
        const isLiving = input.isLiving !== false;
        if (isViewerSelf) {
            const parsedYear = isLiving
                ? null
                : (0, personCommandHelpers_1.extractYearFromDateText)(String((_l = input.dateText) !== null && _l !== void 0 ? _l : "").trim());
            return {
                ok: true,
                payload: { version, person: { isLiving, deathYear: parsedYear } },
            };
        }
        const events = Array.isArray(detail.events) ? detail.events : [];
        const deathEv = events.find((e) => e && e.type === "death");
        const burialAndCremationIds = events
            .filter((e) => e &&
            (e.type === "burial" ||
                e.type === "reburial" ||
                e.type === "cremation"))
            .map((e) => e.id);
        if (isLiving) {
            const deleteIds = [deathEv === null || deathEv === void 0 ? void 0 : deathEv.id, ...burialAndCremationIds].filter((id) => Boolean(id));
            const payload = {
                version,
                person: { isLiving: true, deathYear: null },
            };
            if (deleteIds.length > 0)
                payload.events = { deleteIds };
            return { ok: true, payload };
        }
        const dateText = String((_m = input.dateText) !== null && _m !== void 0 ? _m : "").trim();
        const placeText = String((_o = input.placeText) !== null && _o !== void 0 ? _o : "").trim();
        const descText = String((_p = input.descText) !== null && _p !== void 0 ? _p : "").trim();
        const parsedYear = (0, personCommandHelpers_1.extractYearFromDateText)(dateText);
        const payload = {
            version,
            person: { isLiving: false, deathYear: parsedYear },
        };
        const existingId = String((_r = (_q = input.eventId) !== null && _q !== void 0 ? _q : deathEv === null || deathEv === void 0 ? void 0 : deathEv.id) !== null && _r !== void 0 ? _r : "").trim();
        const eventOps = (0, personCommandHelpers_1.buildEventMutationOps)("death", existingId, dateText, placeText, descText);
        if (eventOps)
            payload.events = eventOps;
        return { ok: true, payload };
    }
    if (isViewerSelf &&
        (mode === "burial" || mode === "basicInfo" || mode === "event")) {
        return {
            ok: false,
            code: "viewer_self_restricted",
            message: "仅支持编辑本人基础资料",
        };
    }
    if (mode === "burial") {
        const existingId = String((_s = input.eventId) !== null && _s !== void 0 ? _s : "").trim();
        if (options.isDelete) {
            if (!existingId) {
                return {
                    ok: false,
                    code: "missing_record_id",
                    message: "无可删除的安葬记录",
                };
            }
            return {
                ok: true,
                payload: { version, events: { deleteIds: [existingId] } },
            };
        }
        const dateText = String((_t = input.dateText) !== null && _t !== void 0 ? _t : "").trim();
        const placeText = String((_u = input.placeText) !== null && _u !== void 0 ? _u : "").trim();
        const descText = String((_v = input.descText) !== null && _v !== void 0 ? _v : "").trim();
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
                message: "请填写安葬时间、地点或说明",
            };
        }
        const eventOps = (0, personCommandHelpers_1.buildEventMutationOps)("burial", existingId, dateText, placeText, descText);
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
        const rawId = String((_w = input.rawId) !== null && _w !== void 0 ? _w : "").trim();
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
        const value = String((_x = input.value) !== null && _x !== void 0 ? _x : "").trim();
        if (!value) {
            return {
                ok: false,
                code: "missing_value",
                message: "请填写内容",
            };
        }
        const code = String(input.code || (group === "name" ? "courtesy" : "custom")).trim();
        const customLabel = String((_y = input.customLabel) !== null && _y !== void 0 ? _y : "").trim();
        if (group === "name") {
            if (rawId) {
                return {
                    ok: true,
                    payload: {
                        version,
                        names: {
                            update: [
                                {
                                    id: rawId,
                                    kind: code,
                                    value,
                                    ...(customLabel ? { label: customLabel } : {}),
                                },
                            ],
                        },
                    },
                };
            }
            return {
                ok: true,
                payload: {
                    version,
                    names: {
                        create: [
                            {
                                kind: code,
                                value,
                                ...(customLabel ? { label: customLabel } : {}),
                                isPrimary: false,
                            },
                        ],
                    },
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
        const eventId = String((_z = input.eventId) !== null && _z !== void 0 ? _z : "").trim();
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
        const dateText = String((_0 = input.dateText) !== null && _0 !== void 0 ? _0 : "").trim();
        const placeText = String((_1 = input.placeText) !== null && _1 !== void 0 ? _1 : "").trim();
        const descText = String((_2 = input.descText) !== null && _2 !== void 0 ? _2 : "").trim();
        if (!dateText && !placeText && !descText) {
            return {
                ok: false,
                code: "missing_event_content",
                message: "请至少填写时间、地点或事件描述之一",
            };
        }
        const eventOps = (0, personCommandHelpers_1.buildEventMutationOps)(eventType, eventId, dateText, placeText, descText, true);
        return {
            ok: true,
            payload: {
                version,
                ...(eventOps ? { events: eventOps } : {}),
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
    var _a, _b, _c, _d, _e;
    const detail = personDetail !== null && personDetail !== void 0 ? personDetail : {};
    const input = form !== null && form !== void 0 ? form : {};
    const options = opts !== null && opts !== void 0 ? opts : {};
    const version = (0, personCommandHelpers_1.resolveVersion)(detail.version);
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
    const biographyManual = (0, personCommandHelpers_1.computeNextBiographyManual)(biography, options.autoBiography);
    const fallbackSex = (0, personCommandHelpers_1.normalizeSex)(detail.sex, "unknown");
    const sex = (0, personCommandHelpers_1.normalizeSex)(input.sex, fallbackSex);
    const isLiving = input.isLiving !== false;
    const birthYear = (0, personCommandHelpers_1.parseOptionalYear)(input.birthYear);
    const deathYear = isLiving ? null : (0, personCommandHelpers_1.parseOptionalYear)(input.deathYear);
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
    const nameOps = (0, personCommandHelpers_1.buildPrimaryNameOps)(detail, displayName, surname, {
        isViewerSelf: options.isViewerSelf,
        onlyIfChanged: true,
    });
    if (nameOps) {
        payload.names = nameOps;
    }
    return { ok: true, payload };
}
/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
function buildCreateRelativeCommand(input) {
    var _a, _b, _c, _d;
    const anchorPersonId = String((_a = input.anchorPersonId) !== null && _a !== void 0 ? _a : "").trim();
    if (!anchorPersonId) {
        return {
            ok: false,
            code: "missing_anchor_person_id",
            message: "缺少关联人物",
        };
    }
    const roleConfig = (_b = personCommandHelpers_1.RELATIVE_ROLE_DEFAULTS[input.role]) !== null && _b !== void 0 ? _b : null;
    if (!roleConfig) {
        return {
            ok: false,
            code: "unsupported_relation_role",
            message: `不支持的亲属关系：${String(input.role)}`,
        };
    }
    const personRes = (0, personCommandHelpers_1.buildCreatePersonBody)(input.form, roleConfig.defaultSex, input.lineageId);
    if (!personRes.ok)
        return personRes;
    const relation = {
        direction: roleConfig.direction,
        kind: (_c = input.kind) !== null && _c !== void 0 ? _c : roleConfig.kind,
    };
    const toRoleLabel = String((_d = input.toRoleLabel) !== null && _d !== void 0 ? _d : "").trim();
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
/** 构造空世系创建始祖 POST /persons 请求体。 */
function buildCreateProgenitorCommand(input) {
    return (0, personCommandHelpers_1.buildCreatePersonBody)(input.form, "male", input.lineageId);
}
