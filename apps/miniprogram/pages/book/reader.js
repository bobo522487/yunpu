const { authedGet, resolveActiveFamilyContext } = require("../../lib/session");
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

const UUID_RE =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function parseBookIdFromScene(rawScene) {
  const decoded = safeDecode(rawScene).trim();
  if (!decoded) return "";
  const cleaned = decoded.startsWith("b=") ? decoded.slice(2) : decoded;
  if (/^[0-9a-fA-F]{32}$/.test(cleaned)) {
    return `${cleaned.slice(0, 8)}-${cleaned.slice(8, 12)}-${cleaned.slice(12, 16)}-${cleaned.slice(16, 20)}-${cleaned.slice(20)}`;
  }
  return UUID_RE.test(cleaned) ? cleaned : "";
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
    const bookId =
      safeDecode(options && options.bookId) ||
      parseBookIdFromScene(options && options.scene);
    const bookName = safeDecode(options && options.bookName) || "谱书阅读";
    wx.setNavigationBarTitle({ title: bookName });
    this.setData({ bookName });
    this._projectId = projectId;
    this._bookId = bookId;
    if (!bookId) {
      this.setData({ loading: false, errorMsg: "缺少谱书参数" });
      return;
    }
    if (!projectId) {
      this.resolveAndLoadByBookId(bookId);
      return;
    }
    this.loadLatestEdition(projectId, bookId);
  },

  async resolveAndLoadByBookId(bookId) {
    this.setData({ loading: true, errorMsg: "", unauthorized: false });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({
          loading: false,
          unauthorized: true,
          errorMsg: "请先登录后再扫码阅谱",
        });
        return;
      }
      const candidateIds = [];
      if (ctx.activeProject && ctx.activeProject.id) {
        candidateIds.push(ctx.activeProject.id);
      }
      if (Array.isArray(ctx.projects)) {
        for (const proj of ctx.projects) {
          if (proj && proj.id && !candidateIds.includes(proj.id)) {
            candidateIds.push(proj.id);
          }
        }
      }
      if (candidateIds.length === 0) {
        this.setData({
          loading: false,
          errorMsg: "尚未加入对应家族，无法打开该谱书",
        });
        return;
      }
      /** @type {any} */
      let lastErr = null;
      for (const candidateProjectId of candidateIds) {
        try {
          const found = await this.loadLatestEdition(
            candidateProjectId,
            bookId,
            {
              silentNotFound: candidateIds.length > 1,
            },
          );
          if (found) {
            this._projectId = candidateProjectId;
            return;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      this.setData({
        loading: false,
        unauthorized: Boolean(lastErr && lastErr.code === "UNAUTHORIZED"),
        errorMsg: (lastErr && lastErr.message) || "未找到该谱书或无权访问",
      });
    } catch (err) {
      this.setData({
        loading: false,
        unauthorized: Boolean(err && err.code === "UNAUTHORIZED"),
        errorMsg: (err && err.message) || "加载谱书失败",
      });
    }
  },

  reloadEdition() {
    if (!this._bookId) return;
    if (!this._projectId) {
      this.resolveAndLoadByBookId(this._bookId);
      return;
    }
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

  async loadLatestEdition(projectId, bookId, opts) {
    const silentNotFound = Boolean(opts && opts.silentNotFound);
    this.setData({ loading: true, errorMsg: "" });
    try {
      // 仅读取已发布的谱书版本；列表仅返回轻量摘要并按最近发布时间倒序，按需拉取首项详情 pages。
      const encodedProjectId = encodeURIComponent(projectId);
      const encodedBookId = encodeURIComponent(bookId);
      const listPayload = await authedGet(
        `/api/v1/projects/${encodedProjectId}/books/${encodedBookId}/editions`,
        { publishedOnly: "true" },
      );
      const editions = (listPayload && listPayload.editions) || [];
      if (editions.length === 0) {
        if (silentNotFound) return false;
        this._pages = [];
        this.setData({
          loading: false,
          edition: null,
          totalPages: 0,
          currentPage: null,
          tocItems: [],
        });
        return true;
      }

      const latestSummary = editions[0];
      const detailPayload = await authedGet(
        `/api/v1/projects/${encodedProjectId}/books/${encodedBookId}/editions/${encodeURIComponent(latestSummary.id)}`,
      );
      const latest = (detailPayload && detailPayload.edition) || latestSummary;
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
      return true;
    } catch (err) {
      if (silentNotFound) throw err;
      this.setData({
        loading: false,
        unauthorized: Boolean(err && err.code === "UNAUTHORIZED"),
        errorMsg: (err && err.message) || "加载谱书版本失败",
      });
      return false;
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
