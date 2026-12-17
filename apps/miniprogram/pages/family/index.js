const {
  resolveActiveFamilyContext,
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
const { requestOpenSelfBindWizard } = require("../../lib/person-binding-controller");
const { createUnifiedFamilyInvite } = require("../../lib/invite-helper");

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
    isOwner: false,
    inviteSheetVisible: false,
    inviteLoading: false,
    inviteError: "",
    inviteUrl: "",
    inviteSharePath: "",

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
    this.setData({ loading: true, errorMsg: "" });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({ authState: "guest", loading: false, errorMsg: "" });
        return;
      }

      if (!ctx.activeProject) {
        this.setData({
          authState: "ready",
          projects: [],
          activeProject: null,
          lineages: [],
          boundPerson: null,
          bookCount: 0,
          loading: false,
        });
        return;
      }

      this.setData({
        authState: "ready",
        projects: ctx.projects,
        projectIndex: ctx.projectIndex,
        activeProject: ctx.activeProject,
        familySealChar: getFamilySealChar(ctx.activeProject),
        myRoleLabel: ROLE_LABELS[ctx.activeProject.myRole] || "查看者",
        isOwner: ctx.activeProject.myRole === "owner",
      });

      await this.loadFamilyOverview(ctx.activeProject.id);
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loading: false });
        return;
      }
      this.setData({
        authState: "ready",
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
      isOwner: project.myRole === "owner",
      inviteUrl: "",
      inviteSharePath: "",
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

  async onOpenInviteSheet() {
    const project = this.data.activeProject;
    if (!project || !project.id || !this.data.isOwner) return;
    this.setData({
      inviteSheetVisible: true,
      inviteError: "",
    });
    if (this.data.inviteSharePath) return;
    this.setData({ inviteLoading: true });
    try {
      const invite = await createUnifiedFamilyInvite(project.id);
      this.setData({
        inviteLoading: false,
        inviteUrl: invite.inviteUrl,
        inviteSharePath: invite.sharePath,
      });
    } catch (err) {
      this.setData({
        inviteLoading: false,
        inviteError: (err && err.message) || "生成邀请链接失败，请稍后重试",
      });
    }
  },

  onCloseInviteSheet() {
    this.setData({ inviteSheetVisible: false });
  },

  onCopyInviteLink() {
    if (!this.data.inviteUrl) return;
    wx.setClipboardData({
      data: this.data.inviteUrl,
      success: () => {
        wx.showToast({ title: "邀请链接已复制", icon: "success" });
        this.setData({ inviteSheetVisible: false });
      },
    });
  },

  onShareAppMessage() {
    const project = this.data.activeProject;
    const name = (project && project.name) || "我的家族";
    if (this.data.inviteSharePath) {
      this.setData({ inviteSheetVisible: false });
      return {
        title: `邀请您加入「${name}」`,
        path: this.data.inviteSharePath,
      };
    }
    return {
      title: `云谱 · ${name}`,
      path: "/pages/family/index",
    };
  },

  noop() {},
});
