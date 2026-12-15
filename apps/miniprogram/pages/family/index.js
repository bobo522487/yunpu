const {
  ensureMiniProgramSession,
  getActiveProjectId,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
  authedGet,
} = require("../../lib/session");
const { formatGenerationLabel } = require("../../lib/generated/genealogy-core/index.js");
const {
  applyPageTheme,
  subscribeThemeChange,
} = require("../../lib/theme");
const { requestOpenSelfBindWizard } = require("../../lib/self-bind-wizard");

const ROLE_LABELS = {
  owner: "所有者",
  editor: "编辑者",
  viewer: "查看者",
};

function getFamilySealChar(project) {
  if (!project) return "族";
  const surname = String(project.surname || "").trim();
  if (surname) return surname.slice(0, 1);
  const name = String(project.name || "").trim();
  return name ? name.slice(0, 1) : "族";
}

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    authState: "loading", // loading | guest | ready
    loading: false,
    errorMsg: "",

    projects: [],
    projectIndex: 0,
    activeProject: null,
    familySealChar: "族",
    myRoleLabel: "查看者",

    lineages: [],
    activeLineageId: "",
    boundPerson: null,
    bookCount: 0,
  },

  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    applyPageTheme(this, { isTabPage: true });
    this.bootstrap();
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async bootstrap() {
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      this.setData({ authState: "guest", loading: false, errorMsg: "" });
      return;
    }

    this.setData({ authState: "ready", loading: true, errorMsg: "" });
    try {
      const payload = await authedGet("/api/v1/projects");
      const projects = (payload && payload.items) || [];
      if (projects.length === 0) {
        this.setData({
          projects: [],
          activeProject: null,
          lineages: [],
          boundPerson: null,
          bookCount: 0,
          loading: false,
        });
        return;
      }

      const savedProjectId = getActiveProjectId();
      let idx = projects.findIndex((p) => p.id === savedProjectId);
      if (idx < 0) idx = 0;
      const activeProject = projects[idx];
      if (activeProject.id !== savedProjectId) {
        setActiveProjectId(activeProject.id);
      }

      this.setData({
        projects,
        projectIndex: idx,
        activeProject,
        familySealChar: getFamilySealChar(activeProject),
        myRoleLabel: ROLE_LABELS[activeProject.myRole] || "查看者",
      });

      await this.loadFamilyOverview(activeProject.id);
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loading: false });
        return;
      }
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载家族信息失败",
      });
    }
  },

  async loadFamilyOverview(projectId) {
    this.setData({ loading: true, errorMsg: "" });
    try {
      const [dirPayload, bindingPayload, booksPayload] = await Promise.all([
        authedGet(`/api/v1/projects/${projectId}/lineages`),
        authedGet(`/api/v1/projects/${projectId}/person-binding`).catch(
          () => ({ boundPerson: null }),
        ),
        authedGet(`/api/v1/projects/${projectId}/books`).catch(() => ({
          items: [],
        })),
      ]);

      const rawLineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson = (bindingPayload && bindingPayload.boundPerson) || null;
      const books = (booksPayload && (booksPayload.items || booksPayload.books)) || [];
      const savedLineageId = getActiveLineageId();
      let activeLineageId = savedLineageId;
      if (!rawLineages.some((l) => l.id === activeLineageId)) {
        if (boundPerson && boundPerson.lineageId && rawLineages.some((l) => l.id === boundPerson.lineageId)) {
          activeLineageId = boundPerson.lineageId;
        } else if (rawLineages.length > 0) {
          activeLineageId = rawLineages[0].id;
        } else {
          activeLineageId = "";
        }
      }

      const lineages = rawLineages.map((l) => ({
        ...l,
        startGenLabel: formatGenerationLabel(l.startGeneration || 1),
        isBoundLineage: Boolean(boundPerson && boundPerson.lineageId === l.id),
      }));

      this.setData({
        lineages,
        activeLineageId,
        boundPerson,
        bookCount: Array.isArray(books) ? books.length : 0,
        loading: false,
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loading: false });
        return;
      }
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载家族谱系失败",
      });
    }
  },

  onProjectChange(e) {
    const idx = Number(e.detail && e.detail.value);
    const project = this.data.projects[idx];
    if (!project) return;
    setActiveProjectId(project.id);
    setActiveLineageId("");
    this.setData({
      projectIndex: idx,
      activeProject: project,
      familySealChar: getFamilySealChar(project),
      myRoleLabel: ROLE_LABELS[project.myRole] || "查看者",
      lineages: [],
      activeLineageId: "",
      boundPerson: null,
      bookCount: 0,
    });
    this.loadFamilyOverview(project.id);
  },

  onOpenLineage(e) {
    const lineageId = e.currentTarget && e.currentTarget.dataset.id;
    if (!lineageId) return;
    setActiveLineageId(lineageId);
    this.setData({ activeLineageId: lineageId });
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onOpenMyWufu() {
    const bound = this.data.boundPerson;
    if (bound && bound.lineageId) {
      setActiveLineageId(bound.lineageId);
    } else if (this.data.activeProject && this.data.activeProject.id) {
      requestOpenSelfBindWizard((k, v) => {
        try {
          wx.setStorageSync(k, v);
        } catch (_) {
          // ignore
        }
      }, this.data.activeProject.id);
    }
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onGoToBooks() {
    wx.switchTab({ url: "/pages/book/index" });
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },
});
