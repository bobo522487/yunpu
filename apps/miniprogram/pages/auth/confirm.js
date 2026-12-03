const {
  USE_CLOUD_RELAY,
  CLOUD_FUNCTION_NAME,
  API_BASE_URL,
} = require("../../config");

function callAuthApi(action, body) {
  return new Promise((resolve, reject) => {
    if (USE_CLOUD_RELAY && wx.cloud) {
      wx.cloud.callFunction({
        name: CLOUD_FUNCTION_NAME,
        data: { action, body },
        success: (res) => {
          const result = res.result || {};
          resolve({
            statusCode: result.statusCode || 500,
            data: result.data || null,
          });
        },
        fail: (err) => reject(err),
      });
      return;
    }

    const base = API_BASE_URL.replace(/\/+$/, "");
    wx.request({
      url: `${base}/api/v1/auth/wechat/miniprogram/${action}`,
      method: "POST",
      header: { "content-type": "application/json" },
      data: body,
      success: (res) =>
        resolve({ statusCode: res.statusCode, data: res.data }),
      fail: (err) => reject(err),
    });
  });
}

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
    callAuthApi("scan", { ticket })
      .then((res) => {
        const payload = res.data && res.data.data;
        if (res.statusCode === 200 && payload && payload.status === "scanned") {
          this.setData({
            status: "ready",
            purpose: payload.purpose || "login",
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
        callAuthApi("confirm", body)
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
    wx.reLaunch({ url: "/pages/index/index" });
  },
});
