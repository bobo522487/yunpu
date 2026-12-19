/**
 * 云谱小程序横版树形大纲布局与顶部世次标尺纯逻辑模块。
 * 由 `./tree-layout` 统一装配并对外导出。
 */

const {
  computeGenerationRulerTicks,
  formatGenerationLabel,
} = require("./generated/genealogy-core/index.js");

// 横版树形大纲卡片尺寸（与 Web 端 LineageOutlineCanvas 比例对齐）
const H_CARD_WIDTH = 260;
const H_CARD_HEIGHT = 44;
const H_LEVEL_INDENT = 180;
const H_ROW_GAP = 10;
const H_PAD_X = 56;
const H_PAD_TOP = 56;
const H_PAD_BOTTOM = 64;
const H_PAD_RIGHT = 64;
const H_SPOUSE_INDENT_X = 0;
const H_SPOUSE_BUS_OFFSET_X = 14;
const H_SPOUSE_BUS_EXIT_Y = 32;
const H_TRUNK_OFFSET_X = 24;

/**
 * 横版树形大纲布局（手机横屏 / 手动横版视图，与 Web 端 LineageOutlineCanvas 对齐）。
 */
function buildHorizontalTreeLayoutWithGraph(
  persons,
  relations,
  options,
  buildUnitsGraph,
) {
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

  const {
    units,
    unitMap,
    rootUnits,
    generationOf,
    topology,
    visibleRootId,
    hasHiddenAncestors,
  } = buildUnitsGraph(list, rels, opts);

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
    const genLabel = formatGenerationLabel(unit.generation);
    /** @type {any} */
    let primaryRow = null;
    /** @type {any} */
    let lastMemberRow = null;
    const spouseRows = [];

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
      } else {
        spouseRows.push(row);
      }
      lastMemberRow = row;
    }

    // 与 Web 端同口径：依附配偶与丈夫齐头左对齐，婚姻总线走左侧独立外通道（x - H_SPOUSE_BUS_OFFSET_X）
    if (primaryRow && spouseRows.length > 0) {
      const busX = x - H_SPOUSE_BUS_OFFSET_X;
      const busStartY = primaryRow.y + H_SPOUSE_BUS_EXIT_Y;
      const lastSpouseMidY = Math.round(
        spouseRows[spouseRows.length - 1].y + H_CARD_HEIGHT / 2,
      );
      connectors.push({
        x: busX,
        y: busStartY - 1,
        width: H_SPOUSE_BUS_OFFSET_X,
        height: 2,
      });
      connectors.push({
        x: busX,
        y: busStartY,
        width: 2,
        height: Math.max(2, lastSpouseMidY - busStartY),
      });
      for (const spRow of spouseRows) {
        const spMidY = Math.round(spRow.y + H_CARD_HEIGHT / 2);
        connectors.push({
          x: busX,
          y: spMidY - 1,
          width: H_SPOUSE_BUS_OFFSET_X,
          height: 2,
        });
      }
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

  const generationRuler = [...new Set(rows.map((row) => row.generation))]
    .sort((a, b) => a - b)
    .map((generation) => ({
      generation,
      label: `${generation}世`,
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
    visibleRootId,
    hasHiddenAncestors,
  };
}

/**
 * 计算横版顶部世次标尺的屏幕物理像素位置，与 Web `GenerationRuler` 共用
 * `computeGenerationRulerTicks`：列宽取单代步进，含视口裁剪与低缩放标签抽稀。
 */
function computeHorizontalRulerItems(
  generationRuler,
  viewX,
  scale,
  activeGeneration = null,
  viewportExtentPx = 0,
) {
  const list = Array.isArray(generationRuler) ? generationRuler : [];
  if (list.length === 0) return [];
  const s =
    Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  const byGen = new Map(list.map((item) => [item.generation, item]));
  const minGeneration = Math.min(...list.map((item) => item.generation));
  const maxGeneration = Math.max(...list.map((item) => item.generation));
  const ticks = computeGenerationRulerTicks({
    minGeneration,
    maxGeneration,
    activeGeneration: activeGeneration ?? null,
    viewportOffsetPx: Number.isFinite(Number(viewX)) ? Number(viewX) : 0,
    zoom: s,
    viewportExtentPx: Number(viewportExtentPx) || 0,
    stepWorld: H_LEVEL_INDENT,
    originWorld: H_PAD_X,
    minLabelSpacingPx: 56,
  });
  const items = [];
  for (const tick of ticks) {
    const src = byGen.get(tick.generation);
    if (!src) continue;
    items.push({
      generation: tick.generation,
      label: formatGenerationLabel(tick.generation),
      count: src.count || 0,
      isActive: tick.isActive,
      showLabel: tick.showLabel,
      leftPx: Math.round(tick.positionPx),
      widthPx: Math.max(40, Math.round(tick.sizePx)),
    });
  }
  return items;
}

module.exports = {
  H_CARD_WIDTH,
  buildHorizontalTreeLayoutWithGraph,
  computeHorizontalRulerItems,
};
