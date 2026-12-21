import {
  type BuildPersonTimelineContext,
  buildCoreEventTypeGroups,
  COUPLE_TIMELINE_TYPES,
  type CorePersonAttributeRow,
  type CoreStructuredDate,
  type CoreStructuredPlace,
  EVENT_TYPE_LABELS,
} from "./personDetail";

/**
 * 跨端人物详情投影、表单字典与编辑期错误分类纯模块（ADR-0085 / ADR-0091 / ADR-0093 / P3-1）：
 * 零 DOM / React / wx 运行时依赖，供 @yunpu/genealogy-core 与小程序 CJS 产物共用。
 */

export const SEX_LABELS: Record<string, string> = {
  male: "男",
  female: "女",
  unknown: "未知",
};

export const EDUCATION_LEVEL_OPTIONS: ReadonlyArray<string> = [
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

export const SECONDARY_NAME_LABELS: Record<string, string> = {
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

export interface InlineBasicInfoCategory {
  key: string;
  label: string;
  group: "name" | "attribute";
  code: string;
}

export const INLINE_BASIC_INFO_CATEGORIES: ReadonlyArray<InlineBasicInfoCategory> =
  [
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

export interface InlineEventTypeOption {
  code: string;
  label: string;
}

export interface InlineEventTypeGroup {
  label: string;
  options: ReadonlyArray<InlineEventTypeOption>;
}

/**
 * 小程序个人详情页事件分类（与 Web 同源，取「生命周期 / 个人经历」两组；
 * 编辑存量历史兼容事件时原地追加回显）。
 */
export function buildInlineEventTypeGroups(
  currentType?: string | null,
): InlineEventTypeGroup[] {
  const known =
    currentType && Object.keys(EVENT_TYPE_LABELS).includes(currentType)
      ? (currentType as keyof typeof EVENT_TYPE_LABELS)
      : "";
  return buildCoreEventTypeGroups({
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

export const INLINE_EVENT_TYPE_GROUPS: ReadonlyArray<InlineEventTypeGroup> =
  buildInlineEventTypeGroups();

export const INLINE_EVENT_TYPE_OPTIONS: ReadonlyArray<InlineEventTypeOption> =
  INLINE_EVENT_TYPE_GROUPS.flatMap((g) => g.options);

export { COUPLE_TIMELINE_TYPES as COUPLE_EVENT_TYPE_SET };

export interface EditorRelativeRoleOption {
  key: "father" | "mother" | "spouse" | "son" | "daughter";
  label: string;
  defaultSex: "male" | "female" | "unknown";
}

export const RELATIVE_ROLES: ReadonlyArray<EditorRelativeRoleOption> = [
  { key: "father", label: "父亲", defaultSex: "male" },
  { key: "mother", label: "母亲", defaultSex: "female" },
  { key: "spouse", label: "配偶", defaultSex: "unknown" },
  { key: "son", label: "儿子", defaultSex: "male" },
  { key: "daughter", label: "女儿", defaultSex: "female" },
];

export interface EditorSexOption {
  key: "male" | "female" | "unknown";
  label: string;
}

export const SEX_OPTIONS: ReadonlyArray<EditorSexOption> = [
  { key: "male", label: "男" },
  { key: "female", label: "女" },
  { key: "unknown", label: "未知" },
];

export interface EditorVitalSlot {
  hasValue: boolean;
  dateText: string;
  placeText: string;
  descText: string;
  eventId: string;
  rawDate: string;
  rawPlace: string;
  rawDesc: string;
}

export interface EditorDetailVitals {
  displayName: string;
  generationWordText: string;
  sexLabel: string;
  isLiving: boolean;
  birth: EditorVitalSlot;
  death: EditorVitalSlot;
  burial: EditorVitalSlot;
}

export interface EditorBasicInfoRow {
  id: string;
  rawId: string;
  rawKind: string;
  rawLabel: string;
  label: string;
  value: string;
  kind: "name" | "attribute";
}

export interface EditorPhotoRow {
  id: string;
  url: string;
  caption: string;
}

export interface EditorPersonFormState {
  displayName: string;
  surname: string;
  sex: string;
  isLiving: boolean;
  birthYear: string;
  deathYear: string;
  generationWord: string;
  relationTitle: string;
  biography: string;
}

export interface EditorLifeSummary {
  sexLabel: string;
  detailLifeText: string;
  detailAgeLabel: string;
}

export interface EditorDateParts {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

export interface EditorEventLike {
  id?: string | null;
  type?: string | null;
  description?: string | null;
  sortDate?: string | null;
  structuredDate?:
    | (CoreStructuredDate & {
        parts?: EditorDateParts | null;
        year?: number | null;
        month?: number | null;
        day?: number | null;
      })
    | null;
  structuredPlace?:
    | (CoreStructuredPlace & {
        province?: string | null;
        city?: string | null;
        district?: string | null;
      })
    | null;
}

export function extractEditorDateText(
  ev: EditorEventLike | null | undefined,
): string {
  if (!ev) return "";
  const sd = ev.structuredDate;
  if (sd && typeof sd === "object") {
    if (sd.originalText && String(sd.originalText).trim()) {
      return String(sd.originalText).trim();
    }
    const parts = (sd.parts && typeof sd.parts === "object" ? sd.parts : sd) as
      | EditorDateParts
      | undefined;
    if (parts && parts.year !== undefined && parts.year !== null) {
      const m = parts.month ? `-${String(parts.month).padStart(2, "0")}` : "";
      const d = parts.day ? `-${String(parts.day).padStart(2, "0")}` : "";
      return `${parts.year}${m}${d}`;
    }
  }
  if (ev.sortDate) return String(ev.sortDate).trim();
  return "";
}

export function extractEditorPlaceText(
  ev: EditorEventLike | null | undefined,
): string {
  if (!ev) return "";
  const sp = ev.structuredPlace;
  if (sp && typeof sp === "object") {
    if (sp.originalText && String(sp.originalText).trim()) {
      return String(sp.originalText).trim();
    }
    const parts = [sp.province, sp.city, sp.district].filter(Boolean);
    if (parts.length > 0) return parts.join("");
  }
  return "";
}

export function emptyDetailVitals(): EditorDetailVitals {
  const emptySlot = (): EditorVitalSlot => ({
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

export interface EditorPersonInput {
  id?: string;
  displayName?: string | null;
  surname?: string | null;
  sex?: string | null;
  isLiving?: boolean | null;
  birthYear?: number | null;
  deathYear?: number | null;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
  events?: ReadonlyArray<EditorEventLike | null | undefined> | null;
  names?: ReadonlyArray<{
    id?: string | null;
    isPrimary?: boolean | null;
    value?: string | null;
    kind?: string | null;
    type?: string | null;
    label?: string | null;
  } | null> | null;
  attributes?: ReadonlyArray<{
    id?: string | null;
    kind?: string | null;
    label?: string | null;
  } | null> | null;
  media?: ReadonlyArray<Record<string, unknown> | null> | null;
  photos?: ReadonlyArray<Record<string, unknown> | null> | null;
}

export function buildDetailVitals(
  person: EditorPersonInput | null | undefined,
  fullPerson?: EditorPersonInput | null,
): EditorDetailVitals {
  const base: EditorPersonInput = fullPerson || person || {};
  const events = Array.isArray(base.events) ? base.events : [];
  const findVital = (type: string) =>
    events.find((e) => e && e.type === type) || null;

  const formatVitalSlot = (
    ev: EditorEventLike | null,
    fallbackYear?: number | null,
  ): EditorVitalSlot => {
    const dateText =
      extractEditorDateText(ev) || (fallbackYear ? `${fallbackYear}年` : "");
    const placeText = extractEditorPlaceText(ev);
    const descText = String((ev && ev.description) || "").trim();
    return {
      hasValue: Boolean(dateText || placeText || descText),
      dateText,
      placeText,
      descText,
      eventId: (ev && ev.id) || "",
      rawDate:
        extractEditorDateText(ev) || (fallbackYear ? String(fallbackYear) : ""),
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
    displayName:
      String(base.displayName || (person && person.displayName) || "").trim() ||
      "未命名",
    generationWordText,
    sexLabel: (base.sex && SEX_LABELS[base.sex]) || "未知",
    isLiving,
    birth: formatVitalSlot(birthEv, base.birthYear),
    death: formatVitalSlot(deathEv, isLiving ? null : base.deathYear),
    burial: formatVitalSlot(burialEv, null),
  };
}

export function buildDetailLifeSummary(
  person: EditorPersonInput | null | undefined,
): EditorLifeSummary {
  const target = person || {};
  const lifeParts: string[] = [];
  if (target.birthYear) lifeParts.push(`${target.birthYear}年生`);
  if (target.deathYear) lifeParts.push(`${target.deathYear}年卒`);
  else if (target.isLiving === false) lifeParts.push("已故");
  else lifeParts.push("健在");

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
    sexLabel: (target.sex && SEX_LABELS[target.sex]) || "未知",
    detailLifeText: lifeParts.join(" · "),
    detailAgeLabel,
  };
}

export function buildUnifiedBasicInfoRows(
  fullPerson: EditorPersonInput | null | undefined,
  attributeRows:
    | ReadonlyArray<CorePersonAttributeRow | null | undefined>
    | null
    | undefined,
): EditorBasicInfoRow[] {
  const rows: EditorBasicInfoRow[] = [];
  const names =
    fullPerson && Array.isArray(fullPerson.names) ? fullPerson.names : [];
  names.forEach((item, idx) => {
    if (!item || item.isPrimary) return;
    const val = String(item.value || "").trim();
    if (!val) return;
    const nameKind = item.kind || item.type || "other";
    const label = SECONDARY_NAME_LABELS[nameKind] || "称谓";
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

  const rawAttrs =
    fullPerson && Array.isArray(fullPerson.attributes)
      ? fullPerson.attributes
      : [];
  const rawAttrById = new Map(
    rawAttrs
      .filter((a): a is NonNullable<typeof a> & { id: string } =>
        Boolean(a && a.id),
      )
      .map((a) => [a.id, a]),
  );
  const attrs = Array.isArray(attributeRows) ? attributeRows : [];
  attrs.forEach((attr, idx) => {
    if (!attr || !attr.value) return;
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

export function resolveEditorMediaUrl(
  keyOrUrl: unknown,
  mediaBaseUrl?: string | null,
): string {
  const raw = typeof keyOrUrl === "string" ? keyOrUrl.trim() : "";
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  const base =
    typeof mediaBaseUrl === "string" ? mediaBaseUrl.replace(/\/+$/, "") : "";
  if (raw.startsWith("/")) {
    const originMatch = base.match(/^(https?:\/\/[^/]+)/i);
    return originMatch ? `${originMatch[1]}${raw}` : "";
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return "";
  if (!base) return "";
  const fileName = raw.split("/").pop() || raw;
  return `${base}/${encodeURIComponent(fileName)}`;
}

export function buildDetailPhotoRows(
  fullPerson: EditorPersonInput | null | undefined,
  mediaItems: ReadonlyArray<Record<string, unknown> | null> | null | undefined,
  mediaBaseUrl?: string | null,
): EditorPhotoRow[] {
  const list =
    Array.isArray(mediaItems) && mediaItems.length > 0
      ? mediaItems
      : fullPerson && Array.isArray(fullPerson.media)
        ? fullPerson.media
        : fullPerson && Array.isArray(fullPerson.photos)
          ? fullPerson.photos
          : [];
  const rows: EditorPhotoRow[] = [];
  list.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const rawItem = item as Record<string, unknown>;
    const asset =
      rawItem.asset && typeof rawItem.asset === "object"
        ? (rawItem.asset as Record<string, unknown>)
        : rawItem;
    const link =
      rawItem.link && typeof rawItem.link === "object"
        ? (rawItem.link as Record<string, unknown>)
        : null;
    const url = resolveEditorMediaUrl(
      asset.url || asset.objectKey || asset.key || asset.fileName || "",
      mediaBaseUrl,
    );
    if (!url) return;
    const id = String(
      (link && link.id) || asset.id || rawItem.id || `photo:${idx}`,
    );
    const caption = String(
      (link && link.caption) ||
        asset.caption ||
        asset.title ||
        rawItem.caption ||
        rawItem.title ||
        "",
    ).trim();
    rows.push({ id, url, caption });
  });
  return rows;
}

export function enrichEditorTimelineFacts<TFact extends { id: string }>(
  facts: ReadonlyArray<TFact>,
  rawEvents:
    | ReadonlyArray<EditorEventLike | null | undefined>
    | null
    | undefined,
): Array<TFact & { editable: boolean; rawType: string }> {
  const events = Array.isArray(rawEvents) ? rawEvents : [];
  const rawEventById = new Map(
    events
      .filter((e): e is EditorEventLike & { id: string } => Boolean(e && e.id))
      .map((e) => [e.id, e]),
  );
  return facts.map((f) => {
    const rawEv = rawEventById.get(f.id) || null;
    const evType = (rawEv && rawEv.type) || "";
    const isCouple = COUPLE_TIMELINE_TYPES.has(evType);
    return {
      ...f,
      editable: Boolean(rawEv && !isCouple),
      rawType: evType,
    };
  });
}

export type EditorTimelineFactContext = BuildPersonTimelineContext;

export function emptyEditForm(): EditorPersonFormState {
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

export function emptyAddForm(): EditorPersonFormState {
  return {
    ...emptyEditForm(),
    sex: "male",
  };
}

export function toEditForm(
  person: EditorPersonInput | null | undefined,
): EditorPersonFormState {
  return {
    displayName: (person && person.displayName) || "",
    surname: (person && person.surname) || "",
    sex: (person && person.sex) || "unknown",
    isLiving: !person || person.isLiving !== false,
    birthYear:
      person && person.birthYear != null ? String(person.birthYear) : "",
    deathYear:
      person && person.deathYear != null ? String(person.deathYear) : "",
    generationWord: (person && person.generationWord) || "",
    relationTitle: (person && person.relationTitle) || "",
    biography: (person && person.biography) || "",
  };
}

export interface ApiErrorLike {
  code?: unknown;
  statusCode?: unknown;
  message?: unknown;
}

export function isUnauthorizedApiError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as ApiErrorLike;
  return e.code === "UNAUTHORIZED" || Number(e.statusCode) === 401;
}

export function isVersionConflictApiError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as ApiErrorLike;
  return e.code === "VERSION_CONFLICT" || Number(e.statusCode) === 409;
}
