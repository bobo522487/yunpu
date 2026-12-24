/**
 * 云谱小程序世系折叠与导航深会话协调器（ADR-0082 / ADR-0085 / P4-3B）：
 *
 * 零 wx 全局依赖：内部按无环 DAG 拆分为 `lineage-session-utils.js`、
 * `lineage-loader-flow.js`、`lineage-search-flow.js`、`lineage-fold-flow.js`，
 * 并将人物编辑委托给 `person-editor-controller.js`，保持既有 API 100% 兼容。
 */

const { createMiniProgramApi, urls } = require("./api-client");
const { buildTreeLayout, buildHorizontalTreeLayout } = require("./tree-layout");
const {
  canAddRelative,
  canEditPerson,
  revealPersonByMinimalPath,
} = require("./generated/genealogy-core/index.js");
const {
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_GROUPS,
  INLINE_EVENT_TYPE_OPTIONS,
  buildDetailVitals,
  createPersonEditorController,
} = require("./person-editor-controller");
const {
  canLocateSelfInLineage,
  createInitialSessionState,
} = require("./lineage-session-utils");
const { createLineageLoaderFlow } = require("./lineage-loader-flow");
const { createLineageSearchFlow } = require("./lineage-search-flow");
const { createLineageFoldFlow } = require("./lineage-fold-flow");

function createMiniProgramLineageSession(deps) {
  const transport = deps.transport;
  const api =
    (transport && transport.api) ||
    (transport ? createMiniProgramApi(transport) : null);
  const storage = deps.storage;
  const clock = deps.clock || {
    now: () => Date.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
  };
  const apiBaseUrl = typeof deps.apiBaseUrl === "string" ? deps.apiBaseUrl : "";
  const onChange = deps.onChange || (() => {});
  const onLayout = deps.onLayout || (() => {});
  const onToast = deps.onToast || (() => {});

  const state = createInitialSessionState();

  let rawPersons = [];
  let rawRelations = [];
  /** @type {Record<string, number> | null} */
  let serverGenerations = null;
  let personMap = {};
  /** @type {any} */
  let topology = null;
  let generationMap = {};
  /** @type {import("./generated/genealogy-core/index.js").ProgressiveFoldState} */
  let foldState = {
    visibleRootId: null,
    collapsedPersonIds: new Set(),
    preset: "full",
  };
  /** @type {any} */
  let loadedContext = null;

  function patchState(patch) {
    Object.assign(state, patch);
    onChange(patch);
  }

  function resetGraphCache() {
    rawPersons = [];
    rawRelations = [];
    serverGenerations = null;
    personMap = {};
    topology = null;
    generationMap = {};
    foldState = {
      visibleRootId: null,
      collapsedPersonIds: new Set(),
      preset: "full",
    };
    loadedContext = null;
    personEditor.resetCache();
  }

  function resolveClanSurname() {
    return (
      (state.activeLineage && state.activeLineage.surname) ||
      (state.activeProject && state.activeProject.surname) ||
      ""
    );
  }

  function resolveMediaBaseUrl() {
    if (!apiBaseUrl || !state.activeProject || !state.activeProject.id) {
      return "";
    }
    return urls.projectMediaBase(apiBaseUrl, {
      projectId: state.activeProject.id,
    });
  }

  function getGraph() {
    return {
      rawPersons,
      rawRelations,
      personMap,
      topology,
      generationMap,
    };
  }

  function applyLayout(
    targetRootId,
    hasMoreAncestors,
    hasMoreDescendants,
    explicitViewMode,
  ) {
    const mode = explicitViewMode || state.viewMode || "vertical";
    const boundPersonId =
      (state.boundPerson && state.boundPerson.personId) || "";
    const layoutOptions = {
      focusPersonId: targetRootId,
      boundPersonId,
      startGeneration:
        (state.activeLineage && state.activeLineage.startGeneration) || 1,
      hasMoreAncestors,
      serverGenerations,
      visibleRootId: foldState.visibleRootId,
      collapsedPersonIds: foldState.collapsedPersonIds,
      clanSurname: resolveClanSurname(),
      mediaBaseUrl: resolveMediaBaseUrl(),
    };

    const layout =
      mode === "horizontal"
        ? buildHorizontalTreeLayout(rawPersons, rawRelations, layoutOptions)
        : buildTreeLayout(rawPersons, rawRelations, layoutOptions);

    topology = layout.topology || null;
    generationMap = layout.generationMap || {};
    const effectiveHasMoreAncestors = Boolean(
      hasMoreAncestors || layout.hasHiddenAncestors,
    );
    const effectiveHasMoreDescendants = Boolean(
      hasMoreDescendants ||
        (foldState.collapsedPersonIds && foldState.collapsedPersonIds.size > 0),
    );

    patchState({
      viewMode: mode,
      viewScope: foldState.preset,
      visibleRootId: foldState.visibleRootId,
      focusPersonId: targetRootId,
      hasMoreAncestors: effectiveHasMoreAncestors,
      hasMoreDescendants: effectiveHasMoreDescendants,
      canLocateSelf: canLocateSelfInLineage(
        state.boundPerson,
        state.activeLineage,
      ),
      loadingTree: false,
    });

    onLayout({
      layout,
      mode,
      focusPersonId: targetRootId,
      hasMoreAncestors,
      hasMoreDescendants,
    });
    return layout;
  }

  const loaderFlow = createLineageLoaderFlow({
    state,
    transport,
    api,
    storage,
    patchState,
    onToast,
    resetGraphCache,
    resetEditorCache: () => personEditor.resetCache(),
    getGraph,
    getLoadedContext: () => loadedContext,
    setLoadedGraph: (next) => {
      rawPersons = next.rawPersons;
      rawRelations = next.rawRelations;
      serverGenerations = next.serverGenerations;
      personMap = next.personMap;
      loadedContext = next.loadedContext;
    },
    setFoldState: (next) => {
      foldState = next;
    },
    applyLayout,
  });

  const personEditor = createPersonEditorController({
    state,
    patchState,
    transport,
    api,
    getGraph,
    resolveClanSurname,
    resolveMediaBaseUrl,
    onToast,
    onLoadSubtree: loaderFlow.loadSubtreeForLineage,
    onUnauthorized: () => {
      resetGraphCache();
      patchState({ authState: "guest", loadingTree: false });
    },
  });

  const searchFlow = createLineageSearchFlow({
    state,
    transport,
    api,
    storage,
    clock,
    patchState,
    resetGraphCache,
    getGraph,
    revealPerson: (personId) => {
      foldState = revealPersonByMinimalPath(topology, foldState, personId);
    },
    applyLayout,
    loadSubtreeForLineage: loaderFlow.loadSubtreeForLineage,
    openPersonDetail: personEditor.openPersonDetail,
  });

  const foldFlow = createLineageFoldFlow({
    state,
    getGraph,
    getFoldState: () => foldState,
    setFoldState: (next) => {
      foldState = next;
    },
    revealPerson: (personId) => {
      foldState = revealPersonByMinimalPath(topology, foldState, personId);
    },
    patchState,
    applyLayout,
    loadSubtreeForLineage: loaderFlow.loadSubtreeForLineage,
    openPersonDetail: personEditor.openPersonDetail,
  });

  return {
    getState: () => state,
    hasPerson: (personId) => Boolean(personMap[personId]),
    hasGraph: () => rawPersons.length > 0,
    getGeneration: (personId) => generationMap[personId] || null,
    dispose: searchFlow.clearTimers,

    // 1) 世系折叠与导航
    bootstrap: loaderFlow.bootstrap,
    loadProjectContext: loaderFlow.loadProjectContext,
    loadSubtreeForLineage: loaderFlow.loadSubtreeForLineage,
    selectLineageByIndex: loaderFlow.selectLineageByIndex,
    setViewMode: foldFlow.setViewMode,
    toggleViewMode: foldFlow.toggleViewMode,
    setViewScope: foldFlow.setViewScope,
    expandAll: foldFlow.expandAll,
    resetFoldState: foldFlow.resetFoldState,
    selectFamilyMember: foldFlow.selectFamilyMember,
    toggleCollapse: foldFlow.toggleCollapse,
    expandUpward: foldFlow.expandUpward,
    inputSearch: searchFlow.inputSearch,
    clearSearch: searchFlow.clearSearch,
    selectSearchResult: searchFlow.selectSearchResult,
    locateSelf: foldFlow.locateSelf,

    // 2) 人物详情与编辑（委托 person-editor-controller）
    openPersonDetail: personEditor.openPersonDetail,
    closeDetail: personEditor.closeDetail,
    retryDetailExtras: personEditor.retryDetailExtras,
    recenterOnDetail: personEditor.recenterOnDetail,
    openInlineEditor: personEditor.openInlineEditor,
    closeInlineEditor: personEditor.closeInlineEditor,
    updateInlineEditorField: personEditor.updateInlineEditorField,
    submitInlineEditor: personEditor.submitInlineEditor,
    openEditModal: personEditor.openEditModal,
    closeEditModal: personEditor.closeEditModal,
    updateEditField: personEditor.updateEditField,
    setEditLiving: personEditor.setEditLiving,
    submitEditPerson: personEditor.submitEditPerson,
    openAddRelativeModal: personEditor.openAddRelativeModal,
    openAddProgenitorModal: personEditor.openAddProgenitorModal,
    closeAddModal: personEditor.closeAddModal,
    selectRelativeRole: personEditor.selectRelativeRole,
    updateAddField: personEditor.updateAddField,
    setAddLiving: personEditor.setAddLiving,
    submitAddPerson: personEditor.submitAddPerson,

    personEditor,
  };
}

module.exports = {
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  canLocateSelfInLineage,
  canEditPerson,
  canAddRelative,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_GROUPS,
  INLINE_EVENT_TYPE_OPTIONS,
  buildDetailVitals,
  createInitialSessionState,
  createMiniProgramLineageSession,
};
