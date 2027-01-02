import {
  type ApiRelationKind,
  extractGregorianYearFromDate,
  type GedcomDiagnostic,
  type GedcomProvenance,
  type GedcomUnknownTagSummary,
  type GenealogyDateInput,
  type GenealogyPlaceInput,
  type PersonNameKind,
  type VisibilityLevel,
} from "@yunpu/shared";
import {
  cleanRedundantEventSubType,
  mapGedcomTagToCoupleEventType,
  mapGedcomTagToPersonEventType,
  mapPediToRelationKind,
  normalizeEventTypeFromSubType,
  parseGedcomDateToStructured,
  parseGedcomName,
  parseGedcomPlaceToStructured,
  parseGedcomSdateToIso,
  parseSexFromGedcom,
  unescapeGedcomPayload,
} from "./gedcomMappings";
import {
  type GedcomImportCoupleEvent,
  type GedcomImportPerson,
  type GedcomImportRelation,
  type GedcomImportResult,
  type GedcomNode,
  LABEL_TO_NAME_KIND,
  NAME_KIND_SET,
  PARENT_RELATION_SET,
  resolvePersonNameLabel,
} from "./gedcomTypes";

/**
 * GEDCOM 7.0 结构化诊断解析器（兼顾 5.5.1 CONT/CONC、共享注释 SNOTE、有向无环图校验与 12 类结构化诊断，ADR-0040 / ADR-0144）。
 */

const MAX_RAW_LINE_LEN = 120;

const KNOWN_TOP_LEVEL_TAGS = new Set([
  "HEAD",
  "TRLR",
  "INDI",
  "FAM",
  "SNOTE",
  "NOTE",
  "SUBM",
  "SOUR",
  "REPO",
  "OBJE",
]);

const KNOWN_INDI_CHILD_TAGS = new Set([
  "NAME",
  "SEX",
  "FACT",
  "TITL",
  "NATI",
  "RELI",
  "PHON",
  "NOTE",
  "FAMC",
  "FAMS",
  "CHAN",
  "CREA",
  "UID",
  "_UID",
  "EXID",
  "REFN",
  "RESN",
  "SOUR",
  "OBJE",
  "_YUNPU_GEN_WORD",
  "_YUNPU_REL_TITLE",
]);

const KNOWN_FAM_CHILD_TAGS = new Set([
  "HUSB",
  "WIFE",
  "CHIL",
  "NOTE",
  "NCHI",
  "RESI",
  "CHAN",
  "CREA",
  "UID",
  "EXID",
  "REFN",
  "RESN",
  "SOUR",
  "OBJE",
]);

const SKIPPED_STANDARD_TOP_LEVEL_LABELS: ReadonlyArray<
  readonly [string, string]
> = [
  ["SOUR", "来源（SOUR）"],
  ["REPO", "仓储（REPO）"],
  ["OBJE", "媒体对象（OBJE）"],
  ["SUBM", "提交者（SUBM）"],
];

const VALID_SEX_VALUES = new Set(["M", "F", "X", "U"]);

function clipRawLine(line: string): string {
  const trimmed = line.trim();
  if (trimmed.length <= MAX_RAW_LINE_LEN) return trimmed;
  return `${trimmed.slice(0, MAX_RAW_LINE_LEN - 1)}…`;
}

class UnknownTagTracker {
  private readonly counts = new Map<
    string,
    { count: number; sampleLineNumber?: number }
  >();

  record(tag: string, lineNumber?: number): void {
    const existing = this.counts.get(tag);
    if (existing) {
      existing.count += 1;
    } else {
      this.counts.set(tag, { count: 1, sampleLineNumber: lineNumber });
    }
  }

  toSummary(): GedcomUnknownTagSummary[] {
    return Array.from(this.counts.entries())
      .map(([tag, info]) => ({
        tag,
        count: info.count,
        sampleLineNumber: info.sampleLineNumber,
      }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }
}

function parseGedcomTree(
  rawText: string,
  diagnostics: GedcomDiagnostic[],
): { roots: GedcomNode[]; lineCount: number } {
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
      diagnostics.push({
        severity: "warning",
        code: "INVALID_SYNTAX",
        lineNumber: i + 1,
        rawLine: clipRawLine(line),
        message: `第 ${i + 1} 行格式无法识别，已跳过`,
        suggestion:
          "检查该行是否符合「层级 [标识] 标签 [值]」的标准 GEDCOM 行格式，或是否因换行异常导致断行。",
      });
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
      rawLine: clipRawLine(line),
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
      diagnostics.push({
        severity: "warning",
        code: "INVALID_LEVEL",
        lineNumber: i + 1,
        rawLine: clipRawLine(line),
        message: `第 ${i + 1} 行层级异常（缺少父级），已跳过`,
        suggestion:
          "确认文件开头是否缺少 0 级记录头（如 0 HEAD 或 0 @I1@ INDI）。",
      });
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

  return { roots, lineCount: rawLines.length };
}

function findChild(node: GedcomNode, tag: string): GedcomNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function findChildren(node: GedcomNode, tag: string): GedcomNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function resolveNoteValue(
  noteNode: GedcomNode,
  snoteMap: Map<string, string>,
  diagnostics: GedcomDiagnostic[],
  context: { xref?: string; personName?: string },
): string {
  const trimmed = noteNode.value.trim();
  if (/^@[^@\s]+@$/.test(trimmed)) {
    const resolved = snoteMap.get(trimmed);
    if (resolved === undefined) {
      diagnostics.push({
        severity: "warning",
        code: "DANGLING_XREF",
        lineNumber: noteNode.lineNumber,
        rawLine: noteNode.rawLine,
        xref: context.xref,
        personName: context.personName,
        message: `第 ${noteNode.lineNumber} 行引用了不存在的共享注释 ${trimmed}，已忽略`,
        suggestion: `检查文件中是否缺少对应的 0 ${trimmed} SNOTE（或 NOTE）记录。`,
      });
      return "";
    }
    return resolved;
  }
  return trimmed;
}

interface SourParseContext {
  sourMap: Map<string, string>;
  usedSourXrefs: Set<string>;
  consumedInlineSourNodes: Set<GedcomNode>;
}

function parseEventNode(
  node: GedcomNode,
  snoteMap: Map<string, string>,
  sourCtx: SourParseContext,
  diagnostics: GedcomDiagnostic[],
  context: { xref?: string; personName?: string },
): {
  subType?: string;
  structuredDate: GenealogyDateInput | null;
  sortDate?: string;
  place?: string;
  structuredPlace: GenealogyPlaceInput | null;
  cause?: string;
  agency?: string;
  source?: string;
  description?: string;
  visibility?: VisibilityLevel;
} {
  const dateNode = findChild(node, "DATE");
  const datePhrase = dateNode
    ? findChild(dateNode, "PHRASE")?.value
    : undefined;
  const dateTime = dateNode ? findChild(dateNode, "TIME")?.value : undefined;
  const yunpuDate = dateNode
    ? findChild(dateNode, "_YUNPU_DATE")?.value
    : undefined;
  const structuredDate = parseGedcomDateToStructured(
    dateNode?.value,
    datePhrase,
    yunpuDate,
    dateTime,
  );

  if (
    dateNode &&
    dateNode.value.trim() &&
    !yunpuDate &&
    structuredDate?.kind === "phrase"
  ) {
    diagnostics.push({
      severity: "warning",
      code: "DATE_FALLBACK",
      lineNumber: dateNode.lineNumber,
      rawLine: dateNode.rawLine,
      xref: context.xref,
      personName: context.personName,
      message: `第 ${dateNode.lineNumber} 行日期「${dateNode.value.trim()}」无法解析为标准公历日期，已保留原文文本`,
      suggestion:
        "标准 GEDCOM 公历日期格式如 12 MAY 1990 或 ABT 1890；若为农历/年号日期可忽略此提示。",
    });
  }

  const placeNode = findChild(node, "PLAC");
  const yunpuPlace = placeNode
    ? findChild(placeNode, "_YUNPU_PLACE")?.value
    : undefined;
  // ADR-0158：普通 PLAC 仅写入扁平 place 字段，避免与 structuredPlace 双写；仅存在旧版 _YUNPU_PLACE 扩展标签时保留 structuredPlace
  const structuredPlace = yunpuPlace
    ? parseGedcomPlaceToStructured(undefined, yunpuPlace)
    : null;

  const noteTexts = findChildren(node, "NOTE")
    .map((n) => resolveNoteValue(n, snoteMap, diagnostics, context))
    .filter(Boolean);
  const subType = findChild(node, "TYPE")?.value.trim() || undefined;
  const sortDate = parseGedcomSdateToIso(findChild(node, "SDATE")?.value);
  const resnRaw = findChild(node, "RESN")?.value.trim().toUpperCase() ?? "";
  const visibility: VisibilityLevel | undefined =
    resnRaw.includes("CONFIDENTIAL") || resnRaw.includes("PRIVACY")
      ? "editors_only"
      : undefined;

  const place = placeNode?.value.trim() || undefined;
  const cause = findChild(node, "CAUS")?.value.trim() || undefined;
  const agency = findChild(node, "AGNC")?.value.trim() || undefined;

  const sourParts: string[] = [];
  for (const sourNode of findChildren(node, "SOUR")) {
    const rawVal = sourNode.value.trim();
    const pageVal = findChild(sourNode, "PAGE")?.value.trim();
    const dataNode = findChild(sourNode, "DATA");
    const dataText = dataNode
      ? findChild(dataNode, "TEXT")?.value.trim()
      : undefined;
    const formatPart = (base: string): string => {
      const head = pageVal ? `${base} ${pageVal}` : base;
      return dataText ? `${head}（${dataText}）` : head;
    };
    if (/^@[^@\s]+@$/.test(rawVal)) {
      const resolved = sourCtx.sourMap.get(rawVal);
      if (resolved) {
        sourCtx.usedSourXrefs.add(rawVal);
        sourParts.push(formatPart(resolved));
      }
    } else if (rawVal) {
      sourCtx.consumedInlineSourNodes.add(sourNode);
      sourParts.push(formatPart(rawVal));
    }
  }
  const source = sourParts.join("；").trim() || undefined;

  const descriptionParts = [
    node.value && node.value.toUpperCase() !== "Y" ? node.value.trim() : "",
    ...noteTexts,
  ].filter(Boolean);
  const description = descriptionParts.join("\n").trim() || undefined;

  return {
    subType,
    structuredDate,
    sortDate,
    place,
    structuredPlace,
    cause,
    agency,
    source,
    description,
    visibility,
  };
}

function parsePersonNames(
  node: GedcomNode,
  xref: string,
  diagnostics: GedcomDiagnostic[],
): {
  displayName: string;
  surname?: string;
  namePrefix?: string;
  nameSuffix?: string;
  aliases: GedcomImportPerson["names"];
} {
  const nameNodes = findChildren(node, "NAME");
  let displayName = "未命名";
  let surname: string | undefined;
  let namePrefix: string | undefined;
  let nameSuffix: string | undefined;
  const aliases: GedcomImportPerson["names"] = [];

  if (nameNodes.length === 0) {
    diagnostics.push({
      severity: "warning",
      code: "MISSING_NAME",
      lineNumber: node.lineNumber,
      rawLine: node.rawLine,
      xref,
      personName: displayName,
      message: `人物 ${xref}（第 ${node.lineNumber} 行）缺少 NAME 记录，已回退为「未命名」`,
      suggestion: "为该人物补充 1 NAME 姓名 记录，或在导入后于世系中补充姓名。",
    });
    return { displayName, surname, namePrefix, nameSuffix, aliases };
  }

  const primaryNode = nameNodes[0];
  if (primaryNode) {
    const parsedPrimary = parseGedcomName(
      primaryNode.value,
      findChild(primaryNode, "SURN")?.value,
      findChild(primaryNode, "GIVN")?.value,
      findChild(primaryNode, "NPFX")?.value,
      findChild(primaryNode, "NSFX")?.value,
    );
    displayName = parsedPrimary.displayName;
    surname = parsedPrimary.surname;
    namePrefix = parsedPrimary.namePrefix;
    nameSuffix = parsedPrimary.nameSuffix;
  }

  for (let i = 1; i < nameNodes.length; i += 1) {
    const aliasNode = nameNodes[i];
    if (!aliasNode) continue;
    const parsedAlias = parseGedcomName(
      aliasNode.value,
      findChild(aliasNode, "SURN")?.value,
      findChild(aliasNode, "GIVN")?.value,
      findChild(aliasNode, "NPFX")?.value,
      findChild(aliasNode, "NSFX")?.value,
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
      label: typePhrase ? resolvePersonNameLabel(kind, typePhrase) : undefined,
    });
  }

  return { displayName, surname, namePrefix, nameSuffix, aliases };
}

function parsePersonEvents(
  node: GedcomNode,
  displayName: string,
  xref: string,
  snoteMap: Map<string, string>,
  sourCtx: SourParseContext,
  schmaMap: Map<string, string>,
  diagnostics: GedcomDiagnostic[],
  unknownTags: UnknownTagTracker,
): {
  events: GedcomImportPerson["events"];
  hasDeathNode: boolean;
  birthYear: number | null;
  deathYear: number | null;
  adopByFamXref: Map<string, "HUSB" | "WIFE" | "BOTH">;
} {
  const events: GedcomImportPerson["events"] = [];
  let hasDeathNode = false;
  let birthYear: number | null = null;
  let deathYear: number | null = null;
  const seenSingleton = new Set<string>();
  const adopByFamXref = new Map<string, "HUSB" | "WIFE" | "BOTH">();

  for (const child of node.children) {
    const evType = mapGedcomTagToPersonEventType(child.tag);
    if (!evType) {
      if (!KNOWN_INDI_CHILD_TAGS.has(child.tag) && !schmaMap.has(child.tag)) {
        unknownTags.record(`INDI.${child.tag}`, child.lineNumber);
      }
      continue;
    }
    if (evType === "death") hasDeathNode = true;

    if (evType === "birth" || evType === "death") {
      if (seenSingleton.has(evType)) {
        diagnostics.push({
          severity: "warning",
          code: "DUPLICATE_SINGLETON_EVENT",
          lineNumber: child.lineNumber,
          rawLine: child.rawLine,
          xref,
          personName: displayName,
          message: `人物 ${displayName} (${xref}) 存在重复 ${child.tag} 事件，已保留首条`,
          suggestion:
            "若需保留多条候选日期，建议将次要日期写入备注或自定义事件。",
        });
        continue;
      }
      seenSingleton.add(evType);
    }

    const parsed = parseEventNode(child, snoteMap, sourCtx, diagnostics, {
      xref,
      personName: displayName,
    });
    const yr = extractGregorianYearFromDate(parsed.structuredDate);
    if (evType === "birth" && yr !== null) birthYear = yr;
    if (evType === "death" && yr !== null) deathYear = yr;

    // 提取 GEDCOM 5.5/7.0 收养关联家庭与收养方（1 ADOP / 2 FAMC @Fx@ / 3 ADOP HUSB|WIFE|BOTH）
    let hasAdopFamc = false;
    if (child.tag === "ADOP") {
      for (const adopFamc of findChildren(child, "FAMC")) {
        const famXref = adopFamc.value.trim();
        if (!famXref) continue;
        hasAdopFamc = true;
        const scopeRaw = findChild(adopFamc, "ADOP")
          ?.value.trim()
          .toUpperCase();
        const scope: "HUSB" | "WIFE" | "BOTH" =
          scopeRaw === "HUSB" || scopeRaw === "WIFE" ? scopeRaw : "BOTH";
        const prevScope = adopByFamXref.get(famXref);
        const mergedScope: "HUSB" | "WIFE" | "BOTH" =
          !prevScope || prevScope === scope ? scope : "BOTH";
        adopByFamXref.set(famXref, mergedScope);
      }
    }

    const cleanedSubType = cleanRedundantEventSubType(
      child.tag,
      parsed.subType,
      [displayName],
    );
    const normalized = normalizeEventTypeFromSubType(evType, cleanedSubType);
    const resolvedEvType = normalized.type;
    const resolvedSubType = normalized.subType;

    // 纯 `1 DEAT Y`（无日期地点备注）仅用于标记已故，不生成空事件；
    // 但 `1 ADOP Y` 或带 `2 FAMC` 的收养事件必须保留以记录收养事实（ADR-0146）
    const isExplicitAdop =
      child.tag === "ADOP" &&
      (hasAdopFamc || child.value.trim().toUpperCase() === "Y");
    const sourceTag =
      resolvedEvType === "other" && child.tag !== "EVEN"
        ? child.tag
        : undefined;
    const hasContent = Boolean(
      isExplicitAdop ||
        resolvedSubType ||
        parsed.structuredDate ||
        parsed.sortDate ||
        parsed.place ||
        parsed.structuredPlace ||
        parsed.cause ||
        parsed.agency ||
        parsed.source ||
        parsed.description,
    );

    if (hasContent) {
      events.push({
        type: resolvedEvType,
        subType: resolvedSubType,
        structuredDate: parsed.structuredDate,
        sortDate: parsed.sortDate,
        place: parsed.place,
        structuredPlace: parsed.structuredPlace,
        cause: parsed.cause,
        agency: parsed.agency,
        source: parsed.source,
        description: parsed.description,
        ...(sourceTag ? { extras: { gedcom: { sourceTag } } } : {}),
        visibility: parsed.visibility,
        sortOrder: events.length,
      });
    }
  }

  return { events, hasDeathNode, birthYear, deathYear, adopByFamXref };
}

function parsePersonNotes(
  node: GedcomNode,
  snoteMap: Map<string, string>,
  diagnostics: GedcomDiagnostic[],
  context: { xref: string; personName: string },
): { biography?: string; notes?: string } {
  // 传记与备注：优先兼容显式 _YUNPU_BIO，否则首条 NOTE 归入传记、其余归入备注
  const noteNodes = findChildren(node, "NOTE");
  const hasExplicitBioTag = noteNodes.some(
    (n) => findChild(n, "_YUNPU_BIO")?.value.trim() === "Y",
  );
  const bioParts: string[] = [];
  const noteParts: string[] = [];

  noteNodes.forEach((noteNode, idx) => {
    const text = resolveNoteValue(noteNode, snoteMap, diagnostics, context);
    if (!text) return;
    const isBio = hasExplicitBioTag
      ? findChild(noteNode, "_YUNPU_BIO")?.value.trim() === "Y"
      : idx === 0;
    if (isBio) bioParts.push(text);
    else noteParts.push(text);
  });

  return {
    biography: bioParts.join("\n\n").trim() || undefined,
    notes: noteParts.join("\n\n").trim() || undefined,
  };
}

function parseIndiRecords(
  roots: GedcomNode[],
  snoteMap: Map<string, string>,
  sourCtx: SourParseContext,
  diagnostics: GedcomDiagnostic[],
  unknownTags: UnknownTagTracker,
  sourceSystem?: string,
  schmaMap: Map<string, string> = new Map(),
): {
  persons: GedcomImportPerson[];
  personByXref: Map<string, GedcomImportPerson>;
  famcMetaByChildAndFam: Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean; hasExplicitPedi: boolean }
  >;
  adopByChildAndFam: Map<string, "HUSB" | "WIFE" | "BOTH">;
} {
  const persons: GedcomImportPerson[] = [];
  const personByXref = new Map<string, GedcomImportPerson>();
  const famcMetaByChildAndFam = new Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean; hasExplicitPedi: boolean }
  >();
  const adopByChildAndFam = new Map<string, "HUSB" | "WIFE" | "BOTH">();

  for (const node of roots) {
    if (node.tag !== "INDI") continue;
    const xref = node.xref;
    if (!xref) {
      diagnostics.push({
        severity: "warning",
        code: "MISSING_INDI_XREF",
        lineNumber: node.lineNumber,
        rawLine: node.rawLine,
        message: `第 ${node.lineNumber} 行 INDI 缺少标识，已跳过`,
        suggestion: "每条人物记录需形如 0 @I1@ INDI，请补充唯一标识。",
      });
      continue;
    }

    if (personByXref.has(xref)) {
      diagnostics.push({
        severity: "warning",
        code: "DUPLICATE_XREF",
        lineNumber: node.lineNumber,
        rawLine: node.rawLine,
        xref,
        message: `第 ${node.lineNumber} 行存在重复的人物标识 ${xref}，已跳过重复记录`,
        suggestion:
          "确认是否存在两条相同 @Ixx@ 标识的人物记录，建议为不同人物分配唯一标识。",
      });
      continue;
    }

    const { displayName, surname, namePrefix, nameSuffix, aliases } =
      parsePersonNames(node, xref, diagnostics);
    const sexNode = findChild(node, "SEX");
    const rawSex = sexNode?.value.trim().toUpperCase();
    if (rawSex && !VALID_SEX_VALUES.has(rawSex)) {
      diagnostics.push({
        severity: "warning",
        code: "UNKNOWN_SEX",
        lineNumber: sexNode?.lineNumber,
        rawLine: sexNode?.rawLine,
        xref,
        personName: displayName,
        message: `人物 ${displayName} (${xref}) 的 SEX 值「${sexNode?.value.trim()}」无法识别，已归为未知`,
        suggestion:
          "标准 GEDCOM 性别代码为 M（男）、F（女）、X（其他）或 U（未知）。",
      });
    }
    const sex = parseSexFromGedcom(sexNode?.value);

    const factGenWord = findChildren(node, "FACT")
      .find((f) => findChild(f, "TYPE")?.value.trim() === "字辈")
      ?.value.trim();
    const generationWord =
      factGenWord ||
      findChild(node, "_YUNPU_GEN_WORD")?.value.trim() ||
      undefined;
    const titlValues = findChildren(node, "TITL")
      .map((t) => t.value.trim())
      .filter(Boolean);
    const relationTitle =
      titlValues[0] ||
      findChild(node, "_YUNPU_REL_TITLE")?.value.trim() ||
      undefined;
    if (titlValues.length > 1) {
      const existingTitles = new Set(
        aliases.filter((a) => a.kind === "title").map((a) => a.value.trim()),
      );
      for (const extraTitle of titlValues.slice(1)) {
        if (existingTitles.has(extraTitle)) continue;
        existingTitles.add(extraTitle);
        aliases.push({
          kind: "title",
          value: extraTitle,
          label: "头衔",
        });
      }
    }

    const { events, hasDeathNode, birthYear, deathYear, adopByFamXref } =
      parsePersonEvents(
        node,
        displayName,
        xref,
        snoteMap,
        sourCtx,
        schmaMap,
        diagnostics,
        unknownTags,
      );
    for (const [famXref, scope] of adopByFamXref.entries()) {
      adopByChildAndFam.set(`${xref}::${famXref}`, scope);
    }
    const { biography, notes } = parsePersonNotes(node, snoteMap, diagnostics, {
      xref,
      personName: displayName,
    });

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
        hasExplicitPedi: Boolean(pedi?.trim() || yunpuKind),
      });
    }

    // 外部溯源标识（ADR-0146，写入 person.extras.gedcom）
    const uidRaw =
      findChild(node, "UID")?.value.trim() ||
      findChild(node, "_UID")?.value.trim() ||
      undefined;
    const exids = findChildren(node, "EXID")
      .map((exNode) => {
        const value = exNode.value.trim();
        const type = findChild(exNode, "TYPE")?.value.trim() || undefined;
        return value ? (type ? { value, type } : { value }) : null;
      })
      .filter((x): x is { value: string; type?: string } => x !== null);
    const chanNode = findChild(node, "CHAN");
    const chanDateNode = chanNode ? findChild(chanNode, "DATE") : undefined;
    const chanTime = chanDateNode
      ? findChild(chanDateNode, "TIME")?.value.trim()
      : undefined;
    const lastChan = chanDateNode?.value.trim()
      ? [chanDateNode.value.trim(), chanTime].filter(Boolean).join(" ")
      : undefined;

    // 人物级出处（INDI.SOUR + PAGE + DATA.TEXT）
    const citations: Array<{ source: string; page?: string; text?: string }> =
      [];
    for (const sourNode of findChildren(node, "SOUR")) {
      const rawVal = sourNode.value.trim();
      const pageVal = findChild(sourNode, "PAGE")?.value.trim();
      const dataNode = findChild(sourNode, "DATA");
      const dataText = dataNode
        ? findChild(dataNode, "TEXT")?.value.trim()
        : undefined;
      let resolvedSource = "";
      if (/^@[^@\s]+@$/.test(rawVal)) {
        const mapped = sourCtx.sourMap.get(rawVal);
        if (mapped) {
          sourCtx.usedSourXrefs.add(rawVal);
          resolvedSource = mapped;
        }
      } else if (rawVal) {
        sourCtx.consumedInlineSourNodes.add(sourNode);
        resolvedSource = rawVal;
      }
      if (resolvedSource) {
        citations.push({
          source: resolvedSource.slice(0, 500),
          ...(pageVal ? { page: pageVal.slice(0, 500) } : {}),
          ...(dataText ? { text: dataText.slice(0, 10000) } : {}),
        });
      }
    }

    // HEAD.SCHMA 已登记的扩展标签（如 _SHIXI）无损透传
    const extensions: Array<{ tag: string; value: string; uri?: string }> = [];
    for (const child of node.children) {
      if (child.tag === "_UID" || child.tag.startsWith("_YUNPU_")) continue;
      if (!schmaMap.has(child.tag)) continue;
      extensions.push({
        tag: child.tag.slice(0, 64),
        value: child.value.slice(0, 2000),
        ...(schmaMap.get(child.tag)
          ? { uri: schmaMap.get(child.tag)!.slice(0, 500) }
          : {}),
      });
    }

    const provenance: GedcomProvenance = {
      ...(uidRaw ? { uid: uidRaw.slice(0, 128) } : {}),
      ...(exids.length > 0 ? { exids } : {}),
      ...(sourceSystem ? { sourceSystem: sourceSystem.slice(0, 120) } : {}),
      lastXref: xref.slice(0, 64),
      ...(lastChan ? { lastChan: lastChan.slice(0, 64) } : {}),
      ...(namePrefix ? { namePrefix: namePrefix.slice(0, 64) } : {}),
      ...(nameSuffix ? { nameSuffix: nameSuffix.slice(0, 64) } : {}),
      ...(citations.length > 0 ? { citations } : {}),
      ...(extensions.length > 0 ? { extensions } : {}),
    };

    const personRecord: GedcomImportPerson = {
      xref,
      surname,
      displayName,
      sex,
      isLiving: !hasDeathNode,
      generationWord,
      relationTitle,
      biography,
      notes,
      birthYear,
      deathYear,
      names: aliases,
      events,
      ...extractIndiAttributes(node),
      provenance,
    };

    persons.push(personRecord);
    personByXref.set(xref, personRecord);
  }

  return { persons, personByXref, famcMetaByChildAndFam, adopByChildAndFam };
}

function extractIndiAttributes(node: GedcomNode): {
  attributes?: Array<{
    kind: "custom" | "phone";
    label: string;
    value: string;
  }>;
} {
  const attrs: Array<{
    kind: "custom" | "phone";
    label: string;
    value: string;
  }> = [];
  for (const nati of findChildren(node, "NATI")) {
    const val = nati.value.trim();
    if (val) attrs.push({ kind: "custom", label: "国籍", value: val });
  }
  for (const reli of findChildren(node, "RELI")) {
    const val = reli.value.trim();
    if (val) attrs.push({ kind: "custom", label: "宗教信仰", value: val });
  }
  for (const phon of findChildren(node, "PHON")) {
    const val = phon.value.trim();
    if (val) attrs.push({ kind: "phone", label: "手机", value: val });
  }
  return attrs.length > 0 ? { attributes: attrs } : {};
}

function parseFamRecords(
  roots: GedcomNode[],
  personByXref: Map<string, GedcomImportPerson>,
  famcMetaByChildAndFam: Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean; hasExplicitPedi: boolean }
  >,
  adopByChildAndFam: Map<string, "HUSB" | "WIFE" | "BOTH">,
  snoteMap: Map<string, string>,
  sourCtx: SourParseContext,
  diagnostics: GedcomDiagnostic[],
  unknownTags: UnknownTagTracker,
): {
  relations: GedcomImportRelation[];
  coupleEvents: GedcomImportCoupleEvent[];
} {
  const relations: GedcomImportRelation[] = [];
  const coupleEvents: GedcomImportCoupleEvent[] = [];
  const seenFamXrefs = new Set<string>();
  const seenSpousePairs = new Set<string>();
  const seenParentEdges = new Set<string>();
  const primaryParentAssigned = new Set<string>();
  const parentToChildren = new Map<string, Set<string>>();

  const wouldCreateCycle = (parentXref: string, childXref: string): boolean => {
    if (parentXref === childXref) return true;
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
    if (node.xref) {
      if (seenFamXrefs.has(node.xref)) {
        diagnostics.push({
          severity: "warning",
          code: "DUPLICATE_XREF",
          lineNumber: node.lineNumber,
          rawLine: node.rawLine,
          xref: node.xref,
          message: `第 ${node.lineNumber} 行存在重复的家庭标识 ${node.xref}，已继续解析其关系`,
          suggestion: "建议合并或重新编号重复的 @Fxx@ 家庭记录。",
        });
      }
      seenFamXrefs.add(node.xref);
    }

    const husbNode = findChild(node, "HUSB");
    const wifeNode = findChild(node, "WIFE");
    const husbXref = husbNode?.value.trim();
    const wifeXref = wifeNode?.value.trim();
    const husb = husbXref ? personByXref.get(husbXref) : undefined;
    const wife = wifeXref ? personByXref.get(wifeXref) : undefined;

    if (husbXref && !husb) {
      diagnostics.push({
        severity: "warning",
        code: "DANGLING_XREF",
        lineNumber: husbNode?.lineNumber,
        rawLine: husbNode?.rawLine,
        xref: famXref,
        message: `家庭 ${famXref} 中 HUSB 引用了不存在的人物 ${husbXref}，已忽略`,
        suggestion: `检查文件中是否缺少 0 ${husbXref} INDI 记录或存在拼写错误。`,
      });
    }
    if (wifeXref && !wife) {
      diagnostics.push({
        severity: "warning",
        code: "DANGLING_XREF",
        lineNumber: wifeNode?.lineNumber,
        rawLine: wifeNode?.rawLine,
        xref: famXref,
        message: `家庭 ${famXref} 中 WIFE 引用了不存在的人物 ${wifeXref}，已忽略`,
        suggestion: `检查文件中是否缺少 0 ${wifeXref} INDI 记录或存在拼写错误。`,
      });
    }

    const famNotes =
      findChildren(node, "NOTE")
        .map((n) =>
          resolveNoteValue(n, snoteMap, diagnostics, { xref: famXref }),
        )
        .filter(Boolean)
        .join("\n")
        .trim() || undefined;

    if (husb && wife && husb.xref === wife.xref) {
      diagnostics.push({
        severity: "warning",
        code: "SELF_RELATION",
        lineNumber: wifeNode?.lineNumber ?? node.lineNumber,
        rawLine: wifeNode?.rawLine ?? node.rawLine,
        xref: famXref,
        personName: husb.displayName,
        message: `家庭 ${famXref} 中夫妻双方均指向同一人物 ${husb.displayName} (${husb.xref})，已跳过自配偶关系`,
        suggestion: "检查该 FAM 记录中的 HUSB 与 WIFE 指针是否填重。",
      });
    } else if (husb && wife) {
      const pairKey =
        husb.xref < wife.xref
          ? `${husb.xref}::${wife.xref}`
          : `${wife.xref}::${husb.xref}`;
      if (seenSpousePairs.has(pairKey)) {
        diagnostics.push({
          severity: "warning",
          code: "DUPLICATE_RELATION",
          lineNumber: node.lineNumber,
          rawLine: node.rawLine,
          xref: famXref,
          personName: `${husb.displayName} / ${wife.displayName}`,
          message: `人物 ${husb.displayName} 与 ${wife.displayName} 存在重复配偶关系（${famXref}），已自动去重`,
          suggestion: "同一对夫妻无需在多个 FAM 记录中重复建立配偶关系。",
        });
      } else {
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

      let evIdx = 0;
      for (const child of node.children) {
        // ADR-0147：FAM.RESI 仅属于夫妻二人，展开写入双方个人 residence 事件，绝不自动扩散给子女
        if (child.tag === "RESI") {
          const parsed = parseEventNode(child, snoteMap, sourCtx, diagnostics, {
            xref: famXref,
            personName: `${husb.displayName} / ${wife.displayName}`,
          });
          const hasResiContent = Boolean(
            parsed.subType ||
              parsed.structuredDate ||
              parsed.sortDate ||
              parsed.place ||
              parsed.structuredPlace ||
              parsed.cause ||
              parsed.agency ||
              parsed.source ||
              parsed.description,
          );
          if (hasResiContent) {
            for (const spouse of [husb, wife]) {
              spouse.events.push({
                type: "residence",
                subType: parsed.subType,
                structuredDate: parsed.structuredDate,
                sortDate: parsed.sortDate,
                place: parsed.place,
                structuredPlace: parsed.structuredPlace,
                cause: parsed.cause,
                agency: parsed.agency,
                source: parsed.source,
                description: parsed.description,
                visibility: parsed.visibility,
                sortOrder: spouse.events.length,
              });
            }
          }
          continue;
        }
        const coupleType = mapGedcomTagToCoupleEventType(child.tag);
        if (!coupleType) {
          if (!KNOWN_FAM_CHILD_TAGS.has(child.tag)) {
            unknownTags.record(`FAM.${child.tag}`, child.lineNumber);
          }
          continue;
        }
        const parsed = parseEventNode(child, snoteMap, sourCtx, diagnostics, {
          xref: famXref,
          personName: `${husb.displayName} / ${wife.displayName}`,
        });
        const sourceTag =
          coupleType === "other" && child.tag !== "EVEN"
            ? child.tag
            : undefined;
        coupleEvents.push({
          husbandXref: husb.xref,
          wifeXref: wife.xref,
          type: coupleType,
          subType: cleanRedundantEventSubType(child.tag, parsed.subType, [
            husb.displayName,
            wife.displayName,
          ]),
          structuredDate: parsed.structuredDate,
          sortDate: parsed.sortDate,
          place: parsed.place,
          structuredPlace: parsed.structuredPlace,
          cause: parsed.cause,
          agency: parsed.agency,
          source: parsed.source,
          description: parsed.description,
          ...(sourceTag ? { extras: { gedcom: { sourceTag } } } : {}),
          visibility: parsed.visibility,
          sortOrder: evIdx++,
        });
      }
    } else {
      for (const child of node.children) {
        if (
          !KNOWN_FAM_CHILD_TAGS.has(child.tag) &&
          !mapGedcomTagToCoupleEventType(child.tag)
        ) {
          unknownTags.record(`FAM.${child.tag}`, child.lineNumber);
        }
      }
    }

    const parents: Array<{
      person: GedcomImportPerson;
      role: "HUSB" | "WIFE";
    }> = [];
    if (husb) parents.push({ person: husb, role: "HUSB" });
    if (wife && wife.xref !== husb?.xref) {
      parents.push({ person: wife, role: "WIFE" });
    }

    const chilNodes = findChildren(node, "CHIL");
    chilNodes.forEach((chilNode, childIdx) => {
      const childXref = chilNode.value.trim();
      const child = personByXref.get(childXref);
      if (!child) {
        if (childXref) {
          diagnostics.push({
            severity: "warning",
            code: "DANGLING_XREF",
            lineNumber: chilNode.lineNumber,
            rawLine: chilNode.rawLine,
            xref: famXref,
            message: `家庭 ${famXref} 中 CHIL 引用了不存在的人物 ${childXref}，已忽略`,
            suggestion: `检查文件中是否缺少 0 ${childXref} INDI 记录或存在拼写错误。`,
          });
        }
        return;
      }

      const meta = famcMetaByChildAndFam.get(`${childXref}::${famXref}`);
      const adopScope = adopByChildAndFam.get(`${childXref}::${famXref}`);

      parents.forEach(({ person: parent, role }, pIdx) => {
        const relKind: ApiRelationKind = meta?.hasExplicitPedi
          ? meta.kind
          : adopScope && (adopScope === "BOTH" || adopScope === role)
            ? "adoptive_parent"
            : (meta?.kind ?? "biological_parent");
        const edgeKey = `${parent.xref}::${child.xref}::${relKind}`;
        if (seenParentEdges.has(edgeKey)) {
          diagnostics.push({
            severity: "warning",
            code: "DUPLICATE_RELATION",
            lineNumber: chilNode.lineNumber,
            rawLine: chilNode.rawLine,
            xref: famXref,
            personName: `${parent.displayName} → ${child.displayName}`,
            message: `检测到重复亲子关系（${parent.displayName} → ${child.displayName}），已自动去重`,
          });
          return;
        }

        if (wouldCreateCycle(parent.xref, child.xref)) {
          diagnostics.push({
            severity: "warning",
            code: "CYCLE_DETECTED",
            lineNumber: chilNode.lineNumber,
            rawLine: chilNode.rawLine,
            xref: famXref,
            personName: `${parent.displayName} → ${child.displayName}`,
            message: `检测到循环亲子关系（${parent.displayName} → ${child.displayName}），已跳过该连边`,
            suggestion:
              "检查该家庭中的父母与子女指向是否写反，避免形成祖先指向后代再指回祖先的环路。",
          });
          return;
        }

        // 每位子女至多一条主脉亲子边（优先父边 pIdx === 0）
        const isPrimary = !primaryParentAssigned.has(child.xref) && pIdx === 0;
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

  return { relations, coupleEvents };
}

function computeGraphTopology(
  persons: GedcomImportPerson[],
  relations: GedcomImportRelation[],
): { rootCount: number; estimatedGenerations: number } {
  if (persons.length === 0) {
    return { rootCount: 0, estimatedGenerations: 0 };
  }

  const childrenByParent = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const p of persons) {
    inDegree.set(p.xref, 0);
  }

  for (const rel of relations) {
    if (!PARENT_RELATION_SET.has(rel.kind)) continue;
    const list = childrenByParent.get(rel.fromXref) ?? [];
    list.push(rel.toXref);
    childrenByParent.set(rel.fromXref, list);
    inDegree.set(rel.toXref, (inDegree.get(rel.toXref) ?? 0) + 1);
  }

  const depth = new Map<string, number>();
  const queue: string[] = [];
  let rootCount = 0;

  for (const [xref, deg] of inDegree.entries()) {
    if (deg === 0) {
      rootCount += 1;
      depth.set(xref, 1);
      queue.push(xref);
    }
  }

  let maxGen = rootCount > 0 ? 1 : 0;
  let headIdx = 0;
  while (headIdx < queue.length) {
    const curr = queue[headIdx++]!;
    const currDepth = depth.get(curr) ?? 1;
    for (const child of childrenByParent.get(curr) ?? []) {
      const nextDepth = currDepth + 1;
      if (nextDepth > (depth.get(child) ?? 0)) {
        depth.set(child, nextDepth);
        if (nextDepth > maxGen) maxGen = nextDepth;
      }
      const nextDeg = (inDegree.get(child) ?? 1) - 1;
      inDegree.set(child, nextDeg);
      if (nextDeg === 0) {
        queue.push(child);
      }
    }
  }

  return { rootCount, estimatedGenerations: maxGen };
}

const SHIXI_EXTENSION_URI = "https://gedcom-cn.org/terms/shixi";

function extractShixiGeneration(
  person: GedcomImportPerson,
): number | undefined {
  const extensions = person.provenance?.extensions;
  if (!extensions || extensions.length === 0) return undefined;
  for (const ext of extensions) {
    if (ext.tag !== "_SHIXI" && ext.uri !== SHIXI_EXTENSION_URI) continue;
    const trimmed = ext.value.trim();
    if (!/^[1-9]\d{0,2}$/.test(trimmed)) continue;
    const parsed = Number.parseInt(trimmed, 10);
    if (parsed >= 1 && parsed <= 999) return parsed;
  }
  return undefined;
}

function inferStartGenerationFromRoots(
  persons: GedcomImportPerson[],
  relations: GedcomImportRelation[],
): number | undefined {
  if (persons.length === 0) return undefined;
  const hasParent = new Set<string>();
  for (const rel of relations) {
    if (PARENT_RELATION_SET.has(rel.kind)) {
      hasParent.add(rel.toXref);
    }
  }
  let minRootGen: number | undefined;
  for (const p of persons) {
    if (hasParent.has(p.xref)) continue;
    const gen = extractShixiGeneration(p);
    if (gen !== undefined && (minRootGen === undefined || gen < minRootGen)) {
      minRootGen = gen;
    }
  }
  return minRootGen;
}

/**
 * 解析 GEDCOM 7.0（及兼容 5.5.1）文本为导入中间模型与结构化诊断日志。
 */
export function parseGedcomV7(rawText: string): GedcomImportResult {
  const diagnostics: GedcomDiagnostic[] = [];
  const unknownTags = new UnknownTagTracker();

  if (!rawText.trim()) {
    diagnostics.push({
      severity: "error",
      code: "EMPTY_FILE",
      message: "GEDCOM 文件内容为空",
      suggestion: "请选择包含有效人物记录（INDI）的 .ged 文件。",
    });
    return {
      surname: undefined,
      persons: [],
      relations: [],
      coupleEvents: [],
      warnings: diagnostics.map((d) => d.message),
      diagnostics,
      unknownTagSummary: [],
      sourceSystem: undefined,
      sourceVersion: undefined,
      declaredCharset: undefined,
      lineCount: 0,
      rootCount: 0,
      estimatedGenerations: 0,
    };
  }

  const { roots, lineCount } = parseGedcomTree(rawText, diagnostics);

  for (const r of roots) {
    if (!KNOWN_TOP_LEVEL_TAGS.has(r.tag)) {
      unknownTags.record(r.tag, r.lineNumber);
    }
  }

  // 收集共享注释（SNOTE / 5.5 顶层 NOTE）与顶级来源记录（0 @Sn@ SOUR）
  const snoteMap = new Map<string, string>();
  const sourMap = new Map<string, string>();
  for (const r of roots) {
    if ((r.tag === "SNOTE" || r.tag === "NOTE") && r.xref) {
      snoteMap.set(r.xref, r.value.trim());
    } else if (r.tag === "SOUR" && r.xref) {
      const title =
        findChild(r, "TITL")?.value.trim() ||
        findChild(r, "ABBR")?.value.trim() ||
        r.value.trim();
      if (title) {
        sourMap.set(r.xref, title);
      }
    }
  }
  const sourCtx: SourParseContext = {
    sourMap,
    usedSourXrefs: new Set<string>(),
    consumedInlineSourNodes: new Set<GedcomNode>(),
  };

  const head = roots.find((r) => r.tag === "HEAD");
  const trailer = roots.find((r) => r.tag === "TRLR");
  const schmaMap = new Map<string, string>();
  const schmaNode = head ? findChild(head, "SCHMA") : undefined;
  if (schmaNode) {
    for (const tagNode of findChildren(schmaNode, "TAG")) {
      const m = tagNode.value.trim().match(/^(\S+)\s+(\S+)$/);
      if (m && m[1] && m[2]) {
        schmaMap.set(m[1], m[2]);
      }
    }
  }
  const sourceSystem = head
    ? findChild(head, "SOUR")?.value.trim() || undefined
    : undefined;
  const sourceVersion = head
    ? findChild(findChild(head, "GEDC") ?? head, "VERS")?.value.trim()
    : undefined;
  const declaredCharset = head
    ? findChild(head, "CHAR")?.value.trim()
    : undefined;

  if (!head) {
    diagnostics.push({
      severity: "warning",
      code: "MISSING_HEADER",
      lineNumber: 1,
      message: "文件缺少标准 0 HEAD 文件头，已按兼容模式继续解析",
      suggestion: "标准 GEDCOM 文件应以 0 HEAD 开头，建议检查文件是否被截断。",
    });
  } else {
    diagnostics.push({
      severity: "info",
      code: "META_DETECTED",
      lineNumber: head.lineNumber,
      message: `检测到 GEDCOM ${sourceVersion || "未知版本"}${declaredCharset ? `（文件声明字符集：${declaredCharset}）` : ""}，共 ${lineCount} 行`,
    });
  }

  if (!trailer) {
    diagnostics.push({
      severity: "warning",
      code: "MISSING_TRAILER",
      lineNumber: lineCount,
      message: "文件末尾缺少标准 0 TRLR 结束标记，请确认文件未在传输中被截断",
      suggestion: "检查导出软件是否完整写出文件，或在文件末尾补充 0 TRLR。",
    });
  }

  const { persons, personByXref, famcMetaByChildAndFam, adopByChildAndFam } =
    parseIndiRecords(
      roots,
      snoteMap,
      sourCtx,
      diagnostics,
      unknownTags,
      sourceSystem,
      schmaMap,
    );
  const { relations, coupleEvents } = parseFamRecords(
    roots,
    personByXref,
    famcMetaByChildAndFam,
    adopByChildAndFam,
    snoteMap,
    sourCtx,
    diagnostics,
    unknownTags,
  );

  if (persons.length === 0) {
    diagnostics.push({
      severity: "error",
      code: "NO_VALID_PERSONS",
      message: "GEDCOM 文件中未找到有效的人物记录（INDI）",
      suggestion:
        "请确认所选文件是有效的家谱 .ged 文件，或尝试切换字符编码重新预检。",
    });
  }

  // 非静默跳过：汇总暂不入库的标准 GEDCOM 顶级记录与内联来源/媒体引用（SOUR / REPO / OBJE / SUBM，ADR-0146）
  const skippedCounts = new Map<string, number>();
  const countInlineUnsupported = (node: GedcomNode): void => {
    for (const child of node.children) {
      if (child.tag === "SOUR" && sourCtx.consumedInlineSourNodes.has(child)) {
        continue;
      }
      if (
        (child.tag === "SOUR" || child.tag === "OBJE") &&
        !/^@[^@\s]+@$/.test(child.value.trim())
      ) {
        skippedCounts.set(child.tag, (skippedCounts.get(child.tag) ?? 0) + 1);
      }
      countInlineUnsupported(child);
    }
  };
  for (const r of roots) {
    if (r.tag === "SOUR") {
      if (!r.xref || !sourCtx.usedSourXrefs.has(r.xref)) {
        skippedCounts.set(r.tag, (skippedCounts.get(r.tag) ?? 0) + 1);
      }
    } else if (r.tag === "REPO" || r.tag === "OBJE" || r.tag === "SUBM") {
      skippedCounts.set(r.tag, (skippedCounts.get(r.tag) ?? 0) + 1);
    } else if (r.tag === "INDI" || r.tag === "FAM") {
      countInlineUnsupported(r);
    }
  }
  const skippedParts = SKIPPED_STANDARD_TOP_LEVEL_LABELS.filter(
    ([tag]) => (skippedCounts.get(tag) ?? 0) > 0,
  ).map(([tag, label]) => `${label} ${skippedCounts.get(tag)} 条`);
  if (skippedParts.length > 0) {
    diagnostics.push({
      severity: "info",
      code: "UNSUPPORTED_RECORD_SKIPPED",
      message: `已跳过当前版本暂不入库的标准记录：${skippedParts.join("、")}`,
      suggestion:
        "人物级与事件级出处（SOUR，含页码与原文）已自动导入；仅跳过未被引用的独立来源、仓储与外部媒体对象。",
    });
  }

  const unknownTagSummary = unknownTags.toSummary();
  if (unknownTagSummary.length > 0) {
    const totalUnknown = unknownTagSummary.reduce(
      (acc, item) => acc + item.count,
      0,
    );
    const topPreview = unknownTagSummary
      .slice(0, 5)
      .map((item) => `${item.tag}(${item.count})`)
      .join("、");
    diagnostics.push({
      severity: "info",
      code: "UNKNOWN_TAG_SUMMARY",
      message: `忽略 ${unknownTagSummary.length} 种未映射的扩展或私有标签（共 ${totalUnknown} 处）：${topPreview}${unknownTagSummary.length > 5 ? " 等" : ""}`,
      suggestion: "第三方家谱软件的私有标签不会影响核心人物与世系导入。",
    });
  }

  const surname = persons.find((p) => p.surname)?.surname;
  const { rootCount, estimatedGenerations } = computeGraphTopology(
    persons,
    relations,
  );
  const inferredStartGeneration = inferStartGenerationFromRoots(
    persons,
    relations,
  );

  const warnings = diagnostics
    .filter((d) => d.severity === "warning" || d.severity === "error")
    .map((d) => d.message);

  return {
    surname,
    persons,
    relations,
    coupleEvents,
    warnings,
    diagnostics,
    unknownTagSummary,
    sourceSystem,
    sourceVersion,
    declaredCharset,
    lineCount,
    rootCount,
    estimatedGenerations,
    ...(inferredStartGeneration !== undefined
      ? { inferredStartGeneration }
      : {}),
  };
}
