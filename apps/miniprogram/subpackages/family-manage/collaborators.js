const {
  authedGet,
  authedMutate,
  clearGetCache,
  getActiveProjectId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { formatRoleLabel } = require("../../lib/role-labels");

const ROLE_ORDER = { owner: 0, editor: 1, viewer: 2 };

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    isOwner: false,
    members: [],
    busyUserId: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadCollaborators();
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

  async loadCollaborators() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const [projRes, memRes] = await Promise.all([
        authedGet(`/api/v1/projects/${projectId}`),
        authedGet(`/api/v1/projects/${projectId}/members`),
      ]);
      const project = (projRes && projRes.project) || {};
      const rawMembers = Array.isArray(memRes && memRes.items)
        ? memRes.members
        : [];
      const members = rawMembers
        .map((m) => ({
          userId: m.userId,
          displayName: m.name || m.email || "未命名成员",
          email: m.email || "",
          role: m.role || "viewer",
          roleLabel: formatRoleLabel(m.role),
        }))
        .sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9));

      this.setData({
        loading: false,
        isOwner: project.myRole === "owner",
        members,
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载协作角色失败",
      });
    }
  },

  async onToggleRole(e) {
    if (!this.data.isOwner || this.data.busyUserId) return;
    const userId = e.currentTarget && e.currentTarget.dataset.userId;
    const nextRole = e.currentTarget && e.currentTarget.dataset.nextRole;
    if (!userId || (nextRole !== "editor" && nextRole !== "viewer")) return;

    this.setData({ busyUserId: userId });
    try {
      await authedMutate(
        "PATCH",
        `/api/v1/projects/${this.data.projectId}/members/${userId}`,
        { role: nextRole },
      );
      clearGetCache();
      wx.showToast({
        title: `已设为${formatRoleLabel(nextRole)}`,
        icon: "success",
      });
      await this.loadCollaborators();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "修改角色失败",
        icon: "none",
      });
    } finally {
      this.setData({ busyUserId: "" });
    }
  },

  onRemoveMember(e) {
    if (!this.data.isOwner || this.data.busyUserId) return;
    const userId = e.currentTarget && e.currentTarget.dataset.userId;
    const name = (e.currentTarget && e.currentTarget.dataset.name) || "该成员";
    if (!userId) return;
    wx.showModal({
      title: "移除家族成员",
      content: `确定将「${name}」移出当前家族吗？移除后将无法继续访问谱系。`,
      confirmText: "确定移除",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyUserId: userId });
        try {
          await authedMutate(
            "DELETE",
            `/api/v1/projects/${this.data.projectId}/members/${userId}`,
          );
          clearGetCache();
          wx.showToast({ title: "已移除成员", icon: "success" });
          await this.loadCollaborators();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "移除失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyUserId: "" });
        }
      },
    });
  },
});
