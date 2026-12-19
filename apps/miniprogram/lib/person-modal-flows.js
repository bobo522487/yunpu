const {
  RELATIVE_ROLES,
  buildCreateProgenitorCommand,
  buildCreateRelativeCommand,
  buildEditPersonAggregateCommand,
  emptyAddForm,
  isUnauthorizedApiError,
  toEditForm,
} = require("./generated/genealogy-core/index.js");
const { runPersonMutation } = require("./person-editor-mutation");

/**
 * 人物全量编辑弹窗与新增亲属/始祖弹窗流程（P3-1）：
 * 维护 editPersonDetail 隔离状态（editModalSeq 防跨人覆盖）与 401/409 冲突收敛。
 *
 * @param {Record<string, any>} ctx
 */
function createPersonModalFlows(ctx) {
  const {
    state,
    patchState,
    transport,
    getGraph,
    resolveClanSurname,
    onToast,
    onLoadSubtree,
    detailFlow,
    onMutationUnauthorized,
  } = ctx;

  /** @type {any} */
  let editPersonDetail = null;
  let editModalSeq = 0;

  function invalidateEditModal() {
    editModalSeq += 1;
    editPersonDetail = null;
  }

  async function openEditModal() {
    const person = state.detailPerson;
    const project = state.activeProject;
    if (!person || !project || !state.canEditDetail) return;

    editModalSeq += 1;
    const reqSeq = editModalSeq;
    editPersonDetail = null;
    patchState({
      editModalVisible: true,
      editLoading: true,
      editLoadFailed: false,
      editSubmitting: false,
      editForm: toEditForm(person),
    });

    try {
      const res = await transport.get(
        `/api/v1/projects/${project.id}/persons/${person.id}`,
      );
      if (
        reqSeq !== editModalSeq ||
        !state.editModalVisible ||
        !state.detailPerson ||
        state.detailPerson.id !== person.id
      ) {
        return;
      }
      const full =
        res && res.person && res.person.id === person.id ? res.person : null;
      if (!full) {
        throw new Error("加载最新资料失败，请关闭重试");
      }
      editPersonDetail = full;
      patchState({
        editLoading: false,
        editForm: toEditForm(full),
      });
    } catch (err) {
      if (reqSeq !== editModalSeq || !state.editModalVisible) {
        return;
      }
      editPersonDetail = null;
      if (isUnauthorizedApiError(err)) {
        patchState({
          editModalVisible: false,
          editLoading: false,
          editLoadFailed: false,
        });
        onMutationUnauthorized(err);
        onToast({
          title: (err && err.message) || "登录状态已过期，请重新登录",
          icon: "none",
        });
        return;
      }
      patchState({ editLoading: false, editLoadFailed: true });
      onToast({
        title: (err && err.message) || "加载最新资料失败，请关闭重试",
        icon: "none",
      });
    }
  }

  function closeEditModal() {
    invalidateEditModal();
    patchState({
      editModalVisible: false,
      editLoading: false,
      editSubmitting: false,
    });
  }

  function updateEditField(field, value) {
    if (!field) return;
    const nextForm = { ...state.editForm, [field]: value };
    patchState({ editForm: nextForm });
  }

  function setEditLiving(isLiving) {
    const living = Boolean(isLiving);
    const nextForm = {
      ...state.editForm,
      isLiving: living,
      deathYear: living ? "" : state.editForm.deathYear,
    };
    patchState({ editForm: nextForm });
  }

  async function submitEditPerson() {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    const detail =
      editPersonDetail &&
      state.detailPerson &&
      editPersonDetail.id === state.detailPerson.id
        ? editPersonDetail
        : null;
    if (
      !project ||
      !lineage ||
      !detail ||
      state.editLoading ||
      state.editSubmitting ||
      state.editLoadFailed
    ) {
      return;
    }

    const displayName = String(state.editForm.displayName || "").trim();
    if (!displayName) {
      onToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    await runPersonMutation({
      onStart: () => patchState({ editSubmitting: true }),
      onResetLoading: () => patchState({ editSubmitting: false }),
      onUnauthorized: (err) => {
        invalidateEditModal();
        patchState({ editModalVisible: false, editLoading: false });
        onMutationUnauthorized(err);
      },
      onConflict: () => {
        invalidateEditModal();
        detailFlow.clearCache();
        patchState({ editLoadFailed: true });
      },
      onToast,
      fallbackErrorMsg: "保存失败，请重试",
      execute: async () => {
        const cmd = buildEditPersonAggregateCommand(detail, state.editForm, {
          isViewerSelf: state.isEditingSelfOnly,
        });
        if (!cmd.ok) {
          patchState({ editSubmitting: false });
          onToast({ title: cmd.message, icon: "none" });
          return null;
        }
        await transport.mutate(
          "PUT",
          `/api/v1/projects/${project.id}/persons/${detail.id}/aggregate`,
          cmd.payload,
        );
        patchState({ editModalVisible: false, editSubmitting: false });
        onToast({ title: "资料已保存", icon: "success" });
        await onLoadSubtree(
          project.id,
          lineage,
          state.focusPersonId || detail.id,
        );
        if (getGraph().personMap[detail.id]) {
          detailFlow.openPersonDetail(detail.id);
        }
        return { ok: true };
      },
    });
  }

  function openAddRelativeModal() {
    const person = state.detailPerson;
    if (!person || !state.canAddDetailRelative) return;
    const defaultSurname = person.surname || resolveClanSurname();
    patchState({
      addModalVisible: true,
      addModalMode: "relative",
      addRelativeRole: "son",
      addSubmitting: false,
      addForm: {
        ...emptyAddForm(),
        surname: defaultSurname,
      },
    });
  }

  function openAddProgenitorModal() {
    if (!state.canAddPerson || !state.activeLineage) return;
    patchState({
      addModalVisible: true,
      addModalMode: "progenitor",
      addSubmitting: false,
      addForm: {
        ...emptyAddForm(),
        surname: resolveClanSurname(),
        isLiving: false,
        relationTitle: "始祖",
      },
    });
  }

  function closeAddModal() {
    patchState({ addModalVisible: false, addSubmitting: false });
  }

  function selectRelativeRole(role) {
    if (!role) return;
    const found = RELATIVE_ROLES.find((r) => r.key === role);
    /** @type {Record<string, any>} */
    const patch = { addRelativeRole: role };
    if (found && found.defaultSex !== "unknown") {
      patch.addForm = { ...state.addForm, sex: found.defaultSex };
    }
    patchState(patch);
  }

  function updateAddField(field, value) {
    if (!field) return;
    patchState({ addForm: { ...state.addForm, [field]: value } });
  }

  function setAddLiving(isLiving) {
    const living = Boolean(isLiving);
    patchState({
      addForm: {
        ...state.addForm,
        isLiving: living,
        deathYear: living ? "" : state.addForm.deathYear,
      },
    });
  }

  async function submitAddPerson() {
    const project = state.activeProject;
    const lineage = state.activeLineage;
    if (!project || !lineage || state.addSubmitting) return;

    const displayName = String(state.addForm.displayName || "").trim();
    if (!displayName) {
      onToast({ title: "请输入姓名", icon: "none" });
      return;
    }

    await runPersonMutation({
      onStart: () => patchState({ addSubmitting: true }),
      onResetLoading: () => patchState({ addSubmitting: false }),
      onUnauthorized: (err) => {
        closeAddModal();
        onMutationUnauthorized(err);
      },
      onToast,
      fallbackErrorMsg: "添加失败，请重试",
      execute: async () => {
        let focusId = state.focusPersonId;
        if (state.addModalMode === "progenitor") {
          const cmd = buildCreateProgenitorCommand({
            lineageId: lineage.id,
            form: state.addForm,
          });
          if (!cmd.ok) {
            patchState({ addSubmitting: false });
            onToast({ title: cmd.message, icon: "none" });
            return null;
          }
          const res = await transport.mutate(
            "POST",
            `/api/v1/projects/${project.id}/persons`,
            cmd.payload,
          );
          focusId = (res && res.person && res.person.id) || focusId;
        } else {
          const anchor = state.detailPerson;
          if (!anchor) {
            patchState({ addSubmitting: false });
            return null;
          }
          const cmd = buildCreateRelativeCommand({
            anchorPersonId: anchor.id,
            role: state.addRelativeRole,
            form: state.addForm,
            lineageId: lineage.id,
          });
          if (!cmd.ok) {
            patchState({ addSubmitting: false });
            onToast({ title: cmd.message, icon: "none" });
            return null;
          }
          await transport.mutate(
            "POST",
            `/api/v1/projects/${project.id}/relatives`,
            cmd.payload,
          );
          focusId = anchor.id;
        }

        patchState({
          addModalVisible: false,
          addSubmitting: false,
          detailVisible: false,
        });
        onToast({ title: "添加成功", icon: "success" });
        await onLoadSubtree(project.id, lineage, focusId);
        return { ok: true };
      },
    });
  }

  return {
    invalidateEditModal,
    openEditModal,
    closeEditModal,
    updateEditField,
    setEditLiving,
    submitEditPerson,
    openAddRelativeModal,
    openAddProgenitorModal,
    closeAddModal,
    selectRelativeRole,
    updateAddField,
    setAddLiving,
    submitAddPerson,
  };
}

module.exports = {
  createPersonModalFlows,
};
