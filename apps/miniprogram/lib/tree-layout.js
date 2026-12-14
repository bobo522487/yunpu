/**
 * 云谱小程序谱系树纯逻辑模块（ADR-0082 / ADR-0081 / ADR-0077）。
 * 无 wx API 依赖，可直接被 Vitest 单测覆盖：
 * - 世次中文格式化
 * - 竖版夫妻合框树形布局（手机竖屏）与横版树形大纲布局（手机横屏）
 * - 与 Web 端一致的性别语义色（无已故灰化）与公历生卒年格式化
 * - 人物详情直系亲属分组（父母 / 配偶 / 子女）
 * - 简明亲属称谓推算（基于当前子图 BFS）
 * - ADR-0077 同谱系「定位到我」可见性判定与横竖屏视图切换
 */

const PARENT_KINDS = new Set([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);
const SPOUSE_KINDS = new Set(["spouse", "partner"]);

// 竖版画布卡片尺寸（与 Web 端 PersonCard 比例对齐）
const SINGLE_UNIT_WIDTH = 108;
const COUPLE_UNIT_WIDTH = 212;
const EXTRA_MEMBER_WIDTH = 100;
const UNIT_HEIGHT = 114;
const H_GAP = 24;
const V_GAP = 54;
const PAD_X = 88;
const PAD_TOP = 64;
const PAD_BOTTOM = 112;

// 横版树形大纲卡片尺寸（与 Web 端 LineageOutlineCanvas 比例对齐）
const H_CARD_WIDTH = 260;
const H_CARD_HEIGHT = 44;
const H_LEVEL_INDENT = 180;
const H_ROW_GAP = 10;
const H_PAD_X = 56;
const H_PAD_TOP = 56;
const H_PAD_BOTTOM = 64;
const H_PAD_RIGHT = 64;
const H_SPOUSE_INDENT_X = 48;
const H_TRUNK_OFFSET_X = 24;

// 画布缩放边界与工具条状态（与 Web CanvasToolbar 同口径：边界处禁用对应按钮）
const ZOOM_SCALE_MIN = 0.45;
const ZOOM_SCALE_MAX = 1.8;

// 共享谱系核心（ADR-0085）：由 `pnpm core:cjs:gen` 从 packages/genealogy-core/src 产出，
// 小程序只消费生成的零依赖 CJS，不再本地复制世次 / 姓名 / 生卒 / 色调规则。
const {
  buildTopology,
  composeDisplayName,
  computeKinshipTitle,
  formatGivenName,
  formatGenerationLabel,
  formatLifespan,
  formatYear,
  getPrimaryParentId,
  isAttachedSpouseNode,
  layoutTree,
  resolveCardName,
  resolvePersonTone,
  resolveSealChar,
  resolveSubgraphProjections,
  stripSurname,
  toChineseNumber,
} = require("./generated/genealogy-core/index.js");

/** 世次文案：核心 `formatGenerationLabel` 的小程序别名（`第 X 世`）。 */
function toChineseGeneration(gen) {
  return formatGenerationLabel(gen);
}

/** 印章字：核心 `resolveSealChar` 的小程序别名。 */
function getPersonSealChar(displayName) {
  return resolveSealChar(displayName);
}

/** 性别色调：核心 `resolvePersonTone` 的小程序别名（已故不灰化）。 */
function getPersonTone(person) {
  return resolvePersonTone(person ? person.sex : null);
}

/** 卡片公历生卒：核心 `formatLifespan` 的小程序别名。 */
function formatGregorianLifespan(person) {
  return formatLifespan(person);
}

function buildPersonDisplayCard(person, isAttachedSpouse, clanSurname) {
  const { displayName } = resolveCardName(
    person,
    Boolean(isAttachedSpouse),
    clanSurname || "",
  );
  const lifespan = formatGregorianLifespan(person);
  return {
    id: person.id,
    displayName,
    sealChar: getPersonSealChar(displayName),
    tone: getPersonTone(person),
    lifespan,
    sex: person.sex || "unknown",
    isLiving: person.isLiving !== false,
    birthYear: person.birthYear || null,
    deathYear: person.deathYear || null,
    generationWord: person.generationWord || "",
    relationTitle: person.relationTitle || "",
  };
}

/** 构建共享核心拓扑：子图世系投影 / 依附配偶 / 根节点 / 夫妻组全由核心判定（ADR-0085）。 */
function buildCoreTopologyForLayout(persons, relations, options) {
  const opts = options || {};
  const startGeneration = Math.max(1, Number(opts.startGeneration) || 1);
  const list = [];
  for (const rel of relations || []) {
    if (!PARENT_KINDS.has(rel.kind) && !SPOUSE_KINDS.has(rel.kind)) continue;
    list.push({
      id: rel.id,
      fromPersonId: rel.fromPersonId,
      toPersonId: rel.toPersonId,
      kind: rel.kind,
      isPrimary: rel.isPrimary,
      sortOrder: rel.sortOrder,
    });
  }
  const projections = resolveSubgraphProjections({
    persons,
    relations: list,
    startGeneration,
    serverGenerations: opts.serverGenerations,
  });
  return buildTopology({
    persons,
    relations: list,
    projections,
    parentCounts: opts.parentCounts,
    startGeneration,
  });
}

function buildUnitsGraph(persons, relations, options) {
  const opts = options || {};
  const focusPersonId = opts.focusPersonId || "";
  const boundPersonId = opts.boundPersonId || "";
  const startGeneration = opts.startGeneration || 1;
  const hasMoreAncestors = Boolean(opts.hasMoreAncestors);
  const clanSurname = String(opts.clanSurname || "");

  const personMap = new Map(persons.map((p) => [p.id, p]));

  // 结构节点来自共享核心：lane 顺序即「主脉本人 → 各依附配偶 → 子女」的放置次序。
  const topology = buildCoreTopologyForLayout(persons, relations, opts);
  const layout = layoutTree(topology, { direction: "vertical" });

  const coreGenerationOf = new Map();
  const units = [];
  const unitByPerson = new Map();
  const personToUnit = new Map();

  const toMember = (person, isAttachedSpouse, node) => ({
    ...buildPersonDisplayCard(person, isAttachedSpouse, clanSurname),
    isFocused: person.id === focusPersonId,
    isBound: person.id === boundPersonId,
    isFirstAncestor: !hasMoreAncestors && Boolean(node.isFirstAncestor),
    isSpouse: isAttachedSpouse,
  });

  for (const node of layout.nodes) {
    coreGenerationOf.set(node.personId, node.generation);
    const person = personMap.get(node.personId);
    if (!person) continue;

    if (node.isAttachedSpouse && node.spouseGroupId) {
      const anchorUnit = unitByPerson.get(node.spouseGroupId);
      if (anchorUnit) {
        anchorUnit.members.push(toMember(person, true, node));
        anchorUnit.memberIds.push(person.id);
        personToUnit.set(person.id, anchorUnit);
        continue;
      }
    }

    const unit = {
      id: `u_${person.id}`,
      generation: node.generation,
      members: [toMember(person, false, node)],
      memberIds: [person.id],
      width: SINGLE_UNIT_WIDTH,
      height: UNIT_HEIGHT,
      x: 0,
      y: 0,
      parentUnitId: null,
      childUnitIds: [],
    };
    units.push(unit);
    unitByPerson.set(person.id, unit);
    personToUnit.set(person.id, unit);
  }

  for (const unit of units) {
    unit.width =
      unit.members.length === 1
        ? SINGLE_UNIT_WIDTH
        : unit.members.length === 2
          ? COUPLE_UNIT_WIDTH
          : COUPLE_UNIT_WIDTH + (unit.members.length - 2) * EXTRA_MEMBER_WIDTH;
  }

  const unitMap = new Map(units.map((u) => [u.id, u]));
  for (const unit of units) {
    for (const mid of unit.memberIds) {
      const primaryParentId = getPrimaryParentId(topology, mid);
      const fallbackParentId = (topology.parentsByChild.get(mid) || [])[0]?.parentId;
      const parentId = primaryParentId || fallbackParentId;
      if (parentId) {
        const parentUnit = personToUnit.get(parentId);
        if (parentUnit && parentUnit.id !== unit.id && !unit.parentUnitId) {
          unit.parentUnitId = parentUnit.id;
          parentUnit.childUnitIds.push(unit.id);
          break;
        }
      }
    }
  }

  const rootUnits = units.filter((u) => !u.parentUnitId);
  return {
    units,
    unitMap,
    rootUnits,
    personToUnit,
    generationOf: coreGenerationOf,
    topology,
  };
}

function buildTreeLayout(persons, relations, options) {
  const opts = options || {};
  const list = Array.isArray(persons) ? persons : [];
  const rels = Array.isArray(relations) ? relations : [];
  const focusPersonId = opts.focusPersonId || "";
  const boundPersonId = opts.boundPersonId || "";

  if (list.length === 0) {
    return {
      units: [],
      connectors: [],
      generationRuler: [],
      width: 375,
      height: 480,
      focusPoint: { x: 0, y: 0 },
      personToUnitMap: {},
      generationMap: {},
      topology: null,
    };
  }

  const { units, unitMap, rootUnits, personToUnit, generationOf, topology } =
    buildUnitsGraph(list, rels, opts);

  const subtreeWidth = new Map();
  const visiting = new Set();

  function measure(unitId) {
    if (subtreeWidth.has(unitId)) return subtreeWidth.get(unitId);
    const unit = unitMap.get(unitId);
    if (!unit || visiting.has(unitId)) return SINGLE_UNIT_WIDTH;
    visiting.add(unitId);
    let childrenTotal = 0;
    for (let i = 0; i < unit.childUnitIds.length; i += 1) {
      childrenTotal += measure(unit.childUnitIds[i]);
      if (i > 0) childrenTotal += H_GAP;
    }
    visiting.delete(unitId);
    const w = Math.max(unit.width, childrenTotal);
    subtreeWidth.set(unitId, w);
    return w;
  }

  for (const r of rootUnits) measure(r.id);

  const minGen = Math.min(...units.map((u) => u.generation));
  const placed = new Set();

  function place(unitId, leftX) {
    if (placed.has(unitId)) return;
    placed.add(unitId);
    const unit = unitMap.get(unitId);
    if (!unit) return;
    const subW = subtreeWidth.get(unitId) || unit.width;
    unit.x = Math.round(leftX + (subW - unit.width) / 2);
    unit.y = PAD_TOP + (unit.generation - minGen) * (UNIT_HEIGHT + V_GAP);

    if (unit.childUnitIds.length === 0) return;
    let childrenTotal = 0;
    for (let i = 0; i < unit.childUnitIds.length; i += 1) {
      childrenTotal +=
        subtreeWidth.get(unit.childUnitIds[i]) || SINGLE_UNIT_WIDTH;
      if (i > 0) childrenTotal += H_GAP;
    }
    let cursor = leftX + Math.max(0, (subW - childrenTotal) / 2);
    for (const cid of unit.childUnitIds) {
      place(cid, cursor);
      cursor += (subtreeWidth.get(cid) || SINGLE_UNIT_WIDTH) + H_GAP;
    }
  }

  let rootCursor = PAD_X;
  for (const r of rootUnits) {
    place(r.id, rootCursor);
    rootCursor += (subtreeWidth.get(r.id) || r.width) + H_GAP * 2;
  }

  for (const u of units) {
    if (!placed.has(u.id)) {
      place(u.id, rootCursor);
      rootCursor += u.width + H_GAP;
    }
  }

  const connectors = [];
  for (const unit of units) {
    if (unit.childUnitIds.length === 0) continue;
    const childUnits = unit.childUnitIds
      .map((cid) => unitMap.get(cid))
      .filter(Boolean);
    if (childUnits.length === 0) continue;

    const parentCenterX = Math.round(unit.x + unit.width / 2);
    const parentBottomY = unit.y + unit.height;
    const minChildTopY = Math.min(...childUnits.map((c) => c.y));
    const midY = Math.round(parentBottomY + (minChildTopY - parentBottomY) / 2);

    connectors.push({
      x: parentCenterX - 1,
      y: parentBottomY,
      width: 2,
      height: Math.max(2, midY - parentBottomY),
    });

    const childCenters = childUnits.map((c) => Math.round(c.x + c.width / 2));
    const barLeft = Math.min(parentCenterX, ...childCenters);
    const barRight = Math.max(parentCenterX, ...childCenters);
    if (barRight > barLeft) {
      connectors.push({
        x: barLeft,
        y: midY - 1,
        width: barRight - barLeft + 2,
        height: 2,
      });
    }

    for (const c of childUnits) {
      const cx = Math.round(c.x + c.width / 2);
      connectors.push({
        x: cx - 1,
        y: midY,
        width: 2,
        height: Math.max(2, c.y - midY),
      });
    }
  }

  const maxX = Math.max(...units.map((u) => u.x + u.width));
  const maxY = Math.max(...units.map((u) => u.y + u.height));
  const width = Math.max(375, maxX + PAD_X);
  const height = Math.max(520, maxY + PAD_BOTTOM);

  const genSet = [...new Set(units.map((u) => u.generation))].sort(
    (a, b) => a - b,
  );
  const generationRuler = genSet.map((g) => ({
    generation: g,
    label: toChineseGeneration(g),
    y: PAD_TOP + (g - minGen) * (UNIT_HEIGHT + V_GAP),
    height: UNIT_HEIGHT,
  }));

  const focusUnit =
    (focusPersonId && personToUnit.get(focusPersonId)) ||
    (boundPersonId && personToUnit.get(boundPersonId)) ||
    rootUnits[0] ||
    units[0];
  const focusPoint = focusUnit
    ? {
        x: Math.round(focusUnit.x + focusUnit.width / 2),
        y: Math.round(focusUnit.y + focusUnit.height / 2),
      }
    : { x: Math.round(width / 2), y: PAD_TOP };

  const personToUnitMap = {};
  for (const [pid, u] of personToUnit.entries()) {
    personToUnitMap[pid] = {
      unitId: u.id,
      x: Math.round(u.x + u.width / 2),
      y: Math.round(u.y + u.height / 2),
      generation: u.generation,
    };
  }
  const generationMap = {};
  for (const [pid, g] of generationOf.entries()) {
    generationMap[pid] = g;
  }

  return {
    units,
    connectors,
    generationRuler,
    width,
    height,
    focusPoint,
    personToUnitMap,
    generationMap,
    topology,
  };
}

/**
 * 横版树形大纲布局（手机横屏 / 手动横版视图，与 Web 端 LineageOutlineCanvas 对齐）。
 */
function buildHorizontalTreeLayout(persons, relations, options) {
  const opts = options || {};
  const list = Array.isArray(persons) ? persons : [];
  const rels = Array.isArray(relations) ? relations : [];
  const focusPersonId = opts.focusPersonId || "";
  const boundPersonId = opts.boundPersonId || "";

  if (list.length === 0) {
    return {
      rows: [],
      connectors: [],
      generationRuler: [],
      width: 520,
      height: 320,
      focusPoint: { x: 0, y: 0 },
      personToUnitMap: {},
      generationMap: {},
      topology: null,
    };
  }

  const { units, unitMap, rootUnits, generationOf, topology } = buildUnitsGraph(
    list,
    rels,
    opts,
  );

  const rows = [];
  const connectors = [];
  const personRowMap = new Map();
  const visitedUnits = new Set();
  const minGeneration = Math.min(...units.map((u) => u.generation));

  function walk(unitId) {
    if (visitedUnits.has(unitId)) return null;
    visitedUnits.add(unitId);
    const unit = unitMap.get(unitId);
    if (!unit) return null;

    // 与 Web 横版一致：列位置由「绝对世次差」决定，而不是递归深度。
    const x = H_PAD_X + (unit.generation - minGeneration) * H_LEVEL_INDENT;
    const genLabel = toChineseGeneration(unit.generation);
    let primaryRow = null;
    let lastMemberRow = null;

    for (let i = 0; i < unit.members.length; i += 1) {
      const m = unit.members[i];
      const isSpouse = i > 0;
      const memberX = isSpouse ? x + H_SPOUSE_INDENT_X : x;
      const y = H_PAD_TOP + rows.length * (H_CARD_HEIGHT + H_ROW_GAP);
      // 徽标优先级与 Web `HorizontalPersonNode.effectiveBadge` 一致：
      // 我 > 始祖/称谓 > 配 > 普通称谓。
      const badge = m.isBound
        ? "我"
        : m.isFirstAncestor
          ? m.relationTitle || "始祖"
          : isSpouse
            ? "配"
            : m.relationTitle || "";
      const badgeKind = m.isBound
        ? "me"
        : m.isFirstAncestor
          ? "progenitor"
          : isSpouse
            ? "spouse"
            : "rank";
      const row = {
        ...m,
        unitId: unit.id,
        generation: unit.generation,
        generationLabel: genLabel,
        isSpouse,
        badge,
        badgeKind,
        x: memberX,
        y,
        width: H_CARD_WIDTH,
        height: H_CARD_HEIGHT,
      };
      rows.push(row);
      personRowMap.set(m.id, row);
      if (i === 0) {
        primaryRow = row;
      } else if (lastMemberRow) {
        // 夫妻之间竖向细连线（沿用主脉卡片左侧干线缩进口径）
        connectors.push({
          x: x + H_TRUNK_OFFSET_X,
          y: lastMemberRow.y + H_CARD_HEIGHT,
          width: 2,
          height: Math.max(2, y - (lastMemberRow.y + H_CARD_HEIGHT)),
        });
      }
      lastMemberRow = row;
    }

    const childPrimaryRows = [];
    for (const cid of unit.childUnitIds) {
      const childRow = walk(cid);
      if (childRow) childPrimaryRows.push(childRow);
    }

    if (lastMemberRow && childPrimaryRows.length > 0) {
      const trunkX = x + H_TRUNK_OFFSET_X;
      const trunkStartY = lastMemberRow.y + H_CARD_HEIGHT;
      const lastChildMidY = Math.round(
        childPrimaryRows[childPrimaryRows.length - 1].y + H_CARD_HEIGHT / 2,
      );
      if (lastChildMidY > trunkStartY) {
        connectors.push({
          x: trunkX,
          y: trunkStartY,
          width: 2,
          height: lastChildMidY - trunkStartY,
        });
      }
      for (const cRow of childPrimaryRows) {
        const midY = Math.round(cRow.y + H_CARD_HEIGHT / 2);
        connectors.push({
          x: trunkX,
          y: midY - 1,
          width: Math.max(2, cRow.x - trunkX),
          height: 2,
        });
      }
    }

    return primaryRow;
  }

  for (const r of rootUnits) {
    walk(r.id);
  }
  for (const u of units) {
    if (!visitedUnits.has(u.id)) {
      walk(u.id);
    }
  }

  const maxX = Math.max(...rows.map((r) => r.x + r.width));
  const maxY = Math.max(...rows.map((r) => r.y + r.height));
  const width = Math.max(520, maxX + H_PAD_RIGHT);
  const height = Math.max(320, maxY + H_PAD_BOTTOM);

  const focusRow =
    (focusPersonId && personRowMap.get(focusPersonId)) ||
    (boundPersonId && personRowMap.get(boundPersonId)) ||
    rows[0];
  const focusPoint = focusRow
    ? {
        x: Math.round(focusRow.x + focusRow.width / 2),
        y: Math.round(focusRow.y + focusRow.height / 2),
      }
    : { x: H_PAD_X + Math.round(H_CARD_WIDTH / 2), y: H_PAD_TOP };

  const personToUnitMap = {};
  for (const [pid, r] of personRowMap.entries()) {
    personToUnitMap[pid] = {
      unitId: r.unitId,
      x: Math.round(r.x + r.width / 2),
      y: Math.round(r.y + r.height / 2),
      generation: r.generation,
    };
  }

  const generationMap = {};
  for (const [pid, g] of generationOf.entries()) {
    generationMap[pid] = g;
  }

  const generationRuler = [
    ...new Set(rows.map((row) => row.generation)),
  ]
    .sort((a, b) => a - b)
    .map((generation) => ({
      generation,
      label: `第 ${generation} 世`,
      x: H_PAD_X + (generation - minGeneration) * H_LEVEL_INDENT,
      width: H_LEVEL_INDENT,
      count: rows.filter((row) => row.generation === generation).length,
    }));

  return {
    rows,
    connectors,
    generationRuler,
    width,
    height,
    focusPoint,
    personToUnitMap,
    generationMap,
    topology,
  };
}

const PARENT_CHILD_KIND_LABELS = {
  biological_parent: "生子",
  adoptive_parent: "养子",
  ritual_heir: "承嗣",
  step_parent: "继子",
  foster_parent: "抚子",
};

function formatCompactFamilyLifespan(p) {
  if (!p) return "";
  const birth = p.birthYear ? String(p.birthYear) : "";
  const death = p.deathYear ? String(p.deathYear) : "";
  if (birth && death) return `${birth}–${death}`;
  if (birth) return `${birth}–${p.isLiving === false ? "歿" : "存"}`;
  if (death) return `–${death}`;
  return "";
}

function resolveSiblingLabel(sibling, focus, siblingSortOrder, focusSortOrder) {
  const sibBirth = typeof sibling.birthYear === "number" ? sibling.birthYear : null;
  const focusBirth = typeof focus.birthYear === "number" ? focus.birthYear : null;
  let relationToFocus = null;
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
  if (sibling.sex === "male") return relationToFocus === "elder" ? "兄长" : "弟弟";
  if (sibling.sex === "female") return relationToFocus === "elder" ? "姐姐" : "妹妹";
  return "同胞";
}

/**
 * 提取人物详情抽屉的四组家庭表格数据（父母 / 兄妹 / 配偶 / 儿女），与 Web ADR-0087 同序同口径。
 * 直接复用共享核心 `Topology` 与 `isAttachedSpouseNode`（ADR-0085 / ADR-0087）。
 */
function resolveSpouseRowInfo(relationId, personEvents) {
  if (!relationId || !Array.isArray(personEvents) || personEvents.length === 0) {
    return { marriageDate: "", relationLabel: "" };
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
      if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
      return (a.ev.sortOrder ?? a.idx) - (b.ev.sortOrder ?? b.idx);
    });

  let marriageDate = "";
  let lastMarriageIdx = -1;
  let lastDivorceIdx = -1;
  relEvents.forEach(({ ev }, idx) => {
    if (ev.type === "marriage") {
      lastMarriageIdx = idx;
      if (!marriageDate && ev.structuredDate) {
        marriageDate = formatDetailDateText(ev.structuredDate);
      }
    } else if (ev.type === "divorce") {
      lastDivorceIdx = idx;
    }
  });
  const isDivorced =
    lastDivorceIdx !== -1 &&
    (lastMarriageIdx === -1 || lastDivorceIdx > lastMarriageIdx);
  return {
    marriageDate,
    relationLabel: isDivorced ? "离婚" : "",
  };
}

function findSpouseRelationId(personId, spouseId, edge, relations) {
  if (edge && edge.relationId) return edge.relationId;
  if (!Array.isArray(relations)) return "";
  const hit = relations.find(
    (r) =>
      r &&
      (r.kind === "spouse" || r.kind === "partner") &&
      ((r.fromPersonId === personId && r.toPersonId === spouseId) ||
        (r.toPersonId === personId && r.fromPersonId === spouseId)),
  );
  return hit ? hit.id : "";
}

function findParentChildRoleLabel(parentId, childId, edge, relations) {
  if (edge && edge.toRoleLabel && String(edge.toRoleLabel).trim()) {
    return String(edge.toRoleLabel).trim();
  }
  if (Array.isArray(relations)) {
    const hit = relations.find(
      (r) =>
        r &&
        r.fromPersonId === parentId &&
        r.toPersonId === childId &&
        r.kind !== "spouse" &&
        r.kind !== "partner",
    );
    if (hit && hit.toRoleLabel && String(hit.toRoleLabel).trim()) {
      return String(hit.toRoleLabel).trim();
    }
  }
  return PARENT_CHILD_KIND_LABELS[edge.kind] || "生子";
}

function buildPersonFamilyGroups(personId, topology, clanSurname, personEvents, relations) {
  const empty = { parents: [], siblings: [], spouses: [], children: [] };
  if (!personId || !topology || !topology.personById) return empty;
  const focus = topology.personById.get(personId);
  if (!focus) return empty;

  const parentEntries = [];
  const seenParentIds = new Set();
  for (const edge of topology.parentsByChild.get(personId) || []) {
    if (edge.parentId && edge.parentId !== personId && !seenParentIds.has(edge.parentId)) {
      seenParentIds.add(edge.parentId);
      parentEntries.push({
        id: edge.parentId,
        label: findParentChildRoleLabel(edge.parentId, personId, edge, relations),
      });
    }
  }

  const siblingIds = new Set();
  const siblingSortMap = new Map();
  let focusSortOrder = null;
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

  const spouseEntries = [];
  const seenSpouseIds = new Set();
  for (const edge of topology.spousesByPerson.get(personId) || []) {
    if (edge.spouseId && edge.spouseId !== personId && !seenSpouseIds.has(edge.spouseId)) {
      seenSpouseIds.add(edge.spouseId);
      const spRelId = findSpouseRelationId(personId, edge.spouseId, edge, relations);
      const spInfo = resolveSpouseRowInfo(spRelId, personEvents);
      spouseEntries.push({
        id: edge.spouseId,
        label: spInfo.relationLabel,
        marriageDate: spInfo.marriageDate,
      });
    }
  }

  const childEntries = [];
  const seenChildIds = new Set();
  for (const edge of topology.childrenByParent.get(personId) || []) {
    if (edge.childId && edge.childId !== personId && !seenChildIds.has(edge.childId)) {
      seenChildIds.add(edge.childId);
      childEntries.push({
        id: edge.childId,
        label: findParentChildRoleLabel(personId, edge.childId, edge, relations),
      });
    }
  }

  function toRow(id, relationLabel, lifespanOverride) {
    const p = topology.personById.get(id);
    if (!p) return null;
    const isAttachedSpouse = isAttachedSpouseNode(topology, id);
    const { displayName } = resolveCardName(
      p,
      isAttachedSpouse,
      clanSurname || "",
    );
    return {
      id: p.id,
      displayName,
      sealChar: getPersonSealChar(displayName),
      tone: getPersonTone(p),
      lifespan:
        lifespanOverride !== undefined
          ? lifespanOverride
          : formatCompactFamilyLifespan(p),
      relationLabel,
    };
  }

  const parents = parentEntries
    .map((e) => toRow(e.id, e.label))
    .filter(Boolean);
  const siblings = [...siblingIds]
    .map((id) => topology.personById.get(id))
    .filter(Boolean)
    .sort((a, b) => {
      const aOrder = siblingSortMap.get(a.id);
      const bOrder = siblingSortMap.get(b.id);
      if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      const aBirth = typeof a.birthYear === "number" ? a.birthYear : null;
      const bBirth = typeof b.birthYear === "number" ? b.birthYear : null;
      if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
        return aBirth - bBirth;
      }
      return 0;
    })
    .map((p) =>
      toRow(
        p.id,
        resolveSiblingLabel(
          p,
          focus,
          siblingSortMap.has(p.id) ? siblingSortMap.get(p.id) : null,
          focusSortOrder,
        ),
      ),
    )
    .filter(Boolean);
  const spouses = spouseEntries
    .map((e) => toRow(e.id, e.label, e.marriageDate))
    .filter(Boolean);
  const children = childEntries
    .map((e) => toRow(e.id, e.label))
    .filter(Boolean);

  return { parents, siblings, spouses, children };
}

function resolveOrientationViewMode(windowWidth, windowHeight) {
  return Number(windowWidth) > Number(windowHeight) ? "horizontal" : "vertical";
}

function formatPersonBiography(person, generationLabel) {
  if (!person) return "";
  const explicit = String(person.biography || "").trim();
  if (explicit) return explicit;

  const segments = [];
  const head = [generationLabel, person.displayName].filter(Boolean).join(" ");
  if (head) segments.push(head);
  if (person.generationWord) segments.push(`字辈「${person.generationWord}」`);
  if (person.relationTitle) segments.push(person.relationTitle);
  if (person.birthYear || person.deathYear) {
    const b = person.birthYear ? `${person.birthYear}年生` : "";
    const d = person.deathYear
      ? `${person.deathYear}年卒`
      : person.isLiving === false
        ? "已故"
        : "健在";
    segments.push([b, d].filter(Boolean).join("，"));
  } else if (person.isLiving === false) {
    segments.push("已故");
  }
  if (person.notes) segments.push(String(person.notes).trim());
  return segments.length > 0 ? `${segments.join("，")}。` : "暂无行传记载。";
}

// ---- 人物详情：只读属性与事件时间线（对齐 ADR-0086 六段式架构） ----

/** 事件类型 2 字标签（与 Web `EVENT_TYPE_LABELS` 同词，6 组 19 种）。 */
const EVENT_TYPE_LABELS = {
  birth: "出生",
  death: "死亡",
  burial: "埋葬",
  cremation: "火葬",
  adoption: "收养",
  education: "求学",
  graduation: "毕业",
  degree: "学位",
  career: "任职",
  military_service: "兵役",
  retirement: "退休",
  residence: "居住",
  emigration: "迁出",
  immigration: "迁入",
  engagement: "订婚",
  marriage: "结婚",
  divorce: "离婚",
  annulment: "无效",
  other: "其他",
};

/** 事件类型排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
const PERSONAL_TYPE_RANK = {
  birth: 0,
  adoption: 5,
  education: 10,
  graduation: 15,
  degree: 17,
  career: 20,
  military_service: 23,
  engagement: 26,
  marriage: 30,
  divorce: 35,
  annulment: 38,
  residence: 40,
  emigration: 42,
  immigration: 44,
  retirement: 48,
  other: 50,
  death: 80,
  burial: 90,
  cremation: 95,
};

/** 个人生平事件类型集合（生卒与夫妻事件单独成行）。 */
const PERSONAL_TIMELINE_TYPES = new Set([
  "adoption",
  "education",
  "graduation",
  "degree",
  "career",
  "military_service",
  "retirement",
  "residence",
  "emigration",
  "immigration",
  "burial",
  "cremation",
  "other",
]);

const COUPLE_TIMELINE_TYPES = new Set([
  "engagement",
  "marriage",
  "divorce",
  "annulment",
]);

/** 属性类型 2 字标签（与 Web `ATTRIBUTE_KIND_LABELS` 同词，7 种，含纯文本地址）。 */
const ATTRIBUTE_KIND_LABELS = {
  education_level: "学历",
  occupation: "职业",
  phone: "手机",
  wechat: "微信",
  email: "邮箱",
  address: "地址",
  custom: "其他",
};

/** 事件标题：`other` 优先展示自定义子类型，其余回退 2 字标签。 */
function resolveEventTitle(type, subType) {
  if (type === "other") {
    const custom = String(subType || "").trim();
    if (custom) return custom;
  }
  return EVENT_TYPE_LABELS[type] || "其他";
}

function formatSingleDatePoint(point) {
  if (!point || !point.parts) return "";
  const parts = point.parts;
  if (point.calendar === "gregorian") {
    const year = Number(parts.year);
    if (!Number.isFinite(year)) return "";
    const yearText = year < 0 ? `公元前${-year}年` : `${year}年`;
    const month = Number(parts.month);
    const day = Number(parts.day);
    return [
      yearText,
      Number.isFinite(month) && month > 0 ? `${month}月` : "",
      Number.isFinite(day) && day > 0 ? `${day}日` : "",
    ].join("");
  }
  if (point.calendar === "chinese_lunisolar") {
    const year = Number(parts.year);
    if (!Number.isFinite(year)) return "";
    const month = Number(parts.month);
    const day = Number(parts.day);
    return [
      `${year}年`,
      Number.isFinite(month) && month > 0
        ? `${parts.isLeapMonth ? "闰" : ""}${month}月`
        : "",
      Number.isFinite(day) && day > 0 ? `${day}日` : "",
    ].join("");
  }
  if (point.calendar === "regnal") {
    const era = String(parts.eraName || "").trim();
    const yearInEra = Number(parts.yearInEra);
    if (!era || !Number.isFinite(yearInEra)) return "";
    const month = Number(parts.month);
    const day = Number(parts.day);
    return [
      `${era}${yearInEra}年`,
      Number.isFinite(month) && month > 0 ? `${month}月` : "",
      Number.isFinite(day) && day > 0 ? `${day}日` : "",
    ].join("");
  }
  if (point.calendar === "sexagenary") {
    const cycleYear = String(parts.cycleYear || "").trim();
    return cycleYear ? `${cycleYear}年` : "";
  }
  return "";
}

/**
 * 结构化日期 → 公历年（仅公历 / 公历区间可信，其余历法不猜测公历年）。
 */
function extractDetailDateYear(date) {
  if (!date) return null;
  if (date.kind === "date" && date.calendar === "gregorian") {
    const year = Number(date.parts && date.parts.year);
    return Number.isFinite(year) ? year : null;
  }
  if (date.kind === "range" && date.start && date.start.calendar === "gregorian") {
    const year = Number(date.start.parts && date.start.parts.year);
    return Number.isFinite(year) ? year : null;
  }
  return null;
}

/** 结构化日期 → 展示文案（单日 / 区间 / 语句式原样）。 */
function formatDetailDateText(date) {
  if (!date) return "";
  if (date.kind === "phrase") return String(date.originalText || "").trim();
  if (date.kind === "range") {
    const start = formatSingleDatePoint(date.start);
    const end = formatSingleDatePoint(date.end);
    if (start && end) return `${start}–${end}`;
    return start || end;
  }
  return formatSingleDatePoint(date);
}

/** 结构化地点 → 展示文案（行政区自上而下拼接，语句式原样）。 */
function formatDetailPlaceText(place) {
  if (!place) return "";
  if (place.kind === "phrase") return String(place.originalText || "").trim();
  const segments = [place.country, place.province, place.city, place.district]
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  if (segments.length > 0) return segments.join("");
  return String(place.originalText || "").trim();
}

/** 精确到日的可比较键；仅知年份时回退 `年 × 10000`。 */
function getDetailDateSortKey(date) {
  const year = extractDetailDateYear(date);
  if (year === null) return null;
  if (date.kind === "date" && date.calendar === "gregorian") {
    const month = Number(date.parts && date.parts.month);
    const day = Number(date.parts && date.parts.day);
    const safeMonth = Number.isFinite(month) && month > 0 ? month : 0;
    const safeDay = Number.isFinite(day) && day > 0 ? day : 0;
    return year * 10000 + safeMonth * 100 + safeDay;
  }
  return year * 10000;
}

function formatTimelineAgeLabel(birthYear, eventYear) {
  if (birthYear === null || eventYear === null) return "";
  const age = eventYear - birthYear;
  if (age < 0 || age > 130) return "";
  return `${age}岁`;
}

/** 与 Web `sortUnifiedFacts` 同序：出生 → 生前事件 → 去世 → 葬仪。 */
function getTimelineLifecycleBand(fact) {
  if (fact.id === "fact-birth" || fact.eventType === "birth") return 0;
  if (fact.id === "fact-death" || fact.eventType === "death") return 2;
  if (fact.eventType === "burial" || fact.eventType === "cremation") return 3;
  return 1;
}

/**
 * 构造人物详情「基本资料与生卒纪事」时间线：
 * 出生 → 夫妻 / 个人生平事件 → 去世 → 埋葬 / 火葬，逐行只读。
 * `context` 提供子图人物 / 关系用于解析配偶卡片名。
 */
function buildPersonTimelineFacts(person, context) {
  if (!person) return [];
  const ctx = context || {};
  const persons = Array.isArray(ctx.persons) ? ctx.persons : [];
  const relations = Array.isArray(ctx.relations) ? ctx.relations : [];
  const events = Array.isArray(person.events) ? person.events : [];
  const personMap = new Map(persons.map((p) => [p.id, p]));
  if (!personMap.has(person.id)) personMap.set(person.id, person);

  const birthEvent = events.find(
    (ev) => ev && ev.type === "birth" && !ev.relationId,
  );
  const deathEvent = events.find(
    (ev) => ev && ev.type === "death" && !ev.relationId,
  );
  const birthYear =
    extractDetailDateYear(birthEvent && birthEvent.structuredDate) ??
    (typeof person.birthYear === "number" ? person.birthYear : null);

  const rows = [];

  const birthDateText = formatDetailDateText(
    birthEvent && birthEvent.structuredDate,
  );
  const birthPlaceText = formatDetailPlaceText(
    birthEvent && birthEvent.structuredPlace,
  );
  const birthSummary = String(
    (birthEvent && birthEvent.description) || "",
  ).trim();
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
      birthSummary ||
      (!birthDateText && !birthPlaceText ? "未填写" : ""),
    ageLabel: "",
    typeRank: PERSONAL_TYPE_RANK.birth,
    order: 0,
    sortDateKey: getDetailDateSortKey(birthEvent && birthEvent.structuredDate),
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
    const dateText = formatDetailDateText(ev.structuredDate);
    rows.push({
      id: ev.id ? `fact-${ev.id}` : `fact-ev-${rows.length}`,
      eventType: ev.type,
      title: resolveEventTitle(ev.type, ev.subType),
      yearText: evYearText,
      dateText: dateText && dateText !== `${evYearText}年` ? dateText : "",
      placeText: formatDetailPlaceText(ev.structuredPlace),
      detailText: String(ev.description || "").trim(),
      ageLabel: formatTimelineAgeLabel(birthYear, evYear),
      subLabel,
      typeRank: PERSONAL_TYPE_RANK[ev.type] ?? 50,
      order: Number(ev.sortOrder) || 0,
      sortDateKey: getDetailDateSortKey(ev.structuredDate),
    });
  }

  if (person.isLiving === false) {
    const deathDateText = formatDetailDateText(
      deathEvent && deathEvent.structuredDate,
    );
    const deathPlaceText = formatDetailPlaceText(
      deathEvent && deathEvent.structuredPlace,
    );
    const deathSummary = String(
      (deathEvent && deathEvent.description) || "",
    ).trim();
    const deathYear =
      extractDetailDateYear(deathEvent && deathEvent.structuredDate) ??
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
        deathSummary ||
        (!deathDateText && !deathPlaceText ? "未填写" : ""),
      ageLabel: formatTimelineAgeLabel(birthYear, deathYear),
      typeRank: PERSONAL_TYPE_RANK.death,
      order: 0,
      sortDateKey: getDetailDateSortKey(deathEvent && deathEvent.structuredDate),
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
    if (a.undatedRank === 0 && a.row.sortDateKey !== b.row.sortDateKey) {
      return a.row.sortDateKey - b.row.sortDateKey;
    }
    if (a.row.typeRank !== b.row.typeRank) {
      return a.row.typeRank - b.row.typeRank;
    }
    if (a.row.order !== b.row.order) return a.row.order - b.row.order;
    return a.idx - b.idx;
  });

  return withKeys.map((entry) => {
    const row = { ...entry.row };
    delete row.sortDateKey;
    return row;
  });
}

/** 属性展示标签：非空自定义 label 优先，否则回退标准 2 字标签。 */
function resolveAttributeLabel(kind, label) {
  const trimmed = String(label || "").trim();
  if (trimmed) return trimmed;
  return ATTRIBUTE_KIND_LABELS[kind] || "其他";
}

/**
 * 构造人物详情「属性」段的只读行（ADR-0086：地址已并入 `attributes`，敏感值由后端按角色脱敏）。
 * 与 Web 一致，名号不在小程序端展示。
 */
function buildPersonDetailAttributes(person) {
  if (!person) return { rows: [], totalCount: 0 };
  const attributes = Array.isArray(person.attributes) ? person.attributes : [];
  const rows = attributes.map((attr) => ({
    id: attr.id,
    kind: attr.kind || "custom",
    label: resolveAttributeLabel(attr.kind, attr.label),
    value: String(attr.valuePlain || "").trim() || "—",
  }));

  return { rows, totalCount: rows.length };
}

/**
 * 计算左侧浮动竖排世次标尺的屏幕物理像素位置，随画布 Y 偏移与缩放实时同步。
 */
function computeFloatingRulerItems(generationRuler, viewY, scale) {
  const list = Array.isArray(generationRuler) ? generationRuler : [];
  const yOffset = Number.isFinite(Number(viewY)) ? Number(viewY) : 0;
  const s = Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  return list.map((item) => ({
    generation: item.generation,
    label: item.label,
    topPx: Math.round(item.y * s + yOffset),
    heightPx: Math.max(28, Math.round(item.height * s)),
  }));
}

/**
 * 计算横版顶部世次标尺的屏幕物理像素位置，与 Web `GenerationRuler` 同口径：
 * 列宽取单代步进，文案为「第 X 世」，随画布横向平移与缩放实时同步。
 */
function computeHorizontalRulerItems(
  generationRuler,
  viewX,
  scale,
  activeGeneration,
) {
  const list = Array.isArray(generationRuler) ? generationRuler : [];
  const xOffset = Number.isFinite(Number(viewX)) ? Number(viewX) : 0;
  const s =
    Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  return list.map((item) => ({
    generation: item.generation,
    label: `第 ${item.generation} 世`,
    count: item.count || 0,
    isActive: item.generation === activeGeneration,
    leftPx: Math.round(item.x * s + xOffset),
    widthPx: Math.max(40, Math.round(item.width * s)),
  }));
}

/**
 * 画布工具条的缩放状态：百分比与边界禁用态，公式与 Web `CanvasToolbar`
 * （`zoom < max - 0.001` / `zoom > min + 0.001`）一致。
 */
function computeZoomControlState(
  scale,
  minScale = ZOOM_SCALE_MIN,
  maxScale = ZOOM_SCALE_MAX,
) {
  const value =
    Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  const epsilon = 0.001;
  return {
    zoomPercent: Math.round(value * 100),
    canZoomIn: value < maxScale - epsilon,
    canZoomOut: value > minScale + epsilon,
  };
}

module.exports = {
  H_CARD_WIDTH,
  toChineseNumber,
  toChineseGeneration,
  getPersonSealChar,
  stripSurname,
  formatGivenName,
  composeDisplayName,
  resolveCardName,
  isAttachedSpouseNode,
  getPersonTone,
  formatYear,
  formatGregorianLifespan,
  buildTreeLayout,
  buildHorizontalTreeLayout,
  buildPersonFamilyGroups,
  resolveOrientationViewMode,
  computeKinshipTitle,
  formatPersonBiography,
  resolveEventTitle,
  formatDetailDateText,
  formatDetailPlaceText,
  buildPersonTimelineFacts,
  resolveAttributeLabel,
  buildPersonDetailAttributes,
  computeFloatingRulerItems,
  computeHorizontalRulerItems,
  computeZoomControlState,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX,
};
