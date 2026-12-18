/**
 * 云谱小程序谱系折叠与导航深会话模块（ADR-0082 / ADR-0085 / Candidate 05）。
 *
 * 零 wx 全局依赖：本模块专注「谱系折叠 / 导航 / 检索」，并将「人物编辑」与「人物绑定」
 * 委托给独立窄接口深模块（person-editor-controller.js），
 * 保持 pages/lineage/tree.js 与既有会话 API 100% 兼容。
 */

const { resolveActiveFamilyContextWithDeps } = require("./session");
const { reportAppError } = require("./diagnostics");
const {
  buildCoreTopologyForLayout,
  buildTreeLayout,
  buildHorizontalTreeLayout,
} = require("./tree-layout");
const {
  canAddRelative,
  canEditPerson,
  computeFullPreset,
  computeInitialFoldState,
  computeWufuPreset,
  expandUpwardOneGeneration,
  isUnauthorizedApiError,
  revealPersonByMinimalPath,
} = require("./generated/genealogy-core/index.js");
const {
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_OPTIONS,
  buildDetailVitals,
  createInitialPersonEditorState,
  createPersonEditorController,
} = require("./person-editor-controller");
function canLocateSelfInLineage(boundPerson, activeLineage) {
  return Boolean(
    boundPerson &&
      boundPerson.personId &&
      activeLineage &&
      boundPerson.lineageId === activeLineage.id,
  );
}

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

function createMiniProgramLineageSession(deps) {
  const transport = deps.transport;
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
  let searchTimer = null;
  let searchSeq = 0;
  let subtreeLoadSeq = 0;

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

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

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

  function resolveClanSurname() {
    return (
      (state.activeLineage && state.activeLineage.surname) ||
      (state.activeProject && state.activeProject.surname) ||
      ""
    );
  }

  function resolveMediaBaseUrl() {
    if (!apiBaseUrl || !state.activeProject || !state.activeProject.id)
      return "";
    return `${apiBaseUrl.replace(/\/+$/, "")}/api/v1/projects/${state.activeProject.id}/media`;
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
      // 卡片名与 Web 同口径：谱系姓氏优先，其次家族姓氏（ADR-0071 / ADR-0085）。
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

  async function refreshLoadedContext(activeProject, myRole) {
    const projectId = activeProject.id;
    const savedLineageId = storage.getActiveLineageId();
    const loadedLineageId = loadedContext && loadedContext.lineageId;
    const allFresh =
      Boolean(loadedLineageId) &&
      savedLineageId === loadedLineageId &&
      typeof transport.isFresh === "function" &&
      transport.isFresh(`/api/v1/projects/${projectId}/lineages`) &&
      transport.isFresh(`/api/v1/projects/${projectId}/person-binding`) &&
      transport.isFresh(
        `/api/v1/projects/${projectId}/lineages/${loadedLineageId}/graph`,
      );

    // 命中短 TTL 缓存：不重新请求、不重置折叠/视口。
    if (allFresh) {
      patchState({
        loadingTree: false,
        errorMsg: "",
        myRole,
        canAddPerson: canAddRelative(myRole),
      });
      return;
    }

    const refreshSeq = subtreeLoadSeq;
    try {
      const [dirPayload, bindingPayload] = await Promise.all([
        transport.get(`/api/v1/projects/${projectId}/lineages`),
        transport
          .get(`/api/v1/projects/${projectId}/person-binding`)
          .catch((err) => {
            if (!(isUnauthorizedApiError(err))) {
              reportAppError("lineage_binding", err);
            }
            return { boundPerson: null };
          }),
      ]);
      if (refreshSeq !== subtreeLoadSeq) return;
      const lineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson =
        (bindingPayload && bindingPayload.boundPerson) || null;

      if (lineages.length === 0) {
        resetGraphCache();
        patchState({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const savedId = storage.getActiveLineageId();
      let lIdx = lineages.findIndex((l) => l.id === savedId);
      if (lIdx < 0 && boundPerson && boundPerson.lineageId) {
        lIdx = lineages.findIndex((l) => l.id === boundPerson.lineageId);
      }
      if (lIdx < 0) lIdx = 0;
      const activeLineage = lineages[lIdx];
      const canLocate = canLocateSelfInLineage(boundPerson, activeLineage);

      if (!loadedLineageId || activeLineage.id !== loadedLineageId) {
        patchState({
          lineages,
          lineageIndex: lIdx,
          activeLineage,
          boundPerson,
          canLocateSelf: canLocate,
        });
        await loadProjectContext(projectId);
        return;
      }

      const graph = await transport.get(
        `/api/v1/projects/${projectId}/lineages/${activeLineage.id}/graph`,
      );
      if (refreshSeq !== subtreeLoadSeq || loadedContext === null) return;
      const persons = (graph && graph.persons) || [];
      const relations = (graph && graph.relations) || [];
      if (persons.length === 0) {
        resetGraphCache();
        patchState({
          lineages,
          lineageIndex: lIdx,
          activeLineage,
          boundPerson,
          canLocateSelf: canLocate,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const nextSig = buildGraphSignature(persons, relations);
      if (nextSig === loadedContext.graphSig) {
        // 数据未变化：只同步元数据与折叠/视口保持现状。
        patchState({
          lineages,
          lineageIndex: lIdx,
          activeLineage,
          boundPerson,
          canLocateSelf: canLocate,
          myRole,
          canAddPerson: canAddRelative(myRole),
          loadingTree: false,
          errorMsg: "",
        });
        return;
      }

      // 数据变化：复用已取回的 graph 重新建图与布局。
      const preferredRootId = canLocate ? boundPerson.personId : "";
      await loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
        canLocate ? "wufu" : "window",
        graph,
      );
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        resetGraphCache();
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      // 静默刷新失败时保留当前视图，仅提示并结束 loading。
      patchState({ loadingTree: false });
      onToast({
        title: (err && err.message) || "刷新谱系数据失败，请稍后重试",
        icon: "none",
      });
    }
  }

  async function bootstrap() {
    try {
      const ctx =
        typeof transport.resolveActiveFamilyContext === "function"
          ? await transport.resolveActiveFamilyContext()
          : await resolveActiveFamilyContextWithDeps({
              ensureSession: transport.ensureSession,
              get: transport.get,
              getActiveProjectId: storage.getActiveProjectId,
              setActiveProjectId: storage.setActiveProjectId,
            });
      if (!ctx || !ctx.authenticated) {
        resetGraphCache();
        patchState({ authState: "guest", loadingTree: false, errorMsg: "" });
        return;
      }

      const session = ctx.session;
      const accountPhone =
        (session &&
          session.user &&
          (session.user.phone || session.user.phoneNumber)) ||
        "";
      patchState({
        authState: "ready",
        errorMsg: "",
        accountPhone,
        accountPhoneMasked: maskPhone(accountPhone),
      });

      const projects = ctx.projects || [];
      if (projects.length === 0 || !ctx.activeProject) {
        resetGraphCache();
        patchState({
          projects: [],
          activeProject: null,
          myRole: "viewer",
          canAddPerson: false,
          lineages: [],
          activeLineage: null,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
        });
        return;
      }

      const activeProject = ctx.activeProject;
      const myRole = activeProject.myRole || "viewer";
      patchState({
        projects,
        activeProject,
        myRole,
        canAddPerson: canAddRelative(myRole),
      });

      if (
        loadedContext &&
        loadedContext.projectId === activeProject.id &&
        rawPersons.length > 0
      ) {
        await refreshLoadedContext(activeProject, myRole);
        return;
      }

      await loadProjectContext(activeProject.id);
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      patchState({
        authState: "ready",
        loadingTree: false,
        errorMsg: (err && err.message) || "加载家族列表失败",
      });
    }
  }

  async function loadProjectContext(projectId) {
    personEditor.resetCache();
    patchState({
      loadingTree: true,
      errorMsg: "",
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    try {
      const [dirPayload, bindingPayload] = await Promise.all([
        transport.get(`/api/v1/projects/${projectId}/lineages`),
        transport
          .get(`/api/v1/projects/${projectId}/person-binding`)
          .catch((err) => {
            if (!(isUnauthorizedApiError(err))) {
              reportAppError("lineage_binding", err);
            }
            return { boundPerson: null };
          }),
      ]);
      const lineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson =
        (bindingPayload && bindingPayload.boundPerson) || null;

      if (lineages.length === 0) {
        resetGraphCache();
        patchState({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const savedLineageId = storage.getActiveLineageId();
      let lIdx = lineages.findIndex((l) => l.id === savedLineageId);
      if (lIdx < 0 && boundPerson && boundPerson.lineageId) {
        lIdx = lineages.findIndex((l) => l.id === boundPerson.lineageId);
      }
      if (lIdx < 0) lIdx = 0;
      const activeLineage = lineages[lIdx];
      storage.setActiveLineageId(activeLineage.id);

      const canLocate = canLocateSelfInLineage(boundPerson, activeLineage);
      const canDirectBind =
        state.myRole === "owner" ||
        state.myRole === "admin" ||
        state.myRole === "editor";
      patchState({
        lineages,
        lineageIndex: lIdx,
        activeLineage,
        boundPerson,
        canLocateSelf: canLocate,
      });

      const preferredRootId = canLocate ? boundPerson.personId : "";
      await loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
        canLocate ? "wufu" : "window",
      );
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系失败",
      });
    }
  }

  async function loadSubtreeForLineage(
    projectId,
    lineage,
    rootPersonId,
    explicitMode,
    preloadedGraph,
  ) {
    subtreeLoadSeq += 1;
    const reqSeq = subtreeLoadSeq;
    patchState({ loadingTree: true, errorMsg: "" });
    try {
      const bound = state.boundPerson;
      const useWufu =
        explicitMode === "wufu" ||
        (explicitMode !== "full" &&
          explicitMode !== "window" &&
          Boolean(
            rootPersonId &&
              bound &&
              bound.personId &&
              rootPersonId === bound.personId,
          ));

      // ADR-0092：统一只请求单一轻量全量 `/graph`，五服与展开全部在本地 0ms 渐进折叠完成
      const graph =
        preloadedGraph !== undefined
          ? preloadedGraph
          : await transport.get(
              `/api/v1/projects/${projectId}/lineages/${lineage.id}/graph`,
            );
      if (reqSeq !== subtreeLoadSeq) return;
      const persons = (graph && graph.persons) || [];
      const relations = (graph && graph.relations) || [];
      if (persons.length === 0) {
        resetGraphCache();
        patchState({
          units: [],
          horizontalRows: [],
          connectors: [],
          floatingRuler: [],
          horizontalRuler: [],
          loadingTree: false,
        });
        return;
      }

      const startGen = Math.max(
        1,
        Number(lineage && lineage.startGeneration) || 1,
      );
      /** @type {Record<string, number> | null} */
      let derivedServerGenerations = null;
      if (
        Array.isArray(graph && graph.projections) &&
        graph.projections.length > 0
      ) {
        derivedServerGenerations = {};
        for (const proj of graph.projections) {
          if (proj && proj.personId && typeof proj.generation === "number") {
            derivedServerGenerations[proj.personId] =
              proj.generation + startGen;
          }
        }
      }

      rawPersons = persons;
      rawRelations = relations;
      serverGenerations = derivedServerGenerations;
      personMap = {};
      for (const p of persons) {
        personMap[p.id] = p;
      }
      loadedContext = {
        projectId,
        lineageId: lineage.id,
        graphSig: buildGraphSignature(rawPersons, rawRelations),
      };

      const resolvedRootId =
        (rootPersonId && personMap[rootPersonId] ? rootPersonId : "") ||
        (persons[0] && persons[0].id) ||
        "";

      // 仅构建轻量拓扑（不做双次全谱布局）以计算初始渐进折叠预设（五服视角 / 全谱视角）
      const previewTopology = buildCoreTopologyForLayout(
        rawPersons,
        rawRelations,
        {
          startGeneration: startGen,
          serverGenerations,
        },
      );
      if (previewTopology) {
        if (useWufu && resolvedRootId) {
          foldState = computeWufuPreset(previewTopology, resolvedRootId);
        } else if (explicitMode === "full") {
          foldState = computeFullPreset(previewTopology, { expandAll: true });
        } else {
          foldState = computeInitialFoldState(
            previewTopology,
            canLocateSelfInLineage(bound, lineage) ? bound.personId : null,
          );
          if (resolvedRootId && !useWufu) {
            foldState = revealPersonByMinimalPath(
              previewTopology,
              foldState,
              resolvedRootId,
            );
          }
        }
      }

      applyLayout(resolvedRootId, false, false);
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        patchState({ authState: "guest", loadingTree: false });
        return;
      }
      patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系树失败",
      });
    }
  }

  function setViewMode(nextMode) {
    if (rawPersons.length === 0) {
      patchState({ viewMode: nextMode });
      return;
    }
    applyLayout(
      state.focusPersonId,
      state.hasMoreAncestors,
      state.hasMoreDescendants,
      nextMode,
    );
  }

  function toggleViewMode() {
    const nextMode =
      state.viewMode === "horizontal" ? "vertical" : "horizontal";
    setViewMode(nextMode);
  }

  async function selectLineageByIndex(idx) {
    const lineage = state.lineages[idx];
    if (!lineage || !state.activeProject) return;
    personEditor.resetCache();
    storage.setActiveLineageId(lineage.id);
    const canLocate = canLocateSelfInLineage(state.boundPerson, lineage);
    patchState({
      lineageIndex: idx,
      activeLineage: lineage,
      canLocateSelf: canLocate,
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    const preferredRootId = canLocate ? state.boundPerson.personId : "";
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      preferredRootId,
      canLocate ? "wufu" : "window",
    );
  }

  async function runSearch(keyword) {
    if (!state.activeProject) return;
    const seq = ++searchSeq;
    patchState({ searching: true, searchError: "" });
    try {
      const res = await transport.get(
        `/api/v1/projects/${state.activeProject.id}/persons`,
        { q: keyword, limit: 12 },
      );
      if (seq !== searchSeq) return;
      patchState({
        searchResults: (res && res.persons) || [],
        searching: false,
        searchError: "",
      });
    } catch (err) {
      if (seq !== searchSeq) return;
      if (isUnauthorizedApiError(err)) {
        resetGraphCache();
        patchState({
          authState: "guest",
          searchResults: [],
          searching: false,
          searchError: "",
        });
        return;
      }
      reportAppError("lineage_search", err);
      patchState({
        searchResults: [],
        searching: false,
        searchError: "搜索失败，请稍后重试",
      });
    }
  }

  function inputSearch(rawKeyword) {
    const keyword = String(rawKeyword || "").trim();
    patchState({ searchKeyword: keyword, searchError: "" });
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (!keyword) {
      searchSeq += 1;
      patchState({ searchResults: [], searching: false, searchError: "" });
      return;
    }
    searchTimer = clock.setTimeout(() => {
      searchTimer = null;
      runSearch(keyword);
    }, 280);
  }

  function clearSearch() {
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
    searchSeq += 1;
    patchState({
      searchKeyword: "",
      searchResults: [],
      searching: false,
      searchError: "",
    });
  }

  async function selectSearchResult({ personId, targetLineageId }) {
    if (!personId || !state.activeProject) return;

    let lineage = state.activeLineage;
    if (targetLineageId && (!lineage || lineage.id !== targetLineageId)) {
      const lIdx = state.lineages.findIndex((l) => l.id === targetLineageId);
      if (lIdx >= 0) {
        lineage = state.lineages[lIdx];
        storage.setActiveLineageId(lineage.id);
        patchState({
          lineageIndex: lIdx,
          activeLineage: lineage,
          canLocateSelf: canLocateSelfInLineage(state.boundPerson, lineage),
        });
      }
    }
    if (!lineage) return;

    patchState({ searchResults: [] });
    // ADR-0092：同谱系内命中人物直接按最小路径本地 0ms 展开定位，不重拉网络
    if (
      state.activeLineage &&
      state.activeLineage.id === lineage.id &&
      personMap[personId] &&
      topology
    ) {
      foldState = revealPersonByMinimalPath(topology, foldState, personId);
      applyLayout(personId, false, false);
      personEditor.openPersonDetail(personId);
      return;
    }
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      personId,
      "window",
    );
    personEditor.openPersonDetail(personId);
  }

  async function locateSelf() {
    const bound = state.boundPerson;
    const lineage = state.activeLineage;
    if (!canLocateSelfInLineage(bound, lineage) || !state.activeProject) {
      return;
    }
    // ADR-0092：同谱系内 0ms 按最小路径展开并聚焦本人，保留用户已展开的分支
    if (personMap[bound.personId] && topology) {
      foldState = revealPersonByMinimalPath(
        topology,
        foldState,
        bound.personId,
      );
      applyLayout(bound.personId, false, false);
      return;
    }
    await loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      bound.personId,
      "wufu",
    );
  }

  function toggleCollapse(personId) {
    if (!personId || !topology) return;
    const next = new Set(foldState.collapsedPersonIds);
    if (next.has(personId)) next.delete(personId);
    else next.add(personId);
    foldState = {
      visibleRootId: foldState.visibleRootId,
      collapsedPersonIds: next,
      preset: "custom",
    };
    applyLayout(state.focusPersonId, false, false);
  }

  function expandUpward() {
    if (!topology) return;
    foldState = expandUpwardOneGeneration(topology, foldState);
    applyLayout(state.focusPersonId, false, false);
  }

  function setViewScope(nextScope) {
    if (!topology) return;
    const bound = state.boundPerson;
    if (nextScope === "wufu" && bound && personMap[bound.personId]) {
      foldState = computeWufuPreset(topology, bound.personId);
      applyLayout(bound.personId, false, false);
      return;
    }
    foldState = computeFullPreset(topology, { expandAll: true });
    applyLayout(state.focusPersonId, false, false);
  }

  function expandAll() {
    if (!topology) return;
    foldState = computeFullPreset(topology, { expandAll: true });
    applyLayout(state.focusPersonId, false, false);
  }

  function resetFoldState() {
    if (!topology) return;
    const bound = state.boundPerson;
    const selfInLineage =
      canLocateSelfInLineage(bound, state.activeLineage) &&
      bound &&
      personMap[bound.personId]
        ? bound.personId
        : null;
    foldState = computeInitialFoldState(topology, selfInLineage);
    const focusTarget =
      selfInLineage ||
      (rawPersons[0] && rawPersons[0].id) ||
      state.focusPersonId;
    applyLayout(focusTarget, false, false);
  }

  function selectFamilyMember(memberId) {
    if (!memberId || !personMap[memberId]) return false;
    if (topology) {
      foldState = revealPersonByMinimalPath(topology, foldState, memberId);
      applyLayout(memberId, false, false);
    }
    return personEditor.openPersonDetail(memberId);
  }

  const personEditor = createPersonEditorController({
    state,
    patchState,
    transport,
    getGraph,
    resolveClanSurname,
    resolveMediaBaseUrl,
    onToast,
    onLoadSubtree: loadSubtreeForLineage,
    onUnauthorized: () => {
      resetGraphCache();
      patchState({ authState: "guest", loadingTree: false });
    },
  });

  function clearTimers() {
    if (searchTimer !== null) {
      clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  return {
    getState: () => state,
    hasPerson: (personId) => Boolean(personMap[personId]),
    hasGraph: () => rawPersons.length > 0,
    getGeneration: (personId) => generationMap[personId] || null,
    dispose: clearTimers,

    // 1) 谱系折叠与导航
    bootstrap,
    loadProjectContext,
    loadSubtreeForLineage,
    selectLineageByIndex,
    setViewMode,
    toggleViewMode,
    setViewScope,
    expandAll,
    resetFoldState,
    selectFamilyMember,
    toggleCollapse,
    expandUpward,
    inputSearch,
    clearSearch,
    selectSearchResult,
    locateSelf,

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

    // 窄域子控制器引用，供新调用方按领域访问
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
  INLINE_EVENT_TYPE_OPTIONS,
  buildDetailVitals,
  createInitialSessionState,
  createMiniProgramLineageSession,
};
