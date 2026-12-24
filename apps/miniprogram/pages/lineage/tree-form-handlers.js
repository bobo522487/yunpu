const {
  canMemberInvite,
  buildInviteShareTitle,
} = require("../../lib/invite-helper");

/**
 * 谱系树页人物详情 / 内联编辑 / 新增亲属 / 编辑人物 / 邀请弹窗事件处理集合。
 * 通过对象展开混入 `Page({...})`，方法内 `this` 指向 Page 实例。
 */

const treeFormHandlers = {
  onTapPerson(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    if (!personId) return;
    this._ensureSession().openPersonDetail(personId);
  },

  onToggleDetailBasicInfo() {
    this.setData({
      detailBasicInfoExpanded: !this.data.detailBasicInfoExpanded,
    });
  },

  onToggleDetailEvents() {
    this.setData({ detailEventsExpanded: !this.data.detailEventsExpanded });
  },

  onToggleDetailFamily() {
    this.setData({ detailFamilyExpanded: !this.data.detailFamilyExpanded });
  },

  onTapFamilyMember(e) {
    const memberId = e.currentTarget && e.currentTarget.dataset.id;
    if (!memberId) return;
    const session = this._ensureSession();
    if (!session.hasPerson(memberId)) return;
    session.selectFamilyMember(memberId);
  },

  onPreviewDetailPhoto(e) {
    const current =
      e &&
      e.currentTarget &&
      e.currentTarget.dataset &&
      e.currentTarget.dataset.url;
    const urls = (this.data.detailPhotos || [])
      .map((item) => item.url)
      .filter(Boolean);
    if (current && urls.length > 0 && wx.previewImage) {
      wx.previewImage({ current, urls });
    }
  },

  onCloseDetail() {
    this._ensureSession().closeDetail();
  },

  onBindingChange() {
    const projectId =
      (this.data.activeProject && this.data.activeProject.id) || "";
    if (projectId) {
      this._ensureSession().selectProject(projectId);
    }
  },

  onRetryDetailExtras() {
    this._ensureSession().retryDetailExtras();
  },

  onRecenterOnDetail() {
    this._ensureSession().recenterOnDetail();
  },

  // ---- Web-Parity In-Place Section Editing (ADR-0093 §6) ----

  onOpenInlineEditor(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const mode = ds.mode || "";
    const itemId = ds.id || "";
    if (!mode) return;
    this._ensureSession().openInlineEditor(mode, itemId);
  },

  onCloseInlineEditor() {
    this._ensureSession().closeInlineEditor();
  },

  onInlineEditorInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateInlineEditorField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onInlineEditorPick(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateInlineEditorField(
      field,
      Number((e.detail && e.detail.value) || 0),
    );
  },

  onInlineEditorSex(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateInlineEditorField("sex", sex);
  },

  onInlineEditorLiving(e) {
    const val = e.currentTarget && e.currentTarget.dataset.living;
    this._ensureSession().updateInlineEditorField("isLiving", val === "1");
  },

  onInlineEditorEventType(e) {
    const code = e.currentTarget && e.currentTarget.dataset.code;
    if (code) {
      this._ensureSession().updateInlineEditorField("eventType", code);
    }
  },

  onSubmitInlineEditor() {
    this._ensureSession().submitInlineEditor(false);
  },

  onDeleteInlineEditor() {
    this._ensureSession().submitInlineEditor(true);
  },

  // ---- Edit Person ----

  onOpenEditModal() {
    this._ensureSession().openEditModal();
  },

  onCloseEditModal() {
    this._ensureSession().closeEditModal();
  },

  onEditFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateEditField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onEditSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateEditField("sex", sex);
  },

  onEditLivingChange(e) {
    this._ensureSession().setEditLiving(Boolean(e.detail && e.detail.value));
  },

  onSubmitEditPerson() {
    this._ensureSession().submitEditPerson();
  },

  // ---- Add Relative / Progenitor ----

  onOpenAddRelativeModal() {
    this._ensureSession().openAddRelativeModal();
  },

  onOpenAddProgenitorModal() {
    this._ensureSession().openAddProgenitorModal();
  },

  onCloseAddModal() {
    this._ensureSession().closeAddModal();
  },

  onSelectRelativeRole(e) {
    const role = e.currentTarget && e.currentTarget.dataset.role;
    this._ensureSession().selectRelativeRole(role);
  },

  onAddFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    this._ensureSession().updateAddField(
      field,
      (e.detail && e.detail.value) || "",
    );
  },

  onAddSexSelect(e) {
    const sex = e.currentTarget && e.currentTarget.dataset.sex;
    this._ensureSession().updateAddField("sex", sex);
  },

  onAddLivingChange(e) {
    this._ensureSession().setAddLiving(Boolean(e.detail && e.detail.value));
  },

  onSubmitAddPerson() {
    this._ensureSession().submitAddPerson();
  },

  onOpenPersonInviteSheet() {
    const project = this.data.activeProject;
    if (!canMemberInvite(project, this.data.boundPerson)) return;
    this.setData({ inviteSheetVisible: true });
  },

  onCloseInviteSheet() {
    if (this.data.inviteSheetVisible) {
      this.setData({ inviteSheetVisible: false });
    }
  },

  onInviteShareChange(e) {
    this._inviteSharePath = (e && e.detail && e.detail.sharePath) || "";
  },

  onShareAppMessage() {
    const project = this.data.activeProject;
    const name = (project && project.name) || "我的家族";
    if (this._inviteSharePath) {
      this.setData({ inviteSheetVisible: false });
      const inviterName =
        (this.data.boundPerson && this.data.boundPerson.displayName) || "";
      const targetName = this.data.detailDisplayName || "";
      return {
        title: buildInviteShareTitle(name, inviterName, targetName),
        path: this._inviteSharePath,
      };
    }
    return {
      title: `云谱 · ${name}`,
      path: "/pages/family/index",
    };
  },
};

module.exports = { treeFormHandlers };
