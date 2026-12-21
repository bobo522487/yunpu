"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEX_OPTIONS = exports.RELATIVE_ROLES = exports.COUPLE_EVENT_TYPE_SET = exports.INLINE_EVENT_TYPE_OPTIONS = exports.INLINE_EVENT_TYPE_GROUPS = exports.INLINE_BASIC_INFO_CATEGORIES = exports.SECONDARY_NAME_LABELS = exports.EDUCATION_LEVEL_OPTIONS = exports.SEX_LABELS = void 0;
exports.buildInlineEventTypeGroups = buildInlineEventTypeGroups;
exports.extractEditorDateText = extractEditorDateText;
exports.extractEditorPlaceText = extractEditorPlaceText;
exports.emptyDetailVitals = emptyDetailVitals;
exports.buildDetailVitals = buildDetailVitals;
exports.buildDetailLifeSummary = buildDetailLifeSummary;
exports.buildUnifiedBasicInfoRows = buildUnifiedBasicInfoRows;
exports.resolveEditorMediaUrl = resolveEditorMediaUrl;
exports.buildDetailPhotoRows = buildDetailPhotoRows;
exports.enrichEditorTimelineFacts = enrichEditorTimelineFacts;
exports.emptyEditForm = emptyEditForm;
exports.emptyAddForm = emptyAddForm;
exports.toEditForm = toEditForm;
exports.isUnauthorizedApiError = isUnauthorizedApiError;
exports.isVersionConflictApiError = isVersionConflictApiError;
const personDetail_1 = require("./personDetail");
Object.defineProperty(exports, "COUPLE_EVENT_TYPE_SET", { enumerable: true, get: function () { return personDetail_1.COUPLE_TIMELINE_TYPES; } });
/**
 * 跨端人物详情投影、表单字典与编辑期错误分类纯模块（ADR-0085 / ADR-0091 / ADR-0093 / P3-1）：
 * 零 DOM / React / wx 运行时依赖，供 @yunpu/genealogy-core 与小程序 CJS 产物共用。
 */
exports.SEX_LABELS = {
    male: "男",
    female: "女",
    unknown: "未知",
};
exports.EDUCATION_LEVEL_OPTIONS = [
    "小学",
    "初中",
    "高中",
    "中专",
    "大专",
    "本科",
    "硕士",
    "博士",
    "其他",
];
exports.SECONDARY_NAME_LABELS = {
    common: "常用名",
    aka: "别名",
    zi: "字",
    hao: "号",
    courtesy: "字",
    art: "号",
    former: "曾用名",
    milk: "乳名",
    genealogy: "谱名",
    posthumous: "谥号",
    other: "其他",
};
exports.INLINE_BASIC_INFO_CATEGORIES = [
    {
        key: "name:common",
        label: "常用名（身份证名）",
        group: "name",
        code: "common",
    },
    {
        key: "name:aka",
        label: "别名（乳名、学名等）",
        group: "name",
        code: "aka",
    },
    { key: "name:courtesy", label: "字", group: "name", code: "courtesy" },
    { key: "name:art", label: "号", group: "name", code: "art" },
    {
        key: "name:posthumous",
        label: "谥号",
        group: "name",
        code: "posthumous",
    },
    { key: "name:other", label: "其他", group: "name", code: "other" },
    {
        key: "attr:address",
        label: "现居地",
        group: "attribute",
        code: "address",
    },
    { key: "attr:phone", label: "电话", group: "attribute", code: "phone" },
    { key: "attr:wechat", label: "微信", group: "attribute", code: "wechat" },
    { key: "attr:email", label: "邮箱", group: "attribute", code: "email" },
    {
        key: "attr:custom",
        label: "自定义资料",
        group: "attribute",
        code: "custom",
    },
];
/**
 * 小程序个人详情页事件分类（与 Web 同源，取「生命周期 / 个人经历」两组；
 * 编辑存量历史兼容事件时原地追加回显）。
 */
function buildInlineEventTypeGroups(currentType) {
    const known = currentType && Object.keys(personDetail_1.EVENT_TYPE_LABELS).includes(currentType)
        ? currentType
        : "";
    return (0, personDetail_1.buildCoreEventTypeGroups)({
        mode: known ? "edit" : "create",
        isEditingCouple: false,
        includeCouple: false,
        currentType: known,
    }).map((g) => ({
        label: g.label,
        options: g.options.map((opt) => ({
            code: opt.value,
            label: opt.label,
        })),
    }));
}
exports.INLINE_EVENT_TYPE_GROUPS = buildInlineEventTypeGroups();
exports.INLINE_EVENT_TYPE_OPTIONS = exports.INLINE_EVENT_TYPE_GROUPS.flatMap((g) => g.options);
exports.RELATIVE_ROLES = [
    { key: "father", label: "父亲", defaultSex: "male" },
    { key: "mother", label: "母亲", defaultSex: "female" },
    { key: "spouse", label: "配偶", defaultSex: "unknown" },
    { key: "son", label: "儿子", defaultSex: "male" },
    { key: "daughter", label: "女儿", defaultSex: "female" },
];
exports.SEX_OPTIONS = [
    { key: "male", label: "男" },
    { key: "female", label: "女" },
    { key: "unknown", label: "未知" },
];
function extractEditorDateText(ev) {
    if (!ev)
        return "";
    const sd = ev.structuredDate;
    if (sd && typeof sd === "object") {
        if (sd.originalText && String(sd.originalText).trim()) {
            return String(sd.originalText).trim();
        }
        const parts = (sd.parts && typeof sd.parts === "object" ? sd.parts : sd);
        if (parts && parts.year !== undefined && parts.year !== null) {
            const m = parts.month ? `-${String(parts.month).padStart(2, "0")}` : "";
            const d = parts.day ? `-${String(parts.day).padStart(2, "0")}` : "";
            return `${parts.year}${m}${d}`;
        }
    }
    if (ev.sortDate)
        return String(ev.sortDate).trim();
    return "";
}
function extractEditorPlaceText(ev) {
    if (!ev)
        return "";
    const sp = ev.structuredPlace;
    if (sp && typeof sp === "object") {
        if (sp.originalText && String(sp.originalText).trim()) {
            return String(sp.originalText).trim();
        }
        const parts = [sp.province, sp.city, sp.district].filter(Boolean);
        if (parts.length > 0)
            return parts.join("");
    }
    return "";
}
function emptyDetailVitals() {
    const emptySlot = () => ({
        hasValue: false,
        dateText: "",
        placeText: "",
        descText: "",
        eventId: "",
        rawDate: "",
        rawPlace: "",
        rawDesc: "",
    });
    return {
        displayName: "",
        generationWordText: "",
        sexLabel: "未知",
        isLiving: true,
        birth: emptySlot(),
        death: emptySlot(),
        burial: emptySlot(),
    };
}
function buildDetailVitals(person, fullPerson) {
    const base = fullPerson || person || {};
    const events = Array.isArray(base.events) ? base.events : [];
    const findVital = (type) => events.find((e) => e && e.type === type) || null;
    const formatVitalSlot = (ev, fallbackYear) => {
        const dateText = extractEditorDateText(ev) || (fallbackYear ? `${fallbackYear}年` : "");
        const placeText = extractEditorPlaceText(ev);
        const descText = String((ev && ev.description) || "").trim();
        return {
            hasValue: Boolean(dateText || placeText || descText),
            dateText,
            placeText,
            descText,
            eventId: (ev && ev.id) || "",
            rawDate: extractEditorDateText(ev) || (fallbackYear ? String(fallbackYear) : ""),
            rawPlace: placeText,
            rawDesc: descText,
        };
    };
    const gw = String(base.generationWord || "").trim();
    const generationWordText = gw ? (gw.endsWith("字辈") ? gw : `${gw}字辈`) : "";
    const isLiving = base.isLiving !== false;
    const birthEv = findVital("birth");
    const deathEv = findVital("death");
    const burialEv = findVital("burial");
    return {
        displayName: String(base.displayName || (person && person.displayName) || "").trim() ||
            "未命名",
        generationWordText,
        sexLabel: (base.sex && exports.SEX_LABELS[base.sex]) || "未知",
        isLiving,
        birth: formatVitalSlot(birthEv, base.birthYear),
        death: formatVitalSlot(deathEv, isLiving ? null : base.deathYear),
        burial: formatVitalSlot(burialEv, null),
    };
}
function buildDetailLifeSummary(person) {
    const target = person || {};
    const lifeParts = [];
    if (target.birthYear)
        lifeParts.push(`${target.birthYear}年生`);
    if (target.deathYear)
        lifeParts.push(`${target.deathYear}年卒`);
    else if (target.isLiving === false)
        lifeParts.push("已故");
    else
        lifeParts.push("健在");
    // 与 Web 身份卡的年龄口径一致：仅当生卒年齐备时计算，异常年差（>130）不展示。
    let detailAgeLabel = "";
    if (target.birthYear && target.deathYear) {
        const age = target.deathYear - target.birthYear;
        if (age >= 0 && age <= 130) {
            detailAgeLabel = `享年 ${age} 岁`;
            lifeParts.push(detailAgeLabel);
        }
    }
    return {
        sexLabel: (target.sex && exports.SEX_LABELS[target.sex]) || "未知",
        detailLifeText: lifeParts.join(" · "),
        detailAgeLabel,
    };
}
function buildUnifiedBasicInfoRows(fullPerson, attributeRows) {
    const rows = [];
    const names = fullPerson && Array.isArray(fullPerson.names) ? fullPerson.names : [];
    names.forEach((item, idx) => {
        if (!item || item.isPrimary)
            return;
        const val = String(item.value || "").trim();
        if (!val)
            return;
        const nameKind = item.kind || item.type || "other";
        const label = exports.SECONDARY_NAME_LABELS[nameKind] || "称谓";
        rows.push({
            id: `name:${item.id || idx}`,
            rawId: item.id || "",
            rawKind: nameKind,
            rawLabel: item.label || "",
            label,
            value: val,
            kind: "name",
        });
    });
    const rawAttrs = fullPerson && Array.isArray(fullPerson.attributes)
        ? fullPerson.attributes
        : [];
    const rawAttrById = new Map(rawAttrs
        .filter((a) => Boolean(a && a.id))
        .map((a) => [a.id, a]));
    const attrs = Array.isArray(attributeRows) ? attributeRows : [];
    attrs.forEach((attr, idx) => {
        if (!attr || !attr.value)
            return;
        const raw = (attr.id ? rawAttrById.get(attr.id) : null) || null;
        rows.push({
            id: attr.id || `attr:${idx}`,
            rawId: (raw && raw.id) || attr.id || "",
            rawKind: (raw && raw.kind) || "custom",
            rawLabel: (raw && raw.label) || attr.label || "",
            label: attr.label || "其他",
            value: attr.value,
            kind: "attribute",
        });
    });
    return rows;
}
function resolveEditorMediaUrl(keyOrUrl, mediaBaseUrl) {
    const raw = typeof keyOrUrl === "string" ? keyOrUrl.trim() : "";
    if (!raw)
        return "";
    if (/^https?:\/\//i.test(raw))
        return raw;
    const base = typeof mediaBaseUrl === "string" ? mediaBaseUrl.replace(/\/+$/, "") : "";
    if (raw.startsWith("/")) {
        const originMatch = base.match(/^(https?:\/\/[^/]+)/i);
        return originMatch ? `${originMatch[1]}${raw}` : "";
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw))
        return "";
    if (!base)
        return "";
    const fileName = raw.split("/").pop() || raw;
    return `${base}/${encodeURIComponent(fileName)}`;
}
function buildDetailPhotoRows(fullPerson, mediaItems, mediaBaseUrl) {
    const list = Array.isArray(mediaItems) && mediaItems.length > 0
        ? mediaItems
        : fullPerson && Array.isArray(fullPerson.media)
            ? fullPerson.media
            : fullPerson && Array.isArray(fullPerson.photos)
                ? fullPerson.photos
                : [];
    const rows = [];
    list.forEach((item, idx) => {
        if (!item || typeof item !== "object")
            return;
        const rawItem = item;
        const asset = rawItem.asset && typeof rawItem.asset === "object"
            ? rawItem.asset
            : rawItem;
        const link = rawItem.link && typeof rawItem.link === "object"
            ? rawItem.link
            : null;
        const url = resolveEditorMediaUrl(asset.url || asset.objectKey || asset.key || asset.fileName || "", mediaBaseUrl);
        if (!url)
            return;
        const id = String((link && link.id) || asset.id || rawItem.id || `photo:${idx}`);
        const caption = String((link && link.caption) ||
            asset.caption ||
            asset.title ||
            rawItem.caption ||
            rawItem.title ||
            "").trim();
        rows.push({ id, url, caption });
    });
    return rows;
}
function enrichEditorTimelineFacts(facts, rawEvents) {
    const events = Array.isArray(rawEvents) ? rawEvents : [];
    const rawEventById = new Map(events
        .filter((e) => Boolean(e && e.id))
        .map((e) => [e.id, e]));
    return facts.map((f) => {
        const rawEv = rawEventById.get(f.id) || null;
        const evType = (rawEv && rawEv.type) || "";
        const isCouple = personDetail_1.COUPLE_TIMELINE_TYPES.has(evType);
        return {
            ...f,
            editable: Boolean(rawEv && !isCouple),
            rawType: evType,
        };
    });
}
function emptyEditForm() {
    return {
        displayName: "",
        surname: "",
        sex: "unknown",
        isLiving: true,
        birthYear: "",
        deathYear: "",
        generationWord: "",
        relationTitle: "",
        biography: "",
    };
}
function emptyAddForm() {
    return {
        ...emptyEditForm(),
        sex: "male",
    };
}
function toEditForm(person) {
    return {
        displayName: (person && person.displayName) || "",
        surname: (person && person.surname) || "",
        sex: (person && person.sex) || "unknown",
        isLiving: !person || person.isLiving !== false,
        birthYear: person && person.birthYear != null ? String(person.birthYear) : "",
        deathYear: person && person.deathYear != null ? String(person.deathYear) : "",
        generationWord: (person && person.generationWord) || "",
        relationTitle: (person && person.relationTitle) || "",
        biography: (person && person.biography) || "",
    };
}
function isUnauthorizedApiError(err) {
    if (!err || typeof err !== "object")
        return false;
    const e = err;
    return e.code === "UNAUTHORIZED" || Number(e.statusCode) === 401;
}
function isVersionConflictApiError(err) {
    if (!err || typeof err !== "object")
        return false;
    const e = err;
    return e.code === "VERSION_CONFLICT" || Number(e.statusCode) === 409;
}
