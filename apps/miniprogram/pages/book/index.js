const {
  ensureMiniProgramSession,
  getActiveProjectId,
  setActiveProjectId,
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
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      this.setData({ authState: "guest", books: [], errorMsg: "" });
      return;
    }

    this.setData({ authState: "ready", loading: true, errorMsg: "" });
    try {
      const projPayload = await authedGet("/api/v1/projects");
      const projects = (projPayload && projPayload.items) || [];
      if (projects.length === 0) {
        this.setData({ activeProject: null, books: [], loading: false });
        return;
      }
      const savedId = getActiveProjectId();
      const activeProject =
        projects.find((p) => p.id === savedId) || projects[0];
      if (activeProject.id !== savedId) {
        setActiveProjectId(activeProject.id);
      }

      // 小程序只读视图仅展示已有已发布谱书版本的谱书（ADR-0099）。
      const booksPayload = await authedGet(
        `/api/v1/projects/${activeProject.id}/books`,
        { publishedOnly: "true" },
      );
      const books = (booksPayload && booksPayload.books) || [];
      this.setData({
        activeProject,
        books,
        loading: false,
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loading: false });
        return;
      }
      this.setData({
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
