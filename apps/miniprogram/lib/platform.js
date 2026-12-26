/**
 * PC 小程序运行环境判定与窗口尺寸订阅。
 *
 * 官方 PC 小程序接入指南：app.json 开启 resizable 后，PC 端进入大屏模式，
 * 通过 wx.onWindowResize 通知窗口大小；且大屏小程序不支持自定义导航栏。
 * 平台标识以 wx.getDeviceInfo / wx.getSystemInfoSync 的 platform 为准。
 */

const PC_PLATFORMS = ["windows", "mac"];

/** platform 是否为 PC 微信客户端（大小写不敏感，容忍带后缀的平台串）。 */
function isPcPlatform(platform) {
  const value = String(platform || "")
    .toLowerCase()
    .trim();
  return PC_PLATFORMS.some(
    (name) => value === name || value.startsWith(`${name} `),
  );
}

/** 读取当前运行环境是否为 PC；取不到信息时按移动端处理。 */
function readIsPc(wxApi) {
  const api = wxApi || (typeof wx !== "undefined" ? wx : null);
  if (!api) return false;
  try {
    const info =
      typeof api.getDeviceInfo === "function"
        ? api.getDeviceInfo()
        : typeof api.getSystemInfoSync === "function"
          ? api.getSystemInfoSync()
          : null;
    return isPcPlatform(info && info.platform);
  } catch (_) {
    return false;
  }
}

/**
 * 订阅大屏窗口尺寸变化，返回注销函数（页面 onUnload 必须调用）。
 * handler 收到 windowWidth / windowHeight；基础库不支持时为空操作。
 */
function subscribeWindowResize(handler) {
  if (
    typeof wx === "undefined" ||
    typeof wx.onWindowResize !== "function" ||
    typeof handler !== "function"
  ) {
    return () => {};
  }
  const listener = (res) => {
    const size = (res && res.size) || {};
    handler(size.windowWidth, size.windowHeight);
  };
  wx.onWindowResize(listener);
  return () => {
    if (typeof wx.offWindowResize === "function") {
      wx.offWindowResize(listener);
    }
  };
}

module.exports = { isPcPlatform, readIsPc, subscribeWindowResize };
