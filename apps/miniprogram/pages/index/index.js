Page({
  onScanLogin() {
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ["wxCode", "qrCode"],
      success(res) {
        if (res.path) {
          wx.navigateTo({ url: "/" + res.path.replace(/^\/+/, "") });
          return;
        }
        wx.showToast({
          title: "请直接用微信扫一扫扫描登录码",
          icon: "none",
        });
      },
    });
  },
});
