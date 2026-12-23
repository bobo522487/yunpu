const { api } = require("../../lib/api-client");
const { getActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  formatRoleLabel,
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    saving: false,
    canEdit: false,
    version: 1,
    roleLabel: "",
    name: "",
    surname: "",
    hallName: "",
    originText: "",
    description: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadProject();
  },

  onShow() {
    applyPageTheme(this);
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadProject() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await api.getProject({ projectId });
      const p = (data && data.project) || {};
      const caps = resolveProjectCapabilities(p.myRole);
      this.setData({
        loading: false,
        canEdit: caps.canEditFamilyInfo,
        version: Number(p.version) || 1,
        roleLabel: formatRoleLabel(p.myRole),
        name: p.name || "",
        surname: p.surname || "",
        hallName: p.hallName || "",
        originText: p.originText || "",
        description: p.description || "",
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载家族信息失败",
      });
    }
  },

  onFieldInput(e) {
    const field = e.currentTarget && e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [field]: String((e.detail && e.detail.value) || "") });
  },

  async onSave() {
    if (!this.data.canEdit) {
      wx.showToast({ title: "仅所有者或管理者可修改", icon: "none" });
      return;
    }
    if (this.data.saving) return;
    const trimmedName = (this.data.name || "").trim();
    if (!trimmedName) {
      wx.showToast({ title: "请输入家族名称", icon: "none" });
      return;
    }
    this.setData({ saving: true });
    try {
      const res = await api.updateProject(
        { projectId: this.data.projectId },
        {
          version: this.data.version,
          name: trimmedName,
          surname: (this.data.surname || "").trim() || null,
          hallName: (this.data.hallName || "").trim() || null,
          originText: (this.data.originText || "").trim() || null,
          description: (this.data.description || "").trim() || null,
        },
      );
      const updated = (res && res.project) || {};
      this.setData({
        saving: false,
        version: Number(updated.version) || this.data.version + 1,
      });
      wx.showToast({ title: "已保存", icon: "success" });
    } catch (err) {
      this.setData({ saving: false });
      wx.showToast({
        title: (err && err.message) || "保存失败，请稍后重试",
        icon: "none",
      });
    }
  },
});
