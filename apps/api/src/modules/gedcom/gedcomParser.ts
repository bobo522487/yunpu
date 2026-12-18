import type {
  ApiRelationKind,
  GenealogyDateInput,
  GenealogyPlaceInput,
  PersonNameKind,
  VisibilityLevel,
} from "@yunpu/shared";
import {
  extractYearFromStructuredDate,
  mapGedcomTagToCoupleEventType,
  mapGedcomTagToPersonEventType,
  mapPediToRelationKind,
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
} from "./gedcomTypes";

/**
 * GEDCOM 7.0 解析器（兼顾 5.5.1 CONT/CONC、共享注释 SNOTE 与有向无环图校验，P3-2C）。
 */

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

function resolveNoteValue(raw: string, snoteMap: Map<string, string>): string {
  const trimmed = raw.trim();
  if (/^@[^@\s]+@$/.test(trimmed)) {
    return snoteMap.get(trimmed) ?? "";
  }
  return trimmed;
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

function parsePersonNames(node: GedcomNode): {
  displayName: string;
  surname?: string;
  aliases: GedcomImportPerson["names"];
} {
  const nameNodes = findChildren(node, "NAME");
  let displayName = "未命名";
  let surname: string | undefined;
  const aliases: GedcomImportPerson["names"] = [];

  if (nameNodes.length === 0) {
    return { displayName, surname, aliases };
  }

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

  return { displayName, surname, aliases };
}

function parsePersonEvents(
  node: GedcomNode,
  displayName: string,
  xref: string,
  snoteMap: Map<string, string>,
  warnings: string[],
): {
  events: GedcomImportPerson["events"];
  hasDeathNode: boolean;
  birthYear: number | null;
  deathYear: number | null;
} {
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

    // 纯 `1 DEAT Y`（无日期地点备注）仅用于标记已故，不生成空事件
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

  return { events, hasDeathNode, birthYear, deathYear };
}

function parsePersonNotes(
  node: GedcomNode,
  snoteMap: Map<string, string>,
): { biography?: string; notes?: string } {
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

  return {
    biography: bioParts.join("\n\n").trim() || undefined,
    notes: noteParts.join("\n\n").trim() || undefined,
  };
}

function parseIndiRecords(
  roots: GedcomNode[],
  snoteMap: Map<string, string>,
  warnings: string[],
): {
  persons: GedcomImportPerson[];
  personByXref: Map<string, GedcomImportPerson>;
  famcMetaByChildAndFam: Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean }
  >;
} {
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

    const { displayName, surname, aliases } = parsePersonNames(node);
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

    const { events, hasDeathNode, birthYear, deathYear } = parsePersonEvents(
      node,
      displayName,
      xref,
      snoteMap,
      warnings,
    );
    const { biography, notes } = parsePersonNotes(node, snoteMap);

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
      isLiving: !hasDeathNode,
      generationWord,
      relationTitle,
      biography,
      notes,
      birthYear,
      deathYear,
      names: aliases,
      events,
    };

    persons.push(personRecord);
    personByXref.set(xref, personRecord);
  }

  return { persons, personByXref, famcMetaByChildAndFam };
}

function parseFamRecords(
  roots: GedcomNode[],
  personByXref: Map<string, GedcomImportPerson>,
  famcMetaByChildAndFam: Map<
    string,
    { kind: ApiRelationKind; isPrimary: boolean }
  >,
  snoteMap: Map<string, string>,
  warnings: string[],
): {
  relations: GedcomImportRelation[];
  coupleEvents: GedcomImportCoupleEvent[];
} {
  const relations: GedcomImportRelation[] = [];
  const coupleEvents: GedcomImportCoupleEvent[] = [];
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

    if (husb && wife && husb.xref !== wife.xref) {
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

      parents.forEach((parent, pIdx) => {
        const edgeKey = `${parent.xref}::${child.xref}::${relKind}`;
        if (seenParentEdges.has(edgeKey)) return;

        if (wouldCreateCycle(parent.xref, child.xref)) {
          warnings.push(
            `检测到循环亲子关系（${parent.displayName} → ${child.displayName}），已跳过该连边`,
          );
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

/**
 * 解析 GEDCOM 7.0（及兼容 5.5.1）文本为导入中间模型。
 */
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

  const head = roots.find((r) => r.tag === "HEAD");
  const sourceVersion = head
    ? findChild(findChild(head, "GEDC") ?? head, "VERS")?.value.trim()
    : undefined;

  const { persons, personByXref, famcMetaByChildAndFam } = parseIndiRecords(
    roots,
    snoteMap,
    warnings,
  );
  const { relations, coupleEvents } = parseFamRecords(
    roots,
    personByXref,
    famcMetaByChildAndFam,
    snoteMap,
    warnings,
  );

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
