import { resolveCardName, resolvePersonTone, resolveSealChar } from "./display";
import {
  formatDetailDateYear,
  getDetailDateSortKey,
} from "./personDetailFormat";
import {
  type CoreParentChildRelationKind,
  type CorePersonEvent,
  type DetailDateFormatter,
  isParentChildRelationKind,
  resolveParentChildRelationLabel,
} from "./personDetailTypes";
import {
  getChildren,
  getPrimaryParentId,
  isAttachedSpouseNode,
  type Topology,
} from "./topology";
import type { CorePerson, CoreRelation, CoreRelationKind } from "./types";

/** 家庭行紧凑生卒文案：`1950–2020` / `1985–存` / `1985–歿` / `–2010` / 空串。 */
export function formatCompactFamilyLifespan(
  person:
    | Pick<CorePerson, "birthYear" | "deathYear" | "isLiving">
    | null
    | undefined,
): string {
  if (!person) return "";
  const birth =
    typeof person.birthYear === "number" && Number.isFinite(person.birthYear)
      ? String(person.birthYear)
      : "";
  const death =
    typeof person.deathYear === "number" && Number.isFinite(person.deathYear)
      ? String(person.deathYear)
      : "";
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `${birth}–${person.isLiving === false ? "歿" : "存"}`;
  if (death) return `–${death}`;
  return "";
}

/** 计算兄妹 2 字称谓（`兄长` / `弟弟` / `姐姐` / `妹妹` / `同胞`）。 */
export function resolveSiblingLabel(
  sibling: Pick<CorePerson, "birthYear" | "sex">,
  focus: Pick<CorePerson, "birthYear">,
  siblingSortOrder: number | null,
  focusSortOrder: number | null,
): string {
  const sibBirth =
    typeof sibling.birthYear === "number" ? sibling.birthYear : null;
  const focusBirth =
    typeof focus.birthYear === "number" ? focus.birthYear : null;
  let relationToFocus: "elder" | "younger" | null = null;
  if (sibBirth !== null && focusBirth !== null && sibBirth !== focusBirth) {
    relationToFocus = sibBirth < focusBirth ? "elder" : "younger";
  } else if (
    siblingSortOrder !== null &&
    focusSortOrder !== null &&
    siblingSortOrder !== focusSortOrder
  ) {
    relationToFocus = siblingSortOrder < focusSortOrder ? "elder" : "younger";
  }
  if (!relationToFocus) return "同胞";
  if (sibling.sex === "male") {
    return relationToFocus === "elder" ? "兄长" : "弟弟";
  }
  if (sibling.sex === "female") {
    return relationToFocus === "elder" ? "姐姐" : "妹妹";
  }
  return "同胞";
}

const CN_RANK_DIGITS = [
  "",
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
];

function formatChineseOrderPrefix(order: number): string {
  if (order <= 1) return "大";
  if (order <= 9) return CN_RANK_DIGITS[order];
  if (order === 10) return "十";
  if (order < 20) return `十${CN_RANK_DIGITS[order - 10]}`;
  if (order < 100) {
    const tens = Math.floor(order / 10);
    const ones = order % 10;
    return `${CN_RANK_DIGITS[tens]}十${CN_RANK_DIGITS[ones]}`;
  }
  return `第${order}`;
}

function resolveParentRoleLabel(sex: CorePerson["sex"] | undefined): string {
  if (sex === "male") return "父亲";
  if (sex === "female") return "母亲";
  return "父母";
}

/**
 * 为兄妹列表计算相对当前焦点人物的称谓（大哥/二哥/三弟/弟弟/大姐/二姐/三妹/妹妹/同胞）：
 * - 按同性总排行 + 相对当前人长幼组合；
 * - 兄长/姐姐：第 1 位称「大哥/大姐」，第 2 位起称「二哥/二姐…」；
 * - 弟弟/妹妹：同性总数 ≤ 2 时称「弟弟/妹妹」，≥ 3 时按同性总排行称「二弟/三弟/二妹/三妹…」；
 * - 无法判断与焦点人物长幼或性别未知时回退「同胞」。
 */
export function resolveSiblingRelativeRoleMap(
  orderedAllChildren: ReadonlyArray<
    Pick<CorePerson, "id" | "sex" | "birthYear">
  >,
  focusId: string,
  orderByPersonId?: ReadonlyMap<string, number | undefined>,
): Map<string, string> {
  const result = new Map<string, string>();
  const focus = orderedAllChildren.find((p) => p.id === focusId);
  const focusOrder = orderByPersonId?.get(focusId);
  const focusBirth =
    focus && typeof focus.birthYear === "number" ? focus.birthYear : null;

  const maleTotal = orderedAllChildren.filter((p) => p.sex === "male").length;
  const femaleTotal = orderedAllChildren.filter(
    (p) => p.sex === "female",
  ).length;
  let maleIdx = 0;
  let femaleIdx = 0;

  for (const child of orderedAllChildren) {
    let sameGenderOrder = 0;
    let sameGenderTotal = 0;
    if (child.sex === "male") {
      maleIdx += 1;
      sameGenderOrder = maleIdx;
      sameGenderTotal = maleTotal;
    } else if (child.sex === "female") {
      femaleIdx += 1;
      sameGenderOrder = femaleIdx;
      sameGenderTotal = femaleTotal;
    }

    if (child.id === focusId) continue;

    let relationToFocus: "elder" | "younger" | null = null;
    const childOrder = orderByPersonId?.get(child.id);
    const childBirth =
      typeof child.birthYear === "number" ? child.birthYear : null;

    if (
      childOrder !== undefined &&
      focusOrder !== undefined &&
      childOrder !== focusOrder
    ) {
      relationToFocus = childOrder < focusOrder ? "elder" : "younger";
    } else if (
      childBirth !== null &&
      focusBirth !== null &&
      childBirth !== focusBirth
    ) {
      relationToFocus = childBirth < focusBirth ? "elder" : "younger";
    }

    if (!relationToFocus || (child.sex !== "male" && child.sex !== "female")) {
      result.set(child.id, "同胞");
      continue;
    }

    if (child.sex === "male") {
      if (relationToFocus === "elder") {
        result.set(child.id, `${formatChineseOrderPrefix(sameGenderOrder)}哥`);
      } else {
        result.set(
          child.id,
          sameGenderTotal <= 2
            ? "弟弟"
            : `${formatChineseOrderPrefix(sameGenderOrder)}弟`,
        );
      }
    } else {
      if (relationToFocus === "elder") {
        result.set(child.id, `${formatChineseOrderPrefix(sameGenderOrder)}姐`);
      } else {
        result.set(
          child.id,
          sameGenderTotal <= 2
            ? "妹妹"
            : `${formatChineseOrderPrefix(sameGenderOrder)}妹`,
        );
      }
    }
  }
  return result;
}

function formatGenderedSiblingRank(
  order: number,
  suffix: "子" | "女",
  sameGenderCount: number,
): string {
  // A lone son/daughter (including one son alongside one daughter) is 之子/之女, not 长子/长女.
  if (sameGenderCount <= 1) return `之${suffix}`;
  if (order <= 1) return `长${suffix}`;
  if (order === 2) return `次${suffix}`;
  if (order <= 9) return `${CN_RANK_DIGITS[order]}${suffix}`;
  if (order === 10) return `十${suffix}`;
  if (order < 20) return `十${CN_RANK_DIGITS[order - 10]}${suffix}`;
  if (order < 100) {
    const tens = Math.floor(order / 10);
    const ones = order % 10;
    return `${CN_RANK_DIGITS[tens]}十${CN_RANK_DIGITS[ones]}${suffix}`;
  }
  return `第${order}${suffix}`;
}

export interface ResolveSiblingRankMapOptions {
  /** 为 true 时彻底忽略 `person.relationTitle`（尊称/封爵/头衔），仅按排序与性别纯规则派生标准排行称谓。 */
  ignoreRelationTitle?: boolean;
}

/**
 * 为同父母全部子女（需包含当前焦点人物自身）计算排行标签：
 * - 默认优先使用显式 `relationTitle`（供人物身份徽标等尊称场景兼容）；
 * - 传入 `{ ignoreRelationTitle: true }` 时忽略 `relationTitle`，仅按排序与性别纯规则派生（供家庭成员关系列与排行弹窗使用）：
 *   同性别仅 1 人时为「之子/之女」（一儿一女时各自仍为之子、之女），≥2 人时为「长子/次子/三子…」「长女/次女/三女…」，未知性别回退「第N」。
 */
export function resolveSiblingRankMap(
  orderedAllChildren: ReadonlyArray<
    Pick<CorePerson, "id" | "sex" | "relationTitle">
  >,
  options?: ResolveSiblingRankMapOptions,
): Map<string, string> {
  const result = new Map<string, string>();
  let maleCount = 0;
  let femaleCount = 0;
  let unknownCount = 0;
  const maleTotal = orderedAllChildren.filter(
    (child) => child.sex === "male",
  ).length;
  const femaleTotal = orderedAllChildren.filter(
    (child) => child.sex === "female",
  ).length;
  for (const child of orderedAllChildren) {
    let derived: string;
    if (child.sex === "male") {
      maleCount += 1;
      derived = formatGenderedSiblingRank(maleCount, "子", maleTotal);
    } else if (child.sex === "female") {
      femaleCount += 1;
      derived = formatGenderedSiblingRank(femaleCount, "女", femaleTotal);
    } else {
      unknownCount += 1;
      derived = `第${unknownCount}`;
    }
    const explicit =
      !options?.ignoreRelationTitle && typeof child.relationTitle === "string"
        ? child.relationTitle.trim()
        : "";
    result.set(child.id, explicit || derived);
  }
  return result;
}

/**
 * 以主脉父辈的全部子女为一组，派生某人的排行标签（之子/之女/长子/次子…），规则见 ADR-0123。
 * 依附配偶、无主父、未知/其他性别返回空串；显式 relationTitle 优先，由 resolveSiblingRankMap 处理。
 * 小程序身份卡调用本函数；Web 自行按出生区间排序后调用 resolveSiblingRankMap，二者共用同一套命名规则。
 */
export function resolvePersonRankLabel(
  topology: Topology,
  personId: string,
): string {
  const person = topology.personById.get(personId);
  if (!person || isAttachedSpouseNode(topology, personId)) return "";
  if (person.sex === "unknown" || person.sex === "other") return "";
  const primaryParentId = getPrimaryParentId(topology, personId);
  if (!primaryParentId) return "";
  const orderByChildId = new Map<string, number>();
  const children: CorePerson[] = [];
  for (const edge of getChildren(topology, primaryParentId)) {
    if (orderByChildId.has(edge.childId)) continue;
    const child = topology.personById.get(edge.childId);
    if (!child) continue;
    children.push(child);
    orderByChildId.set(edge.childId, edge.sortOrder ?? Number.MAX_SAFE_INTEGER);
  }
  children.sort((a, b) => {
    const ao = orderByChildId.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const bo = orderByChildId.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    const ab =
      typeof a.birthYear === "number" ? a.birthYear : Number.MAX_SAFE_INTEGER;
    const bb =
      typeof b.birthYear === "number" ? b.birthYear : Number.MAX_SAFE_INTEGER;
    if (ab !== bb) return ab - bb;
    return a.id.localeCompare(b.id);
  });
  return resolveSiblingRankMap(children).get(personId) || "";
}

export interface SpouseRowInfo {
  marriageDate: string;
  relationLabel: string;
}

/**
 * 解析配偶行的婚离年份与状态：
 * - 末次事件为离婚：返回 `离婚`，日期为 `婚年 - 离年`（缺婚年则仅 `离年`，均缺为空）；
 * - 其余（在婚 / 复婚 / 无婚离事件）：返回 `结婚`，日期为最近一次结婚年份（无则为空）。
 */
export function resolveSpouseRowInfo(
  relationId: string | null | undefined,
  personEvents?: readonly CorePersonEvent[] | null,
  formatDate: DetailDateFormatter = formatDetailDateYear,
): SpouseRowInfo {
  if (
    !relationId ||
    !Array.isArray(personEvents) ||
    personEvents.length === 0
  ) {
    return { marriageDate: "", relationLabel: "结婚" };
  }
  const relEvents = personEvents
    .filter(
      (ev) =>
        ev &&
        ev.relationId === relationId &&
        (ev.type === "marriage" || ev.type === "divorce"),
    )
    .map((ev, idx) => ({
      ev,
      sortKey: getDetailDateSortKey(ev.structuredDate),
      idx,
    }))
    .sort((a, b) => {
      if (a.sortKey !== null && b.sortKey !== null && a.sortKey !== b.sortKey) {
        return a.sortKey - b.sortKey;
      }
      if (a.sortKey !== null && b.sortKey === null) return -1;
      if (a.sortKey === null && b.sortKey !== null) return 1;
      return (a.ev.sortOrder ?? a.idx) - (b.ev.sortOrder ?? b.idx);
    });

  let lastMarriageDate = "";
  let lastDivorceDate = "";
  let lastMarriageIdx = -1;
  let lastDivorceIdx = -1;
  relEvents.forEach(({ ev }, idx) => {
    if (ev.type === "marriage") {
      lastMarriageIdx = idx;
      const formatted = ev.structuredDate
        ? formatDate(ev.structuredDate).trim()
        : "";
      if (formatted) lastMarriageDate = formatted;
    } else if (ev.type === "divorce") {
      lastDivorceIdx = idx;
      const formatted = ev.structuredDate
        ? formatDate(ev.structuredDate).trim()
        : "";
      if (formatted) lastDivorceDate = formatted;
    }
  });
  const isDivorced =
    lastDivorceIdx !== -1 &&
    (lastMarriageIdx === -1 || lastDivorceIdx > lastMarriageIdx);
  if (isDivorced) {
    const rangeDate =
      lastMarriageDate && lastDivorceDate
        ? `${lastMarriageDate} - ${lastDivorceDate}`
        : lastDivorceDate || lastMarriageDate;
    return {
      marriageDate: rangeDate,
      relationLabel: "离婚",
    };
  }
  return {
    marriageDate: lastMarriageDate,
    relationLabel: "结婚",
  };
}

export interface CoreFamilyRow {
  id: string;
  displayName: string;
  sealChar: string;
  tone: "male" | "female" | "unknown";
  lifespan: string;
  /** 左侧「关系」列称谓：父亲/母亲/父母、大哥/二哥/三弟/弟弟/大姐/妹妹/同胞、配偶、长子/次子/之子… */
  roleLabel: string;
  /** 右侧关系词：父母与儿女为 13 项传统亲子关系词（生子/养子/出嗣…），配偶为 结婚/离婚，兄妹为空串 */
  relationLabel: string;
  relationId?: string;
  kind?: CoreParentChildRelationKind;
}

export interface CorePersonFamilyGroups {
  parents: CoreFamilyRow[];
  siblings: CoreFamilyRow[];
  spouses: CoreFamilyRow[];
  children: CoreFamilyRow[];
}

export interface BuildPersonFamilyGroupsOptions {
  formatDate?: DetailDateFormatter;
}

function findSpouseRelationId(
  personId: string,
  spouseId: string,
  edge: { relationId?: string },
  relations?: readonly CoreRelation[] | null,
): string {
  if (edge.relationId) return edge.relationId;
  if (!Array.isArray(relations)) return "";
  const hit = relations.find(
    (r) =>
      r &&
      (r.kind === "spouse" || r.kind === "partner") &&
      ((r.fromPersonId === personId && r.toPersonId === spouseId) ||
        (r.toPersonId === personId && r.fromPersonId === spouseId)),
  );
  return hit?.id || "";
}

function findParentChildRoleLabel(
  parentId: string,
  childId: string,
  edge: { kind: CoreRelationKind; toRoleLabel?: string | null },
  relations?: readonly CoreRelation[] | null,
): string {
  let rawLabel =
    typeof edge.toRoleLabel === "string" ? edge.toRoleLabel.trim() : "";
  if (!rawLabel && Array.isArray(relations)) {
    const hit = relations.find(
      (r) =>
        r &&
        r.fromPersonId === parentId &&
        r.toPersonId === childId &&
        r.kind !== "spouse" &&
        r.kind !== "partner",
    );
    if (hit?.toRoleLabel?.trim()) {
      rawLabel = hit.toRoleLabel.trim();
    }
  }
  return resolveParentChildRelationLabel(edge.kind, rawLabel);
}

/**
 * 提取人物详情抽屉的四组家庭行数据（父母 / 兄妹 / 配偶 / 儿女），Web 与小程序同序同口径。
 */
export function buildPersonFamilyGroups(
  personId: string,
  topology: Topology | null | undefined,
  clanSurname = "",
  personEvents?: readonly CorePersonEvent[] | null,
  relations?: readonly CoreRelation[] | null,
  options?: BuildPersonFamilyGroupsOptions,
): CorePersonFamilyGroups {
  const empty: CorePersonFamilyGroups = {
    parents: [],
    siblings: [],
    spouses: [],
    children: [],
  };
  if (!personId || !topology || !topology.personById) return empty;
  const focus = topology.personById.get(personId);
  if (!focus) return empty;
  const formatDate = options?.formatDate ?? formatDetailDateYear;

  const parentEntries: Array<{
    id: string;
    label: string;
    relationId?: string;
    kind: CoreParentChildRelationKind;
  }> = [];
  const seenParentIds = new Set<string>();
  const sortedParentEdges = [...(topology.parentsByChild.get(personId) || [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .sort((a, b) => {
      const aScore =
        (a.isPrimary ? 0 : 2) + (a.kind === "biological_parent" ? 0 : 1);
      const bScore =
        (b.isPrimary ? 0 : 2) + (b.kind === "biological_parent" ? 0 : 1);
      return aScore - bScore;
    });
  for (const edge of sortedParentEdges) {
    if (
      edge.parentId &&
      edge.parentId !== personId &&
      !seenParentIds.has(edge.parentId)
    ) {
      seenParentIds.add(edge.parentId);
      const kind: CoreParentChildRelationKind = isParentChildRelationKind(
        edge.kind,
      )
        ? edge.kind
        : "biological_parent";
      parentEntries.push({
        id: edge.parentId,
        label: findParentChildRoleLabel(
          edge.parentId,
          personId,
          edge,
          relations,
        ),
        relationId: edge.relationId,
        kind,
      });
    }
  }

  const siblingIds = new Set<string>();
  const siblingSortMap = new Map<string, number>();
  let focusSortOrder: number | null = null;
  for (const entry of parentEntries) {
    for (const ce of topology.childrenByParent.get(entry.id) || []) {
      if (!ce.childId) continue;
      if (ce.childId === personId) {
        if (focusSortOrder === null && typeof ce.sortOrder === "number") {
          focusSortOrder = ce.sortOrder;
        }
        continue;
      }
      siblingIds.add(ce.childId);
      if (!siblingSortMap.has(ce.childId) && typeof ce.sortOrder === "number") {
        siblingSortMap.set(ce.childId, ce.sortOrder);
      }
    }
  }

  const spouseEntries: Array<{
    id: string;
    label: string;
    marriageDate: string;
    relationId?: string;
  }> = [];
  const seenSpouseIds = new Set<string>();
  for (const edge of topology.spousesByPerson.get(personId) || []) {
    if (
      edge.spouseId &&
      edge.spouseId !== personId &&
      !seenSpouseIds.has(edge.spouseId)
    ) {
      seenSpouseIds.add(edge.spouseId);
      const spRelId = findSpouseRelationId(
        personId,
        edge.spouseId,
        edge,
        relations,
      );
      const spInfo = resolveSpouseRowInfo(spRelId, personEvents, formatDate);
      spouseEntries.push({
        id: edge.spouseId,
        label: spInfo.relationLabel,
        marriageDate: spInfo.marriageDate,
        relationId: spRelId || undefined,
      });
    }
  }

  const childEntries: Array<{
    id: string;
    label: string;
    relationId?: string;
    kind: CoreParentChildRelationKind;
    sortOrder?: number;
  }> = [];
  const seenChildIds = new Set<string>();
  for (const edge of topology.childrenByParent.get(personId) || []) {
    if (
      edge.childId &&
      edge.childId !== personId &&
      !seenChildIds.has(edge.childId)
    ) {
      seenChildIds.add(edge.childId);
      const kind: CoreParentChildRelationKind = isParentChildRelationKind(
        edge.kind,
      )
        ? edge.kind
        : "biological_parent";
      childEntries.push({
        id: edge.childId,
        label: findParentChildRoleLabel(
          personId,
          edge.childId,
          edge,
          relations,
        ),
        relationId: edge.relationId,
        kind,
        sortOrder:
          typeof edge.sortOrder === "number" ? edge.sortOrder : undefined,
      });
    }
  }

  function toRow(
    id: string,
    roleLabel: string,
    relationLabel: string,
    extras?: {
      lifespanOverride?: string;
      relationId?: string;
      kind?: CoreParentChildRelationKind;
    },
  ): CoreFamilyRow | null {
    const p = topology!.personById.get(id);
    if (!p) return null;
    const isAttachedSpouse = isAttachedSpouseNode(topology!, id);
    const { displayName } = resolveCardName(
      p,
      isAttachedSpouse,
      clanSurname || "",
    );
    const row: CoreFamilyRow = {
      id: p.id,
      displayName,
      sealChar: resolveSealChar(displayName),
      tone: resolvePersonTone(p.sex),
      lifespan:
        extras?.lifespanOverride !== undefined
          ? extras.lifespanOverride
          : formatCompactFamilyLifespan(p),
      roleLabel,
      relationLabel,
    };
    if (extras?.relationId) row.relationId = extras.relationId;
    if (extras?.kind) row.kind = extras.kind;
    return row;
  }

  const parents = parentEntries
    .map((e) => {
      const parentPerson = topology.personById.get(e.id);
      return toRow(e.id, resolveParentRoleLabel(parentPerson?.sex), e.label, {
        relationId: e.relationId,
        kind: e.kind,
      });
    })
    .filter((r): r is CoreFamilyRow => r !== null);

  const allSiblingGroupIds = new Set<string>(siblingIds);
  if (siblingIds.size > 0) {
    allSiblingGroupIds.add(personId);
  }
  function compareChildRankOrder(
    a: CorePerson,
    b: CorePerson,
    aOrder: number | undefined,
    bOrder: number | undefined,
  ): number {
    if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    if (aOrder !== undefined && bOrder === undefined) return -1;
    if (aOrder === undefined && bOrder !== undefined) return 1;
    const aBirth = typeof a.birthYear === "number" ? a.birthYear : null;
    const bBirth = typeof b.birthYear === "number" ? b.birthYear : null;
    if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
      return aBirth - bBirth;
    }
    return 0;
  }

  const orderedSiblingGroup = [...allSiblingGroupIds]
    .map((id) => topology.personById.get(id))
    .filter((p): p is CorePerson => Boolean(p))
    .sort((a, b) =>
      compareChildRankOrder(
        a,
        b,
        a.id === personId
          ? (focusSortOrder ?? undefined)
          : siblingSortMap.get(a.id),
        b.id === personId
          ? (focusSortOrder ?? undefined)
          : siblingSortMap.get(b.id),
      ),
    );
  const siblingOrderByPersonId = new Map<string, number | undefined>();
  for (const id of allSiblingGroupIds) {
    siblingOrderByPersonId.set(
      id,
      id === personId ? (focusSortOrder ?? undefined) : siblingSortMap.get(id),
    );
  }
  const siblingRoleMap = resolveSiblingRelativeRoleMap(
    orderedSiblingGroup,
    personId,
    siblingOrderByPersonId,
  );
  const siblings = orderedSiblingGroup
    .filter((p) => p.id !== personId)
    .map((p) => toRow(p.id, siblingRoleMap.get(p.id) || "同胞", ""))
    .filter((r): r is CoreFamilyRow => r !== null);

  const spouses = spouseEntries
    .map((e) =>
      toRow(e.id, "配偶", e.label, {
        lifespanOverride: e.marriageDate,
        relationId: e.relationId,
      }),
    )
    .filter((r): r is CoreFamilyRow => r !== null);

  const childEntryById = new Map(childEntries.map((e) => [e.id, e]));
  const orderedChildrenPersons = childEntries
    .map((e) => topology.personById.get(e.id))
    .filter((p): p is CorePerson => Boolean(p))
    .sort((a, b) =>
      compareChildRankOrder(
        a,
        b,
        childEntryById.get(a.id)?.sortOrder,
        childEntryById.get(b.id)?.sortOrder,
      ),
    );
  const childRankMap = resolveSiblingRankMap(orderedChildrenPersons, {
    ignoreRelationTitle: true,
  });
  const children = orderedChildrenPersons
    .map((p) => {
      const entry = childEntryById.get(p.id);
      return toRow(
        p.id,
        childRankMap.get(p.id) || "",
        entry?.label || resolveParentChildRelationLabel("biological_parent"),
        {
          relationId: entry?.relationId,
          kind: entry?.kind,
        },
      );
    })
    .filter((r): r is CoreFamilyRow => r !== null);

  return { parents, siblings, spouses, children };
}
