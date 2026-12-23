/**
 * 云谱小程序人物详情与编辑协调器（Candidate 05 / P3-1）：
 * 领域投影与表单模型已下沉 `@yunpu/genealogy-core/personEditor`，
 * 交互生命周期按详情水合（person-detail-flow）、分区原位编辑（person-inline-edit-flow）
 * 与编辑/新增弹窗（person-modal-flows）拆分为无环 DAG 子模块；
 * 维持原有全部状态字段、控制器方法与模块导出 100% 兼容。
 */

const {
  EDUCATION_LEVEL_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_GROUPS,
  INLINE_EVENT_TYPE_OPTIONS,
  RELATIVE_ROLES,
  SEX_LABELS,
  SEX_OPTIONS,
  buildDetailPhotoRows,
  buildDetailVitals,
  buildUnifiedBasicInfoRows,
  emptyAddForm,
  emptyDetailVitals,
  emptyEditForm,
  toEditForm,
} = require("./generated/genealogy-core/index.js");
const { createMiniProgramApi } = require("./generated/api-client");
const { createPersonDetailFlow } = require("./person-detail-flow");
const { createPersonInlineEditFlow } = require("./person-inline-edit-flow");
const { createPersonModalFlows } = require("./person-modal-flows");

function createInitialPersonEditorState() {
  return {
    detailVisible: false,
    detailPerson: null,
    detailDisplayName: "",
    detailTone: "unknown",
    detailSealChar: "",
    detailGeneration: "",
    detailLifespan: "",
    detailSexLabel: "",
    detailLifeText: "",
    detailAgeLabel: "",
    detailBiography: "",
    detailKinship: "",
    detailRankBadge: "",
    detailIsSelf: false,
    detailFamily: { parents: [], siblings: [], spouses: [], children: [] },
    detailAvatarUrl: "",
    detailFamilyCount: 0,
    detailFamilyExpanded: false,
    hasDetailFamily: false,
    // 完整档案（按需拉取 GET /persons/:personId）：ADR-0091 六段式分区卡
    detailExtrasStatus: "idle", // idle | loading | ready | error
    detailExtrasError: "",
    detailBasicInfo: [],
    hasDetailBasicInfo: false,
    detailBasicInfoExpanded: false,
    detailFacts: [],
    detailAttributes: [],
    hasDetailFacts: false,
    detailEventsExpanded: false,
    hasDetailAttributes: false,
    detailVitals: emptyDetailVitals(),
    detailPhotos: [],
    hasDetailPhotos: false,
    canEditDetail: false,
    canEditFullDetail: false,
    canAddDetailRelative: false,
    isEditingSelfOnly: false,

    inlineEditorVisible: false,
    inlineEditorMode: "",
    inlineEditorTitle: "",
    inlineEditorCanDelete: false,
    inlineEditorSubmitting: false,
    inlineEditorForm: {},
    inlineBasicInfoCategories: INLINE_BASIC_INFO_CATEGORIES,
    inlineEventTypeOptions: INLINE_EVENT_TYPE_OPTIONS,
    inlineEventTypeGroups: INLINE_EVENT_TYPE_GROUPS,
    educationLevelOptions: EDUCATION_LEVEL_OPTIONS,

    editModalVisible: false,
    editLoading: false,
    editLoadFailed: false,
    editSubmitting: false,
    editForm: emptyEditForm(),

    addModalVisible: false,
    addModalMode: "relative",
    addRelativeRole: "son",
    addSubmitting: false,
    addForm: emptyAddForm(),
  };
}

function createPersonEditorController(deps) {
  const state = deps.state;
  const patchState = deps.patchState;
  const transport = deps.transport;
  const api =
    deps.api ||
    (transport && transport.api) ||
    (transport ? createMiniProgramApi(transport) : null);
  const getGraph = deps.getGraph;
  const resolveClanSurname = deps.resolveClanSurname;
  const resolveMediaBaseUrl = deps.resolveMediaBaseUrl;
  const onToast = deps.onToast || (() => {});
  const onLoadSubtree = deps.onLoadSubtree || (async () => {});
  const onUnauthorized =
    typeof deps.onUnauthorized === "function" ? deps.onUnauthorized : null;

  /** @type {ReturnType<typeof createPersonModalFlows> | null} */
  let modalFlows = null;

  function handleSessionUnauthorized(err) {
    if (modalFlows) {
      modalFlows.invalidateEditModal();
    }
    patchState({
      editModalVisible: false,
      editLoading: false,
      editSubmitting: false,
      addModalVisible: false,
      addSubmitting: false,
    });
    if (onUnauthorized) {
      onUnauthorized(err);
    }
  }

  const detailFlow = createPersonDetailFlow({
    state,
    patchState,
    api,
    getGraph,
    resolveClanSurname,
    resolveMediaBaseUrl,
    onToast,
    onLoadSubtree,
    onBeforeCloseDetail: () => {
      if (modalFlows) {
        modalFlows.invalidateEditModal();
      }
    },
    onUnauthorized: handleSessionUnauthorized,
  });

  const handleMutationUnauthorized = (err) => {
    detailFlow.closeDetail();
    handleSessionUnauthorized(err);
  };

  const inlineEditFlow = createPersonInlineEditFlow({
    state,
    patchState,
    api,
    getGraph,
    onToast,
    onLoadSubtree,
    detailFlow,
    onMutationUnauthorized: handleMutationUnauthorized,
  });

  modalFlows = createPersonModalFlows({
    state,
    patchState,
    api,
    getGraph,
    resolveClanSurname,
    onToast,
    onLoadSubtree,
    detailFlow,
    onMutationUnauthorized: handleMutationUnauthorized,
  });

  function resetCache() {
    detailFlow.clearCache();
    if (modalFlows) {
      modalFlows.invalidateEditModal();
    }
  }

  return {
    resetCache,
    openPersonDetail: detailFlow.openPersonDetail,
    loadDetailExtras: detailFlow.loadDetailExtras,
    retryDetailExtras: detailFlow.retryDetailExtras,
    closeDetail: detailFlow.closeDetail,
    recenterOnDetail: detailFlow.recenterOnDetail,
    ensureDetailFullPerson: detailFlow.ensureDetailFullPerson,
    openInlineEditor: inlineEditFlow.openInlineEditor,
    closeInlineEditor: inlineEditFlow.closeInlineEditor,
    updateInlineEditorField: inlineEditFlow.updateInlineEditorField,
    submitInlineEditor: inlineEditFlow.submitInlineEditor,
    openEditModal: modalFlows.openEditModal,
    closeEditModal: modalFlows.closeEditModal,
    updateEditField: modalFlows.updateEditField,
    setEditLiving: modalFlows.setEditLiving,
    submitEditPerson: modalFlows.submitEditPerson,
    openAddRelativeModal: modalFlows.openAddRelativeModal,
    openAddProgenitorModal: modalFlows.openAddProgenitorModal,
    closeAddModal: modalFlows.closeAddModal,
    selectRelativeRole: modalFlows.selectRelativeRole,
    updateAddField: modalFlows.updateAddField,
    setAddLiving: modalFlows.setAddLiving,
    submitAddPerson: modalFlows.submitAddPerson,
  };
}

module.exports = {
  SEX_LABELS,
  RELATIVE_ROLES,
  SEX_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  INLINE_EVENT_TYPE_GROUPS,
  INLINE_EVENT_TYPE_OPTIONS,
  emptyDetailVitals,
  buildDetailVitals,
  buildUnifiedBasicInfoRows,
  buildDetailPhotoRows,
  emptyEditForm,
  emptyAddForm,
  toEditForm,
  createInitialPersonEditorState,
  createPersonEditorController,
};
