const {
  resolveActiveFamilyContext,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
  authedGet,
} = require("../../lib/session");
const {
  formatGenerationLabel,
} = require("../../lib/generated/genealogy-core/index.js");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { formatRoleLabel } = require("../../lib/role-labels");
const { reportAppError } = require("../../lib/diagnostics");
const {
  canMemberInvite,
  buildInviteShareTitle,
} = require("../../lib/invite-helper");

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
    canInvite: false,
    canApprove: false,
    pendingApprovalCount: 0,
    unboundRelatives: [],
    inviteTargetName: "",
    inviteSheetVisible: false,

    lineages: [],
    activeLineageId: "",
    boundPerson: null,
    bookCount: 0,
  },

  _unsubTheme: null,
  _inviteSharePath: "",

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
        myRoleLabel: formatRoleLabel(ctx.activeProject.myRole),
        isOwner: ctx.activeProject.myRole === "owner",
        canInvite: canMemberInvite(ctx.activeProject, ctx.activeProject.myBoundPerson),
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
      const [dirResult, bindingResult, booksResult, delegatedResult] =
        await Promise.allSettled([
          authedGet(`/api/v1/projects/${projectId}/lineages`),
          authedGet(`/api/v1/projects/${projectId}/person-binding`),
          authedGet(`/api/v1/projects/${projectId}/books`),
          authedGet(`/api/v1/projects/${projectId}/delegated-approvals`),
        ]);
      if (dirResult.status === "rejected") {
        throw dirResult.reason;
      }
      const dirPayload = dirResult.value;
      let optionalFailed = false;
      /** @type {any} */
      let bindingPayload = { boundPerson: null };
      if (bindingResult.status === "fulfilled") {
        bindingPayload = bindingResult.value;
      } else {
        optionalFailed = true;
        reportAppError("family_binding", bindingResult.reason);
      }
      /** @type {any} */
      let booksPayload = { items: [] };
      if (booksResult.status === "fulfilled") {
        booksPayload = booksResult.value;
      } else {
        optionalFailed = true;
        reportAppError("family_books", booksResult.reason);
      }

      const rawLineages = (dirPayload && dirPayload.lineages) || [];
      const boundPerson =
        (bindingPayload && bindingPayload.boundPerson) || null;
      const books =
        (booksPayload && (booksPayload.items || booksPayload.books)) || [];
      /** @type {any} */
      const delegatedPayload =
        delegatedResult.status === "fulfilled" ? delegatedResult.value : null;
      const canApprove = Boolean(delegatedPayload && delegatedPayload.canApprove);
      const pendingApprovalCount = Array.isArray(
        delegatedPayload && delegatedPayload.pendingRequests,
      )
        ? delegatedPayload.pendingRequests.length
        : 0;
      const unboundRelatives = Array.isArray(
        delegatedPayload && delegatedPayload.unboundRelatives,
      )
        ? delegatedPayload.unboundRelatives.slice(0, 5)
        : [];
      const savedLineageId = getActiveLineageId();
      let activeLineageId = savedLineageId;
      if (!rawLineages.some((l) => l.id === activeLineageId)) {
        if (
          boundPerson &&
          boundPerson.lineageId &&
          rawLineages.some((l) => l.id === boundPerson.lineageId)
        ) {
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
        canInvite: canMemberInvite(this.data.activeProject, boundPerson),
        canApprove,
        pendingApprovalCount,
        unboundRelatives,
        bookCount: Array.isArray(books) ? books.length : 0,
        loading: false,
      });
      if (optionalFailed) {
        wx.showToast({ title: "部分数据加载失败", icon: "none" });
      }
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
      myRoleLabel: formatRoleLabel(project.myRole),
      isOwner: project.myRole === "owner",
      canInvite: canMemberInvite(project, project.myBoundPerson),
      canApprove: false,
      pendingApprovalCount: 0,
      unboundRelatives: [],
      inviteTargetName: "",
      inviteSheetVisible: false,
      lineages: [],
      activeLineageId: "",
      boundPerson: null,
      bookCount: 0,
    });
    this._inviteSharePath = "";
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
    }
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onGoToBooks() {
    wx.switchTab({ url: "/pages/book/index" });
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  onOpenInviteSheet() {
    const project = this.data.activeProject;
    if (!project || !project.id || !this.data.canInvite) return;
    this.setData({ inviteTargetName: "", inviteSheetVisible: true });
  },

  onInviteRelative(e) {
    const project = this.data.activeProject;
    if (!project || !project.id || !this.data.canInvite) return;
    const targetName =
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.name) ||
      "";
    this.setData({ inviteTargetName: targetName, inviteSheetVisible: true });
  },

  onGoToApprovals() {
    const project = this.data.activeProject;
    if (!project || !project.id) return;
    wx.navigateTo({
      url: `/pages/invite/approvals?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  onCloseInviteSheet() {
    if (this.data.inviteSheetVisible) {
      this.setData({ inviteSheetVisible: false });
    }
  },

  onInviteShareChange(e) {
    this._inviteSharePath = (e && e.detail && e.detail.sharePath) || "";
  },

  onShareAppMessage() {
    const project = this.data.activeProject;
    const name = (project && project.name) || "我的家族";
    if (this._inviteSharePath) {
      this.setData({ inviteSheetVisible: false });
      const inviterName = (this.data.boundPerson && this.data.boundPerson.displayName) || "";
      return {
        title: buildInviteShareTitle(name, inviterName, this.data.inviteTargetName || ""),
        path: this._inviteSharePath,
      };
    }
    return {
      title: `云谱 · ${name}`,
      path: "/pages/family/index",
    };
  },

  noop() {},
});
