"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ATTRIBUTE_KIND_LABELS = exports.COUPLE_TIMELINE_TYPES = exports.PERSONAL_TIMELINE_TYPES = exports.PERSONAL_TYPE_RANK = exports.DECEASED_ONLY_EVENT_TYPES = exports.SINGLETON_LIFECYCLE_EVENT_TYPES = exports.COMPAT_EVENT_TYPES = exports.EVENT_TYPE_LABELS = exports.PARENT_CHILD_RELATION_LABELS = exports.PARENT_CHILD_RELATION_OPTIONS = void 0;
exports.isParentChildRelationKind = isParentChildRelationKind;
exports.resolveParentChildRelationLabel = resolveParentChildRelationLabel;
exports.resolveRelationKindFromChineseLabel = resolveRelationKindFromChineseLabel;
exports.buildCoreEventTypeGroups = buildCoreEventTypeGroups;
exports.resolveEventTitle = resolveEventTitle;
exports.resolveAttributeLabel = resolveAttributeLabel;
/** 父母 / 儿女展示与维护的 13 项传统世系关系词表（ADR-0087 单一真相源）。 */
exports.PARENT_CHILD_RELATION_OPTIONS = [
    { label: "生子", kind: "biological_parent" },
    { label: "出嗣", kind: "ritual_heir" },
    { label: "承嗣", kind: "ritual_heir" },
    { label: "出祧", kind: "ritual_heir" },
    { label: "兼祧", kind: "ritual_heir" },
    { label: "抚子", kind: "foster_parent" },
    { label: "养子", kind: "adoptive_parent" },
    { label: "继子", kind: "step_parent" },
    { label: "赘子", kind: "biological_parent" },
    { label: "义子", kind: "adoptive_parent" },
    { label: "抱子", kind: "adoptive_parent" },
    { label: "奉祀", kind: "ritual_heir" },
    { label: "无", kind: "biological_parent" },
];
exports.PARENT_CHILD_RELATION_LABELS = {
    biological_parent: "生子",
    adoptive_parent: "养子",
    ritual_heir: "承嗣",
    step_parent: "继子",
    foster_parent: "抚子",
};
const LABEL_TO_PARENT_CHILD_KIND = new Map(exports.PARENT_CHILD_RELATION_OPTIONS.map((o) => [o.label, o.kind]));
function isParentChildRelationKind(kind) {
    return kind in exports.PARENT_CHILD_RELATION_LABELS;
}
/** 解析父母/儿女关系展示词：仅接受 13 项标准传统亲子关系词白名单，非标 `toRoleLabel` 按底层 `kind` 回退 5 类标准 2 字标签。 */
function resolveParentChildRelationLabel(kind, toRoleLabel) {
    const trimmed = typeof toRoleLabel === "string" ? toRoleLabel.trim() : "";
    if (trimmed && LABEL_TO_PARENT_CHILD_KIND.has(trimmed))
        return trimmed;
    return isParentChildRelationKind(kind)
        ? exports.PARENT_CHILD_RELATION_LABELS[kind]
        : "生子";
}
/** 将中文关系词（含 13 项标准词与历史别名）映射为底层 `CoreRelationKind`。 */
function resolveRelationKindFromChineseLabel(label) {
    const clean = typeof label === "string" ? label.trim() : "";
    if (!clean)
        return "biological_parent";
    const direct = LABEL_TO_PARENT_CHILD_KIND.get(clean);
    if (direct)
        return direct;
    if (clean === "养女")
        return "adoptive_parent";
    if (clean === "过继" ||
        clean === "出继" ||
        clean === "承继" ||
        clean === "出绍") {
        return "ritual_heir";
    }
    if (clean === "继女")
        return "step_parent";
    if (clean === "妻子" || clean === "丈夫" || clean === "配偶")
        return "spouse";
    return "biological_parent";
}
exports.EVENT_TYPE_LABELS = {
    birth: "出生",
    death: "去世",
    burial: "安葬",
    reburial: "迁葬",
    cremation: "火葬",
    adoption: "收养",
    education: "教育",
    graduation: "毕业",
    degree: "学位",
    career: "职业",
    military_service: "兵役",
    retirement: "退休",
    residence: "迁居",
    emigration: "迁出",
    immigration: "迁入",
    engagement: "订婚",
    marriage: "结婚",
    divorce: "离婚",
    other: "其他",
};
/** 历史兼容事件类型（ADR-0148）：新建选择器默认隐藏，仅编辑存量/导入记录时显式回显。 */
exports.COMPAT_EVENT_TYPES = new Set([
    "graduation",
    "degree",
    "military_service",
    "emigration",
    "immigration",
]);
/** 每位族人最多允许 1 条记录的生命周期事件类型（迁葬 reburial 保持独立可重复）。 */
exports.SINGLETON_LIFECYCLE_EVENT_TYPES = new Set(["birth", "death", "burial"]);
/** 仅已故状态展示与允许添加的生命周期事件类型（在世时隐藏并禁止添加）。 */
exports.DECEASED_ONLY_EVENT_TYPES = new Set(["death", "burial"]);
const LIFECYCLE_PICKER_TYPES = [
    "burial",
    "reburial",
    "cremation",
    "adoption",
];
const LIFECYCLE_WITH_VITALS_PICKER_TYPES = [
    "birth",
    "death",
    "burial",
    "reburial",
    "cremation",
    "adoption",
];
const EXPERIENCE_PICKER_TYPES = [
    "education",
    "career",
    "retirement",
    "residence",
    "other",
    "graduation",
    "degree",
    "military_service",
    "emigration",
    "immigration",
];
const FAMILY_PICKER_TYPES = [
    "engagement",
    "marriage",
    "divorce",
];
/**
 * 构建个人详情页事件分类（ADR-0148 统一三大分类与纯 2 字词表）：
 * - 生命周期：安葬、火葬、收养（出生/去世统一在「重要资料」维护，不重复列出）
 * - 个人经历：教育、职业、退休、迁居、其他（编辑存量兼容类型时原地显式回显）
 * - 家庭事件：订婚、结婚、离婚（无配偶时置灰；编辑非伴侣个人事件时不露出）
 */
function buildCoreEventTypeGroups(params) {
    const { mode, isEditingCouple = false, hasSpouses = false, includeCouple = true, includeVitals = false, isLiving = false, existingSingletonTypes, currentType = "", } = params;
    const existingSet = new Set(existingSingletonTypes !== null && existingSingletonTypes !== void 0 ? existingSingletonTypes : []);
    const toOption = (value) => ({
        value,
        label: exports.EVENT_TYPE_LABELS[value],
    });
    if (isEditingCouple) {
        return [
            {
                label: "家庭事件",
                options: FAMILY_PICKER_TYPES.map(toOption),
            },
        ];
    }
    const lifecycleCandidates = includeVitals
        ? LIFECYCLE_WITH_VITALS_PICKER_TYPES
        : LIFECYCLE_PICKER_TYPES;
    const lifecycleOptions = lifecycleCandidates
        .filter((value) => {
        if (isLiving && exports.DECEASED_ONLY_EVENT_TYPES.has(value)) {
            return mode === "edit" && currentType === value;
        }
        return true;
    })
        .map((value) => {
        const disabled = mode === "create" &&
            exports.SINGLETON_LIFECYCLE_EVENT_TYPES.has(value) &&
            existingSet.has(value);
        return disabled
            ? { value, label: exports.EVENT_TYPE_LABELS[value], disabled: true }
            : toOption(value);
    });
    const allowExperience = (value) => !exports.COMPAT_EVENT_TYPES.has(value) ||
        (mode === "edit" && currentType === value);
    const groups = [
        {
            label: "生命周期",
            options: lifecycleOptions,
        },
        {
            label: "个人经历",
            options: EXPERIENCE_PICKER_TYPES.filter(allowExperience).map(toOption),
        },
    ];
    if (mode === "create" && includeCouple) {
        groups.push({
            label: "家庭事件",
            options: FAMILY_PICKER_TYPES.map((value) => ({
                value,
                label: exports.EVENT_TYPE_LABELS[value],
                disabled: !hasSpouses,
            })),
        });
    }
    return groups;
}
/** 事件类型同日期排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
exports.PERSONAL_TYPE_RANK = {
    birth: 0,
    adoption: 5,
    education: 10,
    graduation: 15,
    degree: 17,
    career: 20,
    military_service: 23,
    engagement: 26,
    marriage: 30,
    divorce: 35,
    residence: 40,
    emigration: 42,
    immigration: 44,
    retirement: 48,
    other: 50,
    death: 80,
    cremation: 85,
    burial: 90,
    reburial: 92,
};
exports.PERSONAL_TIMELINE_TYPES = new Set([
    "adoption",
    "education",
    "graduation",
    "degree",
    "career",
    "military_service",
    "retirement",
    "residence",
    "emigration",
    "immigration",
    "burial",
    "reburial",
    "cremation",
    "other",
]);
exports.COUPLE_TIMELINE_TYPES = new Set([
    "engagement",
    "marriage",
    "divorce",
]);
/** 属性类型 2 字标签（5 种，ADR-0147）。 */
exports.ATTRIBUTE_KIND_LABELS = {
    phone: "手机",
    wechat: "微信",
    email: "邮箱",
    address: "地址",
    custom: "其他",
};
/** 事件标题：`other` 优先展示自定义子类型，其余回退 2 字标签。 */
function resolveEventTitle(type, subType) {
    if (type === "other") {
        const custom = typeof subType === "string" ? subType.trim() : "";
        if (custom)
            return custom;
    }
    return (exports.EVENT_TYPE_LABELS[type] || "其他");
}
/** 属性展示标签：非空自定义 label 优先，否则回退标准 2 字标签。 */
function resolveAttributeLabel(kind, label) {
    const trimmed = typeof label === "string" ? label.trim() : "";
    if (trimmed)
        return trimmed;
    return ((kind &&
        exports.ATTRIBUTE_KIND_LABELS[kind]) ||
        "其他");
}
