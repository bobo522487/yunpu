/**
 * 隐私授权弹窗：仅在平台挂起隐私授权请求时显示，
 * 用户点击「同意」触发 open-type="agreePrivacyAuthorization" 后回调 resolve。
 */
const {
  subscribePendingPrivacyRequest,
  resolvePendingPrivacyRequest,
} = require("../../lib/privacy");

Component({
  options: {
    styleIsolation: "apply-shared",
  },

  data: {
    visible: false,
  },

  lifetimes: {
    attached() {
      this._unsubscribePrivacy = subscribePendingPrivacyRequest((pending) => {
        const visible = Boolean(pending);
        if (this.data.visible !== visible) {
          this.setData({ visible });
        }
      });
    },
    detached() {
      if (this._unsubscribePrivacy) {
        this._unsubscribePrivacy();
        this._unsubscribePrivacy = null;
      }
    },
  },

  methods: {
    onAgree(e) {
      const buttonId =
        (e && e.currentTarget && e.currentTarget.id) || "privacy-agree-btn";
      resolvePendingPrivacyRequest({ event: "agree", buttonId });
    },

    onDisagree() {
      resolvePendingPrivacyRequest({ event: "disagree" });
    },

    onOpenContract() {
      if (
        typeof wx !== "undefined" &&
        typeof wx.openPrivacyContract === "function"
      ) {
        wx.openPrivacyContract({});
      }
    },

    noop() {},
  },
});
