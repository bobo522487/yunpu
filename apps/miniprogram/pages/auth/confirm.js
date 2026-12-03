const { API_BASE_URL } = require("../../config");

Page({
  data: {
    ticket: "",
    purpose: "login",
    status: "loading",
    nickname: "",
    submitting: false,
    errorMsg: "",
  },

  onLoad(options) {
    const rawScene = options && (options.scene || options.ticket);
    const ticket = rawScene ? decodeURIComponent(rawScene).trim() : "";
    if (!ticket) {
      this.setData({ status: "expired" });
      return;
    }
    this.setData({ ticket });
    this.reportScanned(ticket);
  },

  reportScanned(ticket) {
    const base = API_BASE_URL.replace(/\/+$/, "");
    wx.request({
      url: `${base}/api/v1/auth/wechat/miniprogram/scan`,
      method: "POST",
      header: { "content-type": "application/json" },
      data: { ticket },
      success: (res) => {
        const payload = res.data && res.data.data;
        if (res.statusCode === 200 && payload && payload.status === "scanned") {
          this.setData({
            status: "ready",
            purpose: payload.purpose || "login",
          });
          return;
        }
        this.setData({ status: "expired" });
      },
      fail: () => {
        this.setData({
          status: "loading",
          errorMsg: "网络连接失败，请检查小程序服务器域名配置",
        });
      },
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
        const base = API_BASE_URL.replace(/\/+$/, "");
        const body = {
          ticket: this.data.ticket,
          jsCode: loginRes.code,
        };
        const trimmedName = (this.data.nickname || "").trim();
        if (trimmedName) {
          body.nickname = trimmedName;
        }
        wx.request({
          url: `${base}/api/v1/auth/wechat/miniprogram/confirm`,
          method: "POST",
          header: { "content-type": "application/json" },
          data: body,
          success: (res) => {
            const payload = res.data && res.data.data;
            if (res.statusCode === 200 && payload && payload.status === "confirmed") {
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
          },
          fail: () => {
            wx.showToast({ title: "网络异常，请重试", icon: "none" });
            this.setData({ submitting: false });
          },
        });
      },
      fail: () => {
        this.setData({ submitting: false, errorMsg: "微信登录调用失败" });
      },
    });
  },

  onCancel() {
    wx.reLaunch({ url: "/pages/index/index" });
  },
});
