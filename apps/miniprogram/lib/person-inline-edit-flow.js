const {
  EDUCATION_LEVEL_OPTIONS,
  INLINE_BASIC_INFO_CATEGORIES,
  buildInlineEventTypeGroups,
  INLINE_EVENT_TYPE_GROUPS,
  buildDetailVitals,
  buildInlinePersonAggregateCommand,
  extractEditorDateText,
  extractEditorPlaceText,
} = require("./generated/genealogy-core/index.js");
const { runPersonMutation } = require("./person-editor-mutation");

/**
 * 人物详情六段式分区原位编辑流（ADR-0093 / P3-1）。
 *
 * @param {Record<string, any>} ctx
 */
function createPersonInlineEditFlow(ctx) {
  const {
    state,
    patchState,
    transport,
    getGraph,
    onToast,
    onLoadSubtree,
    detailFlow,
    onMutationUnauthorized,
  } = ctx;

  function flattenEventTypeGroups(groups) {
    const list =
      Array.isArray(groups) && groups.length > 0
        ? groups
        : INLINE_EVENT_TYPE_GROUPS;
    return list.flatMap((g) => (g && Array.isArray(g.options) ? g.options : []));
  }

  async function openInlineEditor(mode, itemId) {
    const targetPerson = state.detailPerson;
    if (!targetPerson || !state.canEditDetail) return;
    if (
      state.isEditingSelfOnly &&
      !["name", "gender", "birth", "biography"].includes(mode)
    ) {
      return;
    }
    /** @type {any} */
    let full = null;
    try {
      full = await detailFlow.ensureDetailFullPerson();
    } catch (err) {
      onToast({
        title: (err && err.message) || "加载最新资料失败，请重试",
        icon: "none",
      });
      return;
    }
    if (
      !full ||
      !state.detailVisible ||
      !state.detailPerson ||
      state.detailPerson.id !== targetPerson.id
    ) {
      return;
    }
    const vitals = buildDetailVitals(state.detailPerson, full);
    let title = "编辑资料";
    let canDelete = false;
    let form = {};
    let eventTypeGroups = INLINE_EVENT_TYPE_GROUPS;

    if (mode === "name") {
      title = "编辑姓名";
      form = {
        displayName: full.displayName || "",
        surname: full.surname || "",
        generationWord: full.generationWord || "",
        relationTitle: full.relationTitle || "",
      };
    } else if (mode === "gender") {
      title = "编辑性别";
      form = { sex: full.sex || "unknown" };
    } else if (mode === "birth") {
      title = vitals.birth.hasValue ? "编辑出生信息" : "添加出生信息";
      form = {
        eventId: vitals.birth.eventId,
        dateText: vitals.birth.rawDate,
        placeText: vitals.birth.rawPlace,
        descText: vitals.birth.rawDesc,
      };
    } else if (mode === "death") {
      title = vitals.isLiving ? "编辑在世状态" : "编辑死亡信息";
      form = {
        isLiving: vitals.isLiving,
        eventId: vitals.death.eventId,
        dateText: vitals.death.rawDate,
        placeText: vitals.death.rawPlace,
        descText: vitals.death.rawDesc,
      };
    } else if (mode === "burial") {
      title = vitals.burial.hasValue ? "编辑安葬信息" : "添加安葬信息";
      canDelete = Boolean(vitals.burial.eventId);
      form = {
        eventId: vitals.burial.eventId,
        dateText: vitals.burial.rawDate,
        placeText: vitals.burial.rawPlace,
        descText: vitals.burial.rawDesc,
      };
    } else if (mode === "basicInfo") {
      const existing = itemId
        ? (state.detailBasicInfo || []).find((r) => r.id === itemId)
        : null;
      if (existing) {
        title = `编辑${existing.label}`;
        canDelete = Boolean(existing.rawId);
        const catKey =
          existing.kind === "name"
            ? `name:${existing.rawKind}`
            : `attr:${existing.rawKind}`;
        const catIdx = Math.max(
          0,
          INLINE_BASIC_INFO_CATEGORIES.findIndex((c) => c.key === catKey),
        );
        form = {
          rawId: existing.rawId,
          group: existing.kind,
          code: existing.rawKind,
          categoryIndex: catIdx,
          customLabel: existing.rawKind === "custom" ? existing.rawLabel : "",
          value: existing.value || "",
        };
      } else {
        title = "添加基本资料";
        const first = INLINE_BASIC_INFO_CATEGORIES[0];
        form = {
          rawId: "",
          group: first.group,
          code: first.code,
          categoryIndex: 0,
          customLabel: "",
          value: "",
        };
      }
    } else if (mode === "event") {
      const rawEvents = Array.isArray(full.events) ? full.events : [];
      const existing = itemId
        ? rawEvents.find((e) => e && e.id === itemId)
        : null;
      eventTypeGroups = buildInlineEventTypeGroups(existing ? existing.type : null);
      const flatOptions = flattenEventTypeGroups(eventTypeGroups);
      if (existing) {
        title = "编辑事件";
        canDelete = true;
        const typeIdx = Math.max(
          0,
          flatOptions.findIndex((o) => o.code === existing.type),
        );
        form = {
          eventId: existing.id,
          eventType: existing.type || "other",
          eventTypeIndex: typeIdx,
          dateText: extractEditorDateText(existing),
          placeText: extractEditorPlaceText(existing),
          descText: String(existing.description || "").trim(),
        };
      } else {
        title = "添加事件";
        form = {
          eventId: "",
          eventType: "career",
          eventTypeIndex: Math.max(
            0,
            flatOptions.findIndex((o) => o.code === "career"),
          ),
          dateText: "",
          placeText: "",
          descText: "",
        };
      }
    } else if (mode === "biography") {
      title = "编辑传记";
      form = { biography: full.biography || "" };
    } else {
      return;
    }

    patchState({
      inlineEditorVisible: true,
      inlineEditorMode: mode,
      inlineEditorTitle: title,
      inlineEditorCanDelete: canDelete,
      inlineEditorSubmitting: false,
      inlineEditorForm: form,
      inlineEventTypeGroups: eventTypeGroups,
    });
  }

  function closeInlineEditor() {
    patchState({
      inlineEditorVisible: false,
      inlineEditorMode: "",
      inlineEditorTitle: "",
      inlineEditorCanDelete: false,
      inlineEditorSubmitting: false,
      inlineEditorForm: {},
    });
  }

  function updateInlineEditorField(field, value) {
    if (!field) return;
    const next = { ...state.inlineEditorForm, [field]: value };
    if (field === "categoryIndex") {
      const cat =
        INLINE_BASIC_INFO_CATEGORIES[Number(value)] ||
        INLINE_BASIC_INFO_CATEGORIES[0];
      next.group = cat.group;
      next.code = cat.code;
    } else if (field === "eventType") {
      const flatOptions = flattenEventTypeGroups(state.inlineEventTypeGroups);
      const idx = flatOptions.findIndex((o) => o.code === value);
      next.eventType = String(value || "other");
      if (idx >= 0) next.eventTypeIndex = idx;
    } else if (field === "eventTypeIndex") {
      const flatOptions = flattenEventTypeGroups(state.inlineEventTypeGroups);
      const opt = flatOptions[Number(value)] || flatOptions[0];
      if (opt) next.eventType = opt.code;
    }
    patchState({ inlineEditorForm: next });
  }

  async function submitInlineEditor(isDelete) {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    const person = state.detailPerson;
    if (!project || !lineage || !person || state.inlineEditorSubmitting) return;

    const result = await runPersonMutation({
      onStart: () => patchState({ inlineEditorSubmitting: true }),
      onResetLoading: () => patchState({ inlineEditorSubmitting: false }),
      onUnauthorized: (err) => {
        closeInlineEditor();
        onMutationUnauthorized(err);
      },
      onConflict: () => {
        detailFlow.clearCache();
        closeInlineEditor();
        if (state.detailVisible) {
          void detailFlow.loadDetailExtras(person.id);
        }
      },
      onToast,
      fallbackErrorMsg: "操作失败，请重试",
      execute: async () => {
        const full = await detailFlow.ensureDetailFullPerson();
        if (!full || !state.detailVisible) {
          closeInlineEditor();
          return { aborted: true };
        }
        const cmd = buildInlinePersonAggregateCommand(
          full,
          state.inlineEditorMode,
          state.inlineEditorForm,
          {
            isViewerSelf: state.isEditingSelfOnly,
            isDelete: Boolean(isDelete),
          },
        );
        if (!cmd.ok) {
          patchState({ inlineEditorSubmitting: false });
          onToast({ title: cmd.message, icon: "none" });
          return { aborted: true };
        }
        if (cmd.payload === null) {
          closeInlineEditor();
          return { aborted: true };
        }
        await transport.mutate(
          "PUT",
          `/api/v1/projects/${project.id}/persons/${person.id}/aggregate`,
          cmd.payload,
        );
        closeInlineEditor();
        onToast({ title: isDelete ? "已删除" : "已保存", icon: "success" });
        await onLoadSubtree(
          project.id,
          lineage,
          state.focusPersonId || person.id,
        );
        if (getGraph().personMap[person.id]) {
          detailFlow.openPersonDetail(person.id);
        }
        return { ok: true };
      },
    });
    void result;
  }

  return {
    openInlineEditor,
    closeInlineEditor,
    updateInlineEditorField,
    submitInlineEditor,
  };
}

module.exports = {
  createPersonInlineEditFlow,
};
