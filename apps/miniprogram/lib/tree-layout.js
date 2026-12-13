/**
 * 云谱小程序谱系树纯逻辑模块（ADR-0082 / ADR-0081）。
 * 无 wx API 依赖，可直接被 Vitest 单测覆盖：
 * - 世次中文格式化
 * - 夫妻合框树形布局与正交连线（纯绝对定位块，适配小程序 movable-view）
 * - 简明亲属称谓推算（基于当前子图 BFS）
 * - 人物印章字、三色状态、行传兜底格式化
 */

const PARENT_KINDS = new Set([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);
const SPOUSE_KINDS = new Set(["spouse", "partner"]);

const SINGLE_UNIT_WIDTH = 104;
const COUPLE_UNIT_WIDTH = 204;
const EXTRA_MEMBER_WIDTH = 96;
const UNIT_HEIGHT = 112;
const H_GAP = 24;
const V_GAP = 56;
const PAD_X = 88;
const PAD_TOP = 96;
const PAD_BOTTOM = 120;

const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function toChineseNumber(num) {
  const n = Math.floor(Number(num));
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 10) return CN_DIGITS[n];
  if (n === 10) return "十";
  if (n < 20) return `十${CN_DIGITS[n - 10]}`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return `${CN_DIGITS[tens]}十${ones > 0 ? CN_DIGITS[ones] : ""}`;
  }
  return String(n);
}

function toChineseGeneration(gen) {
  const cn = toChineseNumber(gen);
  return cn ? `第${cn}世` : "";
}

function getPersonSealChar(displayName) {
  const trimmed = String(displayName || "").trim();
  if (!trimmed) return "族";
  return trimmed.slice(-1);
}

function getPersonTone(person) {
  if (!person) return "male";
  if (person.isLiving === false || Boolean(person.deathYear)) {
    return "deceased";
  }
  if (person.sex === "female") {
    return "female";
  }
  return "male";
}

function formatLifeSubtitle(person) {
  if (!person) return "";
  const parts = [];
  if (person.relationTitle) parts.push(person.relationTitle);
  else if (person.birthYear) parts.push(`${person.birthYear}年`);
  return parts.join(" · ");
}

function buildPersonDisplayCard(person) {
  return {
    id: person.id,
    displayName: person.displayName || "未命名",
    sealChar: getPersonSealChar(person.displayName),
    tone: getPersonTone(person),
    subtitle: formatLifeSubtitle(person),
    sex: person.sex || "unknown",
    isLiving: person.isLiving !== false,
    birthYear: person.birthYear || null,
    deathYear: person.deathYear || null,
    generationWord: person.generationWord || "",
    relationTitle: person.relationTitle || "",
  };
}

function computeGenerations(persons, relations, startGeneration) {
  const personMap = new Map();
  for (const p of persons) personMap.set(p.id, p);

  const parentsOf = new Map();
  const childrenOf = new Map();
  const spousesOf = new Map();
  for (const p of persons) {
    parentsOf.set(p.id, []);
    childrenOf.set(p.id, []);
    spousesOf.set(p.id, []);
  }

  for (const rel of relations) {
    if (!personMap.has(rel.fromPersonId) || !personMap.has(rel.toPersonId)) {
      continue;
    }
    if (PARENT_KINDS.has(rel.kind)) {
      childrenOf.get(rel.fromPersonId).push(rel.toPersonId);
      parentsOf.get(rel.toPersonId).push(rel.fromPersonId);
    } else if (SPOUSE_KINDS.has(rel.kind)) {
      spousesOf.get(rel.fromPersonId).push(rel.toPersonId);
      spousesOf.get(rel.toPersonId).push(rel.fromPersonId);
    }
  }

  // BFS from roots (nodes with no parents in this subgraph)
  const level = new Map();
  const roots = persons.filter((p) => parentsOf.get(p.id).length === 0);
  const queue = [];

  // Prefer roots that have children or aren't merely married-in spouses of someone with parents
  for (const r of roots) {
    const spouseHasParent = spousesOf
      .get(r.id)
      .some((sid) => parentsOf.get(sid).length > 0);
    if (!spouseHasParent) {
      level.set(r.id, 0);
      queue.push(r.id);
    }
  }
  if (queue.length === 0 && persons.length > 0) {
    level.set(persons[0].id, 0);
    queue.push(persons[0].id);
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    const curLvl = level.get(cur);
    for (const sp of spousesOf.get(cur)) {
      if (!level.has(sp)) {
        level.set(sp, curLvl);
        queue.push(sp);
      }
    }
    for (const ch of childrenOf.get(cur)) {
      const nextLvl = curLvl + 1;
      if (!level.has(ch) || level.get(ch) < nextLvl) {
        level.set(ch, nextLvl);
        queue.push(ch);
      }
    }
  }

  // Fallback for any disconnected components
  for (const p of persons) {
    if (!level.has(p.id)) {
      level.set(p.id, 0);
    }
  }

  const baseGen = Math.max(1, Number(startGeneration) || 1);
  const generationOf = new Map();
  for (const [pid, lvl] of level.entries()) {
    generationOf.set(pid, baseGen + lvl);
  }
  return { generationOf, parentsOf, childrenOf, spousesOf };
}

function buildTreeLayout(persons, relations, options) {
  const opts = options || {};
  const list = Array.isArray(persons) ? persons : [];
  const rels = Array.isArray(relations) ? relations : [];
  const focusPersonId = opts.focusPersonId || "";
  const boundPersonId = opts.boundPersonId || "";
  const startGeneration = opts.startGeneration || 1;
  const hasMoreAncestors = Boolean(opts.hasMoreAncestors);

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
    };
  }

  const personMap = new Map(list.map((p) => [p.id, p]));
  const { generationOf, parentsOf, childrenOf, spousesOf } = computeGenerations(
    list,
    rels,
    startGeneration,
  );

  // Build couple-grouped units
  const assigned = new Set();
  const units = [];
  const personToUnit = new Map();

  // Sort persons deterministically: by generation asc, then parents exist first, then male first, then displayName
  const sortedPersons = [...list].sort((a, b) => {
    const ga = generationOf.get(a.id) || 1;
    const gb = generationOf.get(b.id) || 1;
    if (ga !== gb) return ga - gb;
    const pa = parentsOf.get(a.id).length > 0 ? 0 : 1;
    const pb = parentsOf.get(b.id).length > 0 ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (a.sex === "male" && b.sex !== "male") return -1;
    if (b.sex === "male" && a.sex !== "male") return 1;
    return String(a.displayName || "").localeCompare(
      String(b.displayName || ""),
    );
  });

  for (const p of sortedPersons) {
    if (assigned.has(p.id)) continue;
    const members = [p];
    assigned.add(p.id);
    for (const spId of spousesOf.get(p.id)) {
      if (assigned.has(spId)) continue;
      const sp = personMap.get(spId);
      if (sp && generationOf.get(spId) === generationOf.get(p.id)) {
        members.push(sp);
        assigned.add(spId);
      }
    }
    const unitWidth =
      members.length === 1
        ? SINGLE_UNIT_WIDTH
        : members.length === 2
          ? COUPLE_UNIT_WIDTH
          : COUPLE_UNIT_WIDTH + (members.length - 2) * EXTRA_MEMBER_WIDTH;
    const unit = {
      id: `u_${p.id}`,
      generation: generationOf.get(p.id) || 1,
      members: members.map((m) => ({
        ...buildPersonDisplayCard(m),
        isFocused: m.id === focusPersonId,
        isBound: m.id === boundPersonId,
      })),
      memberIds: members.map((m) => m.id),
      width: unitWidth,
      height: UNIT_HEIGHT,
      x: 0,
      y: 0,
      parentUnitId: null,
      childUnitIds: [],
    };
    units.push(unit);
    for (const m of members) {
      personToUnit.set(m.id, unit);
    }
  }

  // Link parentUnit -> childUnit (deduplicated)
  const unitMap = new Map(units.map((u) => [u.id, u]));
  for (const unit of units) {
    for (const mid of unit.memberIds) {
      const pIds = parentsOf.get(mid) || [];
      if (pIds.length > 0) {
        const parentUnit = personToUnit.get(pIds[0]);
        if (parentUnit && parentUnit.id !== unit.id && !unit.parentUnitId) {
          unit.parentUnitId = parentUnit.id;
          parentUnit.childUnitIds.push(unit.id);
          break;
        }
      }
    }
  }

  // Compute subtree widths bottom-up
  const rootUnits = units.filter((u) => !u.parentUnitId);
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

  // Assign X and Y coordinates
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
      childrenTotal += subtreeWidth.get(unit.childUnitIds[i]) || SINGLE_UNIT_WIDTH;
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

  // Place any unplaced units (in case of cycle in malformed data)
  for (const u of units) {
    if (!placed.has(u.id)) {
      place(u.id, rootCursor);
      rootCursor += u.width + H_GAP;
    }
  }

  // Orthogonal connectors (parent bottom center -> midY -> children top center)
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

    // Stem down from parent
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

  // Bounds & generation ruler
  const maxX = Math.max(...units.map((u) => u.x + u.width));
  const maxY = Math.max(...units.map((u) => u.y + u.height));
  const width = Math.max(375, maxX + PAD_X);
  const height = Math.max(520, maxY + PAD_BOTTOM);

  const genSet = [...new Set(units.map((u) => u.generation))].sort(
    (a, b) => a - b,
  );
  const generationRuler = genSet.map((g, idx) => ({
    generation: g,
    label: hasMoreAncestors
      ? `窗口${toChineseNumber(idx + 1)}世`
      : toChineseGeneration(g),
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
  };
}

/**
 * 简明中文亲属称谓推算（在当前子图内做 BFS 最短路径）。
 */
function computeSimpleKinshipLabel(fromPersonId, toPersonId, persons, relations) {
  if (!fromPersonId || !toPersonId) return "";
  if (fromPersonId === toPersonId) return "本人";

  const personMap = new Map((persons || []).map((p) => [p.id, p]));
  const target = personMap.get(toPersonId);
  if (!personMap.has(fromPersonId) || !target) return "";

  const adj = new Map();
  for (const p of persons || []) adj.set(p.id, []);
  for (const rel of relations || []) {
    if (!adj.has(rel.fromPersonId) || !adj.has(rel.toPersonId)) continue;
    if (PARENT_KINDS.has(rel.kind)) {
      adj.get(rel.fromPersonId).push({ to: rel.toPersonId, step: "D" }); // down to child
      adj.get(rel.toPersonId).push({ to: rel.fromPersonId, step: "U" }); // up to parent
    } else if (SPOUSE_KINDS.has(rel.kind)) {
      adj.get(rel.fromPersonId).push({ to: rel.toPersonId, step: "S" });
      adj.get(rel.toPersonId).push({ to: rel.fromPersonId, step: "S" });
    }
  }

  const visited = new Set([fromPersonId]);
  const queue = [{ id: fromPersonId, path: [] }];
  let foundPath = null;

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.path.length >= 4) continue;
    for (const edge of adj.get(cur.id) || []) {
      if (visited.has(edge.to)) continue;
      const nextPath = [...cur.path, edge.step];
      if (edge.to === toPersonId) {
        foundPath = nextPath;
        break;
      }
      visited.add(edge.to);
      queue.push({ id: edge.to, path: nextPath });
    }
    if (foundPath) break;
  }

  if (!foundPath) return "同族亲属";
  const key = foundPath.join("");
  const isFemale = target.sex === "female";
  const isMale = target.sex === "male";

  const MAP = {
    S: isFemale ? "妻子" : isMale ? "丈夫" : "配偶",
    U: isFemale ? "母亲" : "父亲",
    D: isFemale ? "女儿" : "儿子",
    UU: isFemale ? "祖母" : "祖父",
    UUU: isFemale ? "曾祖母" : "曾祖父",
    UUUU: isFemale ? "高祖母" : "高祖父",
    DD: isFemale ? "孙女" : "孙子",
    DDD: isFemale ? "曾孙女" : "曾孙",
    DDDD: isFemale ? "玄孙女" : "玄孙",
    UD: isFemale ? "姐妹" : "兄弟",
    UUD: isFemale ? "姑母/姨母" : "伯叔/舅父",
    UDD: isFemale ? "侄女/外甥女" : "侄子/外甥",
    DS: isFemale ? "儿媳" : "女婿",
    US: isFemale ? "母亲" : "父亲",
    SU: isFemale ? "岳母/婆婆" : "岳父/公公",
    UDS: isFemale ? "嫂/弟媳" : "姐夫/妹夫",
  };
  return MAP[key] || "同族亲属";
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

module.exports = {
  toChineseNumber,
  toChineseGeneration,
  getPersonSealChar,
  getPersonTone,
  buildTreeLayout,
  computeSimpleKinshipLabel,
  formatPersonBiography,
};
