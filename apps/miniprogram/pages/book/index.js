const { resolveActiveFamilyContext, authedGet } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  PDF_NOT_READY_MESSAGE,
  openPublishedBookPdf,
} = require("../../lib/book-pdf-preview");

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
    bookIndex: 0,
    activeBook: null,

    openingBookId: "",
    downloadProgress: 0,
  },

  _unsubTheme: null,

  onLoad() {
    applyPageTheme(this, { isTabPage: true });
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
    const keepVisible = this.data.books.length > 0;
    this.setData({ loading: !keepVisible, errorMsg: "" });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({
          authState: "guest",
          activeProject: null,
          books: [],
          bookIndex: 0,
          activeBook: null,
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
          bookIndex: 0,
          activeBook: null,
          loading: false,
        });
        return;
      }

      // 小程序只读视图仅展示已有已发布谱书版本的谱书（ADR-0099 / ADR-0150）。
      const booksPayload = await authedGet(
        `/api/v1/projects/${ctx.activeProject.id}/books`,
        { publishedOnly: "true" },
      );
      const books = (booksPayload && booksPayload.books) || [];
      const prevBookId = this.data.activeBook && this.data.activeBook.id;
      let nextIndex = 0;
      if (prevBookId) {
        const foundIdx = books.findIndex((b) => b && b.id === prevBookId);
        if (foundIdx >= 0) nextIndex = foundIdx;
      }
      if (nextIndex >= books.length) nextIndex = 0;

      this.setData({
        authState: "ready",
        activeProject: ctx.activeProject,
        books,
        bookIndex: nextIndex,
        activeBook: books[nextIndex] || null,
        loading: false,
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({
          authState: "guest",
          activeProject: null,
          books: [],
          bookIndex: 0,
          activeBook: null,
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

  onSwiperChange(e) {
    const idx = Number(e && e.detail && e.detail.current);
    if (!Number.isFinite(idx) || idx < 0 || idx >= this.data.books.length) {
      return;
    }
    this.setData({
      bookIndex: idx,
      activeBook: this.data.books[idx] || null,
    });
  },

  onCoverTap(e) {
    const idx = Number(e && e.currentTarget && e.currentTarget.dataset.index);
    if (
      Number.isFinite(idx) &&
      idx !== this.data.bookIndex &&
      idx >= 0 &&
      idx < this.data.books.length
    ) {
      this.setData({
        bookIndex: idx,
        activeBook: this.data.books[idx] || null,
      });
      return;
    }
    this.onOpenActiveBook();
  },

  async resolveLatestPublishedEdition(projectId, book) {
    if (book && book.latestPublishedEditionId) {
      return {
        editionId: book.latestPublishedEditionId,
        hasPdf: Boolean(book.latestPublishedHasPdf),
      };
    }
    const listPayload = await authedGet(
      `/api/v1/projects/${encodeURIComponent(projectId)}/books/${encodeURIComponent(book.id)}/editions`,
      { publishedOnly: "true" },
    );
    const editions = (listPayload && listPayload.editions) || [];
    const latest = editions[0];
    if (!latest || !latest.id) return null;
    return {
      editionId: latest.id,
      hasPdf: Boolean(latest.hasPdf),
    };
  },

  async onOpenActiveBook() {
    if (this.data.openingBookId) return;
    const project = this.data.activeProject;
    const book = this.data.activeBook || this.data.books[this.data.bookIndex];
    if (!project || !project.id || !book || !book.id) return;

    this.setData({
      openingBookId: book.id,
      downloadProgress: 0,
    });

    try {
      const latest = await this.resolveLatestPublishedEdition(project.id, book);
      if (!latest) {
        wx.showModal({
          title: "暂无可读版本",
          content: "该谱书暂无已发布版本。",
          showCancel: false,
        });
        return;
      }
      if (!latest.hasPdf) {
        wx.showModal({
          title: "暂不可预览",
          content: PDF_NOT_READY_MESSAGE,
          showCancel: false,
        });
        return;
      }

      await openPublishedBookPdf({
        projectId: project.id,
        bookId: book.id,
        editionId: latest.editionId,
        myRole: project.myRole,
        onProgress: (pct) => {
          if (this.data.openingBookId === book.id) {
            this.setData({ downloadProgress: pct });
          }
        },
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({
          authState: "guest",
          activeProject: null,
          books: [],
          bookIndex: 0,
          activeBook: null,
        });
        return;
      }
      const message =
        (err && err.code === "PDF_NOT_READY"
          ? PDF_NOT_READY_MESSAGE
          : err && err.message) || "打开谱书预览失败";
      wx.showModal({
        title: "打开失败",
        content: message,
        showCancel: false,
      });
    } finally {
      this.setData({
        openingBookId: "",
        downloadProgress: 0,
      });
    }
  },

  onShareAppMessage() {
    const project = this.data.activeProject;
    const book = this.data.activeBook || this.data.books[this.data.bookIndex];
    if (project && project.id && book && book.id) {
      const bookName = book.bookName || "家族谱书";
      return {
        title: book.volumeNo ? `${bookName} · ${book.volumeNo}` : bookName,
        path: `/pages/book/reader?projectId=${encodeURIComponent(
          project.id,
        )}&bookId=${encodeURIComponent(book.id)}&bookName=${encodeURIComponent(
          bookName,
        )}`,
      };
    }
    return {
      title: (project && project.name) || "云谱 · 家族谱书",
      path: "/pages/book/index",
    };
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },
});
