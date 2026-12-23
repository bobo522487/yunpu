const {
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");
const { api } = require("../../lib/api-client");
const {
  resolveActiveFamilyContext,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { reportAppError } = require("../../lib/diagnostics");
const {
  canMemberInvite,
  buildInviteShareTitle,
} = require("../../lib/invite-helper");

const HOME_UPDATES_LIMIT = 6;

function formatUpdateTimeBadge(item) {
  if (!item) return "";
  if (typeof item.daysUntil === "number") {
    if (item.daysUntil === 0) return "今天";
    if (item.daysUntil === 1) return "明天";
    return `${item.daysUntil}天后`;
  }
  const iso = item.occurredAt;
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 5) return "刚刚";
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}天前`;
  const d = new Date(ts + 8 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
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

    isOwner: false,
    canInvite: false,
    canApprove: false,
    pendingApprovalCount: 0,
    unboundRelatives: [],
    latestUpdates: [],
    inviteSheetVisible: false,

    activeLineageId: "",
    boundPerson: null,
  },

  _unsubTheme: null,
  _inviteSharePath: "",
  _inviteTargetName: "",
  _overviewReqSeq: 0,

  onLoad() {
    applyPageTheme(this, { isTabPage: true });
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
          projectIndex: 0,
          activeProject: null,
          boundPerson: null,
          activeLineageId: "",
          canInvite: false,
          canApprove: false,
          pendingApprovalCount: 0,
          unboundRelatives: [],
          latestUpdates: [],
          loading: false,
        });
        return;
      }

      this.setData({
        authState: "ready",
        projects: ctx.projects,
        projectIndex: ctx.projectIndex,
        activeProject: ctx.activeProject,
        isOwner: resolveProjectCapabilities(ctx.activeProject.myRole).isOwner,
        canInvite: canMemberInvite(
          ctx.activeProject,
          ctx.activeProject.myBoundPerson,
        ),
        loading: false,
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
    const seq = (this._overviewReqSeq || 0) + 1;
    this._overviewReqSeq = seq;
    try {
      const [dirResult, bindingResult, delegatedResult, remindersResult] =
        await Promise.allSettled([
          api.listLineages({ projectId }),
          api.getPersonBinding({ projectId }),
          api.getDelegatedApprovals({ projectId }),
          api.listReminders({ projectId }, { windowDays: 15 }),
        ]);
      if (seq !== this._overviewReqSeq) return;

      const rawLineages =
        dirResult.status === "fulfilled" &&
        dirResult.value &&
        Array.isArray(dirResult.value.lineages)
          ? dirResult.value.lineages
          : [];
      if (dirResult.status === "rejected") {
        reportAppError("family_lineages", dirResult.reason);
      }

      /** @type {any} */
      let bindingPayload = { boundPerson: null };
      if (bindingResult.status === "fulfilled") {
        bindingPayload = bindingResult.value;
      } else {
        reportAppError("family_binding", bindingResult.reason);
      }
      const boundPerson =
        (bindingPayload && bindingPayload.boundPerson) || null;

      /** @type {any} */
      const delegatedPayload =
        delegatedResult.status === "fulfilled" ? delegatedResult.value : null;
      const canApprove = Boolean(
        delegatedPayload && delegatedPayload.canApprove,
      );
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
      /** @type {any} */
      const remindersPayload =
        remindersResult.status === "fulfilled" ? remindersResult.value : null;
      if (remindersResult.status === "rejected") {
        reportAppError("family_reminders", remindersResult.reason);
      }
      const rawLatest = Array.isArray(
        remindersPayload && remindersPayload.latestUpdates,
      )
        ? remindersPayload.latestUpdates
        : [];
      const latestUpdates = rawLatest
        .slice(0, HOME_UPDATES_LIMIT)
        .map((item) => ({
          ...item,
          timeBadge: formatUpdateTimeBadge(item),
        }));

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

      this.setData({
        activeLineageId,
        boundPerson,
        canInvite: canMemberInvite(this.data.activeProject, boundPerson),
        canApprove,
        pendingApprovalCount,
        unboundRelatives,
        latestUpdates,
      });
    } catch (err) {
      if (seq !== this._overviewReqSeq) return;
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", loading: false });
        return;
      }
      reportAppError("family_overview", err);
    }
  },

  _switchToProjectIndex(idx) {
    const project = this.data.projects[idx];
    if (!project || idx === this.data.projectIndex) return;
    setActiveProjectId(project.id);
    setActiveLineageId("");
    this._inviteSharePath = "";
    this._inviteTargetName = "";
    this.setData({
      projectIndex: idx,
      activeProject: project,
      isOwner: resolveProjectCapabilities(project.myRole).isOwner,
      canInvite: canMemberInvite(project, project.myBoundPerson),
      canApprove: false,
      pendingApprovalCount: 0,
      unboundRelatives: [],
      latestUpdates: [],
      inviteSheetVisible: false,
      activeLineageId: "",
      boundPerson: null,
    });
    this.loadFamilyOverview(project.id);
  },

  onSwiperChange(e) {
    const idx = Number(e && e.detail && e.detail.current);
    if (!Number.isInteger(idx)) return;
    this._switchToProjectIndex(idx);
  },

  onCoverTap(e) {
    const idx = Number(
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.index
        : this.data.projectIndex,
    );
    if (
      this.data.projects.length > 1 &&
      Number.isInteger(idx) &&
      idx !== this.data.projectIndex
    ) {
      this._switchToProjectIndex(idx);
      return;
    }
    this.onOpenActiveFamily();
  },

  onOpenActiveFamily() {
    const bound = this.data.boundPerson;
    if (bound && bound.lineageId) {
      setActiveLineageId(bound.lineageId);
    } else if (this.data.activeLineageId) {
      setActiveLineageId(this.data.activeLineageId);
    }
    wx.switchTab({ url: "/pages/lineage/tree" });
  },

  onGoToMe() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  onOpenInviteSheet() {
    const project = this.data.activeProject;
    if (!project || !project.id || !this.data.canInvite) return;
    this._inviteTargetName = "";
    this.setData({ inviteSheetVisible: true });
  },

  onGoToApprovals() {
    const project = this.data.activeProject;
    if (!project || !project.id) return;
    wx.navigateTo({
      url: `/pages/invite/approvals?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  onGoToCalendar() {
    const project = this.data.activeProject;
    if (!project || !project.id) return;
    wx.navigateTo({
      url: `/pages/family/calendar?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  onTapLatestUpdate(e) {
    const idx = Number(
      e && e.currentTarget && e.currentTarget.dataset
        ? e.currentTarget.dataset.index
        : -1,
    );
    const item = this.data.latestUpdates[idx];
    if (!item) return;

    if (item.targetKind === "announcement") {
      wx.showModal({
        title: item.title || "家族公告",
        content: item.announcementContent || item.summary || "",
        showCancel: false,
        confirmText: "知道了",
      });
      return;
    }

    if (item.targetKind === "book" || item.targetKind === "article") {
      wx.switchTab({ url: "/pages/book/index" });
      return;
    }

    if (item.targetKind === "person") {
      if (item.lineageId) {
        setActiveLineageId(item.lineageId);
      }
      wx.switchTab({ url: "/pages/lineage/tree" });
      return;
    }

    this.onGoToCalendar();
  },

  onCloseInviteSheet() {
    if (this.data.inviteSheetVisible) {
      this.setData({ inviteSheetVisible: false });
    }
  },

  onInviteShareChange(e) {
    this._inviteSharePath = (e && e.detail && e.detail.sharePath) || "";
  },

  onInviteTargetChange(e) {
    this._inviteTargetName = (e && e.detail && e.detail.targetName) || "";
  },

  onShareAppMessage(res) {
    const project = this.data.activeProject;
    const name = (project && project.name) || "我的家族";
    if (this._inviteSharePath) {
      this.setData({ inviteSheetVisible: false });
      const inviterName =
        (this.data.boundPerson && this.data.boundPerson.displayName) || "";
      const btnTargetName =
        (res && res.target && res.target.dataset && res.target.dataset.name) ||
        "";
      const targetName = btnTargetName || this._inviteTargetName || "";
      this._inviteTargetName = "";
      return {
        title: buildInviteShareTitle(name, inviterName, targetName),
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
