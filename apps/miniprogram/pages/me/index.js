const { parseScanResult } = require("../../lib/yunpu-client");
const {
  getStoredSession,
  resolveActiveFamilyContext,
  sendLoginSmsCode,
  loginWithSms,
  loginWithPassword,
  signOutMiniProgram,
  setActiveProjectId,
  authedGet,
} = require("../../lib/session");
const {
  THEME_PRESETS,
  applyPageTheme,
  setStoredThemePreset,
  subscribeThemeChange,
} = require("../../lib/theme");
const { formatRoleLabel } = require("../../lib/role-labels");
const { createSmsCooldown } = require("../../lib/sms-cooldown");
const { reportAppError } = require("../../lib/diagnostics");

const FAMILY_MANAGE_SECTIONS = new Set([
  "info",
  "members",
  "requests",
  "collaborators",
  "announcements",
  "stats",
  "danger",
]);

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",
    themePresets: THEME_PRESETS,

    authState: "loading", // loading | guest | ready
    errorMsg: "",
    user: null,
    projects: [],
    projectIndex: 0,
    activeProject: null,
    roleLabel: "查看者",
    canManageFamily: false,
    isOwner: false,
    pendingRequestCount: 0,
    surnameBadge: "族",
    boundPersonName: "",

    // Login form (when guest)
    loginMode: "sms", // sms | password
    phone: "",
    smsCode: "",
    smsCooldown: 0,
    sendingSms: false,
    email: "",
    password: "",
    loggingIn: false,

    // PC scan / 6-digit login (always available)
    shortCode: "",
    scanning: false,
  },

  _smsCooldown: null,
  _unsubTheme: null,

  onLoad() {
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: true });
    });
  },

  onShow() {
    applyPageTheme(this, { isTabPage: true });
    this.refreshState();
  },

  onUnload() {
    if (this._smsCooldown) {
      this._smsCooldown.stop();
      this._smsCooldown = null;
    }
    if (this._unsubTheme) {
      this._unsubTheme();
      this._unsubTheme = null;
    }
  },

  onSelectThemePreset(e) {
    const preset = e.currentTarget && e.currentTarget.dataset.preset;
    if (!preset || preset === this.data.themePreset) return;
    setStoredThemePreset(preset);
  },

  async refreshState() {
    this.setData({ errorMsg: "" });
    try {
      const ctx = await resolveActiveFamilyContext();
      if (!ctx.authenticated) {
        this.setData({
          authState: "guest",
          user: null,
          projects: [],
          activeProject: null,
          canManageFamily: false,
          isOwner: false,
          pendingRequestCount: 0,
          boundPersonName: "",
        });
        return;
      }

      const user = (ctx.session && ctx.session.user) || { name: "云谱成员" };
      if (!ctx.activeProject) {
        this.setData({
          authState: "ready",
          user,
          projects: [],
          activeProject: null,
          roleLabel: "云谱成员",
          canManageFamily: false,
          isOwner: false,
          pendingRequestCount: 0,
          surnameBadge: String(user.name || "族").slice(0, 1),
          boundPersonName: "",
        });
        return;
      }

      const myRole = ctx.activeProject.myRole;
      const isOwner = myRole === "owner";
      const canManageFamily = myRole === "owner" || myRole === "editor";

      let bindingPayload = { boundPerson: null };
      try {
        bindingPayload = await authedGet(
          `/api/v1/projects/${ctx.activeProject.id}/person-binding`,
        );
      } catch (err) {
        if (err && err.code === "UNAUTHORIZED") {
          throw err;
        }
        reportAppError("me_binding", err);
        wx.showToast({ title: "绑定信息加载失败", icon: "none" });
      }
      const bound =
        (bindingPayload && bindingPayload.boundPerson) ||
        ctx.activeProject.myBoundPerson ||
        null;

      let pendingRequestCount = 0;
      if (canManageFamily) {
        try {
          const jr = await authedGet(
            `/api/v1/projects/${ctx.activeProject.id}/join-requests`,
          );
          const list = Array.isArray(jr && jr.items) ? jr.requests : [];
          pendingRequestCount = list.filter(
            (r) => r && r.status === "pending",
          ).length;
        } catch (err) {
          if (err && err.code === "UNAUTHORIZED") {
            throw err;
          }
          // 徽标静默降级，不阻塞页面加载
        }
      }

      this.setData({
        authState: "ready",
        user,
        projects: ctx.projects,
        projectIndex: ctx.projectIndex,
        activeProject: ctx.activeProject,
        roleLabel: formatRoleLabel(myRole),
        canManageFamily,
        isOwner,
        pendingRequestCount,
        surnameBadge:
          String(ctx.activeProject.surname || user.name || "族").slice(0, 1) ||
          "族",
        boundPersonName: (bound && bound.displayName) || "",
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({
          authState: "guest",
          user: null,
          projects: [],
          activeProject: null,
          canManageFamily: false,
          isOwner: false,
          pendingRequestCount: 0,
          boundPersonName: "",
        });
      } else {
        const stored = getStoredSession();
        this.setData({
          authState: "ready",
          user: (stored && stored.user) || this.data.user,
          errorMsg: (err && err.message) || "加载失败，请稍后重试",
        });
      }
    }
  },

  onSwitchLoginMode(e) {
    const mode = e.currentTarget && e.currentTarget.dataset.mode;
    if (mode === "sms" || mode === "password") {
      this.setData({ loginMode: mode });
    }
  },

  onPhoneInput(e) {
    this.setData({ phone: String((e.detail && e.detail.value) || "").trim() });
  },

  onSmsCodeInput(e) {
    this.setData({
      smsCode: String((e.detail && e.detail.value) || "").trim(),
    });
  },

  onEmailInput(e) {
    this.setData({ email: String((e.detail && e.detail.value) || "").trim() });
  },

  onPasswordInput(e) {
    this.setData({ password: String((e.detail && e.detail.value) || "") });
  },

  async onSendSmsCode() {
    if (this.data.sendingSms || this.data.smsCooldown > 0) return;
    if (!/^1\d{10}$/.test(this.data.phone)) {
      wx.showToast({ title: "请输入正确的 11 位手机号", icon: "none" });
      return;
    }
    this.setData({ sendingSms: true });
    try {
      await sendLoginSmsCode(this.data.phone);
      wx.showToast({ title: "验证码已发送", icon: "success" });
      this._getSmsCooldown().start(60);
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "发送失败，请稍后重试",
        icon: "none",
      });
    } finally {
      this.setData({ sendingSms: false });
    }
  },

  _getSmsCooldown() {
    if (!this._smsCooldown) {
      this._smsCooldown = createSmsCooldown({
        onTick: (value) => this.setData({ smsCooldown: value }),
      });
    }
    return this._smsCooldown;
  },

  async onSubmitLogin() {
    if (this.data.loggingIn) return;
    if (this.data.loginMode === "sms") {
      if (!/^1\d{10}$/.test(this.data.phone)) {
        wx.showToast({ title: "请输入正确的手机号", icon: "none" });
        return;
      }
      if (!/^\d{6}$/.test(this.data.smsCode)) {
        wx.showToast({ title: "请输入 6 位短信验证码", icon: "none" });
        return;
      }
    } else {
      if (!this.data.email || !this.data.password) {
        wx.showToast({ title: "请输入账号邮箱与密码", icon: "none" });
        return;
      }
    }

    this.setData({ loggingIn: true });
    try {
      if (this.data.loginMode === "sms") {
        await loginWithSms(this.data.phone, this.data.smsCode);
      } else {
        await loginWithPassword(this.data.email, this.data.password);
      }
      this.setData({
        loggingIn: false,
        smsCode: "",
        password: "",
      });
      wx.showToast({ title: "登录成功", icon: "success" });
      await this.refreshState();
    } catch (err) {
      this.setData({ loggingIn: false });
      wx.showToast({
        title: (err && err.message) || "登录失败，请重试",
        icon: "none",
      });
    }
  },

  onProjectChange(e) {
    const idx = Number(e.detail && e.detail.value);
    const project = this.data.projects[idx];
    if (!project) return;
    setActiveProjectId(project.id);
    this.refreshState();
    wx.showToast({ title: `已切换至 ${project.name}`, icon: "none" });
  },

  onGoToFamilyManage(e) {
    const section = e.currentTarget && e.currentTarget.dataset.section;
    const project = this.data.activeProject;
    if (!project || !project.id || !FAMILY_MANAGE_SECTIONS.has(section)) return;
    if (section === "danger" && !this.data.isOwner) return;
    wx.navigateTo({
      url: `/subpackages/family-manage/${section}?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  async onSignOut() {
    await signOutMiniProgram();
    this.setData({
      authState: "guest",
      user: null,
      projects: [],
      activeProject: null,
      canManageFamily: false,
      isOwner: false,
      pendingRequestCount: 0,
      boundPersonName: "",
    });
    wx.showToast({ title: "已退出登录", icon: "none" });
  },

  onShortCodeInput(e) {
    const val = String((e.detail && e.detail.value) || "")
      .replace(/\D/g, "")
      .slice(0, 6);
    this.setData({ shortCode: val });
  },

  onConfirmShortCode() {
    const code = (this.data.shortCode || "").trim();
    if (!/^\d{6}$/.test(code)) {
      wx.showToast({ title: "请输入 6 位数字登录口令", icon: "none" });
      return;
    }
    this.setData({ shortCode: "" });
    wx.navigateTo({
      url: `/pages/auth/confirm?shortCode=${encodeURIComponent(code)}`,
    });
  },

  onGoToProfile() {
    wx.navigateTo({
      url: "/pages/me/profile",
    });
  },

  onGoToPrivacy() {
    wx.navigateTo({
      url: "/pages/me/privacy",
    });
  },

  onGoToMyCalendar() {
    const project = this.data.activeProject;
    if (!project || !project.id) return;
    wx.navigateTo({
      url: `/pages/family/calendar?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  onGoToSubscriptions() {
    const project = this.data.activeProject;
    if (!project || !project.id) return;
    wx.navigateTo({
      url: `/pages/me/subscriptions?projectId=${encodeURIComponent(project.id)}`,
    });
  },

  onScanPcQr() {
    if (this.data.scanning) return;
    this.setData({ scanning: true });
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ["qrCode", "wxCode"],
      success: (res) => {
        const parsed = parseScanResult(res);
        if (parsed.type === "path" || parsed.type === "auth") {
          wx.navigateTo({ url: parsed.url });
          return;
        }
        wx.showToast({ title: "未识别为云谱电脑端登录码", icon: "none" });
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.includes("cancel")) return;
        wx.showToast({ title: "扫码失败，请重试", icon: "none" });
      },
      complete: () => {
        this.setData({ scanning: false });
      },
    });
  },
});
