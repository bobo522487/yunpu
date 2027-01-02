import type { ApiRelationKind } from "@yunpu/shared";
import {
  escapeGedcomPayload,
  formatDateToGedcom,
  formatGedcomToday,
  formatIsoDateToGedcomSdate,
  formatNameForGedcom,
  formatPlaceToGedcom,
  formatSexToGedcom,
  mapEventTypeToGedcomTag,
  mapRelationKindToPedi,
  mapRelationKindToPediPhrase,
  needsExtensionPlace,
  pushLine,
  pushMultiline,
} from "./gedcomMappings";
import {
  COUPLE_EVENT_SET,
  extractGedcomProvenance,
  type GedcomExportBundle,
  type GedcomExportEvent,
  type GedcomExportPerson,
  type GedcomExportPortraitMedia,
  type GedcomExportRelation,
  LABEL_TO_NAME_KIND,
  PARENT_RELATION_SET,
  resolvePersonNameLabel,
  SCHMA_TAGS,
  SPOUSE_RELATION_SET,
} from "./gedcomTypes";

/**
 * GEDCOM 7.0 导出序列化器（P3-2C / ADR-0040）。
 */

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

interface FamLink {
  famXref: string;
  kind: ApiRelationKind;
  isPrimary: boolean;
}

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
  sourceRegistry: Map<string, string>,
  includePrivate = false,
): void {
  const sourceTag =
    ev.extras &&
    typeof ev.extras === "object" &&
    typeof (ev.extras.gedcom as Record<string, unknown> | undefined)
      ?.sourceTag === "string"
      ? String((ev.extras.gedcom as Record<string, unknown>).sourceTag)
          .trim()
          .toUpperCase()
      : "";
  const tag = sourceTag || mapEventTypeToGedcomTag(ev.type);
  // 隐私裁剪：editors_only 事件默认不导出；显式 includePrivate 时带 2 RESN CONFIDENTIAL
  if (ev.visibility === "editors_only" && !includePrivate) return;
  if (tag === "_DEG") {
    usedExtTags.add("_DEG");
  }

  const hasPayload =
    ev.subType ||
    ev.structuredDate ||
    ev.sortDate ||
    ev.place?.trim() ||
    ev.structuredPlace ||
    ev.cause?.trim() ||
    ev.agency?.trim() ||
    ev.source?.trim() ||
    ev.description;

  pushLine(lines, level, tag, !hasPayload && tag === "DEAT" ? "Y" : undefined);

  const resolvedSubType =
    ev.subType?.trim() ||
    (ev.type === "reburial"
      ? "迁葬"
      : ev.type === "degree"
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
      if (formatted.time) {
        pushLine(lines, level + 2, "TIME", formatted.time);
      }
      if (formatted.phrase) {
        pushLine(
          lines,
          level + 2,
          "PHRASE",
          escapeGedcomPayload(formatted.phrase),
        );
      }
    }
  }

  const directPlace = ev.place?.trim() || "";
  if (directPlace) {
    pushLine(lines, level + 1, "PLAC", escapeGedcomPayload(directPlace));
  } else if (ev.structuredPlace) {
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

  if (ev.cause?.trim()) {
    pushLine(lines, level + 1, "CAUS", escapeGedcomPayload(ev.cause.trim()));
  }

  if (ev.agency?.trim()) {
    pushLine(lines, level + 1, "AGNC", escapeGedcomPayload(ev.agency.trim()));
  }

  const sourceText = ev.source?.trim();
  if (sourceText) {
    let sourXref = sourceRegistry.get(sourceText);
    if (!sourXref) {
      sourXref = `@S${sourceRegistry.size + 1}@`;
      sourceRegistry.set(sourceText, sourXref);
    }
    pushLine(lines, level + 1, "SOUR", sourXref);
  }

  if (ev.sortDate) {
    const sdate = formatIsoDateToGedcomSdate(ev.sortDate);
    if (sdate) {
      pushLine(lines, level + 1, "SDATE", sdate);
    }
  }

  if (ev.visibility === "editors_only" && includePrivate) {
    pushLine(lines, level + 1, "RESN", "CONFIDENTIAL");
  }

  if (ev.description?.trim()) {
    pushMultiline(lines, level + 1, "NOTE", ev.description.trim());
  }
}

function buildFamRecords(
  bundle: GedcomExportBundle,
  personById: Map<string, GedcomExportPerson>,
): {
  fams: FamBuilder[];
  famsBySpouse: Map<string, string[]>;
  famcByChild: Map<string, FamLink[]>;
} {
  const fams: FamBuilder[] = [];
  const spouseFamByPair = new Map<string, FamBuilder>();
  const famsBySpouse = new Map<string, string[]>();
  const famcByChild = new Map<string, FamLink[]>();

  const pairKey = (a: string, b: string) =>
    a < b ? `${a}::${b}` : `${b}::${a}`;

  const coupleEventsByRelationId = new Map<string, GedcomExportEvent[]>();
  for (const ev of bundle.coupleEvents) {
    if (!ev.relationId) continue;
    const list = coupleEventsByRelationId.get(ev.relationId) ?? [];
    list.push(ev);
    coupleEventsByRelationId.set(ev.relationId, list);
  }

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
      if (!r1 || usedParentIds.has(r1.fromPersonId)) continue;

      let matchedPartner: GedcomExportRelation | null = null;
      let matchedFam: FamBuilder | null = null;
      for (let j = i + 1; j < parentRels.length; j += 1) {
        const r2 = parentRels[j];
        if (!r2 || usedParentIds.has(r2.fromPersonId)) continue;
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

  return { fams, famsBySpouse, famcByChild };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ObjeEntry {
  xref: string;
  filePath: string;
  mimeType: string;
  title?: string;
}

function writePersonRecord(
  lines: string[],
  person: GedcomExportPerson,
  xref: string,
  famsBySpouse: Map<string, string[]>,
  famcByChild: Map<string, FamLink[]>,
  usedExtTags: Set<string>,
  sourceRegistry: Map<string, string>,
  dynamicSchmaTags: Map<string, string>,
  objeRegistry: Map<string, ObjeEntry>,
  portraitMediaByPersonId?: Map<string, GedcomExportPortraitMedia>,
  includePrivate?: boolean,
): void {
  pushLine(lines, 0, "INDI", undefined, xref);

  const provenance = extractGedcomProvenance(person.extras);
  const primaryNameRecord = person.names.find((n) => n.isPrimary);
  const primaryNameFormatted = formatNameForGedcom(
    primaryNameRecord?.value || person.displayName,
    person.surname,
    {
      namePrefix: provenance?.namePrefix,
      nameSuffix: provenance?.nameSuffix,
    },
  );
  pushLine(lines, 1, "NAME", escapeGedcomPayload(primaryNameFormatted.full));
  if (primaryNameFormatted.namePrefix) {
    pushLine(
      lines,
      2,
      "NPFX",
      escapeGedcomPayload(primaryNameFormatted.namePrefix),
    );
  }
  if (primaryNameFormatted.surname) {
    pushLine(
      lines,
      2,
      "SURN",
      escapeGedcomPayload(primaryNameFormatted.surname),
    );
  }
  if (primaryNameFormatted.given) {
    pushLine(lines, 2, "GIVN", escapeGedcomPayload(primaryNameFormatted.given));
  }
  if (primaryNameFormatted.nameSuffix) {
    pushLine(
      lines,
      2,
      "NSFX",
      escapeGedcomPayload(primaryNameFormatted.nameSuffix),
    );
  }
  if (primaryNameRecord && primaryNameRecord.kind !== "formal") {
    usedExtTags.add("_YUNPU_NAME_KIND");
    pushLine(lines, 2, "_YUNPU_NAME_KIND", primaryNameRecord.kind);
  }

  for (const alias of person.names) {
    if (alias.isPrimary || !alias.value.trim()) continue;
    pushLine(lines, 1, "NAME", escapeGedcomPayload(alias.value.trim()));
    const gedType =
      alias.kind === "milk"
        ? "BIRTH"
        : alias.kind === "title" || alias.kind === "other"
          ? "OTHER"
          : "AKA";
    pushLine(lines, 2, "TYPE", gedType);
    const phrase = resolvePersonNameLabel(alias.kind, alias.label);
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

  pushLine(lines, 1, "SEX", formatSexToGedcom(person.sex));

  if (person.generationWord?.trim()) {
    pushLine(
      lines,
      1,
      "FACT",
      escapeGedcomPayload(person.generationWord.trim()),
    );
    pushLine(lines, 2, "TYPE", "字辈");
  }
  if (person.relationTitle?.trim()) {
    pushLine(
      lines,
      1,
      "TITL",
      escapeGedcomPayload(person.relationTitle.trim()),
    );
  }

  if (includePrivate && person.attributes?.length) {
    for (const attr of person.attributes) {
      if (attr.kind === "phone" && attr.value.trim()) {
        pushLine(lines, 1, "PHON", escapeGedcomPayload(attr.value.trim()));
      }
    }
  }

  let hasDeathEvent = false;
  for (const ev of sortExportEvents(person.events)) {
    if (COUPLE_EVENT_SET.has(ev.type)) continue;
    if (ev.type === "death") hasDeathEvent = true;
    writeEventSubtree(
      lines,
      1,
      ev,
      usedExtTags,
      sourceRegistry,
      includePrivate,
    );
  }

  // 无死亡事件但标记已故：按 GEDCOM 7.0 输出 1 DEAT Y
  if (!person.isLiving && !hasDeathEvent) {
    pushLine(lines, 1, "DEAT", "Y");
    if (typeof person.deathYear === "number") {
      pushLine(lines, 2, "DATE", String(person.deathYear));
    }
  }

  // 传记（首条标准 NOTE）与备注
  if (person.biography?.trim()) {
    pushMultiline(lines, 1, "NOTE", person.biography.trim());
  }
  if (person.notes?.trim()) {
    pushMultiline(lines, 1, "NOTE", person.notes.trim());
  }

  for (const famXref of famsBySpouse.get(person.id) ?? []) {
    pushLine(lines, 1, "FAMS", famXref);
  }
  const famcLinks = [...(famcByChild.get(person.id) ?? [])].sort(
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

  // 回写溯源标识（ADR-0146 / ADR-0246：有外部 UID 优先保留，原生 UUID 人物兜底输出标准 GEDCOM 7.0 UID）
  const effectiveUid =
    provenance?.uid || (UUID_RE.test(person.id) ? person.id : undefined);
  if (effectiveUid) {
    pushLine(lines, 1, "UID", escapeGedcomPayload(effectiveUid));
  }
  const portraitMedia = portraitMediaByPersonId?.get(person.id);
  if (portraitMedia?.filePath) {
    let obje = objeRegistry.get(portraitMedia.filePath);
    if (!obje) {
      obje = {
        xref: `@O${objeRegistry.size + 1}@`,
        filePath: portraitMedia.filePath,
        mimeType: portraitMedia.mimeType,
        title: portraitMedia.title,
      };
      objeRegistry.set(portraitMedia.filePath, obje);
    }
    pushLine(lines, 1, "OBJE", obje.xref);
  }
  for (const exid of provenance?.exids ?? []) {
    pushLine(lines, 1, "EXID", escapeGedcomPayload(exid.value));
    if (exid.type) {
      pushLine(lines, 2, "TYPE", escapeGedcomPayload(exid.type));
    }
  }
  // 回写人物级出处（INDI.SOUR + PAGE + DATA.TEXT）
  for (const citation of provenance?.citations ?? []) {
    const src = citation.source.trim();
    if (!src) continue;
    let sourXref = sourceRegistry.get(src);
    if (!sourXref) {
      sourXref = `@S${sourceRegistry.size + 1}@`;
      sourceRegistry.set(src, sourXref);
    }
    pushLine(lines, 1, "SOUR", sourXref);
    if (citation.page?.trim()) {
      pushLine(lines, 2, "PAGE", escapeGedcomPayload(citation.page.trim()));
    }
    if (citation.text?.trim()) {
      pushLine(lines, 2, "DATA");
      pushLine(lines, 3, "TEXT", escapeGedcomPayload(citation.text.trim()));
    }
  }
  // 回写已登记的扩展标签（如 _SHIXI）
  for (const ext of provenance?.extensions ?? []) {
    const tag = ext.tag.trim();
    if (!tag) continue;
    usedExtTags.add(tag);
    if (ext.uri?.trim() && !dynamicSchmaTags.has(tag)) {
      dynamicSchmaTags.set(tag, ext.uri.trim());
    }
    pushLine(lines, 1, tag, escapeGedcomPayload(ext.value));
  }
}

function writeFamRecord(
  lines: string[],
  fam: FamBuilder,
  personXref: Map<string, string>,
  usedExtTags: Set<string>,
  sourceRegistry: Map<string, string>,
  includePrivate?: boolean,
): void {
  pushLine(lines, 0, "FAM", undefined, fam.xref);
  const husbXref = fam.husbId ? personXref.get(fam.husbId) : undefined;
  if (husbXref) pushLine(lines, 1, "HUSB", husbXref);

  const wifeXref = fam.wifeId ? personXref.get(fam.wifeId) : undefined;
  if (wifeXref) pushLine(lines, 1, "WIFE", wifeXref);

  const sortedChildren = [...fam.children].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  for (const ch of sortedChildren) {
    const childXref = personXref.get(ch.personId);
    if (childXref) pushLine(lines, 1, "CHIL", childXref);
  }

  for (const ev of sortExportEvents(fam.events)) {
    writeEventSubtree(
      lines,
      1,
      ev,
      usedExtTags,
      sourceRegistry,
      includePrivate,
    );
  }

  if (fam.notes?.trim()) {
    pushMultiline(lines, 1, "NOTE", fam.notes.trim());
  }
}

function writeHeadLines(
  exportedAt: Date,
  usedExtTags: Set<string>,
  dynamicSchmaTags: Map<string, string>,
): string[] {
  const headLines: string[] = [];
  pushLine(headLines, 0, "HEAD");
  pushLine(headLines, 1, "GEDC");
  pushLine(headLines, 2, "VERS", "7.0");
  pushLine(headLines, 1, "SOUR", "Yunpu");
  pushLine(headLines, 2, "NAME", "云谱 Yunpu");
  pushLine(headLines, 2, "VERS", "1.0");
  pushLine(headLines, 1, "LANG", "zh-Hans");
  pushLine(headLines, 1, "DATE", formatGedcomToday(exportedAt));
  const declaredSchma = new Set<string>();
  const schmaLines: string[] = [];
  for (const [extTag, uri] of SCHMA_TAGS) {
    if (usedExtTags.has(extTag)) {
      declaredSchma.add(extTag);
      schmaLines.push(`${extTag} ${uri}`);
    }
  }
  for (const [extTag, uri] of dynamicSchmaTags.entries()) {
    if (usedExtTags.has(extTag) && !declaredSchma.has(extTag)) {
      declaredSchma.add(extTag);
      schmaLines.push(`${extTag} ${uri}`);
    }
  }
  if (schmaLines.length > 0) {
    pushLine(headLines, 1, "SCHMA");
    for (const entry of schmaLines) {
      pushLine(headLines, 2, "TAG", entry);
    }
  }
  return headLines;
}

/**
 * 将世系导出包序列化为带 UTF-8 BOM 的标准 GEDCOM 7.0 文本。
 */
export function serializeGedcomV7(bundle: GedcomExportBundle): string {
  const lines: string[] = [];
  const usedExtTags = new Set<string>();
  const sourceRegistry = new Map<string, string>();
  const dynamicSchmaTags = new Map<string, string>();
  const objeRegistry = new Map<string, ObjeEntry>();
  const exportedAt = bundle.exportedAt ?? new Date();

  const personById = new Map<string, GedcomExportPerson>(
    bundle.persons.map((p) => [p.id, p]),
  );
  const personXref = new Map<string, string>();
  bundle.persons.forEach((p, idx) => {
    personXref.set(p.id, `@I${idx + 1}@`);
  });

  const { fams, famsBySpouse, famcByChild } = buildFamRecords(
    bundle,
    personById,
  );

  for (const person of bundle.persons) {
    const xref = personXref.get(person.id);
    if (!xref) continue;
    writePersonRecord(
      lines,
      person,
      xref,
      famsBySpouse,
      famcByChild,
      usedExtTags,
      sourceRegistry,
      dynamicSchmaTags,
      objeRegistry,
      bundle.portraitMediaByPersonId,
      bundle.includePrivate,
    );
  }

  for (const fam of fams) {
    writeFamRecord(
      lines,
      fam,
      personXref,
      usedExtTags,
      sourceRegistry,
      bundle.includePrivate,
    );
  }

  for (const [sourceText, sourXref] of sourceRegistry.entries()) {
    pushLine(lines, 0, "SOUR", undefined, sourXref);
    pushLine(lines, 1, "TITL", escapeGedcomPayload(sourceText));
  }

  for (const obje of objeRegistry.values()) {
    pushLine(lines, 0, "OBJE", undefined, obje.xref);
    pushLine(lines, 1, "FILE", escapeGedcomPayload(obje.filePath));
    pushLine(lines, 2, "FORM", escapeGedcomPayload(obje.mimeType));
    if (obje.title?.trim()) {
      pushLine(lines, 2, "TITL", escapeGedcomPayload(obje.title.trim()));
    }
  }

  pushLine(lines, 0, "TRLR");

  const headLines = writeHeadLines(exportedAt, usedExtTags, dynamicSchmaTags);
  return `\uFEFF${[...headLines, ...lines].join("\n")}\n`;
}
