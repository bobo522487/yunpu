import type {
  CoreCommandStructuredDate,
  CoreCommandStructuredPlace,
  CoreCreatePersonForm,
  CoreCreatePersonPayload,
  CorePersonAggregatePatch,
  CorePersonCommandTarget,
  CorePersonEventCreateInput,
  CorePersonEventUpdateInput,
  CorePersonNameCreateInput,
  CorePersonNameRecord,
  CoreRelativeRole,
  PersonCommandResult,
} from "./personCommandTypes";
import type { CoreRelationKind, CoreSex } from "./types";

const MIN_GENEALOGY_YEAR = -5000;
const MAX_GENEALOGY_YEAR = 9999;

export const RELATIVE_ROLE_DEFAULTS: Record<
  CoreRelativeRole,
  {
    direction: "new_to_other" | "other_to_new";
    kind: CoreRelationKind;
    defaultSex: CoreSex;
  }
> = {
  father: {
    direction: "new_to_other",
    kind: "biological_parent",
    defaultSex: "male",
  },
  mother: {
    direction: "new_to_other",
    kind: "biological_parent",
    defaultSex: "female",
  },
  spouse: {
    direction: "new_to_other",
    kind: "spouse",
    defaultSex: "unknown",
  },
  son: {
    direction: "other_to_new",
    kind: "biological_parent",
    defaultSex: "male",
  },
  daughter: {
    direction: "other_to_new",
    kind: "biological_parent",
    defaultSex: "female",
  },
};

function isValidGenealogyYear(year: number): boolean {
  return (
    Number.isInteger(year) &&
    year >= MIN_GENEALOGY_YEAR &&
    year <= MAX_GENEALOGY_YEAR
  );
}

export function normalizeSex(
  raw: unknown,
  fallback: CoreSex = "unknown",
): CoreSex {
  if (
    raw === "male" ||
    raw === "female" ||
    raw === "unknown" ||
    raw === "other"
  ) {
    return raw;
  }
  return fallback;
}

export function resolveVersion(version: number | null | undefined): number {
  return Math.max(1, Number(version) || 1);
}

function findPrimaryName(
  person: Pick<CorePersonCommandTarget, "names"> | null | undefined,
): CorePersonNameRecord | undefined {
  const namesList = Array.isArray(person?.names) ? person.names : [];
  return (
    namesList.find((n): n is CorePersonNameRecord => Boolean(n?.isPrimary)) ??
    namesList.find((n): n is CorePersonNameRecord => Boolean(n))
  );
}

export function resolveCurrentBiographyManual(
  person:
    | Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras">
    | null
    | undefined,
): boolean {
  if (!person) return false;
  if (typeof person.biographyManual === "boolean") {
    return person.biographyManual;
  }
  const flag = person.extras?.biographyManual;
  if (flag === true) return true;
  if (flag === false) return false;
  return Boolean(person.biography?.trim());
}

export function computeNextBiographyManual(
  trimmedBiography: string,
  autoBiography?: string,
): boolean {
  if (autoBiography !== undefined) {
    return (
      trimmedBiography.length > 0 && trimmedBiography !== autoBiography.trim()
    );
  }
  return trimmedBiography.length > 0;
}

export function buildPrimaryNameOps(
  person:
    | Pick<CorePersonCommandTarget, "names" | "displayName" | "surname">
    | null
    | undefined,
  displayName: string,
  cleanSurname: string,
  opts: { isViewerSelf?: boolean; onlyIfChanged?: boolean },
): CorePersonAggregatePatch["names"] | undefined {
  const primary = findPrimaryName(person);
  if (primary?.id) {
    if (opts.onlyIfChanged) {
      const currentSurname = String(
        primary.surname ?? person?.surname ?? "",
      ).trim();
      if (
        displayName === person?.displayName &&
        cleanSurname === currentSurname
      ) {
        return undefined;
      }
    }
    return {
      update: [
        {
          id: primary.id,
          value: displayName,
          surname: cleanSurname || null,
        },
      ],
    };
  }
  if (opts.isViewerSelf) {
    return undefined;
  }
  const createItem: CorePersonNameCreateInput = {
    kind: "formal",
    value: displayName,
    isPrimary: true,
  };
  if (cleanSurname) {
    createItem.surname = cleanSurname;
  }
  return { create: [createItem] };
}

export function buildCreatePersonBody(
  form: CoreCreatePersonForm | null | undefined,
  defaultSex: CoreSex,
  lineageId?: string | null,
): PersonCommandResult<CoreCreatePersonPayload> {
  const input = form ?? {};
  const displayName = String(input.displayName ?? "").trim();
  if (!displayName) {
    return {
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    };
  }
  const sex = normalizeSex(input.sex, defaultSex);
  const isLiving = input.isLiving !== false;
  const person: CoreCreatePersonPayload = {
    displayName,
    sex,
    isLiving,
  };
  const cleanLineageId = String(lineageId ?? "").trim();
  if (cleanLineageId) person.lineageId = cleanLineageId;
  const surname = String(input.surname ?? "").trim();
  if (surname) person.surname = surname;
  const generationWord = String(input.generationWord ?? "").trim();
  if (generationWord) person.generationWord = generationWord;
  const relationTitle = String(input.relationTitle ?? "").trim();
  if (relationTitle) person.relationTitle = relationTitle;
  const biography = String(input.biography ?? "").trim();
  if (biography) person.biography = biography;
  const birthYear = parseOptionalYear(input.birthYear);
  if (birthYear !== null) person.birthYear = birthYear;
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
  if (deathYear !== null) person.deathYear = deathYear;

  return { ok: true, payload: person };
}

export function buildEventMutationOps(
  eventType: string,
  existingId: string,
  dateText: string,
  placeText: string,
  descText: string,
  includeTypeOnUpdate = false,
): CorePersonAggregatePatch["events"] | null {
  if (!dateText && !placeText && !descText) {
    return existingId ? { deleteIds: [existingId] } : null;
  }
  const structuredDate = buildStructuredDateFromText(dateText);
  const structuredPlace = buildStructuredPlaceFromText(placeText);
  if (existingId) {
    const updateItem: CorePersonEventUpdateInput = {
      id: existingId,
      place: placeText || null,
      structuredDate,
      structuredPlace,
      description: descText || null,
    };
    if (includeTypeOnUpdate) {
      updateItem.type = eventType;
    }
    return { update: [updateItem] };
  }
  const createItem: CorePersonEventCreateInput = {
    type: eventType,
    place: placeText || null,
    structuredDate,
    structuredPlace,
  };
  if (descText) createItem.description = descText;
  return { create: [createItem] };
}

/** 校验并解析可选年份（-5000..9999 整数），非法或空白返回 null。 */
export function parseOptionalYear(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!isValidGenealogyYear(num)) return null;
  return num;
}

/** 从日期文本中提取前导年份（-5000..9999），无法识别返回 null。 */
export function extractYearFromDateText(
  rawText?: string | null,
): number | null {
  const text = String(rawText ?? "").trim();
  if (!text) return null;
  const match = text.match(/^(-?\d{1,4})(?:\D|$)/);
  if (!match) return null;
  const year = Number(match[1]);
  return isValidGenealogyYear(year) ? year : null;
}

/** 将自由文本归一化为结构化日期（精确公历 YYYY[-/.MM[-/.DD]] 或历史短语，年份统一 -5000..9999）。 */
export function buildStructuredDateFromText(
  rawText?: string | null,
): CoreCommandStructuredDate | null {
  const text = String(rawText ?? "").trim();
  if (!text) return null;
  const isoMatch = text.match(
    /^(-?\d{1,4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/,
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = isoMatch[2] ? Number(isoMatch[2]) : undefined;
    const day = isoMatch[3] ? Number(isoMatch[3]) : undefined;
    if (
      isValidGenealogyYear(year) &&
      (month === undefined || (month >= 1 && month <= 12)) &&
      (day === undefined || (day >= 1 && day <= 31))
    ) {
      const precision =
        day !== undefined ? "day" : month !== undefined ? "month" : "year";
      const yearStr =
        year < 0
          ? `-${String(Math.abs(year)).padStart(4, "0")}`
          : String(year).padStart(4, "0");
      const isoDate =
        precision === "day" && month !== undefined && day !== undefined
          ? `${yearStr}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
          : precision === "month" && month !== undefined
            ? `${yearStr}-${String(month).padStart(2, "0")}`
            : yearStr;
      return {
        schemaVersion: 2,
        kind: "date",
        qualifier: "exact",
        calendar: "gregorian",
        precision,
        date: isoDate,
      };
    }
  }
  return {
    schemaVersion: 2,
    kind: "phrase",
    phrase: text,
  };
}

/** 将地点文本归一化为短语结构化地点，空白返回 null。 */
export function buildStructuredPlaceFromText(
  rawText?: string | null,
): CoreCommandStructuredPlace | null {
  const text = String(rawText ?? "").trim();
  if (!text) return null;
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
  };
}
