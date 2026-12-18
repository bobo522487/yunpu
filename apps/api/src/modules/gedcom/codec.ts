import {
  type ApiRelationKind,
  type CoupleEventType,
  type GenealogyDateInput,
  GenealogyDateSchema,
  type GenealogyPlaceInput,
  GenealogyPlaceSchema,
  PERSON_NAME_KINDS,
  type PersonEventType,
  type PersonNameKind,
  type PersonSex,
  RELATION_KINDS,
  type VisibilityLevel,
} from "@yunpu/shared";

// ---- 导出输入模型（与数据库解耦的纯数据结构） ----

export interface GedcomExportLineage {
  name: string;
  surname?: string | null;
  hallName?: string | null;
  progenitor?: string | null;
}

export interface GedcomExportPersonName {
  kind: PersonNameKind;
  value: string;
  label?: string | null;
  isPrimary: boolean;
}

export interface GedcomExportEvent {
  type: PersonEventType;
  subType?: string | null;
  personId?: string | null;
  relationId?: string | null;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string | null;
  structuredPlace?: GenealogyPlaceInput | null;
  description?: string | null;
  metadata?: Record<string, unknown> | null;
  visibility?: VisibilityLevel | null;
  sortOrder?: number;
}

export interface GedcomExportPerson {
  id: string;
  surname?: string | null;
  displayName: string;
  sex: PersonSex;
  isLiving: boolean;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
  notes?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  names: GedcomExportPersonName[];
  events: GedcomExportEvent[];
}

export interface GedcomExportRelation {
  id: string;
  fromPersonId: string;
  toPersonId: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
  fromRoleLabel?: string | null;
  toRoleLabel?: string | null;
  sortOrder: number;
  notes?: string | null;
}

export interface GedcomExportBundle {
  lineage: GedcomExportLineage;
  persons: GedcomExportPerson[];
  relations: GedcomExportRelation[];
  coupleEvents: GedcomExportEvent[];
  exportedAt?: Date;
  /** 是否包含 editors_only 事件（开启时会输出 2 RESN CONFIDENTIAL，默认 false 裁剪） */
  includePrivate?: boolean;
}

// ---- 导入解析输出模型 ----

export interface GedcomImportPerson {
  xref: string;
  surname?: string;
  displayName: string;
  sex: PersonSex;
  isLiving: boolean;
  generationWord?: string;
  relationTitle?: string;
  biography?: string;
  notes?: string;
  birthYear?: number | null;
  deathYear?: number | null;
  names: Array<{
    kind: PersonNameKind;
    value: string;
    label?: string;
  }>;
  events: Array<{
    type: Exclude<PersonEventType, CoupleEventType>;
    subType?: string;
    structuredDate?: GenealogyDateInput | null;
    sortDate?: string;
    structuredPlace?: GenealogyPlaceInput | null;
    description?: string;
    metadata?: Record<string, unknown>;
    visibility?: VisibilityLevel;
    sortOrder: number;
  }>;
}

export interface GedcomImportRelation {
  fromXref: string;
  toXref: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
  sortOrder: number;
  notes?: string;
}

export interface GedcomImportCoupleEvent {
  husbandXref: string;
  wifeXref: string;
  type: CoupleEventType;
  subType?: string;
  structuredDate?: GenealogyDateInput | null;
  sortDate?: string;
  structuredPlace?: GenealogyPlaceInput | null;
  description?: string;
  metadata?: Record<string, unknown>;
  visibility?: VisibilityLevel;
  sortOrder: number;
}

export interface GedcomImportResult {
  surname?: string;
  persons: GedcomImportPerson[];
  relations: GedcomImportRelation[];
  coupleEvents: GedcomImportCoupleEvent[];
  warnings: string[];
  sourceVersion?: string;
}

// ---- 常量与映射表 ----

const GEDCOM_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

const GEDCOM_MONTH_INDEX = new Map<string, number>(
  GEDCOM_MONTHS.map((m, i) => [m, i + 1]),
);

const SCHMA_TAGS: ReadonlyArray<readonly [string, string]> = [
  ["_YUNPU_NAME_KIND", "https://yunpu.app/gedcom/v1/name-kind"],
  ["_YUNPU_PRIMARY", "https://yunpu.app/gedcom/v1/primary-parent"],
  ["_YUNPU_DATE", "https://yunpu.app/gedcom/v1/date"],
  ["_YUNPU_PLACE", "https://yunpu.app/gedcom/v1/place"],
];

const PARENT_RELATION_SET = new Set<ApiRelationKind>([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);

const SPOUSE_RELATION_SET = new Set<ApiRelationKind>(["spouse", "partner"]);

const NAME_KIND_SET = new Set<string>(PERSON_NAME_KINDS);
const RELATION_KIND_SET = new Set<string>(RELATION_KINDS);

const NAME_KIND_LABEL: Record<PersonNameKind, string> = {
  formal: "本名",
  common: "常用名",
  aka: "别名",
  courtesy: "字",
  art: "号",
  milk: "乳名",
  genealogy: "谱名",
  posthumous: "谥号",
  former: "曾用名",
  other: "其他",
};

const LABEL_TO_NAME_KIND = new Map<string, PersonNameKind>([
  ...Object.entries(NAME_KIND_LABEL).map(
    ([k, v]) => [v, k as PersonNameKind] as const,
  ),
  ["谥", "posthumous"],
  ["小字", "milk"],
  ["别名", "aka"],
  ["别称", "aka"],
  ["又名", "aka"],
  ["常用名（身份证名）", "common"],
  ["身份证名", "common"],
]);

const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]/;

// ---- 工具函数 ----

function escapeGedcomPayload(text: string): string {
  // GEDCOM 7.0 规范：仅当 payload 以 '@' 开头且不是 xref 指针时转义为 '@@'
  return text.startsWith("@") ? `@${text}` : text;
}

function unescapeGedcomPayload(text: string): string {
  return text.startsWith("@@") ? text.slice(1) : text;
}

function pushLine(
  lines: string[],
  level: number,
  tag: string,
  payload?: string,
  xref?: string,
): void {
  const parts: string[] = [String(level)];
  if (xref) parts.push(xref);
  parts.push(tag);
  if (payload !== undefined && payload !== "") {
    parts.push(payload);
  }
  lines.push(parts.join(" "));
}

function pushMultiline(
  lines: string[],
  level: number,
  tag: string,
  text: string,
): void {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const segments = normalized.split("\n");
  pushLine(lines, level, tag, escapeGedcomPayload(segments[0] ?? ""));
  for (let i = 1; i < segments.length; i += 1) {
    const seg = segments[i] ?? "";
    pushLine(lines, level + 1, "CONT", escapeGedcomPayload(seg));
  }
}

function formatGedcomToday(date: Date): string {
  const day = date.getUTCDate();
  const month = GEDCOM_MONTHS[date.getUTCMonth()] ?? "JAN";
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

function formatSexToGedcom(sex: PersonSex): string {
  switch (sex) {
    case "male":
      return "M";
    case "female":
      return "F";
    case "other":
      return "X";
    default:
      return "U";
  }
}

function parseSexFromGedcom(raw?: string): PersonSex {
  const v = (raw ?? "").trim().toUpperCase();
  if (v === "M") return "male";
  if (v === "F") return "female";
  if (v === "X") return "other";
  return "unknown";
}

function formatNameForGedcom(
  displayName: string,
  surname?: string | null,
): { full: string; surname?: string; given?: string } {
  const cleanDisplay = displayName.trim();
  const cleanSurname = surname?.trim() || "";
  if (!cleanSurname) {
    return { full: cleanDisplay || "无名氏" };
  }
  let given = cleanDisplay;
  if (cleanDisplay.startsWith(cleanSurname)) {
    given = cleanDisplay.slice(cleanSurname.length).trim();
  } else if (cleanDisplay.endsWith(` ${cleanSurname}`)) {
    given = cleanDisplay.slice(0, -cleanSurname.length).trim();
  }
  const full = given ? `${given} /${cleanSurname}/` : `/${cleanSurname}/`;
  return { full, surname: cleanSurname, given: given || undefined };
}

function parseGedcomName(
  rawValue: string,
  surnSub?: string,
  givnSub?: string,
): { displayName: string; surname?: string } {
  const match = rawValue.match(/^([^/]*)\/([^/]*)\/(.*)$/);
  let surname = surnSub?.trim() || "";
  let given = givnSub?.trim() || "";

  if (match) {
    const before = (match[1] ?? "").trim();
    const inside = (match[2] ?? "").trim();
    const after = (match[3] ?? "").trim();
    if (!surname && inside) surname = inside;
    if (!given) {
      given = [before, after].filter(Boolean).join(" ").trim();
    }
  } else if (!given) {
    given = rawValue.trim();
  }

  let displayName = "";
  if (surname && given) {
    const isCjk = CJK_RE.test(surname) || CJK_RE.test(given);
    displayName = isCjk ? `${surname}${given}` : `${given} ${surname}`;
  } else {
    displayName = surname || given || rawValue.replaceAll("/", "").trim();
  }

  return {
    displayName: displayName || "未命名",
    surname: surname || undefined,
  };
}

function formatGregorianParts(parts: {
  year: number;
  month?: number | null;
  day?: number | null;
}): string {
  const absYear = Math.abs(parts.year);
  const eraSuffix = parts.year < 0 ? " BCE" : "";
  if (
    typeof parts.month === "number" &&
    parts.month >= 1 &&
    parts.month <= 12
  ) {
    const monthStr = GEDCOM_MONTHS[parts.month - 1];
    if (typeof parts.day === "number" && parts.day >= 1 && parts.day <= 31) {
      return `${parts.day} ${monthStr} ${absYear}${eraSuffix}`;
    }
    return `${monthStr} ${absYear}${eraSuffix}`;
  }
  return `${absYear}${eraSuffix}`;
}

function formatDateToGedcom(date: GenealogyDateInput): {
  value?: string;
  phrase?: string;
} {
  if (date.kind === "phrase") {
    return { phrase: date.originalText };
  }
  if (date.kind === "range") {
    if (
      date.start.calendar === "gregorian" &&
      date.end.calendar === "gregorian" &&
      "year" in date.start.parts &&
      "year" in date.end.parts
    ) {
      const startStr = formatGregorianParts(date.start.parts);
      const endStr = formatGregorianParts(date.end.parts);
      return {
        value: `BET ${startStr} AND ${endStr}`,
        phrase: date.originalText ?? undefined,
      };
    }
    return { phrase: date.originalText ?? undefined };
  }

  // kind === "date"
  const prefix =
    date.qualifier === "about"
      ? "ABT "
      : date.qualifier === "before"
        ? "BEF "
        : date.qualifier === "after"
          ? "AFT "
          : "";

  if (date.calendar === "gregorian" && "year" in date.parts) {
    return {
      value: `${prefix}${formatGregorianParts(date.parts)}`,
      phrase: date.originalText ?? undefined,
    };
  }

  // 非公历（农历/年号/干支）：若 normalized.start 是 YYYY-MM-DD 则输出公历近似值，并始终用 PHRASE 保留原始中文文本
  const fallbackPhrase =
    date.originalText ||
    ("eraName" in date.parts
      ? `${date.parts.eraName}${date.parts.yearInEra}年`
      : "cycleYear" in date.parts
        ? `${date.parts.cycleYear}年`
        : "year" in date.parts
          ? `农历${date.parts.year}年`
          : undefined);

  if (date.normalized?.start) {
    const iso = date.normalized.start.match(
      /^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$/,
    );
    if (iso) {
      const year = Number(iso[1]);
      const month = iso[2] ? Number(iso[2]) : null;
      const day = iso[3] ? Number(iso[3]) : null;
      return {
        value: `${prefix}${formatGregorianParts({ year, month, day })}`,
        phrase: fallbackPhrase,
      };
    }
  }

  return { phrase: fallbackPhrase };
}

function parseSingleGedcomDate(
  raw: string,
): { year: number; month?: number; day?: number } | null {
  const cleaned = raw.trim().toUpperCase();
  const isBce = cleaned.endsWith(" BCE") || cleaned.endsWith(" BC");
  const core = cleaned.replace(/\s+(BCE|BC)$/, "").trim();

  // DD MMM YYYY
  const dmy = core.match(/^(\d{1,2})\s+([A-Z]{3})\s+(\d{1,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = GEDCOM_MONTH_INDEX.get(dmy[2] ?? "");
    const year = Number(dmy[3]) * (isBce ? -1 : 1);
    if (month && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  // MMM YYYY
  const my = core.match(/^([A-Z]{3})\s+(\d{1,4})$/);
  if (my) {
    const month = GEDCOM_MONTH_INDEX.get(my[1] ?? "");
    const year = Number(my[2]) * (isBce ? -1 : 1);
    if (month) {
      return { year, month };
    }
  }

  // YYYY
  const y = core.match(/^(\d{1,4})$/);
  if (y) {
    const year = Number(y[1]) * (isBce ? -1 : 1);
    return { year };
  }

  return null;
}

function parseGedcomDateToStructured(
  rawDate?: string,
  phrase?: string,
  yunpuDateJson?: string,
): GenealogyDateInput | null {
  if (yunpuDateJson) {
    try {
      const parsed = GenealogyDateSchema.safeParse(JSON.parse(yunpuDateJson));
      if (parsed.success) return parsed.data;
    } catch {
      // 忽略损坏的扩展 JSON，回退标准解析
    }
  }

  const trimmed = (rawDate ?? "").trim();
  if (!trimmed) {
    return phrase?.trim()
      ? { schemaVersion: 1, kind: "phrase", originalText: phrase.trim() }
      : null;
  }

  // BET <d1> AND <d2>
  const betMatch = trimmed.match(/^BET\s+(.+?)\s+AND\s+(.+)$/i);
  if (betMatch) {
    const start = parseSingleGedcomDate(betMatch[1] ?? "");
    const end = parseSingleGedcomDate(betMatch[2] ?? "");
    if (start && end) {
      return {
        schemaVersion: 1,
        kind: "range",
        start: {
          calendar: "gregorian",
          precision: start.day ? "day" : start.month ? "month" : "year",
          parts: start,
        },
        end: {
          calendar: "gregorian",
          precision: end.day ? "day" : end.month ? "month" : "year",
          parts: end,
        },
        originalText: phrase?.trim() || trimmed,
      };
    }
  }

  let qualifier: "exact" | "about" | "before" | "after" = "exact";
  let dateBody = trimmed;
  const qualMatch = trimmed.match(/^(ABT|EST|CAL|BEF|AFT)\s+(.+)$/i);
  if (qualMatch) {
    const q = (qualMatch[1] ?? "").toUpperCase();
    dateBody = qualMatch[2] ?? "";
    if (q === "ABT" || q === "EST" || q === "CAL") qualifier = "about";
    else if (q === "BEF") qualifier = "before";
    else if (q === "AFT") qualifier = "after";
  }

  const single = parseSingleGedcomDate(dateBody);
  if (single) {
    return {
      schemaVersion: 1,
      kind: "date",
      calendar: "gregorian",
      qualifier,
      precision: single.day ? "day" : single.month ? "month" : "year",
      parts: single,
      originalText: phrase?.trim() || null,
    };
  }

  // 回退为 phrase
  const text = phrase?.trim() || trimmed;
  return text ? { schemaVersion: 1, kind: "phrase", originalText: text } : null;
}

function formatPlaceToGedcom(place: GenealogyPlaceInput): string {
  if (place.originalText?.trim()) {
    return place.originalText.trim();
  }
  const parts = [
    place.country,
    place.province,
    place.city,
    place.district,
  ].filter((p): p is string => Boolean(p?.trim()));
  return parts.join(", ");
}

function parseGedcomPlaceToStructured(
  rawPlace?: string,
  yunpuPlaceJson?: string,
): GenealogyPlaceInput | null {
  if (yunpuPlaceJson) {
    try {
      const parsed = GenealogyPlaceSchema.safeParse(JSON.parse(yunpuPlaceJson));
      if (parsed.success) return parsed.data;
    } catch {
      // 忽略损坏扩展 JSON
    }
  }
  const text = (rawPlace ?? "").trim();
  if (!text) return null;
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
  };
}

function mapEventTypeToGedcomTag(type: PersonEventType): string {
  switch (type) {
    case "birth":
      return "BIRT";
    case "death":
      return "DEAT";
    case "burial":
      return "BURI";
    case "cremation":
      return "CREM";
    case "adoption":
      return "ADOP";
    case "education":
      return "EDUC";
    case "graduation":
      return "GRAD";
    case "career":
      return "OCCU";
    case "retirement":
      return "RETI";
    case "residence":
      return "RESI";
    case "emigration":
      return "EMIG";
    case "immigration":
      return "IMMI";
    case "engagement":
      return "ENGA";
    case "marriage":
      return "MARR";
    case "divorce":
      return "DIV";
    case "annulment":
      return "ANUL";
    default:
      return "EVEN";
  }
}

function mapGedcomTagToPersonEventType(
  tag: string,
): Exclude<PersonEventType, CoupleEventType> | null {
  switch (tag) {
    case "BIRT":
      return "birth";
    case "DEAT":
      return "death";
    case "BURI":
      return "burial";
    case "CREM":
      return "cremation";
    case "ADOP":
      return "adoption";
    case "BAPM":
    case "CHR":
      return "other";
    case "EDUC":
      return "education";
    case "GRAD":
      return "graduation";
    case "OCCU":
      return "career";
    case "RETI":
      return "retirement";
    case "RESI":
      return "residence";
    case "EMIG":
      return "emigration";
    case "IMMI":
      return "immigration";
    case "CENS":
    case "WILL":
      return "other";
    case "EVEN":
      return "other";
    default:
      return null;
  }
}

function mapGedcomTagToCoupleEventType(tag: string): CoupleEventType | null {
  switch (tag) {
    case "ENGA":
      return "engagement";
    case "MARR":
      return "marriage";
    case "DIV":
      return "divorce";
    case "ANUL":
      return "annulment";
    default:
      return null;
  }
}

function formatIsoDateToGedcomSdate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const mon = GEDCOM_MONTHS[month - 1];
  if (!mon || day < 1 || day > 31) return null;
  return `${day} ${mon} ${year}`;
}

function parseGedcomSdateToIso(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  const m = /^(\d{1,2})\s+([A-Z]{3})\s+(\d{4})$/.exec(raw.trim().toUpperCase());
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = GEDCOM_MONTH_INDEX.get(m[2]);
  const year = Number(m[3]);
  if (!month || day < 1 || day > 31) return undefined;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function mapRelationKindToPedi(kind: ApiRelationKind): string {
  switch (kind) {
    case "biological_parent":
      return "BIRTH";
    case "adoptive_parent":
    case "ritual_heir":
      return "ADOPTED";
    case "foster_parent":
      return "FOSTER";
    default:
      return "OTHER";
  }
}

function mapRelationKindToPediPhrase(
  kind: ApiRelationKind,
): string | undefined {
  if (kind === "ritual_heir") return "承嗣";
  if (kind === "step_parent") return "继亲";
  return undefined;
}

function mapPediToRelationKind(
  pedi?: string,
  pediPhrase?: string,
  yunpuKind?: string,
): ApiRelationKind {
  if (
    yunpuKind &&
    RELATION_KIND_SET.has(yunpuKind) &&
    PARENT_RELATION_SET.has(yunpuKind as ApiRelationKind)
  ) {
    return yunpuKind as ApiRelationKind;
  }
  const phrase = (pediPhrase ?? "").trim();
  if (phrase === "承嗣" || phrase === "立嗣" || phrase === "过继") {
    return "ritual_heir";
  }
  if (phrase === "继亲") {
    return "step_parent";
  }
  const p = (pedi ?? "").trim().toUpperCase();
  if (p === "ADOPTED") return "adoptive_parent";
  if (p === "FOSTER") return "foster_parent";
  return "biological_parent";
}

function needsExtensionDate(date: GenealogyDateInput): boolean {
  if (date.kind === "range") return true;
  if (date.kind === "date" && date.calendar !== "gregorian") return true;
  return false;
}

function needsExtensionPlace(place: GenealogyPlaceInput): boolean {
  return Boolean(
    place.countryCode?.trim() ||
      place.provinceCode?.trim() ||
      place.cityCode?.trim() ||
      place.districtCode?.trim(),
  );
}

const COUPLE_EVENT_SET = new Set<string>([
  "engagement",
  "marriage",
  "divorce",
  "annulment",
]);

function sortExportEvents(events: GedcomExportEvent[]): GedcomExportEvent[] {
  return [...events].sort((a, b) => {
    const da = a.sortDate?.trim() || "";
    const db = b.sortDate?.trim() || "";
    if (da && db && da !== db) return da.localeCompare(db);
    if (da && !db) return -1;
    if (!da && db) return 1;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

function writeEventSubtree(
  lines: string[],
  level: number,
  ev: GedcomExportEvent,
  usedExtTags: Set<string>,
  includePrivate = false,
): void {
  const tag = mapEventTypeToGedcomTag(ev.type);
  // 隐私裁剪：editors_only 事件默认不导出；显式 includePrivate 时带 2 RESN CONFIDENTIAL
  if (ev.visibility === "editors_only" && !includePrivate) return;

  const hasPayload =
    ev.subType ||
    ev.structuredDate ||
    ev.sortDate ||
    ev.structuredPlace ||
    ev.description ||
    (ev.metadata && Object.keys(ev.metadata).length > 0);

  pushLine(lines, level, tag, !hasPayload && tag === "DEAT" ? "Y" : undefined);

  const resolvedSubType =
    ev.subType?.trim() ||
    (ev.type === "degree"
      ? "学位"
      : ev.type === "military_service"
        ? "兵役"
        : "");
  if (resolvedSubType) {
    pushLine(lines, level + 1, "TYPE", escapeGedcomPayload(resolvedSubType));
  }

  if (ev.structuredDate) {
    const formatted = formatDateToGedcom(ev.structuredDate);
    if (formatted.value || formatted.phrase) {
      pushLine(
        lines,
        level + 1,
        "DATE",
        formatted.value ? escapeGedcomPayload(formatted.value) : undefined,
      );
      if (formatted.phrase) {
        pushLine(
          lines,
          level + 2,
          "PHRASE",
          escapeGedcomPayload(formatted.phrase),
        );
      }
      if (needsExtensionDate(ev.structuredDate)) {
        usedExtTags.add("_YUNPU_DATE");
        pushLine(
          lines,
          level + 2,
          "_YUNPU_DATE",
          JSON.stringify(ev.structuredDate),
        );
      }
    }
  }

  if (ev.structuredPlace) {
    const placeText = formatPlaceToGedcom(ev.structuredPlace);
    if (placeText) {
      pushLine(lines, level + 1, "PLAC", escapeGedcomPayload(placeText));
      if (needsExtensionPlace(ev.structuredPlace)) {
        usedExtTags.add("_YUNPU_PLACE");
        pushLine(
          lines,
          level + 2,
          "_YUNPU_PLACE",
          JSON.stringify(ev.structuredPlace),
        );
      }
    }
  }

  if (ev.sortDate) {
    const sdate = formatIsoDateToGedcomSdate(ev.sortDate);
    if (sdate) {
      pushLine(lines, level + 1, "SDATE", sdate);
    }
  }

  if (ev.metadata) {
    const cause =
      typeof ev.metadata.cause === "string" ? ev.metadata.cause.trim() : "";
    if (cause) {
      pushLine(lines, level + 1, "CAUS", escapeGedcomPayload(cause));
    }
    const agency =
      typeof ev.metadata.agency === "string" ? ev.metadata.agency.trim() : "";
    if (agency) {
      pushLine(lines, level + 1, "AGNC", escapeGedcomPayload(agency));
    }
    const rawAge = ev.metadata.age ?? ev.metadata.manualAge;
    if (typeof rawAge === "number" && Number.isInteger(rawAge)) {
      pushLine(lines, level + 1, "AGE", `${rawAge}y`);
    } else if (typeof rawAge === "string" && rawAge.trim()) {
      pushLine(lines, level + 1, "AGE", escapeGedcomPayload(rawAge.trim()));
    }
  }

  if (ev.visibility === "editors_only" && includePrivate) {
    pushLine(lines, level + 1, "RESN", "CONFIDENTIAL");
  }

  if (ev.description?.trim()) {
    pushMultiline(lines, level + 1, "NOTE", ev.description.trim());
  }
}

// ---- 导出：序列化为 GEDCOM 7.0 文本 ----

export function serializeGedcomV7(bundle: GedcomExportBundle): string {
  const headLines: string[] = [];
  const lines: string[] = [];
  const usedExtTags = new Set<string>();
  const exportedAt = bundle.exportedAt ?? new Date();

  // 2. 构建人物 xref 索引
  const personById = new Map<string, GedcomExportPerson>(
    bundle.persons.map((p) => [p.id, p]),
  );
  const personXref = new Map<string, string>();
  bundle.persons.forEach((p, idx) => {
    personXref.set(p.id, `@I${idx + 1}@`);
  });

  // 3. 构建 FAM 记录：配偶对 FAM + 单亲 FAM
  interface FamBuilder {
    xref: string;
    relationId?: string;
    husbId?: string;
    wifeId?: string;
    children: Array<{
      personId: string;
      kind: ApiRelationKind;
      isPrimary: boolean;
      sortOrder: number;
    }>;
    events: GedcomExportEvent[];
    notes?: string;
  }

  const fams: FamBuilder[] = [];
  const spouseFamByPair = new Map<string, FamBuilder>();
  const famsBySpouse = new Map<string, string[]>();
  const famcByChild = new Map<
    string,
    Array<{ famXref: string; kind: ApiRelationKind; isPrimary: boolean }>
  >();

  const pairKey = (a: string, b: string) =>
    a < b ? `${a}::${b}` : `${b}::${a}`;

  const coupleEventsByRelationId = new Map<string, GedcomExportEvent[]>();
  for (const ev of bundle.coupleEvents) {
    if (!ev.relationId) continue;
    const list = coupleEventsByRelationId.get(ev.relationId) ?? [];
    list.push(ev);
    coupleEventsByRelationId.set(ev.relationId, list);
  }

  // 先为每条配偶/伴侣关系建立 FAM
  for (const rel of bundle.relations) {
    if (!SPOUSE_RELATION_SET.has(rel.kind)) continue;
    const pA = personById.get(rel.fromPersonId);
    const pB = personById.get(rel.toPersonId);
    if (!pA || !pB) continue;

    let husbId = pA.id;
    let wifeId = pB.id;
    if (pA.sex === "female" && pB.sex !== "female") {
      husbId = pB.id;
      wifeId = pA.id;
    }

    const xref = `@F${fams.length + 1}@`;
    const fam: FamBuilder = {
      xref,
      relationId: rel.id,
      husbId,
      wifeId,
      children: [],
      events: coupleEventsByRelationId.get(rel.id) ?? [],
      notes: rel.notes ?? undefined,
    };
    fams.push(fam);
    spouseFamByPair.set(pairKey(pA.id, pB.id), fam);

    for (const sid of [husbId, wifeId]) {
      const list = famsBySpouse.get(sid) ?? [];
      list.push(xref);
      famsBySpouse.set(sid, list);
    }
  }

  // 按 child 分组亲子边
  const parentRelsByChild = new Map<string, GedcomExportRelation[]>();
  for (const rel of bundle.relations) {
    if (!PARENT_RELATION_SET.has(rel.kind)) continue;
    if (!personById.has(rel.fromPersonId) || !personById.has(rel.toPersonId)) {
      continue;
    }
    const list = parentRelsByChild.get(rel.toPersonId) ?? [];
    list.push(rel);
    parentRelsByChild.set(rel.toPersonId, list);
  }

  const singleParentFamByParentId = new Map<string, FamBuilder>();

  for (const [childId, parentRels] of parentRelsByChild.entries()) {
    const usedParentIds = new Set<string>();

    // 若子女的两位亲代在 spouseFamByPair 中配对且关系类型一致，合并挂入该夫妻 FAM
    for (let i = 0; i < parentRels.length; i += 1) {
      const r1 = parentRels[i];
      if (!r1) continue;
      if (usedParentIds.has(r1.fromPersonId)) continue;

      let matchedPartner: GedcomExportRelation | null = null;
      let matchedFam: FamBuilder | null = null;
      for (let j = i + 1; j < parentRels.length; j += 1) {
        const r2 = parentRels[j];
        if (!r2) continue;
        if (usedParentIds.has(r2.fromPersonId)) continue;
        const fam = spouseFamByPair.get(
          pairKey(r1.fromPersonId, r2.fromPersonId),
        );
        if (fam && r1.kind === r2.kind) {
          matchedPartner = r2;
          matchedFam = fam;
          break;
        }
      }

      if (matchedPartner && matchedFam) {
        usedParentIds.add(r1.fromPersonId);
        usedParentIds.add(matchedPartner.fromPersonId);
        const isPrimary = r1.isPrimary || matchedPartner.isPrimary;
        const sortOrder = Math.min(r1.sortOrder, matchedPartner.sortOrder);
        matchedFam.children.push({
          personId: childId,
          kind: r1.kind,
          isPrimary,
          sortOrder,
        });
        const links = famcByChild.get(childId) ?? [];
        links.push({ famXref: matchedFam.xref, kind: r1.kind, isPrimary });
        famcByChild.set(childId, links);
      } else {
        usedParentIds.add(r1.fromPersonId);
        let fam = singleParentFamByParentId.get(r1.fromPersonId);
        if (!fam) {
          const parent = personById.get(r1.fromPersonId);
          if (!parent) continue;
          const xref = `@F${fams.length + 1}@`;
          fam = {
            xref,
            husbId: parent.sex === "female" ? undefined : parent.id,
            wifeId: parent.sex === "female" ? parent.id : undefined,
            children: [],
            events: [],
          };
          fams.push(fam);
          singleParentFamByParentId.set(r1.fromPersonId, fam);
          const list = famsBySpouse.get(parent.id) ?? [];
          list.push(xref);
          famsBySpouse.set(parent.id, list);
        }
        fam.children.push({
          personId: childId,
          kind: r1.kind,
          isPrimary: r1.isPrimary,
          sortOrder: r1.sortOrder,
        });
        const links = famcByChild.get(childId) ?? [];
        links.push({
          famXref: fam.xref,
          kind: r1.kind,
          isPrimary: r1.isPrimary,
        });
        famcByChild.set(childId, links);
      }
    }
  }

  // 4. 输出 INDI 记录
  for (const p of bundle.persons) {
    const xref = personXref.get(p.id);
    if (!xref) continue;
    pushLine(lines, 0, "INDI", undefined, xref);

    // 主名
    const primaryNameRecord = p.names.find((n) => n.isPrimary);
    const primaryNameFormatted = formatNameForGedcom(
      primaryNameRecord?.value || p.displayName,
      p.surname,
    );
    pushLine(lines, 1, "NAME", escapeGedcomPayload(primaryNameFormatted.full));
    if (primaryNameFormatted.surname) {
      pushLine(
        lines,
        2,
        "SURN",
        escapeGedcomPayload(primaryNameFormatted.surname),
      );
    }
    if (primaryNameFormatted.given) {
      pushLine(
        lines,
        2,
        "GIVN",
        escapeGedcomPayload(primaryNameFormatted.given),
      );
    }
    if (primaryNameRecord && primaryNameRecord.kind !== "formal") {
      usedExtTags.add("_YUNPU_NAME_KIND");
      pushLine(lines, 2, "_YUNPU_NAME_KIND", primaryNameRecord.kind);
    }

    // 其他别名
    for (const alias of p.names) {
      if (alias.isPrimary) continue;
      if (!alias.value.trim()) continue;
      pushLine(lines, 1, "NAME", escapeGedcomPayload(alias.value.trim()));
      const gedType = alias.kind === "milk" ? "BIRTH" : "AKA";
      pushLine(lines, 2, "TYPE", gedType);
      const phrase = alias.label?.trim() || NAME_KIND_LABEL[alias.kind];
      if (phrase) {
        pushLine(lines, 3, "PHRASE", escapeGedcomPayload(phrase));
      }
      if (
        alias.kind !== "other" &&
        alias.kind !== "milk" &&
        LABEL_TO_NAME_KIND.get(phrase) !== alias.kind
      ) {
        usedExtTags.add("_YUNPU_NAME_KIND");
        pushLine(lines, 2, "_YUNPU_NAME_KIND", alias.kind);
      }
    }

    pushLine(lines, 1, "SEX", formatSexToGedcom(p.sex));

    if (p.generationWord?.trim()) {
      pushLine(lines, 1, "FACT", escapeGedcomPayload(p.generationWord.trim()));
      pushLine(lines, 2, "TYPE", "字辈");
    }
    if (p.relationTitle?.trim()) {
      pushLine(lines, 1, "TITL", escapeGedcomPayload(p.relationTitle.trim()));
    }

    // 个人事件（优先按 sortDate 排序，回退 sortOrder）
    let hasDeathEvent = false;
    for (const ev of sortExportEvents(p.events)) {
      if (COUPLE_EVENT_SET.has(ev.type)) continue;
      if (ev.type === "death") hasDeathEvent = true;
      writeEventSubtree(lines, 1, ev, usedExtTags, bundle.includePrivate);
    }

    // 无死亡事件但标记已故：按 GEDCOM 7.0 输出 1 DEAT Y
    if (!p.isLiving && !hasDeathEvent) {
      pushLine(lines, 1, "DEAT", "Y");
      if (typeof p.deathYear === "number") {
        pushLine(lines, 2, "DATE", String(p.deathYear));
      }
    }

    // 传记（首条标准 NOTE）
    if (p.biography?.trim()) {
      pushMultiline(lines, 1, "NOTE", p.biography.trim());
    }

    // 备注
    if (p.notes?.trim()) {
      pushMultiline(lines, 1, "NOTE", p.notes.trim());
    }

    // FAMS / FAMC
    for (const famXref of famsBySpouse.get(p.id) ?? []) {
      pushLine(lines, 1, "FAMS", famXref);
    }
    const famcLinks = [...(famcByChild.get(p.id) ?? [])].sort(
      (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
    );
    for (const link of famcLinks) {
      pushLine(lines, 1, "FAMC", link.famXref);
      pushLine(lines, 2, "PEDI", mapRelationKindToPedi(link.kind));
      const pediPhrase = mapRelationKindToPediPhrase(link.kind);
      if (pediPhrase) {
        pushLine(lines, 3, "PHRASE", pediPhrase);
      }
      if (link.isPrimary && famcLinks.length > 1) {
        usedExtTags.add("_YUNPU_PRIMARY");
        pushLine(lines, 2, "_YUNPU_PRIMARY", "Y");
      }
    }
  }

  // 5. 输出 FAM 记录
  for (const fam of fams) {
    pushLine(lines, 0, "FAM", undefined, fam.xref);
    const husbXref = fam.husbId ? personXref.get(fam.husbId) : undefined;
    if (husbXref) {
      pushLine(lines, 1, "HUSB", husbXref);
    }
    const wifeXref = fam.wifeId ? personXref.get(fam.wifeId) : undefined;
    if (wifeXref) {
      pushLine(lines, 1, "WIFE", wifeXref);
    }

    const sortedChildren = [...fam.children].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
    for (const ch of sortedChildren) {
      const childXref = personXref.get(ch.personId);
      if (childXref) {
        pushLine(lines, 1, "CHIL", childXref);
      }
    }

    for (const ev of sortExportEvents(fam.events)) {
      writeEventSubtree(lines, 1, ev, usedExtTags, bundle.includePrivate);
    }

    if (fam.notes?.trim()) {
      pushMultiline(lines, 1, "NOTE", fam.notes.trim());
    }
  }

  // 6. TRLR
  pushLine(lines, 0, "TRLR");

  pushLine(headLines, 0, "HEAD");
  pushLine(headLines, 1, "GEDC");
  pushLine(headLines, 2, "VERS", "7.0");
  pushLine(headLines, 1, "SOUR", "Yunpu");
  pushLine(headLines, 2, "NAME", "云谱 Yunpu");
  pushLine(headLines, 2, "VERS", "1.0");
  pushLine(headLines, 1, "LANG", "zh-Hans");
  pushLine(headLines, 1, "DATE", formatGedcomToday(exportedAt));
  if (usedExtTags.size > 0) {
    pushLine(headLines, 1, "SCHMA");
    for (const [extTag, uri] of SCHMA_TAGS) {
      if (usedExtTags.has(extTag)) {
        pushLine(headLines, 2, "TAG", `${extTag} ${uri}`);
      }
    }
  }

  return `\uFEFF${[...headLines, ...lines].join("\n")}\n`;
}

// ---- 解析：GEDCOM 7.0（兼顾 5.5.1 容错） ----

interface GedcomNode {
  level: number;
  xref?: string;
  tag: string;
  value: string;
  lineNumber: number;
  children: GedcomNode[];
}

function parseGedcomTree(rawText: string, warnings: string[]): GedcomNode[] {
  const cleaned = rawText.replace(/^\uFEFF/, "");
  const rawLines = cleaned.split(/\r\n|\n|\r/);
  const roots: GedcomNode[] = [];
  const stack: GedcomNode[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i] ?? "";
    if (!line.trim()) continue;

    const match = line.match(
      /^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/,
    );
    if (!match) {
      warnings.push(`第 ${i + 1} 行格式无法识别，已跳过`);
      continue;
    }

    const level = Number(match[1]);
    const xref = match[2];
    const tag = (match[3] ?? "").toUpperCase();
    const rawValue = match[4] ?? "";
    const value = unescapeGedcomPayload(rawValue);

    const node: GedcomNode = {
      level,
      xref,
      tag,
      value,
      lineNumber: i + 1,
      children: [],
    };

    if (level === 0) {
      roots.push(node);
      stack.length = 0;
      stack.push(node);
      continue;
    }

    while (
      stack.length > 0 &&
      (stack[stack.length - 1]?.level ?? -1) >= level
    ) {
      stack.pop();
    }

    const parent = stack[stack.length - 1];
    if (!parent) {
      warnings.push(`第 ${i + 1} 行层级异常（缺少父级），已跳过`);
      continue;
    }

    // 处理多行续行：CONT（GEDCOM 7.0 & 5.5）与 CONC（兼容 5.5.1）
    if (tag === "CONT") {
      parent.value = `${parent.value}\n${value}`;
      continue;
    }
    if (tag === "CONC") {
      parent.value = `${parent.value}${value}`;
      continue;
    }

    parent.children.push(node);
    stack.push(node);
  }

  return roots;
}

function findChild(node: GedcomNode, tag: string): GedcomNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function findChildren(node: GedcomNode, tag: string): GedcomNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function extractYearFromStructuredDate(
  date: GenealogyDateInput | null | undefined,
): number | null {
  if (!date) return null;
  if (date.kind === "date" && "year" in date.parts) {
    return date.parts.year;
  }
  if (date.kind === "range" && "year" in date.start.parts) {
    return date.start.parts.year;
  }
  return null;
}

function parseEventNode(
  node: GedcomNode,
  snoteMap: Map<string, string>,
): {
  subType?: string;
  structuredDate: GenealogyDateInput | null;
  sortDate?: string;
  structuredPlace: GenealogyPlaceInput | null;
  description?: string;
  metadata?: Record<string, unknown>;
  visibility?: VisibilityLevel;
} {
  const dateNode = findChild(node, "DATE");
  const datePhrase = dateNode
    ? findChild(dateNode, "PHRASE")?.value
    : undefined;
  const yunpuDate = dateNode
    ? findChild(dateNode, "_YUNPU_DATE")?.value
    : undefined;
  const structuredDate = parseGedcomDateToStructured(
    dateNode?.value,
    datePhrase,
    yunpuDate,
  );

  const placeNode = findChild(node, "PLAC");
  const yunpuPlace = placeNode
    ? findChild(placeNode, "_YUNPU_PLACE")?.value
    : undefined;
  const structuredPlace = parseGedcomPlaceToStructured(
    placeNode?.value,
    yunpuPlace,
  );

  const noteTexts = findChildren(node, "NOTE")
    .map((n) => resolveNoteValue(n.value, snoteMap))
    .filter(Boolean);
  const subType = findChild(node, "TYPE")?.value.trim() || undefined;
  const sortDate = parseGedcomSdateToIso(findChild(node, "SDATE")?.value);
  const resnRaw = findChild(node, "RESN")?.value.trim().toUpperCase() ?? "";
  const visibility: VisibilityLevel | undefined =
    resnRaw.includes("CONFIDENTIAL") || resnRaw.includes("PRIVACY")
      ? "editors_only"
      : undefined;

  const descriptionParts = [
    node.value && node.value.toUpperCase() !== "Y" ? node.value.trim() : "",
    ...noteTexts,
  ].filter(Boolean);
  const description = descriptionParts.join("\n").trim() || undefined;

  const cause = findChild(node, "CAUS")?.value.trim();
  const agency = findChild(node, "AGNC")?.value.trim();
  const ageTag =
    findChild(node, "AGE")?.value.trim() ??
    findChild(node, "_YUNPU_DEATH_AGE")?.value.trim();

  let metadata: Record<string, unknown> | undefined;
  if (cause || agency || ageTag) {
    metadata = {};
    if (cause) metadata.cause = cause;
    if (agency) metadata.agency = agency;
    if (ageTag) {
      const yearsMatch = /^(\d+)y?$/i.exec(ageTag);
      const ageNum = yearsMatch ? Number(yearsMatch[1]) : NaN;
      if (Number.isInteger(ageNum) && ageNum >= 0 && ageNum <= 200) {
        metadata.age = `${ageNum}y`;
        if (node.tag === "DEAT") {
          metadata.manualAge = ageNum;
        }
      } else {
        metadata.age = ageTag;
      }
    }
  }

  return {
    subType,
    structuredDate,
    sortDate,
    structuredPlace,
    description,
    metadata,
    visibility,
  };
}

function resolveNoteValue(raw: string, snoteMap: Map<string, string>): string {
  const trimmed = raw.trim();
  if (/^@[^@\s]+@$/.test(trimmed)) {
    return snoteMap.get(trimmed) ?? "";
  }
  return trimmed;
}

export function parseGedcomV7(rawText: string): GedcomImportResult {
  const warnings: string[] = [];
  const roots = parseGedcomTree(rawText, warnings);

  // 收集共享注释（SNOTE / 5.5 顶层 NOTE）
  const snoteMap = new Map<string, string>();
  for (const r of roots) {
    if ((r.tag === "SNOTE" || r.tag === "NOTE") && r.xref) {
      snoteMap.set(r.xref, r.value.trim());
    }
  }

  // 解析 HEAD
  const head = roots.find((r) => r.tag === "HEAD");
  const sourceVersion = head
    ? findChild(findChild(head, "GEDC") ?? head, "VERS")?.value.trim()
    : undefined;

  // 解析 INDI
  const persons: GedcomImportPerson[] = [];
  const personByXref = new Map<string, GedcomImportPerson>();
  const famcMetaByChildAndFam = new Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean }
  >();

  for (const node of roots) {
    if (node.tag !== "INDI") continue;
    const xref = node.xref;
    if (!xref) {
      warnings.push(`第 ${node.lineNumber} 行 INDI 缺少标识，已跳过`);
      continue;
    }

    const nameNodes = findChildren(node, "NAME");
    let displayName = "未命名";
    let surname: string | undefined;
    const aliases: GedcomImportPerson["names"] = [];

    if (nameNodes.length > 0) {
      const primaryNode = nameNodes[0];
      if (primaryNode) {
        const parsedPrimary = parseGedcomName(
          primaryNode.value,
          findChild(primaryNode, "SURN")?.value,
          findChild(primaryNode, "GIVN")?.value,
        );
        displayName = parsedPrimary.displayName;
        surname = parsedPrimary.surname;
      }
      for (let i = 1; i < nameNodes.length; i += 1) {
        const aliasNode = nameNodes[i];
        if (!aliasNode) continue;
        const parsedAlias = parseGedcomName(
          aliasNode.value,
          findChild(aliasNode, "SURN")?.value,
          findChild(aliasNode, "GIVN")?.value,
        );
        const rawKind = findChild(aliasNode, "_YUNPU_NAME_KIND")?.value.trim();
        const typeNode = findChild(aliasNode, "TYPE");
        const typePhrase = typeNode
          ? findChild(typeNode, "PHRASE")?.value.trim()
          : undefined;
        let kind: PersonNameKind = "other";
        if (rawKind && NAME_KIND_SET.has(rawKind)) {
          kind = rawKind as PersonNameKind;
        } else if (typePhrase && LABEL_TO_NAME_KIND.has(typePhrase)) {
          kind = LABEL_TO_NAME_KIND.get(typePhrase) ?? "other";
        } else if (typeNode?.value.trim().toUpperCase() === "BIRTH") {
          kind = "milk";
        } else if (typeNode?.value.trim().toUpperCase() === "AKA") {
          kind = "aka";
        }
        aliases.push({
          kind,
          value: parsedAlias.displayName,
          label: typePhrase || undefined,
        });
      }
    }

    const sex = parseSexFromGedcom(findChild(node, "SEX")?.value);
    const factGenWord = findChildren(node, "FACT")
      .find((f) => findChild(f, "TYPE")?.value.trim() === "字辈")
      ?.value.trim();
    const generationWord =
      factGenWord ||
      findChild(node, "_YUNPU_GEN_WORD")?.value.trim() ||
      undefined;
    const relationTitle =
      findChild(node, "TITL")?.value.trim() ||
      findChild(node, "_YUNPU_REL_TITLE")?.value.trim() ||
      undefined;

    // 解析事件
    const events: GedcomImportPerson["events"] = [];
    let hasDeathNode = false;
    let birthYear: number | null = null;
    let deathYear: number | null = null;
    const seenSingleton = new Set<string>();

    for (const child of node.children) {
      const evType = mapGedcomTagToPersonEventType(child.tag);
      if (!evType) continue;
      if (evType === "death") hasDeathNode = true;

      if (
        evType === "birth" ||
        evType === "death" ||
        evType === "burial" ||
        evType === "cremation"
      ) {
        if (seenSingleton.has(evType)) {
          warnings.push(
            `人物 ${displayName} (${xref}) 存在重复 ${child.tag} 事件，已保留首条`,
          );
          continue;
        }
        seenSingleton.add(evType);
      }

      const parsed = parseEventNode(child, snoteMap);
      const yr = extractYearFromStructuredDate(parsed.structuredDate);
      if (evType === "birth" && yr !== null) birthYear = yr;
      if (evType === "death" && yr !== null) deathYear = yr;

      // 如果是纯 `1 DEAT Y`（无日期地点备注），只用来标记已故，不必写空事件
      const hasContent = Boolean(
        parsed.subType ||
          parsed.structuredDate ||
          parsed.sortDate ||
          parsed.structuredPlace ||
          parsed.description ||
          parsed.metadata,
      );
      let resolvedEvType = evType;
      let resolvedSubType = parsed.subType;
      if (evType === "other" && parsed.subType === "学位") {
        resolvedEvType = "degree";
        resolvedSubType = undefined;
      } else if (evType === "other" && parsed.subType === "兵役") {
        resolvedEvType = "military_service";
        resolvedSubType = undefined;
      } else if (
        evType === "other" &&
        !resolvedSubType &&
        (child.tag === "BAPM" ||
          child.tag === "CHR" ||
          child.tag === "CENS" ||
          child.tag === "WILL")
      ) {
        resolvedSubType = child.tag;
      }
      if (hasContent) {
        events.push({
          type: resolvedEvType,
          subType: resolvedSubType,
          structuredDate: parsed.structuredDate,
          sortDate: parsed.sortDate,
          structuredPlace: parsed.structuredPlace,
          description: parsed.description,
          metadata: parsed.metadata,
          visibility: parsed.visibility,
          sortOrder: events.length,
        });
      }
    }

    const isLiving = !hasDeathNode;

    // 传记与备注：优先兼容显式 _YUNPU_BIO，否则首条 NOTE 归入传记、其余归入备注
    const noteNodes = findChildren(node, "NOTE");
    const hasExplicitBioTag = noteNodes.some(
      (n) => findChild(n, "_YUNPU_BIO")?.value.trim() === "Y",
    );
    const bioParts: string[] = [];
    const noteParts: string[] = [];
    noteNodes.forEach((noteNode, idx) => {
      const text = resolveNoteValue(noteNode.value, snoteMap);
      if (!text) return;
      const isBio = hasExplicitBioTag
        ? findChild(noteNode, "_YUNPU_BIO")?.value.trim() === "Y"
        : idx === 0;
      if (isBio) bioParts.push(text);
      else noteParts.push(text);
    });

    // 记录 FAMC 关系细类与主脉标记
    for (const famcNode of findChildren(node, "FAMC")) {
      const famXref = famcNode.value.trim();
      if (!famXref) continue;
      const pediNode = findChild(famcNode, "PEDI");
      const pedi = pediNode?.value;
      const pediPhrase = pediNode
        ? findChild(pediNode, "PHRASE")?.value
        : undefined;
      const yunpuKind = findChild(famcNode, "_YUNPU_REL_KIND")?.value.trim();
      const isPrimary =
        findChild(famcNode, "_YUNPU_PRIMARY")?.value.trim() === "Y";
      famcMetaByChildAndFam.set(`${xref}::${famXref}`, {
        kind: mapPediToRelationKind(pedi, pediPhrase, yunpuKind),
        isPrimary,
      });
    }

    const personRecord: GedcomImportPerson = {
      xref,
      surname,
      displayName,
      sex,
      isLiving,
      generationWord,
      relationTitle,
      biography: bioParts.join("\n\n").trim() || undefined,
      notes: noteParts.join("\n\n").trim() || undefined,
      birthYear,
      deathYear,
      names: aliases,
      events,
    };

    persons.push(personRecord);
    personByXref.set(xref, personRecord);
  }

  // 解析 FAM → 配偶边、夫妻事件与亲子边
  const relations: GedcomImportRelation[] = [];
  const coupleEvents: GedcomImportCoupleEvent[] = [];
  const seenSpousePairs = new Set<string>();
  const seenParentEdges = new Set<string>();
  const primaryParentAssigned = new Set<string>();
  // 用于防环检测的亲子邻接表（parent -> children）
  const parentToChildren = new Map<string, Set<string>>();

  const wouldCreateCycle = (parentXref: string, childXref: string): boolean => {
    if (parentXref === childXref) return true;
    // 检查 childXref 是否已经能到达 parentXref
    const visited = new Set<string>();
    const stack = [childXref];
    while (stack.length > 0) {
      const curr = stack.pop();
      if (!curr) continue;
      if (curr === parentXref) return true;
      if (visited.has(curr)) continue;
      visited.add(curr);
      for (const next of parentToChildren.get(curr) ?? []) {
        stack.push(next);
      }
    }
    return false;
  };

  for (const node of roots) {
    if (node.tag !== "FAM") continue;
    const famXref = node.xref ?? `@FAM_LINE_${node.lineNumber}@`;
    const husbXref = findChild(node, "HUSB")?.value.trim();
    const wifeXref = findChild(node, "WIFE")?.value.trim();
    const husb = husbXref ? personByXref.get(husbXref) : undefined;
    const wife = wifeXref ? personByXref.get(wifeXref) : undefined;

    const famNotes =
      findChildren(node, "NOTE")
        .map((n) => resolveNoteValue(n.value, snoteMap))
        .filter(Boolean)
        .join("\n")
        .trim() || undefined;

    // 配偶关系（仅当双方均存在且同属一张谱系）
    if (husb && wife && husb.xref !== wife.xref) {
      {
        const pairKey =
          husb.xref < wife.xref
            ? `${husb.xref}::${wife.xref}`
            : `${wife.xref}::${husb.xref}`;
        if (!seenSpousePairs.has(pairKey)) {
          seenSpousePairs.add(pairKey);
          relations.push({
            fromXref: husb.xref,
            toXref: wife.xref,
            kind: "spouse",
            isPrimary: false,
            sortOrder: 0,
            notes: famNotes,
          });
        }

        // 夫妻事件（ENGA / MARR / DIV / ANUL）
        let evIdx = 0;
        for (const child of node.children) {
          const coupleType = mapGedcomTagToCoupleEventType(child.tag);
          if (!coupleType) continue;
          const parsed = parseEventNode(child, snoteMap);
          coupleEvents.push({
            husbandXref: husb.xref,
            wifeXref: wife.xref,
            type: coupleType,
            subType: parsed.subType,
            structuredDate: parsed.structuredDate,
            sortDate: parsed.sortDate,
            structuredPlace: parsed.structuredPlace,
            description: parsed.description,
            metadata: parsed.metadata,
            visibility: parsed.visibility,
            sortOrder: evIdx++,
          });
        }
      }
    }

    // 亲子关系
    const parents: GedcomImportPerson[] = [];
    if (husb) parents.push(husb);
    if (wife && wife.xref !== husb?.xref) parents.push(wife);

    const chilNodes = findChildren(node, "CHIL");
    chilNodes.forEach((chilNode, childIdx) => {
      const childXref = chilNode.value.trim();
      const child = personByXref.get(childXref);
      if (!child) return;

      const meta = famcMetaByChildAndFam.get(`${childXref}::${famXref}`);
      const relKind: ApiRelationKind = meta?.kind ?? "biological_parent";
      const explicitPrimary = meta?.isPrimary ?? false;

      parents.forEach((parent, pIdx) => {
        const edgeKey = `${parent.xref}::${child.xref}::${relKind}`;
        if (seenParentEdges.has(edgeKey)) return;

        if (wouldCreateCycle(parent.xref, child.xref)) {
          warnings.push(
            `检测到循环亲子关系（${parent.displayName} → ${child.displayName}），已跳过该连边`,
          );
          return;
        }

        // 每位子女至多一条主脉亲子边：优先采用显式 _YUNPU_PRIMARY 且优先父边（pIdx === 0）
        let isPrimary = false;
        if (!primaryParentAssigned.has(child.xref)) {
          if (explicitPrimary && pIdx === 0) {
            isPrimary = true;
          } else if (!explicitPrimary && pIdx === 0) {
            isPrimary = true;
          }
        }
        if (isPrimary) {
          primaryParentAssigned.add(child.xref);
        }

        seenParentEdges.add(edgeKey);
        const set = parentToChildren.get(parent.xref) ?? new Set<string>();
        set.add(child.xref);
        parentToChildren.set(parent.xref, set);

        relations.push({
          fromXref: parent.xref,
          toXref: child.xref,
          kind: relKind,
          isPrimary,
          sortOrder: childIdx,
        });
      });
    });
  }

  const surname = persons.find((p) => p.surname)?.surname;

  return {
    surname,
    persons,
    relations,
    coupleEvents,
    warnings,
    sourceVersion,
  };
}
