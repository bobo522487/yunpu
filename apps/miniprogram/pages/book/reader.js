const { authedGet, resolveActiveFamilyContext } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  PDF_NOT_READY_MESSAGE,
  openPublishedBookPdf,
} = require("../../lib/book-pdf-preview");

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
    opening: false,
    downloadProgress: 0,
    errorMsg: "",
    unauthorized: false,

    bookName: "谱书预览",
    project: null,
    book: null,
    editionId: "",
  },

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
    const bookName = safeDecode(options && options.bookName) || "谱书预览";
    wx.setNavigationBarTitle({ title: bookName });
    this.setData({ bookName });
    this._projectId = projectId;
    this._bookId = bookId;

    if (!bookId) {
      this.setData({ loading: false, errorMsg: "缺少谱书参数" });
      return;
    }
    this.bootstrapAndOpen(projectId, bookId);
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

  async bootstrapAndOpen(explicitProjectId, bookId) {
    this.setData({
      loading: true,
      opening: false,
      downloadProgress: 0,
      errorMsg: "",
      unauthorized: false,
    });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({
          loading: false,
          unauthorized: true,
          errorMsg: "请先登录后再预览谱书",
        });
        return;
      }

      /** @type {Array<Record<string, any>>} */
      const candidateProjects = [];
      const pushProject = (proj) => {
        if (!proj || !proj.id) return;
        if (candidateProjects.some((p) => p.id === proj.id)) return;
        candidateProjects.push(proj);
      };

      if (explicitProjectId) {
        const matched =
          (Array.isArray(ctx.projects) &&
            ctx.projects.find((p) => p && p.id === explicitProjectId)) ||
          (ctx.activeProject && ctx.activeProject.id === explicitProjectId
            ? ctx.activeProject
            : null);
        pushProject(
          matched || { id: explicitProjectId, name: "", myRole: "viewer" },
        );
      }
      if (ctx.activeProject) pushProject(ctx.activeProject);
      if (Array.isArray(ctx.projects)) {
        for (let i = 0; i < ctx.projects.length; i += 1) {
          pushProject(ctx.projects[i]);
        }
      }

      if (candidateProjects.length === 0) {
        this.setData({
          loading: false,
          errorMsg: "尚未加入对应家族，无法打开该谱书",
        });
        return;
      }

      /** @type {any} */
      let lastErr = null;
      for (let i = 0; i < candidateProjects.length; i += 1) {
        const proj = candidateProjects[i];
        try {
          const encodedProjectId = encodeURIComponent(proj.id);
          const encodedBookId = encodeURIComponent(bookId);
          const [bookPayload, editionsPayload] = await Promise.all([
            authedGet(
              `/api/v1/projects/${encodedProjectId}/books/${encodedBookId}`,
            ),
            authedGet(
              `/api/v1/projects/${encodedProjectId}/books/${encodedBookId}/editions`,
              { publishedOnly: "true" },
            ),
          ]);
          const book = (bookPayload && bookPayload.book) || null;
          const editions = (editionsPayload && editionsPayload.editions) || [];
          const latest = editions[0];
          if (!book) continue;
          if (!latest || !latest.id) {
            this.setData({
              loading: false,
              project: proj,
              book,
              bookName: book.bookName || this.data.bookName,
              errorMsg: "该谱书暂无已发布版本",
            });
            return;
          }
          if (!latest.hasPdf) {
            this.setData({
              loading: false,
              project: proj,
              book,
              editionId: latest.id,
              bookName: book.bookName || this.data.bookName,
              errorMsg: PDF_NOT_READY_MESSAGE,
            });
            return;
          }

          this._projectId = proj.id;
          const title = book.bookName || this.data.bookName;
          wx.setNavigationBarTitle({ title });
          this.setData({
            loading: false,
            project: proj,
            book,
            bookName: title,
            editionId: latest.id,
          });
          await this.openCurrentPdf();
          return;
        } catch (err) {
          lastErr = err;
          if (err && err.code === "UNAUTHORIZED") break;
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

  async openCurrentPdf() {
    if (this.data.opening) return;
    const project = this.data.project;
    const book = this.data.book;
    const editionId = this.data.editionId;
    if (!project || !project.id || !book || !book.id || !editionId) {
      if (this._bookId) {
        await this.bootstrapAndOpen(this._projectId, this._bookId);
      }
      return;
    }

    this.setData({ opening: true, downloadProgress: 0, errorMsg: "" });
    try {
      await openPublishedBookPdf({
        projectId: project.id,
        bookId: book.id,
        editionId,
        myRole: project.myRole,
        onProgress: (pct) => {
          this.setData({ downloadProgress: pct });
        },
      });
    } catch (err) {
      this.setData({
        unauthorized: Boolean(err && err.code === "UNAUTHORIZED"),
        errorMsg:
          (err && err.code === "PDF_NOT_READY"
            ? PDF_NOT_READY_MESSAGE
            : err && err.message) || "打开谱书预览失败",
      });
    } finally {
      this.setData({ opening: false, downloadProgress: 0 });
    }
  },

  onRetry() {
    if (this.data.editionId && this.data.book && this.data.project) {
      this.openCurrentPdf();
      return;
    }
    if (this._bookId) {
      this.bootstrapAndOpen(this._projectId, this._bookId);
    }
  },

  onBackToShelf() {
    wx.switchTab({ url: "/pages/book/index" });
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  onShareAppMessage() {
    const projectId =
      this._projectId || (this.data.project && this.data.project.id) || "";
    const bookId = this._bookId || (this.data.book && this.data.book.id) || "";
    const bookName = this.data.bookName || "家族谱书";
    return {
      title: bookName,
      path: `/pages/book/reader?projectId=${encodeURIComponent(
        projectId,
      )}&bookId=${encodeURIComponent(bookId)}&bookName=${encodeURIComponent(
        bookName,
      )}`,
    };
  },
});
