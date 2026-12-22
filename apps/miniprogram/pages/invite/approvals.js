const {
  authedGet,
  authedMutate,
  getActiveProjectId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { reportAppError } = require("../../lib/diagnostics");

function formatSexLabel(sex) {
  if (sex === "male") return "男性";
  if (sex === "female") return "女性";
  if (sex === "unknown") return "未知";
  return "";
}

function formatShortDate(iso) {
  if (!iso) return "";
  const raw = String(iso);
  return raw.length >= 10 ? raw.slice(0, 10) : raw;
}

function mapPendingRequest(req) {
  const p = (req && req.applicantProfile) || {};
  const metaLines = [];
  if (p.alias) metaLines.push(`别名：${p.alias}`);
  if (p.birthDate) metaLines.push(`出生：${p.birthDate}`);
  if (p.birthPlace) metaLines.push(`出生地：${p.birthPlace}`);
  if (p.education) metaLines.push(`学历：${p.education}`);
  if (p.occupation) metaLines.push(`职业：${p.occupation}`);
  if (p.currentResidence) metaLines.push(`地址：${p.currentResidence}`);
  return {
    id: req.id,
    displayName: p.displayName || req.userName || "未命名申请人",
    sexLabel: formatSexLabel(p.sex),
    createdLabel: formatShortDate(req.createdAt),
    metaLines,
    bioText: p.biography || req.note || "",
  };
}

Page({
  data: {
    themeClass: "",
    projectId: "",
    loading: true,
    errorMsg: "",
    canApprove: false,
    unboundRelatives: [],
    pendingRequests: [],
    selectedByRequest: {},
    busyRequestId: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    applyPageTheme(this);
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    this.setData({ projectId });
    this.loadOverview();
  },

  onShow() {
    applyPageTheme(this);
  },

  onUnload() {
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  async loadOverview() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const data = await authedGet(
        `/api/v1/projects/${projectId}/delegated-approvals`,
      );
      const pendingRequests = Array.isArray(data && data.pendingRequests)
        ? data.pendingRequests.map(mapPendingRequest)
        : [];
      const unboundRelatives = Array.isArray(data && data.unboundRelatives)
        ? data.unboundRelatives
        : [];

      // 若申请人姓名与某位直系近亲完全一致，自动预选以减少点击
      const selectedByRequest = {};
      for (const req of pendingRequests) {
        const exact = unboundRelatives.find(
          (r) => r.displayName === req.displayName,
        );
        if (exact) {
          selectedByRequest[req.id] = exact.personId;
        }
      }

      this.setData({
        loading: false,
        canApprove: Boolean(data && data.canApprove),
        unboundRelatives,
        pendingRequests,
        selectedByRequest,
      });
    } catch (err) {
      reportAppError("invite.approvals.load", err);
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载审批列表失败",
      });
    }
  },

  onSelectCandidate(e) {
    const requestId = e.currentTarget.dataset.requestId;
    const personId = e.currentTarget.dataset.personId;
    if (!requestId || !personId) return;
    this.setData({
      [`selectedByRequest.${requestId}`]: personId,
    });
  },

  async onApprove(e) {
    const requestId = e.currentTarget.dataset.requestId;
    const personId = this.data.selectedByRequest[requestId];
    const projectId = this.data.projectId;
    if (!projectId || !requestId || !personId || this.data.busyRequestId)
      return;

    this.setData({ busyRequestId: requestId });
    try {
      const res = await authedMutate(
        "POST",
        `/api/v1/projects/${projectId}/delegated-approvals/${requestId}/approve`,
        { personId },
      );
      const name = (res && res.displayName) || "该族人";
      wx.showToast({ title: `已绑定至${name}`, icon: "success" });
      await this.loadOverview();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "审批失败，请稍后重试",
        icon: "none",
      });
    } finally {
      this.setData({ busyRequestId: "" });
    }
  },

  onReject(e) {
    const requestId = e.currentTarget.dataset.requestId;
    const projectId = this.data.projectId;
    if (!projectId || !requestId || this.data.busyRequestId) return;

    wx.showModal({
      title: "拒绝加入申请",
      content: "确定拒绝该亲友的入谱申请吗？",
      confirmText: "确定拒绝",
      confirmColor: "#b91c1c",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyRequestId: requestId });
        try {
          await authedMutate(
            "POST",
            `/api/v1/projects/${projectId}/delegated-approvals/${requestId}/reject`,
            {},
          );
          wx.showToast({ title: "已拒绝", icon: "success" });
          await this.loadOverview();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "操作失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyRequestId: "" });
        }
      },
    });
  },
});
