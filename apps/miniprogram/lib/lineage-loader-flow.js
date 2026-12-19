/**
 * 云谱小程序谱系上下文加载、静默刷新与单图建图流程模块（P4-3B / ADR-0092）。
 */

const { resolveActiveFamilyContextWithDeps } = require("./session");
const { reportAppError } = require("./diagnostics");
const { buildCoreTopologyForLayout } = require("./tree-layout");
const {
  canAddRelative,
  computeFullPreset,
  computeInitialFoldState,
  computeWufuPreset,
  isUnauthorizedApiError,
  revealPersonByMinimalPath,
} = require("./generated/genealogy-core/index.js");
const {
  EMPTY_TREE_VIEW_PATCH,
  buildGraphSignature,
  canLocateSelfInLineage,
  deriveServerGenerations,
  maskPhone,
  resolveActiveLineageSelection,
} = require("./lineage-session-utils");

/**
 * 创建谱系加载与刷新流程控制器。
 * @param {Record<string, any>} ctx
 */
function createLineageLoaderFlow(ctx) {
  let subtreeLoadSeq = 0;

  function resetToGuest() {
    subtreeLoadSeq += 1;
    ctx.resetGraphCache();
    ctx.patchState({
      authState: "guest",
      loadingTree: false,
      errorMsg: "",
    });
  }

  async function fetchLineagesAndBinding(projectId) {
    const [dirPayload, bindingPayload] = await Promise.all([
      ctx.transport.get(`/api/v1/projects/${projectId}/lineages`),
      ctx.transport
        .get(`/api/v1/projects/${projectId}/person-binding`)
        .catch((err) => {
          if (!isUnauthorizedApiError(err)) {
            reportAppError("lineage_binding", err);
          }
          return { boundPerson: null };
        }),
    ]);
    return {
      lineages: (dirPayload && dirPayload.lineages) || [],
      boundPerson: (bindingPayload && bindingPayload.boundPerson) || null,
    };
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
    ctx.patchState({ loadingTree: true, errorMsg: "" });
    try {
      const bound = ctx.state.boundPerson;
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
          : await ctx.transport.get(
              `/api/v1/projects/${projectId}/lineages/${lineage.id}/graph`,
            );
      if (reqSeq !== subtreeLoadSeq) return;
      const persons = (graph && graph.persons) || [];
      const relations = (graph && graph.relations) || [];
      if (persons.length === 0) {
        ctx.resetGraphCache();
        ctx.patchState({ ...EMPTY_TREE_VIEW_PATCH, loadingTree: false });
        return;
      }

      const startGen = Math.max(
        1,
        Number(lineage && lineage.startGeneration) || 1,
      );
      const serverGenerations = deriveServerGenerations(graph, startGen);
      /** @type {Record<string, any>} */
      const nextPersonMap = {};
      for (const p of persons) {
        nextPersonMap[p.id] = p;
      }

      ctx.setLoadedGraph({
        rawPersons: persons,
        rawRelations: relations,
        serverGenerations,
        personMap: nextPersonMap,
        loadedContext: {
          projectId,
          lineageId: lineage.id,
          graphSig: buildGraphSignature(persons, relations),
        },
      });

      const resolvedRootId =
        (rootPersonId && nextPersonMap[rootPersonId] ? rootPersonId : "") ||
        (persons[0] && persons[0].id) ||
        "";

      // 仅构建轻量拓扑（不做双次全谱布局）以计算初始渐进折叠预设（五服视角 / 全谱视角）
      const previewTopology = buildCoreTopologyForLayout(persons, relations, {
        startGeneration: startGen,
        serverGenerations,
      });
      if (previewTopology) {
        let nextFoldState;
        if (useWufu && resolvedRootId) {
          nextFoldState = computeWufuPreset(previewTopology, resolvedRootId);
        } else if (explicitMode === "full") {
          nextFoldState = computeFullPreset(previewTopology, {
            expandAll: true,
          });
        } else {
          nextFoldState = computeInitialFoldState(
            previewTopology,
            canLocateSelfInLineage(bound, lineage) ? bound.personId : null,
          );
          if (resolvedRootId && !useWufu) {
            nextFoldState = revealPersonByMinimalPath(
              previewTopology,
              nextFoldState,
              resolvedRootId,
            );
          }
        }
        ctx.setFoldState(nextFoldState);
      }

      ctx.applyLayout(resolvedRootId, false, false);
    } catch (err) {
      if (reqSeq !== subtreeLoadSeq) return;
      if (isUnauthorizedApiError(err)) {
        resetToGuest();
        return;
      }
      ctx.patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系树失败",
      });
    }
  }

  async function loadProjectContext(projectId) {
    subtreeLoadSeq += 1;
    const reqSeq = subtreeLoadSeq;
    ctx.resetEditorCache();
    ctx.patchState({
      loadingTree: true,
      errorMsg: "",
      searchKeyword: "",
      searchResults: [],
      detailVisible: false,
      editModalVisible: false,
      addModalVisible: false,
    });
    try {
      const { lineages, boundPerson } =
        await fetchLineagesAndBinding(projectId);
      if (reqSeq !== subtreeLoadSeq) return;
      if (lineages.length === 0) {
        ctx.resetGraphCache();
        ctx.patchState({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          ...EMPTY_TREE_VIEW_PATCH,
          loadingTree: false,
        });
        return;
      }

      const { lineageIndex, activeLineage, canLocate } =
        resolveActiveLineageSelection(
          lineages,
          ctx.storage.getActiveLineageId(),
          boundPerson,
        );
      ctx.storage.setActiveLineageId(activeLineage.id);

      ctx.patchState({
        lineages,
        lineageIndex,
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
      if (reqSeq !== subtreeLoadSeq) return;
      if (isUnauthorizedApiError(err)) {
        resetToGuest();
        return;
      }
      ctx.patchState({
        loadingTree: false,
        errorMsg: (err && err.message) || "加载谱系失败",
      });
    }
  }

  async function refreshLoadedContext(activeProject, myRole) {
    const projectId = activeProject.id;
    const savedLineageId = ctx.storage.getActiveLineageId();
    const loadedContext = ctx.getLoadedContext();
    const loadedLineageId = loadedContext && loadedContext.lineageId;
    const allFresh =
      Boolean(loadedLineageId) &&
      savedLineageId === loadedLineageId &&
      typeof ctx.transport.isFresh === "function" &&
      ctx.transport.isFresh(`/api/v1/projects/${projectId}/lineages`) &&
      ctx.transport.isFresh(`/api/v1/projects/${projectId}/person-binding`) &&
      ctx.transport.isFresh(
        `/api/v1/projects/${projectId}/lineages/${loadedLineageId}/graph`,
      );

    // 命中短 TTL 缓存：不重新请求、不重置折叠/视口。
    if (allFresh) {
      ctx.patchState({
        loadingTree: false,
        errorMsg: "",
        myRole,
        canAddPerson: canAddRelative(myRole),
      });
      return;
    }

    subtreeLoadSeq += 1;
    const refreshSeq = subtreeLoadSeq;
    try {
      const { lineages, boundPerson } =
        await fetchLineagesAndBinding(projectId);
      if (refreshSeq !== subtreeLoadSeq) return;

      if (lineages.length === 0) {
        ctx.resetGraphCache();
        ctx.patchState({
          lineages: [],
          activeLineage: null,
          boundPerson,
          canLocateSelf: false,
          ...EMPTY_TREE_VIEW_PATCH,
          loadingTree: false,
        });
        return;
      }

      const { lineageIndex, activeLineage, canLocate } =
        resolveActiveLineageSelection(
          lineages,
          ctx.storage.getActiveLineageId(),
          boundPerson,
        );

      if (!loadedLineageId || activeLineage.id !== loadedLineageId) {
        ctx.patchState({
          lineages,
          lineageIndex,
          activeLineage,
          boundPerson,
          canLocateSelf: canLocate,
        });
        await loadProjectContext(projectId);
        return;
      }

      const graph = await ctx.transport.get(
        `/api/v1/projects/${projectId}/lineages/${activeLineage.id}/graph`,
      );
      if (refreshSeq !== subtreeLoadSeq || ctx.getLoadedContext() === null) {
        return;
      }
      const persons = (graph && graph.persons) || [];
      const relations = (graph && graph.relations) || [];
      if (persons.length === 0) {
        ctx.resetGraphCache();
        ctx.patchState({
          lineages,
          lineageIndex,
          activeLineage,
          boundPerson,
          canLocateSelf: canLocate,
          ...EMPTY_TREE_VIEW_PATCH,
          loadingTree: false,
        });
        return;
      }

      const currentLoaded = ctx.getLoadedContext();
      const nextSig = buildGraphSignature(persons, relations);
      if (currentLoaded && nextSig === currentLoaded.graphSig) {
        // 数据未变化：只同步元数据与折叠/视口保持现状。
        ctx.patchState({
          lineages,
          lineageIndex,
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

      const preferredRootId = canLocate ? boundPerson.personId : "";
      await loadSubtreeForLineage(
        projectId,
        activeLineage,
        preferredRootId,
        canLocate ? "wufu" : "window",
        graph,
      );
    } catch (err) {
      if (refreshSeq !== subtreeLoadSeq) return;
      if (isUnauthorizedApiError(err)) {
        resetToGuest();
        return;
      }
      ctx.patchState({ loadingTree: false });
      ctx.onToast({
        title: (err && err.message) || "刷新谱系数据失败，请稍后重试",
        icon: "none",
      });
    }
  }

  async function bootstrap() {
    try {
      const transport = ctx.transport;
      const storage = ctx.storage;
      const familyCtx =
        typeof transport.resolveActiveFamilyContext === "function"
          ? await transport.resolveActiveFamilyContext()
          : await resolveActiveFamilyContextWithDeps({
              ensureSession: transport.ensureSession,
              get: transport.get,
              getActiveProjectId: storage.getActiveProjectId,
              setActiveProjectId: storage.setActiveProjectId,
            });
      if (!familyCtx || !familyCtx.authenticated) {
        resetToGuest();
        return;
      }

      const session = familyCtx.session;
      const accountPhone =
        (session &&
          session.user &&
          (session.user.phone || session.user.phoneNumber)) ||
        "";
      ctx.patchState({
        authState: "ready",
        errorMsg: "",
        accountPhone,
        accountPhoneMasked: maskPhone(accountPhone),
      });

      const projects = familyCtx.projects || [];
      if (projects.length === 0 || !familyCtx.activeProject) {
        ctx.resetGraphCache();
        ctx.patchState({
          projects: [],
          activeProject: null,
          myRole: "viewer",
          canAddPerson: false,
          lineages: [],
          activeLineage: null,
          canLocateSelf: false,
          ...EMPTY_TREE_VIEW_PATCH,
        });
        return;
      }

      const activeProject = familyCtx.activeProject;
      const myRole = activeProject.myRole || "viewer";
      ctx.patchState({
        projects,
        activeProject,
        myRole,
        canAddPerson: canAddRelative(myRole),
      });

      const loadedContext = ctx.getLoadedContext();
      if (
        loadedContext &&
        loadedContext.projectId === activeProject.id &&
        ctx.getGraph().rawPersons.length > 0
      ) {
        await refreshLoadedContext(activeProject, myRole);
        return;
      }

      await loadProjectContext(activeProject.id);
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        resetToGuest();
        return;
      }
      ctx.patchState({
        authState: "ready",
        loadingTree: false,
        errorMsg: (err && err.message) || "加载家族列表失败",
      });
    }
  }

  async function selectLineageByIndex(idx) {
    const state = ctx.state;
    const lineage = state.lineages[idx];
    if (!lineage || !state.activeProject) return;
    ctx.resetEditorCache();
    ctx.storage.setActiveLineageId(lineage.id);
    const canLocate = canLocateSelfInLineage(state.boundPerson, lineage);
    ctx.patchState({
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

  return {
    bootstrap,
    loadProjectContext,
    loadSubtreeForLineage,
    selectLineageByIndex,
  };
}

module.exports = {
  createLineageLoaderFlow,
};
