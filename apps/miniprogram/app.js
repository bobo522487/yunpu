const { USE_CLOUD_RELAY, CLOUD_ENV_ID } = require("./config");

App({
  onLaunch() {
    if (USE_CLOUD_RELAY && wx.cloud) {
      wx.cloud.init({
        env: CLOUD_ENV_ID,
        traceUser: true,
      });
    }
  },
});
