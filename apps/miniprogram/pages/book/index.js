const {
  resolveActiveFamilyContext,
  authedGet,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    authState: "loading", // loading | guest | ready
    loading: false,
    errorMsg: "",
    activeProject: null,
    books: [],
  },

  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    applyPageTheme(this, { isTabPage: true });
    this.loadBooks();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadBooks() {
    this.setData({ loading: true, errorMsg: "" });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({
          authState: "guest",
          activeProject: null,
          books: [],
          loading: false,
          errorMsg: "",
        });
        return;
      }

      if (!ctx.activeProject) {
        this.setData({
          authState: "ready",
          activeProject: null,
          books: [],
          loading: false,
        });
        return;
      }

      // 小程序只读视图仅展示已有已发布谱书版本的谱书（ADR-0099）。
      const booksPayload = await authedGet(
        `/api/v1/projects/${ctx.activeProject.id}/books`,
        { publishedOnly: "true" },
      );
      const books = (booksPayload && booksPayload.books) || [];
      this.setData({
        authState: "ready",
        activeProject: ctx.activeProject,
        books,
        loading: false,
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({
          authState: "guest",
          activeProject: null,
          books: [],
          loading: false,
        });
        return;
      }
      this.setData({
        authState: "ready",
        loading: false,
        errorMsg: (err && err.message) || "加载谱书列表失败",
      });
    }
  },

  onOpenBook(e) {
    const { id, name } = (e.currentTarget && e.currentTarget.dataset) || {};
    if (!id || !this.data.activeProject) return;
    wx.navigateTo({
      url: `/pages/book/reader?projectId=${encodeURIComponent(
        this.data.activeProject.id,
      )}&bookId=${encodeURIComponent(id)}&bookName=${encodeURIComponent(
        name || "谱书",
      )}`,
    });
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },
});
