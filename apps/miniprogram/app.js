const { USE_CLOUD_RELAY, CLOUD_ENV_ID } = require("./config");
const { setSystemColorScheme, getSystemColorScheme } = require("./lib/theme");

App({
  onLaunch() {
    if (USE_CLOUD_RELAY && wx.cloud) {
      wx.cloud.init({
        env: CLOUD_ENV_ID,
        traceUser: true,
      });
    }
    setSystemColorScheme(getSystemColorScheme());
  },
  onThemeChange(res) {
    if (res && res.theme) {
      setSystemColorScheme(res.theme);
    }
  },
});
