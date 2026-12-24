const {
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");
const { api } = require("../../lib/api-client");
const { getActiveProjectId, setActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    isOwner: false,
    projectName: "",
    confirmText: "",
    deleting: false,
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
      this.setData({
        loading: false,
        isOwner: resolveProjectCapabilities(p.myRole).canDeleteProject,
        projectName: p.name || "",
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载家族信息失败",
      });
    }
  },

  onConfirmInput(e) {
    this.setData({ confirmText: String((e.detail && e.detail.value) || "") });
  },

  onDeleteFamily() {
    if (
      !this.data.isOwner ||
      this.data.deleting ||
      this.data.confirmText !== this.data.projectName
    ) {
      return;
    }
    wx.showModal({
      title: "最后确认",
      content: `确定永久删除「${this.data.projectName}」及其全部世系数据吗？此操作无法撤销。`,
      confirmText: "永久删除",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ deleting: true });
        try {
          await api.deleteProject({ projectId: this.data.projectId });
          setActiveProjectId("");
          wx.showToast({ title: "家族已删除", icon: "success" });
          setTimeout(() => {
            wx.switchTab({ url: "/pages/me/index" });
          }, 500);
        } catch (err) {
          this.setData({ deleting: false });
          wx.showToast({
            title: (err && err.message) || "删除失败，请稍后重试",
            icon: "none",
          });
        }
      },
    });
  },
});
