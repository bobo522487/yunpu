"use strict";
/**
 * 人物名号/称谓分类单一真相源（ADR-0160）：
 * 零 DOM / React / wx / 数据库依赖，供 @yunpu/genealogy-core、API GEDCOM、Web 与小程序共用。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.LABEL_TO_PERSON_NAME_KIND = exports.PERSON_NAME_KIND_LABELS = exports.PERSON_NAME_KIND_SPECS = void 0;
exports.resolvePersonNameKind = resolvePersonNameKind;
exports.resolvePersonNameLabel = resolvePersonNameLabel;
exports.resolvePersonNameSemantics = resolvePersonNameSemantics;
exports.PERSON_NAME_KIND_SPECS = [
    {
        kind: "formal",
        label: "本名",
        aliases: [],
        bioSlot: "header",
    },
    {
        kind: "common",
        label: "又名",
        aliases: ["常用名", "又名（身份证名）", "常用名（身份证名）", "身份证名"],
        bioSlot: "header",
    },
    {
        kind: "aka",
        label: "别名",
        aliases: ["别名（乳名、学名等）", "别称"],
        bioSlot: "other",
    },
    {
        kind: "courtesy",
        label: "字",
        aliases: [],
        bioSlot: "header",
        stripPrefix: "字",
    },
    {
        kind: "art",
        label: "号",
        aliases: [],
        bioSlot: "header",
        stripPrefix: "号",
    },
    {
        kind: "milk",
        label: "乳名",
        aliases: ["小字"],
        bioSlot: "header",
    },
    {
        kind: "genealogy",
        label: "谱名",
        aliases: [],
        bioSlot: "header",
    },
    {
        kind: "title",
        label: "头衔",
        aliases: ["封号", "封爵", "爵号"],
        bioSlot: "title",
    },
    {
        kind: "posthumous",
        label: "谥号",
        aliases: ["谥"],
        bioSlot: "posthumous",
    },
    {
        kind: "former",
        label: "曾用名",
        aliases: [],
        bioSlot: "header",
    },
    {
        kind: "other",
        label: "其他",
        aliases: [],
        bioSlot: "other",
    },
];
exports.PERSON_NAME_KIND_LABELS = Object.fromEntries(exports.PERSON_NAME_KIND_SPECS.map((spec) => [spec.kind, spec.label]));
const SPEC_BY_KIND = new Map(exports.PERSON_NAME_KIND_SPECS.map((spec) => [spec.kind, spec]));
const LABEL_ENTRIES = [];
for (const spec of exports.PERSON_NAME_KIND_SPECS) {
    LABEL_ENTRIES.push([spec.label, spec.kind]);
    for (const alias of spec.aliases) {
        LABEL_ENTRIES.push([alias, spec.kind]);
    }
}
exports.LABEL_TO_PERSON_NAME_KIND = new Map(LABEL_ENTRIES);
/** 将中文称谓/别名类型解析为底层 `CorePersonNameKind`。 */
function resolvePersonNameKind(typeOrLabel) {
    var _a;
    const clean = typeof typeOrLabel === "string" ? typeOrLabel.trim() : "";
    if (!clean)
        return "other";
    return (_a = exports.LABEL_TO_PERSON_NAME_KIND.get(clean)) !== null && _a !== void 0 ? _a : "other";
}
/** 解析名号展示标签：优先非空自定义 `label`，否则回退标准中文名；若 `label` 为同类型历史别名（如 `title` 的「封号」），自动归一为标准中文名。 */
function resolvePersonNameLabel(kind, label) {
    var _a;
    const spec = kind ? SPEC_BY_KIND.get(kind) : undefined;
    const custom = typeof label === "string" ? label.trim() : "";
    if (custom) {
        if (spec && spec.aliases.includes(custom)) {
            return spec.label;
        }
        return custom;
    }
    return (_a = spec === null || spec === void 0 ? void 0 : spec.label) !== null && _a !== void 0 ? _a : "其他";
}
const TEMPLE_LABELS = new Set(["庙号", "尊号"]);
const COMMON_PREFIX_RE = /^(?:又名|常用名)[：:]?/;
const EXTRA_NAME_PREFIX_RE = /^(?:曾用名|乳名|谱名|别名|又名)[：:]?/;
const POSTHUMOUS_PREFIX_RE = /^谥号?/;
/**
 * 统一解析名号记录在行传/展示层的结构化语义，避免将 typed name 展平为中文后再正则反解。
 */
function resolvePersonNameSemantics(item) {
    var _a, _b, _c, _d;
    var _e;
    const fullName = [(_a = item.surname) === null || _a === void 0 ? void 0 : _a.trim(), (_b = ((_e = item.value) !== null && _e !== void 0 ? _e : item.name)) === null || _b === void 0 ? void 0 : _b.trim()]
        .filter(Boolean)
        .join("");
    if (!fullName)
        return null;
    const rawType = ((_c = item.type) === null || _c === void 0 ? void 0 : _c.trim()) || ((_d = item.label) === null || _d === void 0 ? void 0 : _d.trim()) || "";
    const kind = item.kind && SPEC_BY_KIND.has(item.kind)
        ? item.kind
        : resolvePersonNameKind(rawType);
    const displayType = rawType || resolvePersonNameLabel(kind, item.label);
    if (TEMPLE_LABELS.has(displayType)) {
        return {
            kind,
            displayType,
            fullName,
            bioSlot: "temple",
            strippedValue: fullName.startsWith(displayType)
                ? fullName
                : `${displayType}${fullName}`,
        };
    }
    if (kind === "courtesy") {
        return {
            kind,
            displayType: displayType || "字",
            fullName,
            bioSlot: "header",
            strippedValue: fullName.replace(/^字/, "").trim() || fullName,
        };
    }
    if (kind === "art") {
        return {
            kind,
            displayType: displayType || "号",
            fullName,
            bioSlot: "header",
            strippedValue: fullName.replace(/^号/, "").trim() || fullName,
        };
    }
    if (kind === "common") {
        return {
            kind,
            displayType: displayType || "又名",
            fullName,
            bioSlot: "header",
            strippedValue: fullName.replace(COMMON_PREFIX_RE, "").trim() || fullName,
        };
    }
    if (kind === "title") {
        return {
            kind,
            displayType: displayType || "头衔",
            fullName,
            bioSlot: "title",
            strippedValue: fullName,
        };
    }
    if (kind === "posthumous") {
        return {
            kind,
            displayType: displayType || "谥号",
            fullName,
            bioSlot: "posthumous",
            strippedValue: fullName.replace(POSTHUMOUS_PREFIX_RE, "").trim() || fullName,
        };
    }
    if (kind === "former" ||
        kind === "milk" ||
        kind === "genealogy" ||
        kind === "aka") {
        return {
            kind,
            displayType,
            fullName,
            bioSlot: "other",
            strippedValue: fullName.replace(EXTRA_NAME_PREFIX_RE, "").trim() || fullName,
        };
    }
    return {
        kind,
        displayType,
        fullName,
        bioSlot: "other",
        strippedValue: displayType && displayType !== "其他"
            ? fullName.startsWith(displayType)
                ? fullName
                : `${displayType}${fullName}`
            : fullName,
    };
}
