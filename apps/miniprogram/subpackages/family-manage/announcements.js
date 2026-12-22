const {
  authedGet,
  authedMutate,
  clearGetCache,
  getActiveProjectId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

function formatShortDate(iso) {
  if (!iso) return "";
  const raw = String(iso);
  return raw.length >= 16 ? raw.slice(0, 16).replace("T", " ") : raw;
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    loading: true,
    errorMsg: "",
    items: [],
    editingId: "",
    title: "",
    content: "",
    isPinned: false,
    submitting: false,
    busyId: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadAnnouncements();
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

  async loadAnnouncements() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await authedGet(
        `/api/v1/projects/${projectId}/announcements`,
      );
      const raw = Array.isArray(data && data.items) ? data.items : [];
      const items = raw.map((item) => ({
        id: item.id,
        title: item.title || "",
        content: item.content || "",
        isPinned: Boolean(item.isPinned),
        createdLabel: formatShortDate(item.createdAt),
      }));
      this.setData({ loading: false, items });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载公告失败",
      });
    }
  },

  onTitleInput(e) {
    this.setData({ title: String((e.detail && e.detail.value) || "") });
  },

  onContentInput(e) {
    this.setData({ content: String((e.detail && e.detail.value) || "") });
  },

  onPinnedChange(e) {
    this.setData({ isPinned: Boolean(e.detail && e.detail.value) });
  },

  onStartEdit(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    const target = this.data.items.find((item) => item.id === id);
    if (!target) return;
    this.setData({
      editingId: target.id,
      title: target.title,
      content: target.content,
      isPinned: target.isPinned,
    });
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  onCancelEdit() {
    this.setData({
      editingId: "",
      title: "",
      content: "",
      isPinned: false,
    });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    const title = (this.data.title || "").trim();
    const content = (this.data.content || "").trim();
    if (!title || !content) {
      wx.showToast({ title: "请填写公告标题和内容", icon: "none" });
      return;
    }
    this.setData({ submitting: true });
    try {
      if (this.data.editingId) {
        await authedMutate(
          "PATCH",
          `/api/v1/projects/${this.data.projectId}/announcements/${this.data.editingId}`,
          {
            title,
            content,
            isPinned: this.data.isPinned,
          },
        );
      } else {
        await authedMutate(
          "POST",
          `/api/v1/projects/${this.data.projectId}/announcements`,
          {
            title,
            content,
            isPinned: this.data.isPinned,
            notifyWechat: true,
          },
        );
      }
      clearGetCache();
      const wasEditing = Boolean(this.data.editingId);
      this.setData({
        submitting: false,
        editingId: "",
        title: "",
        content: "",
        isPinned: false,
      });
      wx.showToast({
        title: wasEditing ? "公告已更新" : "公告已发布",
        icon: "success",
      });
      await this.loadAnnouncements();
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({
        title: (err && err.message) || "操作失败",
        icon: "none",
      });
    }
  },

  async onTogglePin(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    const pinned = Boolean(e.currentTarget && e.currentTarget.dataset.pinned);
    if (!id || this.data.busyId) return;
    this.setData({ busyId: id });
    try {
      await authedMutate(
        "PATCH",
        `/api/v1/projects/${this.data.projectId}/announcements/${id}`,
        { isPinned: !pinned },
      );
      clearGetCache();
      wx.showToast({
        title: pinned ? "已取消置顶" : "已置顶",
        icon: "success",
      });
      await this.loadAnnouncements();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "操作失败",
        icon: "none",
      });
    } finally {
      this.setData({ busyId: "" });
    }
  },

  onDelete(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    const title =
      (e.currentTarget && e.currentTarget.dataset.title) || "该公告";
    if (!id || this.data.busyId) return;
    wx.showModal({
      title: "删除公告",
      content: `确定删除「${title}」吗？`,
      confirmText: "确定删除",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: id });
        try {
          await authedMutate(
            "DELETE",
            `/api/v1/projects/${this.data.projectId}/announcements/${id}`,
          );
          clearGetCache();
          if (this.data.editingId === id) {
            this.onCancelEdit();
          }
          wx.showToast({ title: "已删除", icon: "success" });
          await this.loadAnnouncements();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "删除失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyId: "" });
        }
      },
    });
  },
});
