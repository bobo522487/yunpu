const { callAction, parseScanResult } = require("../../lib/yunpu-client");
const {
  ensureMiniProgramSession,
  loginWithSms,
  loginWithPassword,
  signOutMiniProgram,
  getActiveProjectId,
  setActiveProjectId,
  authedGet,
} = require("../../lib/session");
const {
  THEME_PRESETS,
  applyPageTheme,
  setStoredThemePreset,
  subscribeThemeChange,
} = require("../../lib/theme");

const ROLE_LABELS = {
  owner: "所有者",
  editor: "编辑者",
  viewer: "查看者",
};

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

  _cooldownTimer: null,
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
    if (this._cooldownTimer) {
      clearInterval(this._cooldownTimer);
      this._cooldownTimer = null;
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
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      this.setData({
        authState: "guest",
        user: null,
        projects: [],
        activeProject: null,
        boundPersonName: "",
      });
      return;
    }

    const user = session.user || { name: "云谱成员" };
    this.setData({ authState: "ready", user });

    try {
      const projPayload = await authedGet("/api/v1/projects");
      const projects = (projPayload && projPayload.items) || [];
      if (projects.length === 0) {
        this.setData({
          projects: [],
          activeProject: null,
          roleLabel: "云谱成员",
          surnameBadge: String(user.name || "族").slice(0, 1),
          boundPersonName: "",
        });
        return;
      }

      const savedId = getActiveProjectId();
      let idx = projects.findIndex((p) => p.id === savedId);
      if (idx < 0) idx = 0;
      const activeProject = projects[idx];
      if (activeProject.id !== savedId) {
        setActiveProjectId(activeProject.id);
      }

      const bindingPayload = await authedGet(
        `/api/v1/projects/${activeProject.id}/person-binding`,
      ).catch(() => ({ boundPerson: null }));
      const bound =
        (bindingPayload && bindingPayload.boundPerson) ||
        activeProject.myBoundPerson ||
        null;

      this.setData({
        projects,
        projectIndex: idx,
        activeProject,
        roleLabel: ROLE_LABELS[activeProject.myRole] || "查看者",
        surnameBadge:
          String(activeProject.surname || user.name || "族").slice(0, 1) || "族",
        boundPersonName: (bound && bound.displayName) || "",
      });
    } catch (err) {
      if (err && err.code === "UNAUTHORIZED") {
        this.setData({ authState: "guest", user: null });
      } else {
        this.setData({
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
      const res = await callAction("smsSend", {
        phone: this.data.phone,
        purpose: "login",
      });
      if (res.statusCode >= 400 || !res.data || !res.data.ok) {
        throw new Error((res.data && res.data.message) || "发送验证码失败");
      }
      wx.showToast({ title: "验证码已发送", icon: "success" });
      this.startCooldown(60);
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || "发送失败，请稍后重试",
        icon: "none",
      });
    } finally {
      this.setData({ sendingSms: false });
    }
  },

  startCooldown(seconds) {
    if (this._cooldownTimer) clearInterval(this._cooldownTimer);
    this.setData({ smsCooldown: seconds });
    this._cooldownTimer = setInterval(() => {
      const next = this.data.smsCooldown - 1;
      if (next <= 0) {
        clearInterval(this._cooldownTimer);
        this._cooldownTimer = null;
        this.setData({ smsCooldown: 0 });
      } else {
        this.setData({ smsCooldown: next });
      }
    }, 1000);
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

  async onSignOut() {
    await signOutMiniProgram();
    this.setData({
      authState: "guest",
      user: null,
      projects: [],
      activeProject: null,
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
