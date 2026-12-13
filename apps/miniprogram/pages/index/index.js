const { parseScanResult } = require("../../lib/yunpu-client");

Page({
  data: {
    shortCode: "",
  },

  onScanLogin() {
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ["wxCode", "qrCode"],
      success(res) {
        const parsed = parseScanResult(res);
        if (parsed.type !== "unknown" && parsed.url) {
          wx.navigateTo({ url: parsed.url });
          return;
        }
        wx.showToast({
          title: "未识别为有效的云谱登录码或采丁码",
          icon: "none",
        });
      },
    });
  },

  onCodeInput(e) {
    const raw = (e.detail && e.detail.value) || "";
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    this.setData({ shortCode: digits });
  },

  onSubmitCode() {
    const code = (this.data.shortCode || "").trim();
    if (!/^\d{6}$/.test(code)) {
      wx.showToast({
        title: "请输入 6 位数字口令",
        icon: "none",
      });
      return;
    }
    this.setData({ shortCode: "" });
    wx.navigateTo({
      url: `/pages/auth/confirm?shortCode=${encodeURIComponent(code)}`,
    });
  },
});
