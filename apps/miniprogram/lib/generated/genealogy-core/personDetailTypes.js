"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ATTRIBUTE_KIND_LABELS = exports.COUPLE_TIMELINE_TYPES = exports.PERSONAL_TIMELINE_TYPES = exports.PERSONAL_TYPE_RANK = exports.EVENT_TYPE_LABELS = exports.PARENT_CHILD_RELATION_LABELS = exports.PARENT_CHILD_RELATION_OPTIONS = void 0;
exports.isParentChildRelationKind = isParentChildRelationKind;
exports.resolveParentChildRelationLabel = resolveParentChildRelationLabel;
exports.resolveRelationKindFromChineseLabel = resolveRelationKindFromChineseLabel;
exports.resolveEventTitle = resolveEventTitle;
exports.resolveAttributeLabel = resolveAttributeLabel;
/** 父母 / 儿女展示与维护的 13 项传统谱系关系词表（ADR-0087 单一真相源）。 */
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
/** 解析父母/儿女关系展示词：优先非空 `toRoleLabel`，否则回退 5 类标准 2 字标签。 */
function resolveParentChildRelationLabel(kind, toRoleLabel) {
    const trimmed = typeof toRoleLabel === "string" ? toRoleLabel.trim() : "";
    if (trimmed)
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
    burial: "埋葬",
    cremation: "火葬",
    adoption: "收养",
    education: "求学",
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
    annulment: "无效",
    other: "其他",
};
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
    annulment: 38,
    residence: 40,
    emigration: 42,
    immigration: 44,
    retirement: 48,
    other: 50,
    death: 80,
    burial: 90,
    cremation: 95,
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
    "cremation",
    "other",
]);
exports.COUPLE_TIMELINE_TYPES = new Set([
    "engagement",
    "marriage",
    "divorce",
    "annulment",
]);
/** 属性类型 2 字标签（7 种，ADR-0086）。 */
exports.ATTRIBUTE_KIND_LABELS = {
    education_level: "学历",
    occupation: "职业",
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
