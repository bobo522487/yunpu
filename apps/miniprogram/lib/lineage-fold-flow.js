/**
 * 云谱小程序谱系视图切换、渐进折叠与成员定位流程模块（P4-3B / ADR-0092）。
 */

const {
  computeFullPreset,
  computeInitialFoldState,
  computeWufuPreset,
  expandUpwardOneGeneration,
  revealPersonByMinimalPath,
} = require("./generated/genealogy-core/index.js");
const { canLocateSelfInLineage } = require("./lineage-session-utils");

/**
 * 创建谱系折叠与视口导航流程控制器。
 * @param {any} ctx
 */
function createLineageFoldFlow(ctx) {
  function setViewMode(nextMode) {
    const graph = ctx.getGraph();
    if (graph.rawPersons.length === 0) {
      ctx.patchState({ viewMode: nextMode });
      return;
    }
    ctx.applyLayout(
      ctx.state.focusPersonId,
      ctx.state.hasMoreAncestors,
      ctx.state.hasMoreDescendants,
      nextMode,
    );
  }

  function toggleViewMode() {
    const nextMode =
      ctx.state.viewMode === "horizontal" ? "vertical" : "horizontal";
    setViewMode(nextMode);
  }

  async function locateSelf() {
    const state = ctx.state;
    const bound = state.boundPerson;
    const lineage = state.activeLineage;
    if (!canLocateSelfInLineage(bound, lineage) || !state.activeProject) {
      return;
    }
    const graph = ctx.getGraph();
    // ADR-0092：同谱系内 0ms 按最小路径展开并聚焦本人，保留用户已展开的分支
    if (graph.personMap[bound.personId] && graph.topology) {
      ctx.revealPerson(bound.personId);
      ctx.applyLayout(bound.personId, false, false);
      return;
    }
    await ctx.loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      bound.personId,
      "wufu",
    );
  }

  function toggleCollapse(personId) {
    const graph = ctx.getGraph();
    if (!personId || !graph.topology) return;
    const foldState = ctx.getFoldState();
    const next = new Set(foldState.collapsedPersonIds);
    if (next.has(personId)) next.delete(personId);
    else next.add(personId);
    ctx.setFoldState({
      visibleRootId: foldState.visibleRootId,
      collapsedPersonIds: next,
      preset: "custom",
    });
    ctx.applyLayout(ctx.state.focusPersonId, false, false);
  }

  function expandUpward() {
    const graph = ctx.getGraph();
    if (!graph.topology) return;
    ctx.setFoldState(
      expandUpwardOneGeneration(graph.topology, ctx.getFoldState()),
    );
    ctx.applyLayout(ctx.state.focusPersonId, false, false);
  }

  function setViewScope(nextScope) {
    const graph = ctx.getGraph();
    if (!graph.topology) return;
    const bound = ctx.state.boundPerson;
    if (nextScope === "wufu" && bound && graph.personMap[bound.personId]) {
      ctx.setFoldState(computeWufuPreset(graph.topology, bound.personId));
      ctx.applyLayout(bound.personId, false, false);
      return;
    }
    ctx.setFoldState(computeFullPreset(graph.topology, { expandAll: true }));
    ctx.applyLayout(ctx.state.focusPersonId, false, false);
  }

  function expandAll() {
    const graph = ctx.getGraph();
    if (!graph.topology) return;
    ctx.setFoldState(computeFullPreset(graph.topology, { expandAll: true }));
    ctx.applyLayout(ctx.state.focusPersonId, false, false);
  }

  function resetFoldState() {
    const graph = ctx.getGraph();
    if (!graph.topology) return;
    const bound = ctx.state.boundPerson;
    const selfInLineage =
      canLocateSelfInLineage(bound, ctx.state.activeLineage) &&
      bound &&
      graph.personMap[bound.personId]
        ? bound.personId
        : null;
    ctx.setFoldState(computeInitialFoldState(graph.topology, selfInLineage));
    const focusTarget =
      selfInLineage ||
      (graph.rawPersons[0] && graph.rawPersons[0].id) ||
      ctx.state.focusPersonId;
    ctx.applyLayout(focusTarget, false, false);
  }

  function selectFamilyMember(memberId) {
    const graph = ctx.getGraph();
    if (!memberId || !graph.personMap[memberId]) return false;
    if (graph.topology) {
      ctx.setFoldState(
        revealPersonByMinimalPath(graph.topology, ctx.getFoldState(), memberId),
      );
      ctx.applyLayout(memberId, false, false);
    }
    return ctx.openPersonDetail(memberId);
  }

  return {
    setViewMode,
    toggleViewMode,
    locateSelf,
    toggleCollapse,
    expandUpward,
    setViewScope,
    expandAll,
    resetFoldState,
    selectFamilyMember,
  };
}

module.exports = {
  createLineageFoldFlow,
};
