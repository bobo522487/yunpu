import { resolveCardName } from "./display";
import {
  extractDetailDateYear,
  formatDetailDateText,
  formatDetailPlaceText,
  getDetailDateSortKey,
} from "./personDetailFormat";
import {
  COUPLE_TIMELINE_TYPES,
  type CorePersonDetailInput,
  type DetailDateFormatter,
  type DetailPlaceFormatter,
  PERSONAL_TIMELINE_TYPES,
  PERSONAL_TYPE_RANK,
  resolveAttributeLabel,
  resolveEventTitle,
} from "./personDetailTypes";
import { isAttachedSpouseNode, type Topology } from "./topology";
import type { CorePerson, CoreRelation } from "./types";

export interface CoreTimelineFactRow {
  id: string;
  eventType: string;
  title: string;
  yearText: string;
  dateText: string;
  placeText: string;
  detailText: string;
  ageLabel: string;
  subLabel?: string;
  typeRank: number;
  order: number;
}

export interface BuildPersonTimelineContext {
  persons?: readonly CorePerson[];
  relations?: readonly CoreRelation[];
  topology?: Topology | null;
  clanSurname?: string;
  formatDate?: DetailDateFormatter;
  formatPlace?: DetailPlaceFormatter;
}

function formatTimelineAgeLabel(
  birthYear: number | null,
  eventYear: number | null,
): string {
  if (birthYear === null || eventYear === null) return "";
  const age = eventYear - birthYear;
  if (age < 0 || age > 130) return "";
  return `${age}岁`;
}

/** 与 Web `sortUnifiedFacts` 同序：出生 → 生前事件 → 去世 → 葬仪。 */
function getTimelineLifecycleBand(fact: {
  id: string;
  eventType: string;
}): number {
  if (fact.id === "fact-birth" || fact.eventType === "birth") return 0;
  if (fact.id === "fact-death" || fact.eventType === "death") return 2;
  if (fact.eventType === "burial" || fact.eventType === "cremation") return 3;
  return 1;
}

/**
 * 构造人物详情「基本资料与生卒纪事」时间线：
 * 出生 → 夫妻 / 个人生平事件 → 去世 → 埋葬 / 火葬。
 */
export function buildPersonTimelineFacts(
  person: CorePersonDetailInput | null | undefined,
  context?: BuildPersonTimelineContext,
): CoreTimelineFactRow[] {
  if (!person) return [];
  const ctx = context || {};
  const persons = Array.isArray(ctx.persons) ? ctx.persons : [];
  const relations = Array.isArray(ctx.relations) ? ctx.relations : [];
  const events = Array.isArray(person.events) ? person.events : [];
  const formatDate = ctx.formatDate ?? formatDetailDateText;
  const formatPlace = ctx.formatPlace ?? formatDetailPlaceText;

  const personMap = new Map<string, CorePerson>(persons.map((p) => [p.id, p]));
  if (!personMap.has(person.id)) personMap.set(person.id, person);

  const birthEvent = events.find(
    (ev) => ev && ev.type === "birth" && !ev.relationId,
  );
  const deathEvent = events.find(
    (ev) => ev && ev.type === "death" && !ev.relationId,
  );
  const birthYear =
    extractDetailDateYear(birthEvent?.structuredDate) ??
    (typeof person.birthYear === "number" ? person.birthYear : null);

  interface InternalRow extends CoreTimelineFactRow {
    sortDateKey: number | null;
  }

  const rows: InternalRow[] = [];

  const birthDateText = formatDate(birthEvent?.structuredDate);
  const birthPlaceText = formatPlace(birthEvent?.structuredPlace);
  const birthSummary = String(birthEvent?.description || "").trim();
  const birthYearText = birthYear !== null ? String(birthYear) : "—";
  rows.push({
    id: "fact-birth",
    eventType: "birth",
    title: "出生",
    yearText: birthYearText,
    dateText:
      birthDateText && birthDateText !== `${birthYearText}年`
        ? birthDateText
        : "",
    placeText: birthPlaceText,
    detailText:
      birthSummary || (!birthDateText && !birthPlaceText ? "未填写" : ""),
    ageLabel: "",
    typeRank: PERSONAL_TYPE_RANK.birth ?? 0,
    order: 0,
    sortDateKey: getDetailDateSortKey(birthEvent?.structuredDate),
  });

  for (const ev of events) {
    if (!ev || !ev.type) continue;
    let subLabel = "";
    if (ev.relationId) {
      if (!COUPLE_TIMELINE_TYPES.has(ev.type)) continue;
      const relation = relations.find((rel) => rel && rel.id === ev.relationId);
      if (relation) {
        const spouseId =
          relation.fromPersonId === person.id
            ? relation.toPersonId
            : relation.fromPersonId;
        const spouse = personMap.get(spouseId);
        if (spouse && spouseId !== person.id) {
          const { displayName } = resolveCardName(
            spouse,
            ctx.topology ? isAttachedSpouseNode(ctx.topology, spouseId) : false,
            ctx.clanSurname || "",
          );
          subLabel = displayName;
        }
      }
    } else {
      if (ev.type === "birth" || ev.type === "death") continue;
      if (!PERSONAL_TIMELINE_TYPES.has(ev.type)) continue;
      subLabel = ev.type === "other" ? "" : String(ev.subType || "").trim();
    }

    const evYear = extractDetailDateYear(ev.structuredDate);
    const evYearText = evYear !== null ? String(evYear) : "—";
    const dateText = formatDate(ev.structuredDate);
    rows.push({
      id: ev.id ? `fact-${ev.id}` : `fact-ev-${rows.length}`,
      eventType: ev.type,
      title: resolveEventTitle(ev.type, ev.subType),
      yearText: evYearText,
      dateText: dateText && dateText !== `${evYearText}年` ? dateText : "",
      placeText: formatPlace(ev.structuredPlace),
      detailText: String(ev.description || "").trim(),
      ageLabel: formatTimelineAgeLabel(birthYear, evYear),
      subLabel,
      typeRank:
        (PERSONAL_TYPE_RANK as Readonly<Record<string, number>>)[ev.type] ?? 50,
      order: Number(ev.sortOrder) || 0,
      sortDateKey: getDetailDateSortKey(ev.structuredDate),
    });
  }

  if (person.isLiving === false) {
    const deathDateText = formatDate(deathEvent?.structuredDate);
    const deathPlaceText = formatPlace(deathEvent?.structuredPlace);
    const deathSummary = String(deathEvent?.description || "").trim();
    const deathYear =
      extractDetailDateYear(deathEvent?.structuredDate) ??
      (typeof person.deathYear === "number" ? person.deathYear : null);
    const deathYearText = deathYear !== null ? String(deathYear) : "—";
    rows.push({
      id: "fact-death",
      eventType: "death",
      title: "去世",
      yearText: deathYearText,
      dateText:
        deathDateText && deathDateText !== `${deathYearText}年`
          ? deathDateText
          : "",
      placeText: deathPlaceText,
      detailText:
        deathSummary || (!deathDateText && !deathPlaceText ? "未填写" : ""),
      ageLabel: formatTimelineAgeLabel(birthYear, deathYear),
      typeRank: PERSONAL_TYPE_RANK.death ?? 80,
      order: 0,
      sortDateKey: getDetailDateSortKey(deathEvent?.structuredDate),
    });
  }

  const withKeys = rows.map((row, idx) => ({
    row,
    idx,
    undatedRank: row.sortDateKey === null ? 1 : 0,
    band: getTimelineLifecycleBand(row),
  }));

  withKeys.sort((a, b) => {
    if (a.band !== b.band) return a.band - b.band;
    if (a.undatedRank !== b.undatedRank) return a.undatedRank - b.undatedRank;
    if (
      a.undatedRank === 0 &&
      a.row.sortDateKey !== null &&
      b.row.sortDateKey !== null &&
      a.row.sortDateKey !== b.row.sortDateKey
    ) {
      return a.row.sortDateKey - b.row.sortDateKey;
    }
    if (a.row.typeRank !== b.row.typeRank) {
      return a.row.typeRank - b.row.typeRank;
    }
    if (a.row.order !== b.row.order) return a.row.order - b.row.order;
    return a.idx - b.idx;
  });

  return withKeys.map(({ row }) => {
    const { sortDateKey: _ignored, ...clean } = row;
    return clean;
  });
}

export interface CorePersonAttributeRow {
  id: string | undefined;
  kind: string;
  label: string;
  value: string;
}

export interface CorePersonDetailAttributes {
  rows: CorePersonAttributeRow[];
  totalCount: number;
}

/** 构造人物详情「属性」段只读行（7 类，地址已并入 attributes，ADR-0086）。 */
export function buildPersonDetailAttributes(
  person: Pick<CorePersonDetailInput, "attributes"> | null | undefined,
): CorePersonDetailAttributes {
  if (!person) return { rows: [], totalCount: 0 };
  const attributes = Array.isArray(person.attributes) ? person.attributes : [];
  const rows: CorePersonAttributeRow[] = attributes.map((attr) => ({
    id: attr.id,
    kind: attr.kind || "custom",
    label: resolveAttributeLabel(attr.kind, attr.label),
    value: String(attr.valuePlain || "").trim() || "—",
  }));
  return { rows, totalCount: rows.length };
}
