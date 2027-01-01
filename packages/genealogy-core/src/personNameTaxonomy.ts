/**
 * 人物名号/称谓分类单一真相源（ADR-0160）：
 * 零 DOM / React / wx / 数据库依赖，供 @yunpu/genealogy-core、API GEDCOM、Web 与小程序共用。
 */

export type CorePersonNameKind =
  | "formal"
  | "common"
  | "aka"
  | "courtesy"
  | "art"
  | "milk"
  | "genealogy"
  | "title"
  | "posthumous"
  | "former"
  | "other";

export type PersonNameBioSlot =
  | "header"
  | "title"
  | "temple"
  | "posthumous"
  | "other";

export interface PersonNameKindSpec {
  readonly kind: CorePersonNameKind;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly bioSlot: PersonNameBioSlot;
  readonly stripPrefix?: string;
}

export const PERSON_NAME_KIND_SPECS: ReadonlyArray<PersonNameKindSpec> = [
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

export const PERSON_NAME_KIND_LABELS: Readonly<
  Record<CorePersonNameKind, string>
> = Object.fromEntries(
  PERSON_NAME_KIND_SPECS.map((spec) => [spec.kind, spec.label]),
) as Record<CorePersonNameKind, string>;

const SPEC_BY_KIND: ReadonlyMap<string, PersonNameKindSpec> = new Map(
  PERSON_NAME_KIND_SPECS.map((spec) => [spec.kind, spec]),
);

const LABEL_ENTRIES: Array<[string, CorePersonNameKind]> = [];
for (const spec of PERSON_NAME_KIND_SPECS) {
  LABEL_ENTRIES.push([spec.label, spec.kind]);
  for (const alias of spec.aliases) {
    LABEL_ENTRIES.push([alias, spec.kind]);
  }
}

export const LABEL_TO_PERSON_NAME_KIND: ReadonlyMap<
  string,
  CorePersonNameKind
> = new Map(LABEL_ENTRIES);

/** 将中文称谓/别名类型解析为底层 `CorePersonNameKind`。 */
export function resolvePersonNameKind(
  typeOrLabel?: string | null,
): CorePersonNameKind {
  const clean = typeof typeOrLabel === "string" ? typeOrLabel.trim() : "";
  if (!clean) return "other";
  return LABEL_TO_PERSON_NAME_KIND.get(clean) ?? "other";
}

/** 解析名号展示标签：优先非空自定义 `label`，否则回退标准中文名；若 `label` 为同类型历史别名（如 `title` 的「封号」），自动归一为标准中文名。 */
export function resolvePersonNameLabel(
  kind: string | null | undefined,
  label?: string | null,
): string {
  const spec = kind ? SPEC_BY_KIND.get(kind) : undefined;
  const custom = typeof label === "string" ? label.trim() : "";
  if (custom) {
    if (spec && spec.aliases.includes(custom)) {
      return spec.label;
    }
    return custom;
  }
  return spec?.label ?? "其他";
}

export interface ResolvedPersonNameSemantics {
  kind: CorePersonNameKind;
  displayType: string;
  fullName: string;
  bioSlot: PersonNameBioSlot;
  strippedValue: string;
}

const TEMPLE_LABELS: ReadonlySet<string> = new Set(["庙号", "尊号"]);
const COMMON_PREFIX_RE = /^(?:又名|常用名)[：:]?/;
const EXTRA_NAME_PREFIX_RE = /^(?:曾用名|乳名|谱名|别名|又名)[：:]?/;
const POSTHUMOUS_PREFIX_RE = /^谥号?/;

/**
 * 统一解析名号记录在行传/展示层的结构化语义，避免将 typed name 展平为中文后再正则反解。
 */
export function resolvePersonNameSemantics(item: {
  kind?: string | null;
  type?: string | null;
  label?: string | null;
  surname?: string | null;
  value?: string | null;
  name?: string | null;
}): ResolvedPersonNameSemantics | null {
  const fullName = [item.surname?.trim(), (item.value ?? item.name)?.trim()]
    .filter(Boolean)
    .join("");
  if (!fullName) return null;

  const rawType = item.type?.trim() || item.label?.trim() || "";
  const kind: CorePersonNameKind =
    item.kind && SPEC_BY_KIND.has(item.kind)
      ? (item.kind as CorePersonNameKind)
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
      strippedValue:
        fullName.replace(POSTHUMOUS_PREFIX_RE, "").trim() || fullName,
    };
  }
  if (
    kind === "former" ||
    kind === "milk" ||
    kind === "genealogy" ||
    kind === "aka"
  ) {
    return {
      kind,
      displayType,
      fullName,
      bioSlot: "other",
      strippedValue:
        fullName.replace(EXTRA_NAME_PREFIX_RE, "").trim() || fullName,
    };
  }
  return {
    kind,
    displayType,
    fullName,
    bioSlot: "other",
    strippedValue:
      displayType && displayType !== "其他"
        ? fullName.startsWith(displayType)
          ? fullName
          : `${displayType}${fullName}`
        : fullName,
  };
}
