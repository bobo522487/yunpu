/**
 * 云谱小程序谱系搜索防抖、序列防竞态与结果定位流程模块（P4-3B / ADR-0092）。
 */

const { reportAppError } = require("./diagnostics");
const {
  isUnauthorizedApiError,
} = require("./generated/genealogy-core/index.js");
const { canLocateSelfInLineage } = require("./lineage-session-utils");

/**
 * 创建谱系人物搜索流程控制器。
 * @param {any} ctx
 */
function createLineageSearchFlow(ctx) {
  let searchTimer = null;
  let searchSeq = 0;

  async function runSearch(keyword) {
    const state = ctx.state;
    if (!state.activeProject) return;
    const seq = ++searchSeq;
    ctx.patchState({ searching: true, searchError: "" });
    try {
      const res = await ctx.transport.get(
        `/api/v1/projects/${state.activeProject.id}/persons`,
        { q: keyword, limit: 12 },
      );
      if (seq !== searchSeq) return;
      ctx.patchState({
        searchResults: (res && res.persons) || [],
        searching: false,
        searchError: "",
      });
    } catch (err) {
      if (seq !== searchSeq) return;
      if (isUnauthorizedApiError(err)) {
        ctx.resetGraphCache();
        ctx.patchState({
          authState: "guest",
          searchResults: [],
          searching: false,
          searchError: "",
        });
        return;
      }
      reportAppError("lineage_search", err);
      ctx.patchState({
        searchResults: [],
        searching: false,
        searchError: "搜索失败，请稍后重试",
      });
    }
  }

  function clearTimers() {
    if (searchTimer !== null) {
      ctx.clock.clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  function inputSearch(rawKeyword) {
    const keyword = String(rawKeyword || "").trim();
    ctx.patchState({ searchKeyword: keyword, searchError: "" });
    clearTimers();
    if (!keyword) {
      searchSeq += 1;
      ctx.patchState({ searchResults: [], searching: false, searchError: "" });
      return;
    }
    searchTimer = ctx.clock.setTimeout(() => {
      searchTimer = null;
      runSearch(keyword);
    }, 280);
  }

  function clearSearch() {
    clearTimers();
    searchSeq += 1;
    ctx.patchState({
      searchKeyword: "",
      searchResults: [],
      searching: false,
      searchError: "",
    });
  }

  async function selectSearchResult({ personId, targetLineageId }) {
    const state = ctx.state;
    if (!personId || !state.activeProject) return;

    let lineage = state.activeLineage;
    if (targetLineageId && (!lineage || lineage.id !== targetLineageId)) {
      const lIdx = state.lineages.findIndex((l) => l.id === targetLineageId);
      if (lIdx >= 0) {
        lineage = state.lineages[lIdx];
        ctx.storage.setActiveLineageId(lineage.id);
        ctx.patchState({
          lineageIndex: lIdx,
          activeLineage: lineage,
          canLocateSelf: canLocateSelfInLineage(state.boundPerson, lineage),
        });
      }
    }
    if (!lineage) return;

    ctx.patchState({ searchResults: [] });
    // ADR-0092：同谱系内命中人物直接按最小路径本地 0ms 展开定位，不重拉网络
    const graph = ctx.getGraph();
    if (
      state.activeLineage &&
      state.activeLineage.id === lineage.id &&
      graph.personMap[personId] &&
      graph.topology
    ) {
      ctx.revealPerson(personId);
      ctx.applyLayout(personId, false, false);
      ctx.openPersonDetail(personId);
      return;
    }
    await ctx.loadSubtreeForLineage(
      state.activeProject.id,
      lineage,
      personId,
      "window",
    );
    ctx.openPersonDetail(personId);
  }

  return {
    inputSearch,
    clearSearch,
    selectSearchResult,
    clearTimers,
  };
}

module.exports = {
  createLineageSearchFlow,
};
