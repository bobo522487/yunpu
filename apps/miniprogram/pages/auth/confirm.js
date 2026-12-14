const { USE_CLOUD_RELAY } = require("../../config");
const { callAction } = require("../../lib/yunpu-client");
const { applyPageTheme, subscribeThemeChange } = require("../../lib/theme");

Page({
  data: {
    themePreset: "default",
    colorScheme: "light",
    themeClass: "theme-default theme-light",

    ticket: "",
    purpose: "login",
    status: "loading",
    nickname: "",
    submitting: false,
    errorMsg: "",
  },

  _unsubTheme: null,

  onLoad(options) {
    applyPageTheme(this, { isTabPage: false });
    this._unsubTheme = subscribeThemeChange(() => {
      applyPageTheme(this, { isTabPage: false });
    });

    const rawShortCode = options && options.shortCode;
    const shortCode = rawShortCode
      ? decodeURIComponent(rawShortCode).trim()
      : "";
    const rawScene = options && (options.scene || options.ticket);
    const ticket = rawScene ? decodeURIComponent(rawScene).trim() : "";
    const lookup = shortCode || ticket;
    if (!lookup) {
      this.setData({ status: "expired" });
      return;
    }
    this.setData({ ticket: lookup });
    this.reportScanned(lookup, Boolean(shortCode));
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

  reportScanned(lookup, isShortCode) {
    const payloadBody =
      isShortCode || /^\d{6}$/.test(lookup)
        ? { shortCode: lookup }
        : { ticket: lookup };
    callAction("scan", payloadBody)
      .then((res) => {
        const payload = res.data && res.data.data;
        if (res.statusCode === 200 && payload && payload.status === "scanned") {
          this.setData({
            status: "ready",
            purpose: payload.purpose || "login",
            ticket: payload.ticket || lookup,
          });
          return;
        }
        this.setData({ status: "expired" });
      })
      .catch(() => {
        this.setData({
          status: "loading",
          errorMsg: USE_CLOUD_RELAY
            ? "云函数调用失败，请确认已部署 yunpu-auth-relay 并配置 YUNPU_API_BASE_URL"
            : "网络连接失败，请检查小程序服务器域名配置",
        });
      });
  },

  onNicknameInput(e) {
    this.setData({ nickname: (e.detail && e.detail.value) || "" });
  },

  onConfirm() {
    if (this.data.submitting || !this.data.ticket) return;
    this.setData({ submitting: true, errorMsg: "" });

    wx.login({
      success: (loginRes) => {
        if (!loginRes.code) {
          this.setData({ submitting: false, errorMsg: "获取微信凭证失败" });
          return;
        }
        const body = {
          ticket: this.data.ticket,
          jsCode: loginRes.code,
        };
        const trimmedName = (this.data.nickname || "").trim();
        if (trimmedName) {
          body.nickname = trimmedName;
        }
        callAction("confirm", body)
          .then((res) => {
            const payload = res.data && res.data.data;
            if (
              res.statusCode === 200 &&
              payload &&
              payload.status === "confirmed"
            ) {
              this.setData({ status: "done", submitting: false });
              return;
            }
            if (payload && payload.status === "expired") {
              this.setData({ status: "expired", submitting: false });
              return;
            }
            wx.showToast({
              title: (res.data && res.data.message) || "授权失败，请重试",
              icon: "none",
            });
            this.setData({ submitting: false });
          })
          .catch(() => {
            wx.showToast({ title: "网络异常，请重试", icon: "none" });
            this.setData({ submitting: false });
          });
      },
      fail: () => {
        this.setData({ submitting: false, errorMsg: "微信登录调用失败" });
      },
    });
  },

  onCancel() {
    wx.switchTab({ url: "/pages/lineage/tree" });
  },
});
