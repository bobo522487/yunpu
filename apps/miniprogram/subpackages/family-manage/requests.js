const { api } = require("../../lib/api-client");
const { getActiveProjectId } = require("../../lib/session");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");
const {
  formatRoleLabel,
  resolveProjectCapabilities,
} = require("../../lib/generated/genealogy-core/index.js");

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
    pendingBindingRequests: [],
    invites: [],
    boundMembers: [],
    unboundMembers: [],
    bindModalVisible: false,
    bindTargetUser: null,
    bindQuery: "",
    bindCandidates: [],
    bindSearching: false,
    boundPersonIdSet: {},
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
      /** @type {any} */
      let bindingRequestErr = null;
      const [projRes, jrRes, brRes, invRes, memRes] = await Promise.all([
        api.getProject({ projectId }),
        api.listJoinRequests({ projectId }).catch(() => ({
          items: [],
        })),
        api.listPersonBindingRequests({ projectId }).catch((err) => {
          bindingRequestErr = err;
          return { items: [] };
        }),
        api.listInvites({ projectId }, { limit: 50 }).catch(() => ({
          items: [],
        })),
        api.listProjectMembers({ projectId }).catch(() => ({
          items: [],
        })),
      ]);

      const project = (projRes && projRes.project) || {};
      const caps = resolveProjectCapabilities(project.myRole);
      const isOwner = caps.canManageMembers;
      if (isOwner && bindingRequestErr) {
        wx.showToast({
          title:
            (bindingRequestErr && bindingRequestErr.message) ||
            "加载绑定申请失败",
          icon: "none",
        });
      }

      const rawRequests = Array.isArray(jrRes && jrRes.items)
        ? jrRes.items
        : [];
      const pendingRequests = rawRequests
        .filter((r) => r && r.status === "pending")
        .map((r) => {
          const profile = r.applicantProfile;
          const meta = [];
          if (profile && profile.birthDate) {
            meta.push(`出生：${profile.birthDate}`);
          }
          if (profile && profile.currentResidence) {
            meta.push(profile.currentResidence);
          }
          return {
            id: r.id,
            applicantName:
              (profile && profile.displayName) ||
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
          inviteUrl: "",
        }));

      const rawBindingRequests = Array.isArray(brRes && brRes.items)
        ? brRes.items
        : [];
      const pendingBindingRequests = rawBindingRequests.map((r) => ({
        id: r.id,
        userName: r.userName || r.userPhone || r.userEmail || "未命名成员",
        contact: r.userPhone || r.userEmail || "",
        personName: r.personName || "未命名人物",
        lineageName: r.lineageName || "",
        meta: [
          r.generationWord ? `${r.generationWord}字辈` : "",
          r.birthYear ? `${r.birthYear}年生` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      }));

      const rawMembers = Array.isArray(memRes && memRes.items)
        ? memRes.items
        : [];
      const boundPersonIdSet = {};
      const boundMembers = [];
      const unboundMembers = [];
      rawMembers.forEach((m) => {
        if (!m) return;
        const base = {
          userId: m.userId,
          displayName: m.name || m.email || "未命名成员",
          email: m.email || m.phoneNumber || "",
          roleLabel: formatRoleLabel(m.role),
        };
        if (m.boundPerson && m.boundPerson.displayName) {
          boundPersonIdSet[m.boundPerson.personId] = true;
          boundMembers.push({
            ...base,
            boundPersonName: m.boundPerson.displayName,
            lineageName: m.boundPerson.lineageName || "",
          });
        } else {
          unboundMembers.push(base);
        }
      });

      const policy =
        project.memberInvitePolicy &&
        VALID_POLICIES.has(project.memberInvitePolicy)
          ? project.memberInvitePolicy
          : "disabled";

      this.setData({
        loading: false,
        isOwner,
        projectVersion: Number(project.version) || 1,
        memberInvitePolicy: policy,
        pendingRequests,
        pendingBindingRequests,
        invites,
        boundMembers,
        unboundMembers,
        boundPersonIdSet,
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
      wx.showToast({ title: "仅所有者或管理者可修改邀请策略", icon: "none" });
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
      const res = await api.updateProject(
        { projectId: this.data.projectId },
        {
          version: this.data.projectVersion,
          memberInvitePolicy: policy,
        },
      );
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
      const res = await api.createInvite(
        { projectId: this.data.projectId },
        {
          kind: "link",
          role: "viewer",
          requireApproval: true,
        },
      );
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
          await api.revokeInvite({
            projectId: this.data.projectId,
            inviteId: id,
          });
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
      await api.approveJoinRequest(
        { projectId: this.data.projectId, requestId: id },
        {},
      );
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
          await api.rejectJoinRequest({
            projectId: this.data.projectId,
            requestId: id,
          });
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

  async onApproveBindingRequest(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    if (!id || this.data.busyId) return;
    this.setData({ busyId: id });
    try {
      await api.approvePersonBindingRequest({
        projectId: this.data.projectId,
        requestId: id,
      });
      wx.showToast({ title: "已通过", icon: "success" });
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

  onRejectBindingRequest(e) {
    const id = e.currentTarget && e.currentTarget.dataset.id;
    if (!id || this.data.busyId) return;
    this.setData({ busyId: id });
    api
      .rejectPersonBindingRequest(
        {
          projectId: this.data.projectId,
          requestId: id,
        },
        {},
      )
      .then(() => {
        wx.showToast({ title: "已拒绝", icon: "success" });
        return this.loadAll();
      })
      .catch((err) => {
        wx.showToast({
          title: (err && err.message) || "操作失败",
          icon: "none",
        });
      })
      .finally(() => {
        this.setData({ busyId: "" });
      });
  },

  onOpenBindModal(e) {
    const ds = (e.currentTarget && e.currentTarget.dataset) || {};
    if (!ds.userId || !this.data.isOwner) return;
    this.setData({
      bindModalVisible: true,
      bindTargetUser: { userId: ds.userId, name: ds.name || "该成员" },
      bindQuery: "",
      bindCandidates: [],
    });
    this._searchBindCandidates("");
  },

  onCloseBindModal() {
    this.setData({
      bindModalVisible: false,
      bindTargetUser: null,
      bindQuery: "",
      bindCandidates: [],
    });
  },

  onBindQueryInput(e) {
    const value = (e.detail && e.detail.value) || "";
    this.setData({ bindQuery: value });
    this._searchBindCandidates(value.trim());
  },

  async _searchBindCandidates(q) {
    this.setData({ bindSearching: true });
    try {
      const params = { projectId: this.data.projectId };
      const query = q ? { q, limit: 30 } : { limit: 30 };
      const res = await api.listPersons(params, query);
      const list = Array.isArray(res && res.persons) ? res.persons : [];
      const taken = this.data.boundPersonIdSet || {};
      const candidates = list
        .filter((p) => p && p.isLiving && !p.mergedIntoId && !taken[p.id])
        .map((p) => ({
          id: p.id,
          displayName: p.displayName || "未命名人物",
          lineageName: p.lineageName || "",
          meta: [
            p.generationWord ? `${p.generationWord}字辈` : "",
            p.birthYear ? `${p.birthYear}年生` : "",
          ]
            .filter(Boolean)
            .join(" · "),
        }));
      this.setData({ bindCandidates: candidates, bindSearching: false });
    } catch (err) {
      this.setData({ bindCandidates: [], bindSearching: false });
      wx.showToast({
        title: (err && err.message) || "加载族人列表失败",
        icon: "none",
      });
    }
  },

  async onSelectBindCandidate(e) {
    const personId = e.currentTarget && e.currentTarget.dataset.id;
    const target = this.data.bindTargetUser;
    if (!personId || !target || this.data.busyId) return;
    this.setData({ busyId: personId });
    try {
      await api.bindMemberPerson(
        { projectId: this.data.projectId, userId: target.userId },
        { personId },
      );
      wx.showToast({ title: "已绑定", icon: "success" });
      this.onCloseBindModal();
      await this.loadAll();
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "绑定失败",
        icon: "none",
      });
    } finally {
      this.setData({ busyId: "" });
    }
  },

  noop() {},

  onUnbindMember(e) {
    const userId = e.currentTarget && e.currentTarget.dataset.userId;
    const name = (e.currentTarget && e.currentTarget.dataset.name) || "该成员";
    if (!userId || !this.data.isOwner || this.data.busyId) return;
    wx.showModal({
      title: "解除人物绑定",
      content: `确定解除「${name}」与世系人物的绑定关系吗？`,
      confirmText: "确定解绑",
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ busyId: userId });
        try {
          await api.unbindMemberPerson({
            projectId: this.data.projectId,
            userId,
          });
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
