const {
  authedGet,
  authedMutate,
  clearGetCache,
  getActiveProjectId,
} = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const { formatRoleLabel } = require("../../lib/role-labels");

const VALID_POLICIES = new Set([
  "disabled",
  "invite_only",
  "delegated_approval",
]);

function formatShortDate(iso) {
  if (!iso) return "长期有效";
  const raw = String(iso);
  return raw.length >= 10 ? raw.slice(0, 10) : raw;
}

Page({
  data: {
    themeClass: "theme-default theme-light",
    projectId: "",
    activeTab: "pending", // pending | invites | bindings
    loading: true,
    errorMsg: "",
    isOwner: false,
    projectVersion: 1,
    memberInvitePolicy: "disabled",
    pendingRequests: [],
    invites: [],
    boundMembers: [],
    latestInviteUrl: "",
    creatingInvite: false,
    busyId: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    this._unsubTheme = subscribeThemeChange(() => applyPageTheme(this));
    applyPageTheme(this);
    const projectId =
      (options && options.projectId) || getActiveProjectId() || "";
    const tab =
      options && (options.tab === "invites" || options.tab === "bindings")
        ? options.tab
        : "pending";
    this.setData({ projectId, activeTab: tab });
    this.loadAll();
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

  onSwitchTab(e) {
    const tab = e.currentTarget && e.currentTarget.dataset.tab;
    if (tab === "pending" || tab === "invites" || tab === "bindings") {
      this.setData({ activeTab: tab });
    }
  },

  async loadAll() {
    const projectId = this.data.projectId;
    if (!projectId) {
      this.setData({ loading: false, errorMsg: "未找到当前家族" });
      return;
    }
    this.setData({ loading: true, errorMsg: "" });
    try {
      const [projRes, jrRes, invRes, memRes] = await Promise.all([
        authedGet(`/api/v1/projects/${projectId}`),
        authedGet(`/api/v1/projects/${projectId}/join-requests`).catch(() => ({
          items: [],
        })),
        authedGet(`/api/v1/projects/${projectId}/invites?limit=50`).catch(
          () => ({
            items: [],
          }),
        ),
        authedGet(`/api/v1/projects/${projectId}/members`).catch(() => ({
          items: [],
        })),
      ]);

      const project = (projRes && projRes.project) || {};
      const isOwner = project.myRole === "owner";

      const rawRequests = Array.isArray(jrRes && jrRes.items)
        ? jrRes.items
        : [];
      const pendingRequests = rawRequests
        .filter((r) => r && r.status === "pending")
        .map((r) => {
          const profile = r.applicantProfile || {};
          const meta = [];
          if (profile.birthDate) meta.push(`出生：${profile.birthDate}`);
          if (profile.currentResidence) meta.push(profile.currentResidence);
          return {
            id: r.id,
            applicantName:
              profile.displayName ||
              r.userName ||
              r.userEmail ||
              "未命名申请人",
            applicantMeta: meta.join(" · "),
            note: r.note || "",
            createdLabel: formatShortDate(r.createdAt),
          };
        });

      const rawInvites = Array.isArray(invRes && invRes.items)
        ? invRes.items
        : [];
      const invites = rawInvites
        .filter((inv) => inv && inv.status === "pending")
        .map((inv) => ({
          id: inv.id,
          title:
            inv.kind === "link"
              ? "公开邀请链接"
              : `定向邀请：${inv.email || inv.phone || "亲友"}`,
          roleLabel: formatRoleLabel(inv.role),
          usageLabel:
            inv.maxUses != null
              ? `${inv.usedCount || 0}/${inv.maxUses}`
              : `${inv.usedCount || 0}/不限`,
          expiresLabel: formatShortDate(inv.expiresAt),
          inviteUrl: inv.inviteUrl || "",
        }));

      const rawMembers = Array.isArray(memRes && memRes.items)
        ? memRes.items
        : [];
      const boundMembers = rawMembers
        .filter((m) => m && m.boundPerson && m.boundPerson.displayName)
        .map((m) => ({
          userId: m.userId,
          displayName: m.name || m.email || "未命名成员",
          email: m.email || "",
          roleLabel: formatRoleLabel(m.role),
          boundPersonName: m.boundPerson.displayName,
        }));

      const policy = VALID_POLICIES.has(project.memberInvitePolicy)
        ? project.memberInvitePolicy
        : "disabled";

      this.setData({
        loading: false,
        isOwner,
        projectVersion: Number(project.version) || 1,
        memberInvitePolicy: policy,
        pendingRequests,
        invites,
        boundMembers,
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || "加载申请管理数据失败",
      });
    }
  },

  async onSelectPolicy(e) {
    if (!this.data.isOwner) {
      wx.showToast({ title: "仅所有者可修改邀请策略", icon: "none" });
      return;
    }
    const policy = e.currentTarget && e.currentTarget.dataset.policy;
    if (
      !VALID_POLICIES.has(policy) ||
      policy === this.data.memberInvitePolicy
    ) {
      return;
    }
    try {
      const res = await authedMutate(
        "PATCH",
        `/api/v1/projects/${this.data.projectId}`,
        {
          version: this.data.projectVersion,
          memberInvitePolicy: policy,
        },
      );
      clearGetCache();
      const updated = (res && res.project) || {};
      this.setData({
        memberInvitePolicy: policy,
        projectVersion: Number(updated.version) || this.data.projectVersion + 1,
      });
      wx.showToast({ title: "邀请策略已更新", icon: "success" });
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "更新失败",
        icon: "none",
      });
    }
  },

  async onCreateInviteLink() {
    if (!this.data.isOwner || this.data.creatingInvite) return;
    this.setData({ creatingInvite: true });
    try {
      const res = await authedMutate(
        "POST",
        `/api/v1/projects/${this.data.projectId}/invites`,
        {
          kind: "link",
          role: "viewer",
          requireApproval: true,
        },
      );
      clearGetCache();
      this.setData({
        creatingInvite: false,
        latestInviteUrl: (res && res.inviteUrl) || "",
      });
      wx.showToast({ title: "已生成邀请链接", icon: "success" });
      await this.loadAll();
    } catch (err) {
      this.setData({ creatingInvite: false });
      wx.showToast({
        title: (err && err.message) || "生成失败",
        icon: "none",
      });
    }
  },

  onCopyUrl(e) {
    const url = e.currentTarget && e.currentTarget.dataset.url;
    if (!url) return;
    wx.setClipboardData({
      data: url,
      success: () => {
        wx.showToast({ title: "链接已复制", icon: "success" });
      },
    });
  },

  onRevokeInvite(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    if (!id || !this.data.isOwner || this.data.busyId) return;
    wx.showModal({
      title: "撤销邀请",
      content: "撤销后该邀请链接将立即失效，确定继续吗？",
      confirmText: "确定撤销",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: id });
        try {
          await authedMutate(
            "DELETE",
            `/api/v1/projects/${this.data.projectId}/invites/${id}`,
          );
          clearGetCache();
          wx.showToast({ title: "已撤销", icon: "success" });
          await this.loadAll();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "撤销失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyId: "" });
        }
      },
    });
  },

  async onApproveRequest(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    if (!id || this.data.busyId) return;
    this.setData({ busyId: id });
    try {
      await authedMutate(
        "POST",
        `/api/v1/projects/${this.data.projectId}/join-requests/${id}/approve`,
        {},
      );
      clearGetCache();
      wx.showToast({ title: "已通过申请", icon: "success" });
      await this.loadAll();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "审批失败",
        icon: "none",
      });
    } finally {
      this.setData({ busyId: "" });
    }
  },

  onRejectRequest(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    if (!id || this.data.busyId) return;
    wx.showModal({
      title: "拒绝入族申请",
      content: "确定拒绝该申请人的加入请求吗？",
      confirmText: "确定拒绝",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: id });
        try {
          await authedMutate(
            "POST",
            `/api/v1/projects/${this.data.projectId}/join-requests/${id}/reject`,
            {},
          );
          clearGetCache();
          wx.showToast({ title: "已拒绝", icon: "success" });
          await this.loadAll();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "操作失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyId: "" });
        }
      },
    });
  },

  onUnbindMember(e) {
    const userId = e.currentTarget && e.currentTarget.dataset.userId;
    const name = (e.currentTarget && e.currentTarget.dataset.name) || "该成员";
    if (!userId || !this.data.isOwner || this.data.busyId) return;
    wx.showModal({
      title: "解除人物绑定",
      content: `确定解除「${name}」与谱系人物的绑定关系吗？`,
      confirmText: "确定解绑",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: userId });
        try {
          await authedMutate(
            "DELETE",
            `/api/v1/projects/${this.data.projectId}/members/${userId}/person-binding`,
          );
          clearGetCache();
          wx.showToast({ title: "已解除绑定", icon: "success" });
          await this.loadAll();
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || "解绑失败",
            icon: "none",
          });
        } finally {
          this.setData({ busyId: "" });
        }
      },
    });
  },
});
