/**
 * 云谱小程序世系会话纯工具、初始状态与派生辅助函数（P4-3B / ADR-0085）。
 */

const {
  createInitialPersonEditorState,
} = require("./person-editor-controller");

const EMPTY_TREE_VIEW_PATCH = Object.freeze({
  units: [],
  horizontalRows: [],
  connectors: [],
  floatingRuler: [],
  horizontalRuler: [],
});

/** 判断已绑定人物是否属于当前世系且可定位。 */
function canLocateSelfInLineage(boundPerson, activeLineage) {
  return Boolean(
    boundPerson &&
      boundPerson.personId &&
      activeLineage &&
      boundPerson.lineageId === activeLineage.id,
  );
}

/** 手机号脱敏显示（11 位掩码中间 4 位）。 */
function maskPhone(raw) {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}****${digits.slice(7)}`;
  }
  return String(raw);
}

/** @returns {Record<string, any>} */
function createInitialSessionState() {
  return {
    authState: "loading",
    loadingTree: false,
    errorMsg: "",

    projects: [],
    activeProject: null,
    myRole: "viewer",
    canAddPerson: false,

    lineages: [],
    lineageIndex: 0,
    activeLineage: null,

    viewMode: "vertical",
    hasMoreAncestors: false,
    hasMoreDescendants: false,
    focusPersonId: "",

    searchKeyword: "",
    searchResults: [],
    searching: false,
    searchError: "",

    ...createInitialPersonEditorState(),
    boundPerson: null,
    canLocateSelf: false,
    accountPhone: "",
    accountPhoneMasked: "",
  };
}

function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** 计算图谱内容签名，用于判断静默刷新是否需要重新建图布局。 */
function buildGraphSignature(persons, relations) {
  const personPart = persons
    .map((p) => `${p.id}:${p.version ?? ""}:${p.updatedAt ?? ""}`)
    .join(",");
  const relationPart = relations
    .map(
      (r) =>
        `${r.id}:${r.fromPersonId}:${r.toPersonId}:${r.kind}:${r.sortOrder ?? ""}`,
    )
    .join(",");
  return `${persons.length}:${relations.length}:${hashString(personPart)}:${hashString(relationPart)}`;
}

/** 从 `/graph` 返回的 projections 派生绝对世次表。 */
function deriveServerGenerations(graph, startGen) {
  if (
    !Array.isArray(graph && graph.projections) ||
    graph.projections.length === 0
  ) {
    return null;
  }
  /** @type {Record<string, number>} */
  const map = {};
  for (const proj of graph.projections) {
    if (proj && proj.personId && typeof proj.generation === "number") {
      map[proj.personId] = proj.generation + startGen;
    }
  }
  return map;
}

/** 按「上次选中 → 绑定本人所在世系 → 首条」顺序选择当前激活世系。 */
function resolveActiveLineageSelection(lineages, savedLineageId, boundPerson) {
  let lineageIndex = lineages.findIndex((l) => l.id === savedLineageId);
  if (lineageIndex < 0 && boundPerson && boundPerson.lineageId) {
    lineageIndex = lineages.findIndex((l) => l.id === boundPerson.lineageId);
  }
  if (lineageIndex < 0) lineageIndex = 0;
  const activeLineage = lineages[lineageIndex];
  return {
    lineageIndex,
    activeLineage,
    canLocate: canLocateSelfInLineage(boundPerson, activeLineage),
  };
}

module.exports = {
  EMPTY_TREE_VIEW_PATCH,
  canLocateSelfInLineage,
  maskPhone,
  createInitialSessionState,
  hashString,
  buildGraphSignature,
  deriveServerGenerations,
  resolveActiveLineageSelection,
};
