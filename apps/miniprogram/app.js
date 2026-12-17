const { setSystemColorScheme, getSystemColorScheme } = require("./lib/theme");
const { reportAppError } = require("./lib/diagnostics");
const { ensurePrivacyListener } = require("./lib/privacy");

function setupUpdateManager() {
  if (
    typeof wx === "undefined" ||
    typeof wx.getUpdateManager !== "function"
  ) {
    return;
  }
  try {
    const manager = wx.getUpdateManager();
    if (!manager) return;
    if (typeof manager.onUpdateReady === "function") {
      manager.onUpdateReady(() => {
        wx.showModal({
          title: "发现新版本",
          content: "新版本已准备好，是否重启更新？",
          success: (res) => {
            if (
              res &&
              res.confirm &&
              typeof manager.applyUpdate === "function"
            ) {
              manager.applyUpdate();
            }
          },
        });
      });
    }
    if (typeof manager.onUpdateFailed === "function") {
      manager.onUpdateFailed(() => {
        reportAppError("update_failed", new Error("update download failed"));
      });
    }
  } catch (err) {
    reportAppError("update_setup", err);
  }
}

App({
  onLaunch() {
    setSystemColorScheme(getSystemColorScheme());
    setupUpdateManager();
    ensurePrivacyListener();
  },
  onThemeChange(res) {
    if (res && res.theme) {
      setSystemColorScheme(res.theme);
    }
  },
  onError(error) {
    reportAppError("app_error", error);
  },
  onUnhandledRejection(res) {
    reportAppError("unhandled_rejection", res && res.reason);
  },
  onPageNotFound(res) {
    reportAppError(
      "page_not_found",
      res && res.path ? new Error(String(res.path)) : null,
    );
  },
});
