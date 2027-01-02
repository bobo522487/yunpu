const {
  formatPersonBiography,
  resolvePersonAvatarUrl,
} = require("./tree-layout");
const {
  buildDetailLifeSummary,
  buildDetailPhotoRows,
  buildDetailVitals,
  buildPersonDetailAttributes,
  buildPersonFamilyGroups,
  buildPersonTimelineFacts,
  buildUnifiedBasicInfoRows,
  canAddRelative,
  canEditPerson,
  resolveProjectCapabilities,
  computeKinshipTitle,
  emptyDetailVitals,
  enrichEditorTimelineFacts,
  formatGenerationLabel,
  formatLifespan,
  isAttachedSpouseNode,
  isUnauthorizedApiError,
  resolveCardName,
  resolvePersonRankLabel,
  resolvePersonTone,
  resolveSealChar,
} = require("./generated/genealogy-core/index.js");

/**
 * 人物六段式详情面板与按需档案加载流（P3-1）：
 * 维护 detailFullPerson 缓存与 detailExtrasSeq 并发防污序列，
 * 对接 @yunpu/genealogy-core 详情投影构建。
 *
 * @param {Record<string, any>} ctx
 */
function createPersonDetailFlow(ctx) {
  const {
    state,
    patchState,
    api,
    getGraph,
    resolveClanSurname,
    resolveMediaBaseUrl,
    onLoadSubtree,
    onBeforeCloseDetail,
    onUnauthorized,
  } = ctx;
  const onToast = ctx.onToast || (() => {});

  /** @type {any} */
  let detailFullPerson = null;
  let detailExtrasSeq = 0;

  function getCachedFullPerson(personId) {
    if (detailFullPerson && (!personId || detailFullPerson.id === personId)) {
      return detailFullPerson;
    }
    return null;
  }

  function setCachedFullPerson(person) {
    detailFullPerson = person || null;
  }

  function clearCache() {
    detailFullPerson = null;
    detailExtrasSeq += 1;
  }

  function openPersonDetail(personId) {
    const graph = getGraph();
    const person = graph.personMap[personId];
    if (!person) return false;
    const clanSurname = resolveClanSurname();
    const isAttachedSpouse = graph.topology
      ? isAttachedSpouseNode(graph.topology, personId)
      : false;
    const { displayName: detailDisplayName } = resolveCardName(
      person,
      isAttachedSpouse,
      clanSurname,
    );
    const gen = graph.generationMap[personId];
    const generationLabel = gen ? formatGenerationLabel(gen) : "";
    const boundId = (state.boundPerson && state.boundPerson.personId) || "";
    const kinshipResult =
      boundId && graph.topology
        ? computeKinshipTitle({
            graphIndex: graph.topology,
            personsById: graph.topology.personById,
            selfPersonId: boundId,
            targetPersonId: personId,
          })
        : null;
    const kinship = kinshipResult ? kinshipResult.title : "";
    const lifeSummary = buildDetailLifeSummary(person);
    // 排行徽标与 Web 共用派生规则（ADR-0123）：显式 relationTitle 优先，否则之子/之女、长子/次子…，依附配偶显示「配」。
    const rankBadge =
      person.relationTitle ||
      (isAttachedSpouse
        ? "配"
        : graph.topology
          ? resolvePersonRankLabel(graph.topology, personId)
          : "");
    const family = buildPersonFamilyGroups(
      personId,
      graph.topology,
      clanSurname,
      [],
      graph.rawRelations,
    );
    const detailFamilyIds = new Set([
      ...family.parents.map((m) => m.id),
      ...family.siblings.map((m) => m.id),
      ...family.spouses.map((m) => m.id),
      ...family.children.map((m) => m.id),
    ]);
    const detailFamilyCount = detailFamilyIds.size;
    const hasDetailFamily = detailFamilyCount > 0;

    const editable = canEditPerson(state.myRole, state.boundPerson, personId);
    const addable = canAddRelative(state.myRole, state.boundPerson, personId);
    const isSelfOnly =
      resolveProjectCapabilities(state.myRole).isViewer && editable;
    detailFullPerson = null;
    if (typeof onBeforeCloseDetail === "function") {
      onBeforeCloseDetail();
    }

    patchState({
      detailVisible: true,
      detailPerson: person,
      detailVitals: buildDetailVitals(person, null),
      detailDisplayName,
      detailTone: resolvePersonTone(person ? person.sex : null),
      detailSealChar: resolveSealChar(detailDisplayName),
      detailAvatarUrl: resolvePersonAvatarUrl(person, resolveMediaBaseUrl()),
      detailGeneration: generationLabel,
      detailLifespan: formatLifespan(person),
      detailSexLabel: lifeSummary.sexLabel,
      detailLifeText: lifeSummary.detailLifeText,
      detailAgeLabel: lifeSummary.detailAgeLabel,
      detailBiography: formatPersonBiography(person, generationLabel),
      detailKinship: kinship,
      detailRankBadge: rankBadge,
      detailIsSelf: boundId === personId,
      detailFamily: family,
      detailFamilyCount,
      detailFamilyExpanded: hasDetailFamily,
      hasDetailFamily,
      detailExtrasStatus: "idle",
      detailExtrasError: "",
      detailBasicInfo: [],
      hasDetailBasicInfo: false,
      detailBasicInfoExpanded: false,
      detailFacts: [],
      detailAttributes: [],
      hasDetailFacts: false,
      detailEventsExpanded: false,
      hasDetailAttributes: false,
      detailPhotos: [],
      hasDetailPhotos: false,
      canBindAsMe: !boundId && person.isLiving !== false,
      canEditDetail: editable,
      canEditFullDetail: editable && !isSelfOnly,
      canAddDetailRelative: addable,
      isEditingSelfOnly: isSelfOnly,
      bindingSubmitting: false,
      bindSmsMode: false,
      bindSmsCode: "",
    });
    void loadDetailExtras(personId);
    return true;
  }

  /**
   * 按需拉取完整人物档案：子图只含卡片字段，属性 / 地址 / 事件时间线
   * 需 GET /persons/:personId（后端已按角色过滤敏感字段）。
   */
  async function loadDetailExtras(personId) {
    const project = state.activeProject;
    if (!project || !personId) return;
    const seq = ++detailExtrasSeq;
    patchState({ detailExtrasStatus: "loading", detailExtrasError: "" });
    try {
      const initiallyPrivate =
        state.detailPerson &&
        state.detailPerson.id === personId &&
        state.detailPerson.privacyRestricted === "private";
      const [res, mediaRes] = await Promise.all([
        api.getPerson({ projectId: project.id, personId }),
        initiallyPrivate
          ? Promise.resolve(null)
          : api
              .listPersonMedia({ projectId: project.id, personId })
              .catch(() => null),
      ]);
      if (seq !== detailExtrasSeq) return;
      const full = (res && res.person) || null;
      if (!full) {
        throw new Error("加载失败，请稍后重试");
      }
      if (
        !state.detailVisible ||
        !state.detailPerson ||
        state.detailPerson.id !== personId
      ) {
        return;
      }
      detailFullPerson = full;
      const updatedDetailPerson = {
        ...state.detailPerson,
        privacyRestricted: full.privacyRestricted || null,
      };
      if (full.privacyRestricted === "private") {
        patchState({
          detailPerson: updatedDetailPerson,
          detailExtrasStatus: "ready",
          detailVitals: [],
          detailBasicInfo: [],
          hasDetailBasicInfo: false,
          detailBasicInfoExpanded: false,
          detailFacts: [],
          hasDetailFacts: false,
          detailEventsExpanded: false,
          detailAttributes: [],
          hasDetailAttributes: false,
          detailPhotos: [],
          hasDetailPhotos: false,
        });
        return;
      }
      const graph = getGraph();
      const facts = buildPersonTimelineFacts(full, {
        persons: graph.rawPersons,
        relations: graph.rawRelations,
        clanSurname: resolveClanSurname(),
        topology: graph.topology,
      });
      const attributes = buildPersonDetailAttributes(full);
      const updatedFamily = buildPersonFamilyGroups(
        personId,
        graph.topology,
        resolveClanSurname(),
        full.events || [],
        graph.rawRelations,
      );
      const enrichedFacts = enrichEditorTimelineFacts(facts, full.events);
      const basicInfo = buildUnifiedBasicInfoRows(full, attributes.rows);
      const mediaItems = Array.isArray(mediaRes && mediaRes.items)
        ? mediaRes.items
        : [];
      const photos = buildDetailPhotoRows(
        full,
        mediaItems,
        resolveMediaBaseUrl(),
      );
      patchState({
        detailPerson: updatedDetailPerson,
        detailExtrasStatus: "ready",
        detailVitals: buildDetailVitals(updatedDetailPerson, full),
        detailFamily: updatedFamily,
        detailBasicInfo: basicInfo,
        hasDetailBasicInfo: basicInfo.length > 0,
        detailBasicInfoExpanded: basicInfo.length > 0,
        detailFacts: enrichedFacts,
        hasDetailFacts: enrichedFacts.length > 0,
        detailEventsExpanded: enrichedFacts.length > 0,
        detailAttributes: attributes.rows,
        hasDetailAttributes: attributes.totalCount > 0,
        detailPhotos: photos,
        hasDetailPhotos: photos.length > 0,
      });
    } catch (err) {
      if (seq !== detailExtrasSeq) return;
      if (isUnauthorizedApiError(err)) {
        closeDetail();
        if (typeof onUnauthorized === "function") {
          onUnauthorized(err);
        }
        onToast({
          title: (err && err.message) || "登录状态已过期，请重新登录",
          icon: "none",
        });
        return;
      }
      patchState({
        detailExtrasStatus: "error",
        detailExtrasError: (err && err.message) || "加载失败，请稍后重试",
      });
    }
  }

  function retryDetailExtras() {
    const person = state.detailPerson;
    if (!person || !person.id) return;
    void loadDetailExtras(person.id);
  }

  function closeDetail() {
    clearCache();
    if (typeof onBeforeCloseDetail === "function") {
      onBeforeCloseDetail();
    }
    patchState({
      detailVisible: false,
      detailExtrasStatus: "idle",
      detailExtrasError: "",
      detailVitals: emptyDetailVitals(),
      detailAvatarUrl: "",
      detailBasicInfo: [],
      hasDetailBasicInfo: false,
      detailBasicInfoExpanded: false,
      detailEventsExpanded: false,
      detailFacts: [],
      detailAttributes: [],
      hasDetailFacts: false,
      hasDetailAttributes: false,
      detailPhotos: [],
      hasDetailPhotos: false,
      inlineEditorVisible: false,
      inlineEditorMode: "",
      inlineEditorTitle: "",
      inlineEditorCanDelete: false,
      inlineEditorSubmitting: false,
      inlineEditorForm: {},
      bindSmsMode: false,
      bindSmsCode: "",
    });
  }

  async function recenterOnDetail() {
    const person = state.detailPerson;
    if (!person || !state.activeProject || !state.activeLineage) return;
    patchState({ detailVisible: false });
    const bound = state.boundPerson;
    const isMe = Boolean(bound && bound.personId === person.id);
    await onLoadSubtree(
      state.activeProject.id,
      state.activeLineage,
      person.id,
      isMe ? "wufu" : "window",
    );
  }

  async function ensureDetailFullPerson() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project) return null;
    if (detailFullPerson && detailFullPerson.id === person.id) {
      return detailFullPerson;
    }
    try {
      const res = await api.getPerson({
        projectId: project.id,
        personId: person.id,
      });
      if (res && res.person && res.person.id === person.id) {
        detailFullPerson = res.person;
        return detailFullPerson;
      }
      throw new Error("加载最新资料失败，请刷新后重试");
    } catch (err) {
      if (isUnauthorizedApiError(err)) {
        closeDetail();
        if (typeof onUnauthorized === "function") {
          onUnauthorized(err);
        }
        onToast({
          title: (err && err.message) || "登录状态已过期，请重新登录",
          icon: "none",
        });
        return null;
      }
      throw err;
    }
  }

  return {
    getCachedFullPerson,
    setCachedFullPerson,
    clearCache,
    openPersonDetail,
    loadDetailExtras,
    retryDetailExtras,
    closeDetail,
    recenterOnDetail,
    ensureDetailFullPerson,
  };
}

module.exports = {
  createPersonDetailFlow,
};
