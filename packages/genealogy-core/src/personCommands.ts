/**
 * 人物聚合（Person Aggregate）双端统一写命令模块（ADR-0097 §1）。
 *
 * 零运行时依赖，纯 TypeScript：收拢 Web 与小程序的
 * 1) 人物聚合更新（姓名/性别/传记/生卒葬/基本资料/事件）
 * 2) 新增亲属（createRelative）
 * 3) 创建始祖（createProgenitor）
 * 4) 年份（-5000..9999）/日期/地点文本归一化
 *
 * 所有命令统一返回非抛出式结果 `{ ok: true, payload } | { ok: false, code, message }`，
 * 无变更的空操作返回 `{ ok: true, payload: null }`。
 */

import { composeDisplayName } from "./display";
import type { CoreRelationKind, CoreSex } from "./types";

const MIN_GENEALOGY_YEAR = -5000;
const MAX_GENEALOGY_YEAR = 9999;

export type PersonCommandErrorCode =
  | "missing_display_name"
  | "missing_anchor_person_id"
  | "unsupported_relation_role"
  | "missing_record_id"
  | "missing_value"
  | "missing_custom_label"
  | "missing_event_content"
  | "unsupported_edit_mode"
  | "viewer_self_restricted";

export type PersonCommandResult<T> =
  | { ok: true; payload: T }
  | { ok: false; code: PersonCommandErrorCode; message: string };

export interface CoreCommandStructuredDate {
  schemaVersion: 1;
  kind: "date" | "phrase";
  qualifier?: "exact";
  calendar?: "gregorian";
  precision?: "year" | "month" | "day";
  parts?: { year: number; month?: number; day?: number };
  originalText: string;
}

export interface CoreCommandStructuredPlace {
  schemaVersion: 1;
  kind: "phrase";
  originalText: string;
}

export interface CorePersonNameRecord {
  id?: string | null;
  kind?: string | null;
  value?: string | null;
  surname?: string | null;
  isPrimary?: boolean | null;
}

export interface CorePersonEventRecord {
  id?: string | null;
  type?: string | null;
}

export interface CorePersonCommandTarget {
  id?: string | null;
  version?: number | null;
  displayName?: string | null;
  surname?: string | null;
  sex?: CoreSex | string | null;
  biography?: string | null;
  biographyManual?: boolean | null;
  extras?: Record<string, unknown> | null;
  names?: readonly (CorePersonNameRecord | null | undefined)[] | null;
  events?: readonly (CorePersonEventRecord | null | undefined)[] | null;
}

export interface CorePersonScalarPatch {
  sex?: CoreSex;
  surname?: string | null;
  birthYear?: number | null;
  deathYear?: number | null;
  isLiving?: boolean;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
  biographyManual?: boolean;
}

export interface CorePersonNameCreateInput {
  kind: string;
  value: string;
  surname?: string;
  isPrimary?: boolean;
}

export interface CorePersonNameUpdateInput {
  id: string;
  kind?: string;
  value?: string;
  surname?: string | null;
}

export interface CorePersonEventCreateInput {
  type: string;
  structuredDate?: CoreCommandStructuredDate | null;
  structuredPlace?: CoreCommandStructuredPlace | null;
  description?: string;
}

export interface CorePersonEventUpdateInput {
  id: string;
  type?: string;
  structuredDate?: CoreCommandStructuredDate | null;
  structuredPlace?: CoreCommandStructuredPlace | null;
  description?: string | null;
}

export interface CorePersonAttributeCreateInput {
  kind: string;
  value: string;
  label?: string;
}

export interface CorePersonAttributeUpdateInput {
  id: string;
  value?: string;
  label?: string;
}

export interface CorePersonAggregatePatch {
  person?: CorePersonScalarPatch;
  names?: {
    create?: CorePersonNameCreateInput[];
    update?: CorePersonNameUpdateInput[];
    deleteIds?: string[];
  };
  events?: {
    create?: CorePersonEventCreateInput[];
    update?: CorePersonEventUpdateInput[];
    deleteIds?: string[];
  };
  attributes?: {
    create?: CorePersonAttributeCreateInput[];
    update?: CorePersonAttributeUpdateInput[];
    deleteIds?: string[];
  };
}

export interface CoreUpdatePersonAggregatePayload
  extends CorePersonAggregatePatch {
  version: number;
}

export interface VitalNameCommandInput {
  displayName?: string | null;
  surname?: string | null;
  name?: string | null;
  sex?: CoreSex;
  isLiving?: boolean;
  generationWord?: string | null;
  relationTitle?: string | null;
}

export interface VitalNameCommandOptions {
  isViewerSelf?: boolean;
  emptyNameMessage?: string;
}

export interface BiographySaveCommandOptions {
  autoBiography?: string;
}

export type InlinePersonEditMode =
  | "name"
  | "gender"
  | "biography"
  | "birth"
  | "death"
  | "burial"
  | "basicInfo"
  | "event";

export interface InlinePersonEditForm {
  displayName?: string | null;
  surname?: string | null;
  generationWord?: string | null;
  relationTitle?: string | null;
  sex?: CoreSex | string | null;
  biography?: string | null;
  isLiving?: boolean | null;
  dateText?: string | null;
  placeText?: string | null;
  descText?: string | null;
  eventId?: string | null;
  group?: "name" | "attribute" | string | null;
  rawId?: string | null;
  code?: string | null;
  value?: string | null;
  customLabel?: string | null;
  eventType?: string | null;
}

export interface InlinePersonEditOptions {
  isViewerSelf?: boolean;
  isDelete?: boolean;
  autoBiography?: string;
}

export interface EditPersonAggregateForm {
  displayName?: string | null;
  surname?: string | null;
  sex?: CoreSex | string | null;
  isLiving?: boolean | null;
  birthYear?: string | number | null;
  deathYear?: string | number | null;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
}

export interface EditPersonAggregateOptions {
  isViewerSelf?: boolean;
  autoBiography?: string;
}

export type CoreRelativeRole =
  | "father"
  | "mother"
  | "spouse"
  | "son"
  | "daughter";

export interface CoreCreatePersonForm {
  displayName?: string | null;
  surname?: string | null;
  sex?: CoreSex | string | null;
  isLiving?: boolean | null;
  birthYear?: string | number | null;
  deathYear?: string | number | null;
  generationWord?: string | null;
  relationTitle?: string | null;
  biography?: string | null;
}

export interface CoreCreatePersonPayload {
  lineageId?: string;
  displayName: string;
  sex: CoreSex;
  isLiving: boolean;
  surname?: string;
  generationWord?: string;
  relationTitle?: string;
  biography?: string;
  birthYear?: number;
  deathYear?: number;
}

export interface CoreCreateRelativeRelationPayload {
  direction: "new_to_other" | "other_to_new";
  kind: CoreRelationKind;
  toRoleLabel?: string;
}

export interface CoreCreateRelativePayload {
  anchorPersonId: string;
  person: CoreCreatePersonPayload;
  relations: [CoreCreateRelativeRelationPayload];
}

export interface BuildCreateRelativeCommandInput {
  anchorPersonId?: string | null;
  role: CoreRelativeRole | string;
  form: CoreCreatePersonForm | null | undefined;
  lineageId?: string | null;
  kind?: CoreRelationKind;
  toRoleLabel?: string | null;
}

export interface BuildCreateProgenitorCommandInput {
  lineageId?: string | null;
  form: CoreCreatePersonForm | null | undefined;
}

const RELATIVE_ROLE_DEFAULTS: Record<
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

function resolveVersion(version: number | null | undefined): number {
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

function resolveCurrentBiographyManual(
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

function computeNextBiographyManual(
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

function buildPrimaryNameOps(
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

function buildCreatePersonBody(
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

function buildEventMutationOps(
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
      const parts: { year: number; month?: number; day?: number } = { year };
      if (month !== undefined) parts.month = month;
      if (day !== undefined) parts.day = day;
      return {
        schemaVersion: 1,
        kind: "date",
        qualifier: "exact",
        calendar: "gregorian",
        precision,
        parts,
        originalText: text,
      };
    }
  }
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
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

/** 构造姓名（及可选字辈/排行/性别/在世）聚合更新载荷，统一主名创建与 surname 同步。 */
export function buildVitalNameCommand(
  person:
    | Pick<CorePersonCommandTarget, "names" | "displayName" | "surname">
    | null
    | undefined,
  input: VitalNameCommandInput,
  opts?: VitalNameCommandOptions,
): PersonCommandResult<CorePersonAggregatePatch> {
  const cleanDisplayName = String(input.displayName ?? "").trim();
  const cleanName = String(input.name ?? "").trim();
  const cleanSurname = String(input.surname ?? "").trim();

  if (!cleanDisplayName && !cleanName && !cleanSurname) {
    return {
      ok: false,
      code: "missing_display_name",
      message: opts?.emptyNameMessage ?? "请填写姓氏或名字",
    };
  }

  const displayName =
    cleanDisplayName ||
    composeDisplayName(cleanSurname || undefined, cleanName || cleanSurname);

  const personPatch: CorePersonScalarPatch = {
    surname: cleanSurname || null,
  };
  if (input.sex !== undefined) {
    personPatch.sex = normalizeSex(input.sex);
  }
  if (input.isLiving !== undefined) {
    personPatch.isLiving = input.isLiving;
  }
  if (input.generationWord !== undefined) {
    personPatch.generationWord =
      String(input.generationWord ?? "").trim() || null;
  }
  if (input.relationTitle !== undefined) {
    personPatch.relationTitle =
      String(input.relationTitle ?? "").trim() || null;
  }

  const payload: CorePersonAggregatePatch = { person: personPatch };
  const nameOps = buildPrimaryNameOps(person, displayName, cleanSurname, {
    isViewerSelf: opts?.isViewerSelf,
  });
  if (nameOps) {
    payload.names = nameOps;
  }

  return { ok: true, payload };
}

/** 构造性别聚合更新载荷。 */
export function buildVitalGenderCommand(
  sex: CoreSex | string,
): PersonCommandResult<CorePersonAggregatePatch> {
  return {
    ok: true,
    payload: {
      person: { sex: normalizeSex(sex, "unknown") },
    },
  };
}

/** 构造传记保存聚合更新载荷，显式写入 biographyManual；无变更返回 `{ ok: true, payload: null }`。 */
export function buildBiographySaveCommand(
  person:
    | Pick<CorePersonCommandTarget, "biography" | "biographyManual" | "extras">
    | null
    | undefined,
  draft: string | null | undefined,
  opts?: BiographySaveCommandOptions,
): PersonCommandResult<CorePersonAggregatePatch | null> {
  const trimmed = String(draft ?? "").trim();
  const isManual = computeNextBiographyManual(trimmed, opts?.autoBiography);
  const currentManual = resolveCurrentBiographyManual(person);

  if (
    trimmed === (person?.biography?.trim() ?? "") &&
    isManual === currentManual
  ) {
    return { ok: true, payload: null };
  }

  return {
    ok: true,
    payload: {
      person: {
        biography: trimmed || null,
        biographyManual: isManual,
      },
    },
  };
}

/**
 * 构造就地编辑 PUT /persons/:id/aggregate 请求体（ADR-0093 §6 / ADR-0097 §1）。
 * 无变更（如未修改传记）返回 `{ ok: true, payload: null }`；校验失败或违反 viewerSelf 白名单返回 `{ ok: false, code, message }`。
 */
export function buildInlinePersonAggregateCommand(
  fullPerson: CorePersonCommandTarget | null | undefined,
  mode: InlinePersonEditMode,
  form: InlinePersonEditForm | null | undefined,
  opts?: InlinePersonEditOptions,
): PersonCommandResult<CoreUpdatePersonAggregatePayload | null> {
  const detail = fullPerson ?? {};
  const input = form ?? {};
  const options = opts ?? {};
  const version = resolveVersion(detail.version);
  const isViewerSelf = Boolean(options.isViewerSelf);

  if (mode === "name") {
    const displayName = String(input.displayName ?? "").trim();
    if (!displayName) {
      return {
        ok: false,
        code: "missing_display_name",
        message: "请输入姓名",
      };
    }
    const cleanSurname = String(input.surname ?? "").trim();
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: {
        surname: cleanSurname || null,
        generationWord: String(input.generationWord ?? "").trim() || null,
        relationTitle: String(input.relationTitle ?? "").trim() || null,
      },
    };
    const nameOps = buildPrimaryNameOps(detail, displayName, cleanSurname, {
      isViewerSelf,
      onlyIfChanged: true,
    });
    if (nameOps) payload.names = nameOps;
    return { ok: true, payload };
  }

  if (mode === "gender") {
    const genderResult = buildVitalGenderCommand(input.sex ?? "unknown");
    if (!genderResult.ok) return genderResult;
    return {
      ok: true,
      payload: { version, ...genderResult.payload },
    };
  }

  if (mode === "biography") {
    const bioResult = buildBiographySaveCommand(detail, input.biography ?? "", {
      autoBiography: options.autoBiography,
    });
    if (!bioResult.ok) return bioResult;
    if (bioResult.payload === null) {
      return { ok: true, payload: null };
    }
    return {
      ok: true,
      payload: { version, ...bioResult.payload },
    };
  }

  if (mode === "birth") {
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    if (isViewerSelf) {
      return {
        ok: true,
        payload: { version, person: { birthYear: parsedYear } },
      };
    }
    const existingId = String(input.eventId ?? "").trim();
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: { birthYear: parsedYear },
    };
    const eventOps = buildEventMutationOps(
      "birth",
      existingId,
      dateText,
      placeText,
      descText,
    );
    if (eventOps) payload.events = eventOps;
    return { ok: true, payload };
  }

  if (mode === "death") {
    const isLiving = input.isLiving !== false;
    if (isViewerSelf) {
      const parsedYear = isLiving
        ? null
        : extractYearFromDateText(String(input.dateText ?? "").trim());
      return {
        ok: true,
        payload: { version, person: { isLiving, deathYear: parsedYear } },
      };
    }
    const events = Array.isArray(detail.events) ? detail.events : [];
    const deathEv = events.find((e) => e && e.type === "death");
    const burialEv = events.find((e) => e && e.type === "burial");
    if (isLiving) {
      const deleteIds = [deathEv?.id, burialEv?.id].filter((id): id is string =>
        Boolean(id),
      );
      const payload: CoreUpdatePersonAggregatePayload = {
        version,
        person: { isLiving: true, deathYear: null },
      };
      if (deleteIds.length > 0) payload.events = { deleteIds };
      return { ok: true, payload };
    }
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    const parsedYear = extractYearFromDateText(dateText);
    const payload: CoreUpdatePersonAggregatePayload = {
      version,
      person: { isLiving: false, deathYear: parsedYear },
    };
    const existingId = String(input.eventId ?? deathEv?.id ?? "").trim();
    const eventOps = buildEventMutationOps(
      "death",
      existingId,
      dateText,
      placeText,
      descText,
    );
    if (eventOps) payload.events = eventOps;
    return { ok: true, payload };
  }

  if (
    isViewerSelf &&
    (mode === "burial" || mode === "basicInfo" || mode === "event")
  ) {
    return {
      ok: false,
      code: "viewer_self_restricted",
      message: "仅支持编辑本人基础资料",
    };
  }

  if (mode === "burial") {
    const existingId = String(input.eventId ?? "").trim();
    if (options.isDelete) {
      if (!existingId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的埋葬记录",
        };
      }
      return {
        ok: true,
        payload: { version, events: { deleteIds: [existingId] } },
      };
    }
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    if (!dateText && !placeText && !descText) {
      if (existingId) {
        return {
          ok: true,
          payload: { version, events: { deleteIds: [existingId] } },
        };
      }
      return {
        ok: false,
        code: "missing_event_content",
        message: "请填写埋葬时间、地点或说明",
      };
    }
    const eventOps = buildEventMutationOps(
      "burial",
      existingId,
      dateText,
      placeText,
      descText,
    );
    return {
      ok: true,
      payload: {
        version,
        ...(eventOps ? { events: eventOps } : {}),
      },
    };
  }

  if (mode === "basicInfo") {
    const group = input.group === "name" ? "name" : "attribute";
    const rawId = String(input.rawId ?? "").trim();
    if (options.isDelete) {
      if (!rawId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的记录",
        };
      }
      return {
        ok: true,
        payload:
          group === "name"
            ? { version, names: { deleteIds: [rawId] } }
            : { version, attributes: { deleteIds: [rawId] } },
      };
    }
    const value = String(input.value ?? "").trim();
    if (!value) {
      return {
        ok: false,
        code: "missing_value",
        message: "请填写内容",
      };
    }
    const code = String(
      input.code || (group === "name" ? "courtesy" : "occupation"),
    ).trim();
    const customLabel = String(input.customLabel ?? "").trim();
    if (group === "name") {
      if (rawId) {
        return {
          ok: true,
          payload: {
            version,
            names: { update: [{ id: rawId, kind: code, value }] },
          },
        };
      }
      return {
        ok: true,
        payload: {
          version,
          names: { create: [{ kind: code, value, isPrimary: false }] },
        },
      };
    }
    if (code === "custom" && !customLabel) {
      return {
        ok: false,
        code: "missing_custom_label",
        message: "请填写自定义资料名称",
      };
    }
    if (rawId) {
      const patch: CorePersonAttributeUpdateInput = { id: rawId, value };
      if (code === "custom") patch.label = customLabel;
      return {
        ok: true,
        payload: { version, attributes: { update: [patch] } },
      };
    }
    const createItem: CorePersonAttributeCreateInput = { kind: code, value };
    if (code === "custom") createItem.label = customLabel;
    return {
      ok: true,
      payload: { version, attributes: { create: [createItem] } },
    };
  }

  if (mode === "event") {
    const eventId = String(input.eventId ?? "").trim();
    if (options.isDelete) {
      if (!eventId) {
        return {
          ok: false,
          code: "missing_record_id",
          message: "无可删除的事件",
        };
      }
      return {
        ok: true,
        payload: { version, events: { deleteIds: [eventId] } },
      };
    }
    const eventType = String(input.eventType || "career").trim();
    const dateText = String(input.dateText ?? "").trim();
    const placeText = String(input.placeText ?? "").trim();
    const descText = String(input.descText ?? "").trim();
    if (!dateText && !placeText && !descText) {
      return {
        ok: false,
        code: "missing_event_content",
        message: "请至少填写时间、地点或事件描述之一",
      };
    }
    const eventOps = buildEventMutationOps(
      eventType,
      eventId,
      dateText,
      placeText,
      descText,
      true,
    );
    return {
      ok: true,
      payload: {
        version,
        ...(eventOps ? { events: eventOps } : {}),
      },
    };
  }

  return {
    ok: false,
    code: "unsupported_edit_mode",
    message: "不支持的编辑模式",
  };
}

/**
 * 构造全量编辑 PUT /persons/:id/aggregate 请求体。
 * 同步写入 surname、主名自动补建（非 viewerSelf）及显式 biographyManual。
 */
export function buildEditPersonAggregateCommand(
  personDetail: CorePersonCommandTarget | null | undefined,
  form: EditPersonAggregateForm | null | undefined,
  opts?: EditPersonAggregateOptions,
): PersonCommandResult<CoreUpdatePersonAggregatePayload> {
  const detail = personDetail ?? {};
  const input = form ?? {};
  const options = opts ?? {};
  const version = resolveVersion(detail.version);
  const displayName = String(input.displayName ?? "").trim();
  if (!displayName) {
    return {
      ok: false,
      code: "missing_display_name",
      message: "请输入姓名",
    };
  }

  const surname = String(input.surname ?? "").trim();
  const generationWord = String(input.generationWord ?? "").trim();
  const relationTitle = String(input.relationTitle ?? "").trim();
  const biography = String(input.biography ?? "").trim();
  const biographyManual = computeNextBiographyManual(
    biography,
    options.autoBiography,
  );
  const fallbackSex = normalizeSex(detail.sex, "unknown");
  const sex = normalizeSex(input.sex, fallbackSex);
  const isLiving = input.isLiving !== false;
  const birthYear = parseOptionalYear(input.birthYear);
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);

  const payload: CoreUpdatePersonAggregatePayload = {
    version,
    person: {
      sex,
      surname: surname || null,
      birthYear,
      deathYear,
      isLiving,
      generationWord: generationWord || null,
      relationTitle: relationTitle || null,
      biography: biography || null,
      biographyManual,
    },
  };

  const nameOps = buildPrimaryNameOps(detail, displayName, surname, {
    isViewerSelf: options.isViewerSelf,
    onlyIfChanged: true,
  });
  if (nameOps) {
    payload.names = nameOps;
  }

  return { ok: true, payload };
}

/**
 * 构造新增亲属 POST /relatives 请求体。
 * 默认支持 5 基础角色映射，并支持可选 `kind` / `toRoleLabel` 兼容 Web 13 亲属称谓。
 */
export function buildCreateRelativeCommand(
  input: BuildCreateRelativeCommandInput,
): PersonCommandResult<CoreCreateRelativePayload> {
  const anchorPersonId = String(input.anchorPersonId ?? "").trim();
  if (!anchorPersonId) {
    return {
      ok: false,
      code: "missing_anchor_person_id",
      message: "缺少关联人物",
    };
  }

  const roleConfig =
    RELATIVE_ROLE_DEFAULTS[input.role as CoreRelativeRole] ?? null;
  if (!roleConfig) {
    return {
      ok: false,
      code: "unsupported_relation_role",
      message: `不支持的亲属关系：${String(input.role)}`,
    };
  }

  const personRes = buildCreatePersonBody(
    input.form,
    roleConfig.defaultSex,
    input.lineageId,
  );
  if (!personRes.ok) return personRes;

  const relation: CoreCreateRelativeRelationPayload = {
    direction: roleConfig.direction,
    kind: input.kind ?? roleConfig.kind,
  };
  const toRoleLabel = String(input.toRoleLabel ?? "").trim();
  if (toRoleLabel) relation.toRoleLabel = toRoleLabel;

  return {
    ok: true,
    payload: {
      anchorPersonId,
      person: personRes.payload,
      relations: [relation],
    },
  };
}

/** 构造空谱系创建始祖 POST /persons 请求体。 */
export function buildCreateProgenitorCommand(
  input: BuildCreateProgenitorCommandInput,
): PersonCommandResult<CoreCreatePersonPayload> {
  return buildCreatePersonBody(input.form, "male", input.lineageId);
}
