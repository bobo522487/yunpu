const { authedGet } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  extractBookToc,
  normalizeCompiledPage,
} = require("../../lib/book-reader");

function safeDecode(value) {
  try {
    return decodeURIComponent(String(value || ""));
  } catch (_) {
    return String(value || "");
  }
}

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    loading: true,
    errorMsg: "",
    unauthorized: false,
    scrollTop: 0,
    bookName: "谱书阅读",
    edition: null,
    totalPages: 0,
    currentIndex: 0,
    currentPage: null,
    tocItems: [],
    tocVisible: false,
    fontSize: "md", // sm | md | lg
  },

  _pages: [],
  _projectId: "",
  _bookId: "",
  _unsubTheme: null,

  onLoad(options) {
    applyPageTheme(this, { isTabPage: false });
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: false });
    });

    const projectId = safeDecode(options && options.projectId);
    const bookId = safeDecode(options && options.bookId);
    const bookName = safeDecode(options && options.bookName) || "谱书阅读";
    wx.setNavigationBarTitle({ title: bookName });
    this.setData({ bookName });
    this._projectId = projectId;
    this._bookId = bookId;
    if (!projectId || !bookId) {
      this.setData({ loading: false, errorMsg: "缺少谱书参数" });
      return;
    }
    this.loadLatestEdition(projectId, bookId);
  },

  reloadEdition() {
    if (!this._projectId || !this._bookId) return;
    this.loadLatestEdition(this._projectId, this._bookId);
  },

  onShow() {
    applyPageTheme(this, { isTabPage: false });
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadLatestEdition(projectId, bookId) {
    this.setData({ loading: true, errorMsg: "" });
    try {
      const payload = await authedGet(
        `/api/v1/projects/${projectId}/books/${bookId}/editions`,
      );
      const editions = (payload && payload.editions) || [];
      if (editions.length === 0) {
        this._pages = [];
        this.setData({
          loading: false,
          edition: null,
          totalPages: 0,
          currentPage: null,
          tocItems: [],
        });
        return;
      }

      const latest =
        editions.find((e) => Array.isArray(e.pages) && e.pages.length > 0) ||
        editions[0];
      const rawPages = Array.isArray(latest.pages) ? latest.pages : [];
      this._pages = rawPages.map((p, idx) => normalizeCompiledPage(p, idx));
      const tocItems = extractBookToc(rawPages);

      this.setData({
        loading: false,
        edition: latest,
        totalPages: this._pages.length,
        currentIndex: 0,
        currentPage: this._pages[0] || null,
        tocItems,
      });
    } catch (err) {
      this.setData({
        loading: false,
        unauthorized: Boolean(err && err.code === "UNAUTHORIZED"),
        errorMsg: (err && err.message) || "加载谱书版次失败",
      });
    }
  },

  goToPage(index) {
    if (this._pages.length === 0) return;
    const clamped = Math.max(0, Math.min(this._pages.length - 1, index));
    this.setData({
      currentIndex: clamped,
      currentPage: this._pages[clamped],
      tocVisible: false,
      scrollTop: 0,
    });
  },

  onPrevPage() {
    if (this.data.currentIndex <= 0) return;
    this.goToPage(this.data.currentIndex - 1);
  },

  onNextPage() {
    if (this.data.currentIndex >= this.data.totalPages - 1) return;
    this.goToPage(this.data.currentIndex + 1);
  },

  onToggleToc() {
    this.setData({ tocVisible: !this.data.tocVisible });
  },

  onCloseToc() {
    this.setData({ tocVisible: false });
  },

  onSelectTocItem(e) {
    const idx = Number(e.currentTarget && e.currentTarget.dataset.index);
    if (!Number.isFinite(idx)) return;
    this.goToPage(idx);
  },

  onSelectTocEntry(e) {
    const targetPageNo = Number(
      e.currentTarget && e.currentTarget.dataset.pageno,
    );
    if (!Number.isFinite(targetPageNo) || targetPageNo <= 0) return;
    const idx = this._pages.findIndex((p) => p.pageNo === targetPageNo);
    this.goToPage(idx >= 0 ? idx : targetPageNo - 1);
  },

  onChangeFontSize(e) {
    const size = e.currentTarget && e.currentTarget.dataset.size;
    if (size === "sm" || size === "md" || size === "lg") {
      this.setData({ fontSize: size });
    }
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  noop() {},
});
