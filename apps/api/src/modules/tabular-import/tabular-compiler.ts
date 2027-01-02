import type { PersonSex } from "@yunpu/shared";
import { serializeGedcomV7 } from "../gedcom/gedcomSerializer";
import type {
  GedcomExportBundle,
  GedcomExportEvent,
  GedcomExportPerson,
  GedcomExportRelation,
} from "../gedcom/gedcomTypes";
import { normalizePhoneForMatch } from "../person-binding/helpers";
import { parseCsvText } from "./csv-parser";
import { parseXlsxBuffer } from "./ooxml-xlsx";

export type TabularDiagnosticSeverity = "error" | "warning";

export interface TabularRowDiagnostic {
  rowNumber: number;
  column: string;
  severity: TabularDiagnosticSeverity;
  code:
    | "MISSING_HEADER"
    | "MISSING_NAME"
    | "DUPLICATE_CODE"
    | "AMBIGUOUS_REF"
    | "UNRESOLVED_REF"
    | "SELF_REFERENCE"
    | "PARENT_CYCLE"
    | "INVALID_DATE"
    | "INVALID_PHONE";
  message: string;
}

export interface TabularCompileResult {
  rowCount: number;
  personCount: number;
  relationCount: number;
  diagnostics: TabularRowDiagnostic[];
  hasBlockingErrors: boolean;
  gedcomText: string | null;
}

type CanonicalColumnKey =
  | "code"
  | "name"
  | "sex"
  | "generation"
  | "generationWord"
  | "courtesyName"
  | "birthDate"
  | "birthPlace"
  | "residence"
  | "deathOrLiving"
  | "burialPlace"
  | "educationLevel"
  | "school"
  | "major"
  | "employer"
  | "position"
  | "title"
  | "phone"
  | "father"
  | "mother"
  | "spouse"
  | "biography";

const HEADER_ALIASES: Record<CanonicalColumnKey, readonly string[]> = {
  code: ["编号", "序号", "id", "code", "编码"],
  name: ["姓名", "名字", "名称", "name", "全名"],
  sex: ["性别", "sex", "gender"],
  generation: ["世代", "世系", "代数", "第几代", "generation"],
  generationWord: ["字辈", "派语", "行辈", "generationword"],
  courtesyName: ["字/号", "字号", "字", "号", "别名", "courtesy"],
  birthDate: ["出生日期", "生年", "出生年份", "生日", "birth"],
  birthPlace: ["生地", "出生地", "出生地点", "祖籍", "birthplace"],
  residence: ["现居地", "居住地", "常住地", "住址", "residence"],
  deathOrLiving: [
    "逝世年份(在世留空)",
    "逝世日期(在世留空)",
    "逝世年份",
    "逝世日期",
    "卒年/在世",
    "卒年",
    "在世",
    "在世状态",
    "death",
  ],
  burialPlace: ["葬地", "安葬地", "安葬地点", "墓地", "burial", "burialplace"],
  educationLevel: ["学历", "学位", "文化程度", "education"],
  school: ["学校", "毕业院校", "院校", "毕业学校", "school"],
  major: ["专业", "所学专业", "major"],
  employer: ["单位", "工作单位", "任职单位", "公司", "机构", "company"],
  position: ["职务", "职位", "职业", "岗位", "position", "occupation"],
  title: ["头衔", "职称", "荣誉头衔", "社会职务", "title"],
  phone: [
    "手机",
    "手机号",
    "手机号码",
    "联系电话",
    "电话",
    "联系方式",
    "phone",
    "mobile",
    "tel",
  ],
  father: ["父亲", "父亲(编号或姓名)", "父", "father"],
  mother: ["母亲", "母亲(编号或姓名)", "母", "mother"],
  spouse: ["配偶", "配偶(编号或姓名)", "妻", "夫", "spouse"],
  biography: ["备注", "生平/备注", "生平", "传记", "biography", "notes"],
};

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "");
}

function mapHeaders(
  headerRow: readonly string[],
): Map<CanonicalColumnKey, number> {
  const map = new Map<CanonicalColumnKey, number>();
  for (let i = 0; i < headerRow.length; i++) {
    const normalized = normalizeHeader(headerRow[i] ?? "");
    if (!normalized) continue;
    for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<
      [CanonicalColumnKey, readonly string[]]
    >) {
      if (map.has(key)) continue;
      if (aliases.some((alias) => normalizeHeader(alias) === normalized)) {
        map.set(key, i);
        break;
      }
    }
  }
  return map;
}

function parseSex(raw: string): PersonSex {
  const v = raw.trim().toLowerCase();
  if (v === "男" || v === "m" || v === "male") return "male";
  if (v === "女" || v === "f" || v === "female") return "female";
  return "unknown";
}

/**
 * 兼容用户从旧 Excel 粘贴过来的序列号日期（如 20729 -> 1956-10-01）。
 * 仅对 (2500, 100000) 区间的纯数字生效（对应 1906-11-05 ~ 2173-10-14），
 * 避免与四位年份（1..2500）冲突。
 */
function parseExcelSerialDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\d{4,5}(?:\.0+)?$/.test(trimmed)) return null;
  const serial = Math.floor(Number(trimmed));
  if (!Number.isFinite(serial) || serial <= 2500 || serial >= 100000) {
    return null;
  }
  // Excel 1900 日期系统基准（含 1900 闰年偏移）：1899-12-30 + serial 天
  const utcMs = Date.UTC(1899, 11, 30) + serial * 86_400_000;
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function extractYear(raw: string): number | null {
  const serialIso = parseExcelSerialDate(raw);
  if (serialIso) {
    return Number.parseInt(serialIso.slice(0, 4), 10);
  }
  const m = /(\d{4})/.exec(raw.trim());
  if (!m?.[1]) return null;
  const year = Number.parseInt(m[1], 10);
  if (year < 1 || year > 2500) return null;
  return year;
}

function buildGregorianStructuredDate(
  year: number | null,
  sortDate: string | null,
  raw: string | null,
): GedcomExportEvent["structuredDate"] {
  if (!year) return null;
  const isoDate = sortDate ?? `${String(year).padStart(4, "0")}-01-01`;
  const isYearOnly = !sortDate || sortDate.endsWith("-01-01");
  return {
    schemaVersion: 2,
    kind: "date",
    qualifier: "exact",
    calendar: "gregorian",
    precision: isYearOnly ? "year" : "day",
    date: isoDate,
    ...(raw ? { phrase: raw } : {}),
  };
}

function parseIsoOrYearSortDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const serialIso = parseExcelSerialDate(trimmed);
  if (serialIso) return serialIso;
  const full = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(trimmed);
  if (full?.[1] && full[2] && full[3]) {
    return `${full[1]}-${full[2].padStart(2, "0")}-${full[3].padStart(2, "0")}`;
  }
  const compactYmd = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compactYmd?.[1] && compactYmd[2] && compactYmd[3]) {
    const mm = Number.parseInt(compactYmd[2], 10);
    const dd = Number.parseInt(compactYmd[3], 10);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${compactYmd[1]}-${compactYmd[2]}-${compactYmd[3]}`;
    }
  }
  const ym = /^(\d{4})[-/.年](\d{1,2})月?$/.exec(trimmed);
  if (ym?.[1] && ym[2]) {
    return `${ym[1]}-${ym[2].padStart(2, "0")}-01`;
  }
  const compactYm = /^(\d{4})(\d{2})$/.exec(trimmed);
  if (compactYm?.[1] && compactYm[2]) {
    const mm = Number.parseInt(compactYm[2], 10);
    if (mm >= 1 && mm <= 12) {
      return `${compactYm[1]}-${compactYm[2]}-01`;
    }
  }
  const y = /^(\d{4})年?$/.exec(trimmed);
  if (y?.[1]) {
    return `${y[1]}-01-01`;
  }
  return null;
}

function inferLivingAndDeath(raw: string): {
  isLiving: boolean;
  deathYear: number | null;
  deathSortDate: string | null;
  deathRaw: string | null;
} {
  const v = raw.trim();
  if (
    !v ||
    v === "在世" ||
    v === "健在" ||
    v === "是" ||
    v.toLowerCase() === "living"
  ) {
    return {
      isLiving: true,
      deathYear: null,
      deathSortDate: null,
      deathRaw: null,
    };
  }
  if (
    v === "已故" ||
    v === "故" ||
    v === "否" ||
    v.toLowerCase() === "deceased"
  ) {
    return {
      isLiving: false,
      deathYear: null,
      deathSortDate: null,
      deathRaw: null,
    };
  }
  const year = extractYear(v);
  const sortDate = parseIsoOrYearSortDate(v);
  if (year !== null) {
    return {
      isLiving: false,
      deathYear: year,
      deathSortDate: sortDate,
      deathRaw: v,
    };
  }
  return {
    isLiving: true,
    deathYear: null,
    deathSortDate: null,
    deathRaw: null,
  };
}

interface ParsedRowRecord {
  rowNumber: number;
  id: string;
  code: string | null;
  displayName: string;
  sex: PersonSex;
  generationWord: string | null;
  courtesyName: string | null;
  birthYear: number | null;
  birthSortDate: string | null;
  birthRaw: string | null;
  birthPlace: string | null;
  residence: string | null;
  isLiving: boolean;
  deathYear: number | null;
  deathSortDate: string | null;
  deathRaw: string | null;
  burialPlace: string | null;
  educationLevel: string | null;
  school: string | null;
  major: string | null;
  employer: string | null;
  position: string | null;
  title: string | null;
  phone: string | null;
  fatherRef: string;
  motherRef: string;
  spouseRef: string;
  biography: string | null;
}

function isRowEmpty(cells: readonly string[]): boolean {
  return cells.every((c) => !c || c.trim().length === 0);
}

/**
 * 将二维表格行编译为规范 GEDCOM 7.0 文本及行级诊断列表（ADR-0243）。
 */
export function compileTabularRowsToGedcom(
  rawRows: ReadonlyArray<readonly string[]>,
  options: { lineageName?: string; surname?: string | null } = {},
): TabularCompileResult {
  const diagnostics: TabularRowDiagnostic[] = [];
  const nonEmptyRows = rawRows
    .map((cells, idx) => ({ cells, rowNumber: idx + 1 }))
    .filter((entry) => !isRowEmpty(entry.cells));

  if (nonEmptyRows.length === 0) {
    diagnostics.push({
      rowNumber: 1,
      column: "表头",
      severity: "error",
      code: "MISSING_HEADER",
      message: "表格为空，请先下载标准模板并填写至少一位族人",
    });
    return {
      rowCount: 0,
      personCount: 0,
      relationCount: 0,
      diagnostics,
      hasBlockingErrors: true,
      gedcomText: null,
    };
  }

  const headerEntry = nonEmptyRows[0];
  const headerMap = mapHeaders(headerEntry?.cells ?? []);
  if (!headerMap.has("name")) {
    diagnostics.push({
      rowNumber: headerEntry?.rowNumber ?? 1,
      column: "姓名",
      severity: "error",
      code: "MISSING_HEADER",
      message: "未识别到必填列「姓名」，请使用系统提供的标准模板表头",
    });
    return {
      rowCount: 0,
      personCount: 0,
      relationCount: 0,
      diagnostics,
      hasBlockingErrors: true,
      gedcomText: null,
    };
  }

  const dataEntries = nonEmptyRows.slice(1);
  const readCell = (
    cells: readonly string[],
    key: CanonicalColumnKey,
  ): string => {
    const colIdx = headerMap.get(key);
    if (colIdx === undefined) return "";
    return (cells[colIdx] ?? "").trim();
  };

  const records: ParsedRowRecord[] = [];
  const byCode = new Map<string, ParsedRowRecord>();
  const byName = new Map<string, ParsedRowRecord[]>();

  for (let i = 0; i < dataEntries.length; i++) {
    const entry = dataEntries[i];
    if (!entry) continue;
    const { cells, rowNumber } = entry;
    const displayName = readCell(cells, "name");
    if (!displayName) {
      diagnostics.push({
        rowNumber,
        column: "姓名",
        severity: "error",
        code: "MISSING_NAME",
        message: `第 ${rowNumber} 行缺少必填项「姓名」`,
      });
      continue;
    }

    const code = readCell(cells, "code") || null;
    if (code) {
      if (byCode.has(code)) {
        diagnostics.push({
          rowNumber,
          column: "编号",
          severity: "error",
          code: "DUPLICATE_CODE",
          message: `第 ${rowNumber} 行「编号」重复（${code}），请确保每人编号唯一`,
        });
        continue;
      }
    }

    const birthRaw = readCell(cells, "birthDate") || null;
    const birthYear = birthRaw ? extractYear(birthRaw) : null;
    const birthSortDate = birthRaw ? parseIsoOrYearSortDate(birthRaw) : null;
    if (birthRaw && birthYear === null) {
      diagnostics.push({
        rowNumber,
        column: "出生日期",
        severity: "warning",
        code: "INVALID_DATE",
        message: `第 ${rowNumber} 行「出生日期」无法解析年份（${birthRaw}），已按原文保留`,
      });
    }

    const deathRawCell = readCell(cells, "deathOrLiving");
    const deathInfo = inferLivingAndDeath(deathRawCell);
    const burialPlace = readCell(cells, "burialPlace") || null;
    // 若填写了葬地且未显式写“在世”，自动判定为已故，避免逻辑冲突
    const explicitLiving =
      deathRawCell === "在世" ||
      deathRawCell === "健在" ||
      deathRawCell === "是";
    const isLiving =
      burialPlace && !explicitLiving ? false : deathInfo.isLiving;

    const phoneRawCell = readCell(cells, "phone");
    // 兼容旧 Excel 将 11 位手机号存成科学计数法或浮点数（如 1.3800138E+10 / 13800138000.0）
    const phoneRaw = /^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(phoneRawCell)
      ? Math.round(Number(phoneRawCell)).toString()
      : /^\d{7,15}\.0+$/.test(phoneRawCell)
        ? (phoneRawCell.split(".")[0] ?? phoneRawCell)
        : phoneRawCell;
    let phone: string | null = null;
    if (phoneRaw) {
      const normalizedPhone = normalizePhoneForMatch(phoneRaw);
      if (normalizedPhone) {
        phone = normalizedPhone;
      } else {
        phone = phoneRaw;
        diagnostics.push({
          rowNumber,
          column: "手机",
          severity: "warning",
          code: "INVALID_PHONE",
          message: `第 ${rowNumber} 行「手机」格式不够规范（${phoneRaw}），已原样保留，可能无法用于自动审批绑定`,
        });
      }
    }

    const rec: ParsedRowRecord = {
      rowNumber,
      id: `P${i + 1}`,
      code,
      displayName,
      sex: parseSex(readCell(cells, "sex")),
      generationWord: readCell(cells, "generationWord") || null,
      courtesyName: readCell(cells, "courtesyName") || null,
      birthYear,
      birthSortDate,
      birthRaw,
      birthPlace: readCell(cells, "birthPlace") || null,
      residence: readCell(cells, "residence") || null,
      isLiving,
      deathYear: deathInfo.deathYear,
      deathSortDate: deathInfo.deathSortDate,
      deathRaw: deathInfo.deathRaw,
      burialPlace,
      educationLevel: readCell(cells, "educationLevel") || null,
      school: readCell(cells, "school") || null,
      major: readCell(cells, "major") || null,
      employer: readCell(cells, "employer") || null,
      position: readCell(cells, "position") || null,
      title: readCell(cells, "title") || null,
      phone,
      fatherRef: readCell(cells, "father"),
      motherRef: readCell(cells, "mother"),
      spouseRef: readCell(cells, "spouse"),
      biography: readCell(cells, "biography") || null,
    };

    records.push(rec);
    if (code) byCode.set(code, rec);
    const list = byName.get(displayName) ?? [];
    list.push(rec);
    byName.set(displayName, list);
  }

  // 解析关系引用（优先编号，其次唯一姓名）
  const resolveRef = (
    ref: string,
    source: ParsedRowRecord,
    columnLabel: string,
  ): ParsedRowRecord | null => {
    if (!ref) return null;
    const byCodeHit = byCode.get(ref);
    if (byCodeHit) {
      if (byCodeHit.id === source.id) {
        diagnostics.push({
          rowNumber: source.rowNumber,
          column: columnLabel,
          severity: "error",
          code: "SELF_REFERENCE",
          message: `第 ${source.rowNumber} 行「${columnLabel}」不能引用本人（${ref}）`,
        });
        return null;
      }
      return byCodeHit;
    }

    const nameHits = byName.get(ref) ?? [];
    if (nameHits.length === 1) {
      const hit = nameHits[0];
      if (hit && hit.id === source.id) {
        diagnostics.push({
          rowNumber: source.rowNumber,
          column: columnLabel,
          severity: "error",
          code: "SELF_REFERENCE",
          message: `第 ${source.rowNumber} 行「${columnLabel}」不能引用本人（${ref}）`,
        });
        return null;
      }
      return hit ?? null;
    }
    if (nameHits.length > 1) {
      diagnostics.push({
        rowNumber: source.rowNumber,
        column: columnLabel,
        severity: "error",
        code: "AMBIGUOUS_REF",
        message: `第 ${source.rowNumber} 行「${columnLabel}」存在 ${nameHits.length} 位同名「${ref}」，请在表格中新增一列「编号」区分同名族人，并在引用处改填编号`,
      });
      return null;
    }

    diagnostics.push({
      rowNumber: source.rowNumber,
      column: columnLabel,
      severity: "warning",
      code: "UNRESOLVED_REF",
      message: `第 ${source.rowNumber} 行「${columnLabel}」未在表内找到「${ref}」，该关系已跳过`,
    });
    return null;
  };

  const relations: GedcomExportRelation[] = [];
  const relationKeySet = new Set<string>();
  const childrenByParent = new Map<string, string[]>();
  let relSeq = 1;

  const addParentChild = (parent: ParsedRowRecord, child: ParsedRowRecord) => {
    const key = `parent:${parent.id}->${child.id}`;
    if (relationKeySet.has(key)) return;
    relationKeySet.add(key);
    relations.push({
      id: `R${relSeq++}`,
      fromPersonId: parent.id,
      toPersonId: child.id,
      kind: "biological_parent",
      isPrimary: true,
      sortOrder: child.rowNumber,
    });
    const list = childrenByParent.get(parent.id) ?? [];
    list.push(child.id);
    childrenByParent.set(parent.id, list);
  };

  const addSpouse = (a: ParsedRowRecord, b: ParsedRowRecord) => {
    const [first, second] = a.id < b.id ? [a, b] : [b, a];
    const key = `spouse:${first.id}::${second.id}`;
    if (relationKeySet.has(key)) return;
    relationKeySet.add(key);
    relations.push({
      id: `R${relSeq++}`,
      fromPersonId: first.id,
      toPersonId: second.id,
      kind: "spouse",
      isPrimary: true,
      sortOrder: 0,
    });
  };

  for (const rec of records) {
    const father = resolveRef(rec.fatherRef, rec, "父亲");
    const mother = resolveRef(rec.motherRef, rec, "母亲");
    const spouse = resolveRef(rec.spouseRef, rec, "配偶");

    if (father) addParentChild(father, rec);
    if (mother) addParentChild(mother, rec);
    if (father && mother) addSpouse(father, mother);
    if (spouse) addSpouse(rec, spouse);
  }

  // 亲子有向图环路检测（三色 DFS）
  const color = new Map<string, 0 | 1 | 2>();
  const recById = new Map(records.map((r) => [r.id, r]));
  const dfsCycle = (nodeId: string): boolean => {
    color.set(nodeId, 1);
    for (const childId of childrenByParent.get(nodeId) ?? []) {
      const c = color.get(childId) ?? 0;
      if (c === 1) {
        const offender = recById.get(childId);
        diagnostics.push({
          rowNumber: offender?.rowNumber ?? 1,
          column: "父亲/母亲",
          severity: "error",
          code: "PARENT_CYCLE",
          message: `检测到世系环路（涉及「${offender?.displayName ?? childId}」），请检查父亲/母亲引用`,
        });
        return true;
      }
      if (c === 0 && dfsCycle(childId)) return true;
    }
    color.set(nodeId, 2);
    return false;
  };
  for (const rec of records) {
    if ((color.get(rec.id) ?? 0) === 0) {
      if (dfsCycle(rec.id)) break;
    }
  }

  const hasBlockingErrors = diagnostics.some((d) => d.severity === "error");
  if (hasBlockingErrors || records.length === 0) {
    return {
      rowCount: dataEntries.length,
      personCount: records.length,
      relationCount: relations.length,
      diagnostics,
      hasBlockingErrors: true,
      gedcomText: null,
    };
  }

  // 组装 GedcomExportBundle 并序列化为标准 GEDCOM 7.0 文本，无缝接入既有 GEDCOM 导入/合并引擎
  const persons: GedcomExportPerson[] = records.map((rec) => {
    const personSurname =
      rec.displayName.length >= 2 ? rec.displayName.slice(0, 1) : null;
    const givenValue =
      personSurname && rec.displayName.length >= 2
        ? rec.displayName.slice(1)
        : rec.displayName;
    const names: GedcomExportPerson["names"] = [
      { kind: "formal", value: givenValue, isPrimary: true },
    ];
    if (rec.courtesyName) {
      names.push({
        kind: "courtesy",
        value: rec.courtesyName,
        isPrimary: false,
      });
    }
    const events: GedcomExportEvent[] = [];
    let eventOrder = 0;
    if (rec.birthSortDate || rec.birthRaw || rec.birthPlace) {
      events.push({
        type: "birth",
        personId: rec.id,
        sortDate: rec.birthSortDate,
        structuredDate: buildGregorianStructuredDate(
          rec.birthYear,
          rec.birthSortDate,
          rec.birthRaw,
        ),
        place: rec.birthPlace,
        sortOrder: eventOrder++,
      });
    }
    if (rec.residence) {
      events.push({
        type: "residence",
        personId: rec.id,
        place: rec.residence,
        sortOrder: eventOrder++,
      });
    }
    if (rec.educationLevel || rec.school || rec.major) {
      events.push({
        type: "education",
        personId: rec.id,
        subType: rec.educationLevel,
        agency: rec.school,
        description: rec.major ? `专业：${rec.major}` : null,
        sortOrder: eventOrder++,
      });
    }
    if (rec.employer || rec.position) {
      events.push({
        type: "career",
        personId: rec.id,
        agency: rec.employer,
        subType: rec.position,
        sortOrder: eventOrder++,
      });
    }
    if (!rec.isLiving && (rec.deathSortDate || rec.deathRaw)) {
      events.push({
        type: "death",
        personId: rec.id,
        sortDate: rec.deathSortDate,
        structuredDate: buildGregorianStructuredDate(
          rec.deathYear,
          rec.deathSortDate,
          rec.deathRaw,
        ),
        sortOrder: eventOrder++,
      });
    }
    if (rec.burialPlace) {
      events.push({
        type: "burial",
        personId: rec.id,
        place: rec.burialPlace,
        sortOrder: eventOrder++,
      });
    }

    return {
      id: rec.id,
      surname: personSurname,
      displayName: rec.displayName,
      sex: rec.sex,
      isLiving: rec.isLiving,
      generationWord: rec.generationWord,
      relationTitle: rec.title,
      biography: rec.biography,
      birthYear: rec.birthYear,
      deathYear: rec.deathYear,
      names,
      events,
      ...(rec.phone
        ? {
            attributes: [
              {
                kind: "phone" as const,
                label: "手机",
                value: rec.phone,
                visibility: "editors_only" as const,
              },
            ],
          }
        : {}),
    };
  });

  const bundle: GedcomExportBundle = {
    lineage: {
      name: options.lineageName?.trim() || "Excel 批量导入世系",
      surname: options.surname ?? null,
    },
    persons,
    relations,
    coupleEvents: [],
    exportedAt: new Date(),
    includePrivate: true,
  };

  const gedcomText = serializeGedcomV7(bundle);

  return {
    rowCount: dataEntries.length,
    personCount: persons.length,
    relationCount: relations.length,
    diagnostics,
    hasBlockingErrors: false,
    gedcomText,
  };
}

/**
 * 统一入口：根据文件名与二进制内容解析 `.xlsx` 或 `.csv` 并编译为 GEDCOM 7.0。
 */
export function compileTabularFileBuffer(input: {
  fileName: string;
  content: Uint8Array;
  lineageName?: string;
  surname?: string | null;
}): TabularCompileResult {
  const lower = input.fileName.trim().toLowerCase();
  const rows = lower.endsWith(".csv")
    ? parseCsvText(new TextDecoder("utf-8").decode(input.content))
    : parseXlsxBuffer(input.content);
  return compileTabularRowsToGedcom(rows, {
    lineageName: input.lineageName,
    surname: input.surname,
  });
}
