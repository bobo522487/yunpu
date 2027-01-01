import type { CorePerson, CoreRelationKind } from "./types";

export type CoreParentChildRelationKind =
  | "biological_parent"
  | "adoptive_parent"
  | "ritual_heir"
  | "step_parent"
  | "foster_parent";

export type ParentChildRelationKind = CoreParentChildRelationKind;

export interface ParentChildRelationOption {
  readonly label: string;
  readonly kind: CoreParentChildRelationKind;
}

/** 父母 / 儿女展示与维护的 13 项传统世系关系词表（ADR-0087 单一真相源）。 */
export const PARENT_CHILD_RELATION_OPTIONS: ReadonlyArray<ParentChildRelationOption> =
  [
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

export const PARENT_CHILD_RELATION_LABELS: Readonly<
  Record<CoreParentChildRelationKind, string>
> = {
  biological_parent: "生子",
  adoptive_parent: "养子",
  ritual_heir: "承嗣",
  step_parent: "继子",
  foster_parent: "抚子",
};

const LABEL_TO_PARENT_CHILD_KIND: ReadonlyMap<
  string,
  CoreParentChildRelationKind
> = new Map(PARENT_CHILD_RELATION_OPTIONS.map((o) => [o.label, o.kind]));

export function isParentChildRelationKind(
  kind: string,
): kind is CoreParentChildRelationKind {
  return kind in PARENT_CHILD_RELATION_LABELS;
}

/** 解析父母/儿女关系展示词：仅接受 13 项标准传统亲子关系词白名单，非标 `toRoleLabel` 按底层 `kind` 回退 5 类标准 2 字标签。 */
export function resolveParentChildRelationLabel(
  kind: string,
  toRoleLabel?: string | null,
): string {
  const trimmed = typeof toRoleLabel === "string" ? toRoleLabel.trim() : "";
  if (trimmed && LABEL_TO_PARENT_CHILD_KIND.has(trimmed)) return trimmed;
  return isParentChildRelationKind(kind)
    ? PARENT_CHILD_RELATION_LABELS[kind]
    : "生子";
}

/** 将中文关系词（含 13 项标准词与历史别名）映射为底层 `CoreRelationKind`。 */
export function resolveRelationKindFromChineseLabel(
  label?: string | null,
): CoreRelationKind {
  const clean = typeof label === "string" ? label.trim() : "";
  if (!clean) return "biological_parent";
  const direct = LABEL_TO_PARENT_CHILD_KIND.get(clean);
  if (direct) return direct;
  if (clean === "养女") return "adoptive_parent";
  if (
    clean === "过继" ||
    clean === "出继" ||
    clean === "承继" ||
    clean === "出绍"
  ) {
    return "ritual_heir";
  }
  if (clean === "继女") return "step_parent";
  if (clean === "妻子" || clean === "丈夫" || clean === "配偶") return "spouse";
  return "biological_parent";
}

/** 事件类型 2 字标签（6 组 19 种，ADR-0086）。 */
export type CorePersonEventType =
  | "birth"
  | "death"
  | "burial"
  | "reburial"
  | "cremation"
  | "adoption"
  | "education"
  | "graduation"
  | "degree"
  | "career"
  | "military_service"
  | "retirement"
  | "residence"
  | "emigration"
  | "immigration"
  | "engagement"
  | "marriage"
  | "divorce"
  | "other";

export type CorePersonAttributeKind =
  | "phone"
  | "wechat"
  | "email"
  | "address"
  | "custom";

export const EVENT_TYPE_LABELS: Readonly<Record<CorePersonEventType, string>> =
  {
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

export interface CoreEventTypeOption {
  value: CorePersonEventType;
  label: string;
  disabled?: boolean;
}

export interface CoreEventTypeGroup {
  label: string;
  options: ReadonlyArray<CoreEventTypeOption>;
}

/** 历史兼容事件类型（ADR-0148）：新建选择器默认隐藏，仅编辑存量/导入记录时显式回显。 */
export const COMPAT_EVENT_TYPES: ReadonlySet<CorePersonEventType> = new Set([
  "graduation",
  "degree",
  "military_service",
  "emigration",
  "immigration",
]);

/** 每位族人最多允许 1 条记录的生命周期事件类型（迁葬 reburial 保持独立可重复）。 */
export const SINGLETON_LIFECYCLE_EVENT_TYPES: ReadonlySet<CorePersonEventType> =
  new Set(["birth", "death", "burial"]);

/** 仅已故状态展示与允许添加的生命周期事件类型（在世时隐藏并禁止添加）。 */
export const DECEASED_ONLY_EVENT_TYPES: ReadonlySet<CorePersonEventType> =
  new Set(["death", "burial"]);

const LIFECYCLE_PICKER_TYPES: ReadonlyArray<CorePersonEventType> = [
  "burial",
  "reburial",
  "cremation",
  "adoption",
];

const LIFECYCLE_WITH_VITALS_PICKER_TYPES: ReadonlyArray<CorePersonEventType> = [
  "birth",
  "death",
  "burial",
  "reburial",
  "cremation",
  "adoption",
];

const EXPERIENCE_PICKER_TYPES: ReadonlyArray<CorePersonEventType> = [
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

const FAMILY_PICKER_TYPES: ReadonlyArray<CorePersonEventType> = [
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
export function buildCoreEventTypeGroups(params: {
  mode: "create" | "edit";
  isEditingCouple?: boolean;
  hasSpouses?: boolean;
  includeCouple?: boolean;
  includeVitals?: boolean;
  isLiving?: boolean;
  existingSingletonTypes?:
    | ReadonlyArray<CorePersonEventType>
    | ReadonlySet<CorePersonEventType>;
  currentType?: CorePersonEventType | "" | null;
}): CoreEventTypeGroup[] {
  const {
    mode,
    isEditingCouple = false,
    hasSpouses = false,
    includeCouple = true,
    includeVitals = false,
    isLiving = false,
    existingSingletonTypes,
    currentType = "",
  } = params;

  const existingSet = new Set<CorePersonEventType>(
    existingSingletonTypes ?? [],
  );

  const toOption = (value: CorePersonEventType): CoreEventTypeOption => ({
    value,
    label: EVENT_TYPE_LABELS[value],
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

  const lifecycleOptions: CoreEventTypeOption[] = lifecycleCandidates
    .filter((value) => {
      if (isLiving && DECEASED_ONLY_EVENT_TYPES.has(value)) {
        return mode === "edit" && currentType === value;
      }
      return true;
    })
    .map((value) => {
      const disabled =
        mode === "create" &&
        SINGLETON_LIFECYCLE_EVENT_TYPES.has(value) &&
        existingSet.has(value);
      return disabled
        ? { value, label: EVENT_TYPE_LABELS[value], disabled: true }
        : toOption(value);
    });

  const allowExperience = (value: CorePersonEventType) =>
    !COMPAT_EVENT_TYPES.has(value) ||
    (mode === "edit" && currentType === value);

  const groups: CoreEventTypeGroup[] = [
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
        label: EVENT_TYPE_LABELS[value],
        disabled: !hasSpouses,
      })),
    });
  }

  return groups;
}

/** 事件类型同日期排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
export const PERSONAL_TYPE_RANK: Readonly<Record<CorePersonEventType, number>> =
  {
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

export const PERSONAL_TIMELINE_TYPES: ReadonlySet<string> = new Set([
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

export const COUPLE_TIMELINE_TYPES: ReadonlySet<string> = new Set([
  "engagement",
  "marriage",
  "divorce",
]);

/** 属性类型 2 字标签（5 种，ADR-0147）。 */
export const ATTRIBUTE_KIND_LABELS: Readonly<
  Record<CorePersonAttributeKind, string>
> = {
  phone: "手机",
  wechat: "微信",
  email: "邮箱",
  address: "地址",
  custom: "其他",
};

export interface CoreDatePoint {
  schemaVersion?: number;
  kind?: string;
  calendar?: string;
  qualifier?: string | null;
  precision?: string | null;
  date?: string | null;
  phrase?: string | null;
  lunar?: {
    year?: number | string | null;
    month?: number | string | null;
    day?: number | string | null;
    isLeapMonth?: boolean;
  } | null;
  time?: {
    type?: string;
    branch?: string;
    subPeriod?: string;
    hour?: number;
    minute?: number;
  } | null;
  parts?: {
    year?: number | string | null;
    month?: number | string | null;
    day?: number | string | null;
    isLeapMonth?: boolean;
    eraName?: string | null;
    yearInEra?: number | string | null;
    cycleYear?: string | null;
  } | null;
  originalText?: string | null;
}

export interface CoreStructuredDate extends CoreDatePoint {
  start?: CoreDatePoint | null;
  end?: CoreDatePoint | null;
}

export interface CoreStructuredPlace {
  kind?: string;
  country?: string | null;
  province?: string | null;
  city?: string | null;
  district?: string | null;
  originalText?: string | null;
}

export interface CorePersonEvent {
  id?: string;
  relationId?: string | null;
  type: string;
  subType?: string | null;
  place?: string | null;
  structuredDate?: CoreStructuredDate | null;
  structuredPlace?: CoreStructuredPlace | null;
  description?: string | null;
  sortOrder?: number | null;
}

export interface CorePersonAttribute {
  id?: string;
  kind?: string | null;
  label?: string | null;
  valuePlain?: string | null;
}

export interface CorePersonDetailInput extends CorePerson {
  events?: readonly CorePersonEvent[] | null;
  attributes?: readonly CorePersonAttribute[] | null;
}

export type DetailDateFormatter = (
  date: CoreStructuredDate | null | undefined,
) => string;

export type DetailPlaceFormatter = (
  place: CoreStructuredPlace | null | undefined,
) => string;

/** 事件标题：`other` 优先展示自定义子类型，其余回退 2 字标签。 */
export function resolveEventTitle(
  type: string,
  subType?: string | null,
): string {
  if (type === "other") {
    const custom = typeof subType === "string" ? subType.trim() : "";
    if (custom) return custom;
  }
  return (
    (EVENT_TYPE_LABELS as Readonly<Record<string, string>>)[type] || "其他"
  );
}

/** 属性展示标签：非空自定义 label 优先，否则回退标准 2 字标签。 */
export function resolveAttributeLabel(
  kind?: string | null,
  label?: string | null,
): string {
  const trimmed = typeof label === "string" ? label.trim() : "";
  if (trimmed) return trimmed;
  return (
    (kind &&
      (ATTRIBUTE_KIND_LABELS as Readonly<Record<string, string>>)[kind]) ||
    "其他"
  );
}
