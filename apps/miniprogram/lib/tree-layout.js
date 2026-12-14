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

/**
 * 提取人物详情抽屉的直系亲属分组（父母 / 配偶 / 子女），供点击联动跳转。
 * 直接复用共享核心 `Topology` 与 `isAttachedSpouseNode`（ADR-0085 / PR #236）。
 */
function buildPersonFamilyGroups(personId, topology, clanSurname) {
  const empty = { parents: [], spouses: [], children: [] };
  if (!personId || !topology || !topology.personById) return empty;
  if (!topology.personById.has(personId)) return empty;

  const parentIds = new Set();
  for (const edge of topology.parentsByChild.get(personId) || []) {
    if (edge.parentId && edge.parentId !== personId) {
      parentIds.add(edge.parentId);
    }
  }
  const spouseIds = new Set();
  for (const edge of topology.spousesByPerson.get(personId) || []) {
    if (edge.spouseId && edge.spouseId !== personId) {
      spouseIds.add(edge.spouseId);
    }
  }
  const childIds = new Set();
  for (const edge of topology.childrenByParent.get(personId) || []) {
    if (edge.childId && edge.childId !== personId) {
      childIds.add(edge.childId);
    }
  }

  function toMemberItems(idSet, fallbackLabel) {
    const items = [];
    for (const id of idSet) {
      const p = topology.personById.get(id);
      if (!p) continue;
      const isAttachedSpouse = isAttachedSpouseNode(topology, id);
      const { displayName } = resolveCardName(
        p,
        isAttachedSpouse,
        clanSurname || "",
      );
      items.push({
        id: p.id,
        displayName,
        sealChar: getPersonSealChar(displayName),
        tone: getPersonTone(p),
        lifespan: formatGregorianLifespan(p),
        relationLabel: fallbackLabel(p),
      });
    }
    return items;
  }

  return {
    parents: toMemberItems(parentIds, (p) =>
      p.sex === "female" ? "母亲" : p.sex === "male" ? "父亲" : "父母",
    ),
    spouses: toMemberItems(spouseIds, (p) =>
      p.sex === "female" ? "妻子" : p.sex === "male" ? "丈夫" : "配偶",
    ),
    children: toMemberItems(childIds, (p) =>
      p.sex === "female" ? "女儿" : p.sex === "male" ? "儿子" : "子女",
    ),
  };
}

/**
 * ADR-0077：仅当「我」位于当前激活谱系内时展示「定位到我」。
 */
function canLocateSelfInLineage(boundPerson, activeLineage) {
  return Boolean(
    boundPerson &&
      boundPerson.personId &&
      activeLineage &&
      activeLineage.id &&
      boundPerson.lineageId === activeLineage.id,
  );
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

/**
 * 权限判定：owner / editor 可编辑任意族人，viewer 仅可编辑已绑定的本人资料。
 */
function canEditPerson(myRole, boundPerson, personId) {
  if (!personId) return false;
  if (myRole === "owner" || myRole === "editor") return true;
  if (
    myRole === "viewer" &&
    boundPerson &&
    boundPerson.personId &&
    boundPerson.personId === personId
  ) {
    return true;
  }
  return false;
}

/**
 * 权限判定：仅 owner / editor 可在小程序端添加亲属或始祖。
 */
function canAddRelative(myRole) {
  return myRole === "owner" || myRole === "editor";
}

function parseOptionalYear(raw) {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < -5000 || num > 9999) return null;
  return num;
}

/**
 * 构造 PUT /api/v1/projects/:projectId/persons/:personId/aggregate 请求体。
 * 兼容 viewer 本人编辑白名单（仅更新标量基础资料 + 现有主姓名）。
 */
function buildEditPersonAggregatePayload(personDetail, form) {
  const detail = personDetail || {};
  const input = form || {};
  const version = Math.max(1, Number(detail.version) || 1);
  const displayName = String(input.displayName || "").trim();
  const surname = String(input.surname || "").trim();
  const generationWord = String(input.generationWord || "").trim();
  const relationTitle = String(input.relationTitle || "").trim();
  const biography = String(input.biography || "").trim();
  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : detail.sex || "unknown";
  const isLiving = input.isLiving !== false;
  const birthYear = parseOptionalYear(input.birthYear);
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);

  const payload = {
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
    },
  };

  const namesList = Array.isArray(detail.names) ? detail.names : [];
  const primaryName = namesList.find((n) => n && n.isPrimary) || namesList[0];
  if (displayName && primaryName && primaryName.id && displayName !== detail.displayName) {
    payload.names = {
      update: [{ id: primaryName.id, value: displayName }],
    };
  }
  return payload;
}

/**
 * 构造 POST /api/v1/projects/:projectId/relatives 请求体。
 */
function buildCreateRelativePayload(anchorPersonId, relationRole, form, lineageId) {
  const input = form || {};
  const displayName = String(input.displayName || "").trim();
  if (!anchorPersonId) {
    throw new Error("missing_anchor_person_id");
  }
  if (!displayName) {
    throw new Error("missing_display_name");
  }

  let direction = "other_to_new";
  let kind = "biological_parent";
  let defaultSex = "unknown";
  if (relationRole === "father") {
    direction = "new_to_other";
    kind = "biological_parent";
    defaultSex = "male";
  } else if (relationRole === "mother") {
    direction = "new_to_other";
    kind = "biological_parent";
    defaultSex = "female";
  } else if (relationRole === "spouse") {
    direction = "new_to_other";
    kind = "spouse";
    defaultSex = "unknown";
  } else if (relationRole === "son") {
    direction = "other_to_new";
    kind = "biological_parent";
    defaultSex = "male";
  } else if (relationRole === "daughter") {
    direction = "other_to_new";
    kind = "biological_parent";
    defaultSex = "female";
  } else {
    throw new Error(`unsupported_relation_role:${relationRole}`);
  }

  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : defaultSex;
  const isLiving = input.isLiving !== false;
  const person = {
    displayName,
    sex,
    isLiving,
  };
  if (lineageId) person.lineageId = lineageId;
  const surname = String(input.surname || "").trim();
  if (surname) person.surname = surname;
  const generationWord = String(input.generationWord || "").trim();
  if (generationWord) person.generationWord = generationWord;
  const relationTitle = String(input.relationTitle || "").trim();
  if (relationTitle) person.relationTitle = relationTitle;
  const biography = String(input.biography || "").trim();
  if (biography) person.biography = biography;
  const birthYear = parseOptionalYear(input.birthYear);
  if (birthYear !== null) person.birthYear = birthYear;
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
  if (deathYear !== null) person.deathYear = deathYear;

  return {
    anchorPersonId,
    person,
    relations: [{ direction, kind }],
  };
}

/**
 * 构造空谱系添加始祖（POST /api/v1/projects/:projectId/persons）请求体，统一复用年份区间校验。
 */
function buildCreateProgenitorPayload(lineageId, form) {
  const input = form || {};
  const displayName = String(input.displayName || "").trim();
  if (!displayName) {
    throw new Error("missing_display_name");
  }
  const sex =
    input.sex === "male" || input.sex === "female" || input.sex === "unknown"
      ? input.sex
      : "male";
  const isLiving = input.isLiving !== false;
  const body = {
    displayName,
    sex,
    isLiving,
  };
  if (lineageId) body.lineageId = lineageId;
  const surname = String(input.surname || "").trim();
  if (surname) body.surname = surname;
  const generationWord = String(input.generationWord || "").trim();
  if (generationWord) body.generationWord = generationWord;
  const relationTitle = String(input.relationTitle || "").trim();
  if (relationTitle) body.relationTitle = relationTitle;
  const biography = String(input.biography || "").trim();
  if (biography) body.biography = biography;
  const birthYear = parseOptionalYear(input.birthYear);
  if (birthYear !== null) body.birthYear = birthYear;
  const deathYear = isLiving ? null : parseOptionalYear(input.deathYear);
  if (deathYear !== null) body.deathYear = deathYear;
  return body;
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
  canLocateSelfInLineage,
  resolveOrientationViewMode,
  computeKinshipTitle,
  formatPersonBiography,
  computeFloatingRulerItems,
  computeHorizontalRulerItems,
  computeZoomControlState,
  ZOOM_SCALE_MIN,
  ZOOM_SCALE_MAX,
  canEditPerson,
  canAddRelative,
  buildEditPersonAggregatePayload,
  buildCreateRelativePayload,
  buildCreateProgenitorPayload,
};
