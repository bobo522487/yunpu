import {
  type ApiRelationKind,
  type CoupleEventType,
  coerceGenealogyDateToV2,
  extractGregorianYearFromDate,
  formatGregorianIsoDate,
  type GenealogyDateInput,
  GenealogyDateSchema,
  type GenealogyPlaceInput,
  GenealogyPlaceSchema,
  type PersonEventType,
  type PersonSex,
  parseGregorianIsoDate,
} from "@yunpu/shared";
import {
  CJK_RE,
  GEDCOM_MONTH_INDEX,
  GEDCOM_MONTHS,
  PARENT_RELATION_SET,
  RELATION_KIND_SET,
} from "./gedcomTypes";

/**
 * GEDCOM 7.0 原语行写入、姓名/性别/日期/地点/事件标签与亲子关系映射器（P3-2C）。
 */

const EVENT_TYPE_TO_GEDCOM_TAG = new Map<PersonEventType, string>([
  ["birth", "BIRT"],
  ["death", "DEAT"],
  ["burial", "BURI"],
  ["reburial", "BURI"],
  ["cremation", "CREM"],
  ["adoption", "ADOP"],
  ["education", "EDUC"],
  ["degree", "_DEG"],
  ["graduation", "GRAD"],
  ["career", "OCCU"],
  ["retirement", "RETI"],
  ["residence", "RESI"],
  ["emigration", "EMIG"],
  ["immigration", "IMMI"],
  ["engagement", "ENGA"],
  ["marriage", "MARR"],
  ["divorce", "DIV"],
]);

const GEDCOM_TAG_TO_PERSON_EVENT = new Map<
  string,
  Exclude<PersonEventType, CoupleEventType>
>([
  ["BIRT", "birth"],
  ["DEAT", "death"],
  ["BURI", "burial"],
  ["CREM", "cremation"],
  ["ADOP", "adoption"],
  ["BAPM", "other"],
  ["CHR", "other"],
  ["CHRA", "other"],
  ["BARM", "other"],
  ["BASM", "other"],
  ["BLES", "other"],
  ["CONF", "other"],
  ["FCOM", "other"],
  ["ORDN", "other"],
  ["NATU", "other"],
  ["PROB", "other"],
  ["EDUC", "education"],
  ["_DEG", "degree"],
  ["GRAD", "graduation"],
  ["OCCU", "career"],
  ["RETI", "retirement"],
  ["RESI", "residence"],
  ["EMIG", "emigration"],
  ["IMMI", "immigration"],
  ["CENS", "other"],
  ["WILL", "other"],
  ["EVEN", "other"],
]);

const GEDCOM_TAG_TO_COUPLE_EVENT = new Map<string, CoupleEventType | "other">([
  ["ENGA", "engagement"],
  ["MARR", "marriage"],
  ["DIV", "divorce"],
  ["ANUL", "other"],
  ["CENS", "other"],
  ["MARB", "other"],
  ["MARC", "other"],
  ["MARL", "other"],
  ["MARS", "other"],
  ["EVEN", "other"],
]);

export function escapeGedcomPayload(text: string): string {
  // GEDCOM 7.0 规范：仅当 payload 以 '@' 开头且不是 xref 指针时转义为 '@@'
  return text.startsWith("@") ? `@${text}` : text;
}

export function unescapeGedcomPayload(text: string): string {
  return text.startsWith("@@") ? text.slice(1) : text;
}

export function pushLine(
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

export function pushMultiline(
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

export function formatGedcomToday(date: Date): string {
  const day = date.getUTCDate();
  const month = GEDCOM_MONTHS[date.getUTCMonth()] ?? "JAN";
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function formatSexToGedcom(sex: PersonSex): string {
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

export function parseSexFromGedcom(raw?: string): PersonSex {
  const v = (raw ?? "").trim().toUpperCase();
  if (v === "M") return "male";
  if (v === "F") return "female";
  if (v === "X") return "other";
  return "unknown";
}

export function formatNameForGedcom(
  displayName: string,
  surname?: string | null,
  affixes?: { namePrefix?: string | null; nameSuffix?: string | null },
): {
  full: string;
  surname?: string;
  given?: string;
  namePrefix?: string;
  nameSuffix?: string;
} {
  let cleanDisplay = displayName.trim();
  const cleanPrefix = affixes?.namePrefix?.trim() || undefined;
  const cleanSuffix = affixes?.nameSuffix?.trim() || undefined;

  if (cleanPrefix) {
    if (cleanDisplay.startsWith(`${cleanPrefix} `)) {
      cleanDisplay = cleanDisplay.slice(cleanPrefix.length + 1).trim();
    } else if (
      CJK_RE.test(cleanDisplay) &&
      cleanDisplay.startsWith(cleanPrefix)
    ) {
      cleanDisplay = cleanDisplay.slice(cleanPrefix.length).trim();
    }
  }
  if (cleanSuffix) {
    if (cleanDisplay.endsWith(`, ${cleanSuffix}`)) {
      cleanDisplay = cleanDisplay.slice(0, -(cleanSuffix.length + 2)).trim();
    } else if (cleanDisplay.endsWith(` ${cleanSuffix}`)) {
      cleanDisplay = cleanDisplay.slice(0, -(cleanSuffix.length + 1)).trim();
    } else if (
      CJK_RE.test(cleanDisplay) &&
      cleanDisplay.endsWith(cleanSuffix)
    ) {
      cleanDisplay = cleanDisplay.slice(0, -cleanSuffix.length).trim();
    }
  }

  const cleanSurname = surname?.trim() || "";
  if (!cleanSurname) {
    const fullParts = [
      cleanPrefix,
      cleanDisplay || "无名氏",
      cleanSuffix,
    ].filter(Boolean);
    return {
      full: fullParts.join(" "),
      namePrefix: cleanPrefix,
      nameSuffix: cleanSuffix,
    };
  }
  let given = cleanDisplay;
  if (cleanDisplay.startsWith(cleanSurname)) {
    given = cleanDisplay.slice(cleanSurname.length).trim();
  } else if (cleanDisplay.endsWith(` ${cleanSurname}`)) {
    given = cleanDisplay.slice(0, -cleanSurname.length).trim();
  }
  const core = given ? `${given} /${cleanSurname}/` : `/${cleanSurname}/`;
  const full = [cleanPrefix, core, cleanSuffix].filter(Boolean).join(" ");
  return {
    full,
    surname: cleanSurname,
    given: given || undefined,
    namePrefix: cleanPrefix,
    nameSuffix: cleanSuffix,
  };
}

export function parseGedcomName(
  rawValue: string,
  surnSub?: string,
  givnSub?: string,
  npfxSub?: string,
  nsfxSub?: string,
): {
  displayName: string;
  surname?: string;
  namePrefix?: string;
  nameSuffix?: string;
} {
  const match = rawValue.match(/^([^/]*)\/([^/]*)\/(.*)$/);
  let surname = surnSub?.trim() || "";
  let given = givnSub?.trim() || "";
  const namePrefix = npfxSub?.trim() || undefined;
  let nameSuffix = nsfxSub?.trim() || undefined;

  if (match) {
    const before = (match[1] ?? "").trim();
    const inside = (match[2] ?? "").trim();
    const after = (match[3] ?? "").trim();
    if (!surname && inside) surname = inside;
    if (!nameSuffix && before && after) {
      nameSuffix = after;
    }
    if (!given) {
      if (before) {
        given = before;
      } else if (!nameSuffix && after) {
        given = after;
      }
    }
  } else if (!given) {
    given = rawValue.trim();
  }

  if (namePrefix && given.startsWith(`${namePrefix} `)) {
    given = given.slice(namePrefix.length).trim();
  }

  const isCjk = CJK_RE.test(surname) || CJK_RE.test(given);
  let displayName = "";
  if (surname && given) {
    displayName = isCjk ? `${surname}${given}` : `${given} ${surname}`;
  } else {
    displayName = surname || given || rawValue.replaceAll("/", "").trim();
  }

  if (displayName) {
    if (namePrefix) {
      const hasPrefix = isCjk
        ? displayName.startsWith(namePrefix)
        : displayName === namePrefix ||
          displayName.startsWith(`${namePrefix} `);
      if (!hasPrefix) {
        displayName = isCjk
          ? `${namePrefix}${displayName}`
          : `${namePrefix} ${displayName}`;
      }
    }
    if (nameSuffix) {
      const hasSuffix = isCjk
        ? displayName.endsWith(nameSuffix)
        : displayName === nameSuffix ||
          displayName.endsWith(` ${nameSuffix}`) ||
          displayName.endsWith(`, ${nameSuffix}`);
      if (!hasSuffix) {
        const needsComma = !isCjk && /^(Sr\.?|Jr\.?)$/i.test(nameSuffix);
        displayName = needsComma
          ? `${displayName}, ${nameSuffix}`
          : isCjk
            ? `${displayName}${nameSuffix}`
            : `${displayName} ${nameSuffix}`;
      }
    }
  }

  return {
    displayName: displayName || "未命名",
    surname: surname || undefined,
    namePrefix,
    nameSuffix,
  };
}

const GRAMPS_TEMPLATE_TYPE_RE =
  /^(Birth|Death|Burial|Cremation|Marriage|Engagement|Divorce|Baptism|Christening|Census)\s+of\s+(.+)$/i;

const OTHER_TAG_DEFAULT_SUBTYPE: Record<string, string> = {
  ANUL: "婚姻撤销",
  BAPM: "洗礼",
  CHR: "受洗/命名礼",
  CHRA: "成人洗礼",
  BARM: "犹太成年礼",
  BASM: "犹太成年礼",
  BLES: "祝福礼",
  CONF: "坚信礼",
  FCOM: "初领圣体",
  ORDN: "授职礼",
  NATU: "入籍",
  CENS: "人口普查",
  PROB: "遗嘱认证",
  WILL: "遗嘱",
  MARB: "结婚公告",
  MARC: "婚前协议",
  MARL: "结婚许可",
  MARS: "婚姻财产协议",
};

const EVEN_SUBTYPE_TO_EVENT_TYPE = new Map<
  string,
  Exclude<PersonEventType, CoupleEventType>
>([
  ["学位", "degree"],
  ["degree", "degree"],
  ["兵役", "military_service"],
  ["military", "military_service"],
  ["military service", "military_service"],
  ["immi", "immigration"],
  ["immigration", "immigration"],
  ["迁入", "immigration"],
  ["移民", "immigration"],
  ["emig", "emigration"],
  ["emigration", "emigration"],
  ["迁出", "emigration"],
  ["迁葬", "reburial"],
  ["改葬", "reburial"],
  ["合葬迁葬", "reburial"],
  ["reburial", "reburial"],
]);

export function cleanRedundantEventSubType(
  tag: string,
  subType?: string,
  personNames?: readonly string[],
): string | undefined {
  const trimmed = subType?.trim();
  if (!trimmed) {
    return OTHER_TAG_DEFAULT_SUBTYPE[tag];
  }
  const match = GRAMPS_TEMPLATE_TYPE_RE.exec(trimmed);
  if (match) {
    const rest = (match[2] ?? "").toLowerCase();
    const matchesPerson =
      !personNames ||
      personNames.length === 0 ||
      personNames.some((n) => {
        const clean = n.trim().toLowerCase();
        if (!clean) return false;
        return (
          rest.includes(clean) ||
          clean
            .split(/[\s,]+/)
            .some((tok) => tok.length >= 2 && rest.includes(tok))
        );
      });
    if (matchesPerson) {
      return OTHER_TAG_DEFAULT_SUBTYPE[tag];
    }
  }
  return trimmed;
}

const REBURIAL_SUBTYPES = new Set(["迁葬", "改葬", "合葬迁葬", "reburial"]);

export function normalizeEventTypeFromSubType(
  evType: Exclude<PersonEventType, CoupleEventType>,
  subType?: string,
): {
  type: Exclude<PersonEventType, CoupleEventType>;
  subType?: string;
} {
  if (!subType) {
    return { type: evType, subType };
  }
  const key = subType.trim().toLowerCase();
  if (evType === "burial" && REBURIAL_SUBTYPES.has(key)) {
    return { type: "reburial", subType: undefined };
  }
  if (evType !== "other") {
    return { type: evType, subType };
  }
  const mapped = EVEN_SUBTYPE_TO_EVENT_TYPE.get(key);
  if (mapped) {
    return { type: mapped, subType: undefined };
  }
  return { type: evType, subType };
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

export function formatClockTimeToGedcom(
  time: GenealogyDateInput["time"],
): string | undefined {
  if (!time || time.type !== "clock") return undefined;
  const h = String(time.hour).padStart(2, "0");
  const m = String(time.minute).padStart(2, "0");
  return `${h}:${m}`;
}

export function parseGedcomTimeToClock(
  rawTime?: string,
): { type: "clock"; hour: number; minute: number } | undefined {
  const trimmed = (rawTime ?? "").trim();
  if (!trimmed) return undefined;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?Z?$/i.exec(trimmed);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
  return { type: "clock", hour, minute };
}

export function formatDateToGedcom(rawDate: GenealogyDateInput): {
  value?: string;
  phrase?: string;
  time?: string;
} {
  const date = coerceGenealogyDateToV2(rawDate);
  if (!date) return {};
  const time = formatClockTimeToGedcom(date.time);
  if (date.kind === "phrase") {
    return { phrase: date.phrase, ...(time ? { time } : {}) };
  }
  if (date.kind === "range") {
    const startParts = parseGregorianIsoDate(date.start.date);
    if (!date.end) {
      if (startParts) {
        return {
          value: `FROM ${formatGregorianParts(startParts)}`,
          phrase: date.phrase ?? undefined,
          ...(time ? { time } : {}),
        };
      }
      return { phrase: date.phrase ?? undefined, ...(time ? { time } : {}) };
    }
    const endParts = parseGregorianIsoDate(date.end.date);
    if (startParts && endParts) {
      const startStr = formatGregorianParts(startParts);
      const endStr = formatGregorianParts(endParts);
      return {
        value: `FROM ${startStr} TO ${endStr}`,
        phrase: date.phrase ?? undefined,
        ...(time ? { time } : {}),
      };
    }
    return { phrase: date.phrase ?? undefined, ...(time ? { time } : {}) };
  }

  const prefix =
    date.qualifier === "about"
      ? "ABT "
      : date.qualifier === "before"
        ? "BEF "
        : date.qualifier === "after"
          ? "AFT "
          : "";

  if (date.calendar === "gregorian") {
    const parts = parseGregorianIsoDate(date.date);
    if (parts) {
      return {
        value: `${prefix}${formatGregorianParts(parts)}`,
        phrase: date.phrase ?? undefined,
        ...(time ? { time } : {}),
      };
    }
    return { phrase: date.phrase ?? undefined, ...(time ? { time } : {}) };
  }

  // 农历（ADR-0149）：标准 2 DATE 输出公历坐标，3 PHRASE 保留规范中文农历原文，不再写私有 _YUNPU_DATE
  const fallbackPhrase =
    date.phrase ||
    `${date.lunar.year}年${date.lunar.month ? `${date.lunar.isLeapMonth ? "闰" : ""}${date.lunar.month}月` : ""}${date.lunar.day ? `${date.lunar.day}日` : ""}`;
  const coord = parseGregorianIsoDate(date.date);
  if (coord) {
    return {
      value: `${prefix}${formatGregorianParts(coord)}`,
      phrase: fallbackPhrase,
      ...(time ? { time } : {}),
    };
  }
  return { phrase: fallbackPhrase, ...(time ? { time } : {}) };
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

export function parseGedcomDateToStructured(
  rawDate?: string,
  phrase?: string,
  yunpuDateJson?: string,
  rawTime?: string,
): GenealogyDateInput | null {
  const clockTime = parseGedcomTimeToClock(rawTime);
  // 兼容旧版导出文件里的私有 _YUNPU_DATE 标签，自动规范化为 v2
  if (yunpuDateJson) {
    try {
      const coerced = coerceGenealogyDateToV2(JSON.parse(yunpuDateJson));
      if (coerced) {
        const parsed = GenealogyDateSchema.safeParse(coerced);
        if (parsed.success) {
          return clockTime && !parsed.data.time
            ? { ...parsed.data, time: clockTime }
            : parsed.data;
        }
      }
    } catch {
      // 忽略损坏的扩展 JSON，回退标准解析
    }
  }

  const trimmed = (rawDate ?? "").trim();
  const cleanPhrase = phrase?.trim() || undefined;
  if (!trimmed) {
    return cleanPhrase
      ? { schemaVersion: 2, kind: "phrase", phrase: cleanPhrase }
      : null;
  }

  // FROM <d1> TO <d2>
  const fromToMatch = trimmed.match(/^FROM\s+(.+?)\s+TO\s+(.+)$/i);
  if (fromToMatch) {
    const start = parseSingleGedcomDate(fromToMatch[1] ?? "");
    const end = parseSingleGedcomDate(fromToMatch[2] ?? "");
    if (start && end) {
      const startPrecision = start.day ? "day" : start.month ? "month" : "year";
      const endPrecision = end.day ? "day" : end.month ? "month" : "year";
      return {
        schemaVersion: 2,
        kind: "range",
        start: {
          calendar: "gregorian",
          precision: startPrecision,
          date: formatGregorianIsoDate(
            start.year,
            start.month,
            start.day,
            startPrecision,
          ),
        },
        end: {
          calendar: "gregorian",
          precision: endPrecision,
          date: formatGregorianIsoDate(
            end.year,
            end.month,
            end.day,
            endPrecision,
          ),
        },
        phrase: cleanPhrase || trimmed,
      };
    }
  }

  // FROM <d1> (open-ended range: 至今)
  const fromOnlyMatch = trimmed.match(/^FROM\s+(.+)$/i);
  if (fromOnlyMatch) {
    const start = parseSingleGedcomDate(fromOnlyMatch[1] ?? "");
    if (start) {
      const startPrecision = start.day ? "day" : start.month ? "month" : "year";
      return {
        schemaVersion: 2,
        kind: "range",
        start: {
          calendar: "gregorian",
          precision: startPrecision,
          date: formatGregorianIsoDate(
            start.year,
            start.month,
            start.day,
            startPrecision,
          ),
        },
        end: null,
        phrase: cleanPhrase || trimmed,
      };
    }
  }

  // BET <d1> AND <d2>
  const betMatch = trimmed.match(/^BET\s+(.+?)\s+AND\s+(.+)$/i);
  if (betMatch) {
    const start = parseSingleGedcomDate(betMatch[1] ?? "");
    const end = parseSingleGedcomDate(betMatch[2] ?? "");
    if (start && end) {
      const startPrecision = start.day ? "day" : start.month ? "month" : "year";
      const endPrecision = end.day ? "day" : end.month ? "month" : "year";
      return {
        schemaVersion: 2,
        kind: "range",
        start: {
          calendar: "gregorian",
          precision: startPrecision,
          date: formatGregorianIsoDate(
            start.year,
            start.month,
            start.day,
            startPrecision,
          ),
        },
        end: {
          calendar: "gregorian",
          precision: endPrecision,
          date: formatGregorianIsoDate(
            end.year,
            end.month,
            end.day,
            endPrecision,
          ),
        },
        phrase: cleanPhrase || trimmed,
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
    const precision = single.day ? "day" : single.month ? "month" : "year";
    return {
      schemaVersion: 2,
      kind: "date",
      calendar: "gregorian",
      qualifier,
      precision,
      date: formatGregorianIsoDate(
        single.year,
        single.month,
        single.day,
        precision,
      ),
      ...(cleanPhrase ? { phrase: cleanPhrase } : {}),
      ...(clockTime ? { time: clockTime } : {}),
    };
  }

  // 回退为 phrase
  const text = cleanPhrase || trimmed;
  return text
    ? {
        schemaVersion: 2,
        kind: "phrase",
        phrase: text,
        ...(clockTime ? { time: clockTime } : {}),
      }
    : null;
}

export function extractYearFromStructuredDate(
  date: GenealogyDateInput | null | undefined,
): number | null {
  return extractGregorianYearFromDate(date);
}

export function formatPlaceToGedcom(place: GenealogyPlaceInput): string {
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

export function parseGedcomPlaceToStructured(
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

export function mapEventTypeToGedcomTag(type: PersonEventType): string {
  return EVENT_TYPE_TO_GEDCOM_TAG.get(type) ?? "EVEN";
}

export function mapGedcomTagToPersonEventType(
  tag: string,
): Exclude<PersonEventType, CoupleEventType> | null {
  return GEDCOM_TAG_TO_PERSON_EVENT.get(tag) ?? null;
}

export function mapGedcomTagToCoupleEventType(
  tag: string,
): CoupleEventType | "other" | null {
  return GEDCOM_TAG_TO_COUPLE_EVENT.get(tag) ?? null;
}

export function formatIsoDateToGedcomSdate(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const mon = GEDCOM_MONTHS[month - 1];
  if (!mon || day < 1 || day > 31) return null;
  return `${day} ${mon} ${year}`;
}

export function parseGedcomSdateToIso(
  raw: string | undefined,
): string | undefined {
  if (!raw?.trim()) return undefined;
  const m = /^(\d{1,2})\s+([A-Z]{3})\s+(\d{4})$/.exec(raw.trim().toUpperCase());
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = GEDCOM_MONTH_INDEX.get(m[2]);
  const year = Number(m[3]);
  if (!month || day < 1 || day > 31) return undefined;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function mapRelationKindToPedi(kind: ApiRelationKind): string {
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

export function mapRelationKindToPediPhrase(
  kind: ApiRelationKind,
): string | undefined {
  if (kind === "ritual_heir") return "承嗣";
  if (kind === "step_parent") return "继亲";
  return undefined;
}

export function mapPediToRelationKind(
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

export function needsExtensionDate(date: GenealogyDateInput): boolean {
  if (date.kind === "range") return true;
  if (date.kind === "date" && date.calendar !== "gregorian") return true;
  return false;
}

export function needsExtensionPlace(place: GenealogyPlaceInput): boolean {
  return Boolean(
    place.countryCode?.trim() ||
      place.provinceCode?.trim() ||
      place.cityCode?.trim() ||
      place.districtCode?.trim(),
  );
}
