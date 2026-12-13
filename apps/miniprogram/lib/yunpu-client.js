const defaultConfig = require("../config");
const { ACTION_ROUTE_MAP } = require("./routes");

function safeDecode(value) {
  if (typeof value !== "string") return "";
  try {
    return decodeURIComponent(value).trim();
  } catch (_) {
    return value.trim();
  }
}

/**
 * 统一解析小程序 wx.scanCode 的扫码结果：
 * 1) 微信太阳码：直接沿 res.path 跳转；
 * 2) 普通二维码：识别登录降级链接（wx_ticket/ticket）以及 6 位口令或 24 位十六进制票据。
 */
function parseScanResult(scanRes) {
  const res = scanRes || {};
  if (typeof res.path === "string" && res.path.trim()) {
    return {
      type: "path",
      url: "/" + res.path.trim().replace(/^\/+/, ""),
    };
  }

  const raw = typeof res.result === "string" ? res.result.trim() : "";
  if (!raw) {
    return { type: "unknown", url: "" };
  }

  const ticketMatch = /[?&](?:wx_ticket|ticket)=([^&#]+)/i.exec(raw);
  if (ticketMatch && ticketMatch[1]) {
    const ticket = safeDecode(ticketMatch[1]);
    if (ticket) {
      return {
        type: "auth",
        ticket,
        url: `/pages/auth/confirm?ticket=${encodeURIComponent(ticket)}`,
      };
    }
  }

  if (/^\d{6}$/.test(raw)) {
    return {
      type: "auth",
      ticket: raw,
      url: `/pages/auth/confirm?shortCode=${encodeURIComponent(raw)}`,
    };
  }

  if (/^[a-f0-9]{24}$/i.test(raw)) {
    return {
      type: "auth",
      ticket: raw,
      url: `/pages/auth/confirm?ticket=${encodeURIComponent(raw)}`,
    };
  }

  return { type: "unknown", url: "" };
}

/**
 * 云谱小程序双通道通信客户端（deep module）：
 * 统一封装云开发中继 / HTTPS 直连切换。
 */
function createYunpuClient(deps) {
  const options = deps || {};
  const config = options.config || defaultConfig;
  const routes = options.routes || ACTION_ROUTE_MAP;
  const getWx =
    typeof options.getWx === "function"
      ? options.getWx
      : () => options.wxApi || (typeof wx !== "undefined" ? wx : null);

  function callAction(action, body) {
    const route =
      typeof action === "string" && Object.prototype.hasOwnProperty.call(routes, action)
        ? routes[action]
        : null;
    if (!route) {
      return Promise.reject(new Error(`unknown_action:${String(action)}`));
    }

    const wxApi = getWx();
    if (!wxApi) {
      return Promise.reject(new Error("wx_runtime_unavailable"));
    }

    return new Promise((resolve, reject) => {
      if (config.USE_CLOUD_RELAY && wxApi.cloud) {
        wxApi.cloud.callFunction({
          name: config.CLOUD_FUNCTION_NAME,
          data: { action, body: body || {} },
          success: (res) => {
            const result = (res && res.result) || {};
            resolve({
              statusCode: result.statusCode || 500,
              data: result.data || null,
            });
          },
          fail: (err) => reject(err),
        });
        return;
      }

      const base = String(config.API_BASE_URL || "").replace(/\/+$/, "");
      wxApi.request({
        url: `${base}${route}`,
        method: "POST",
        header: { "content-type": "application/json" },
        data: body || {},
        success: (res) =>
          resolve({ statusCode: res.statusCode, data: res.data }),
        fail: (err) => reject(err),
      });
    });
  }

  return {
    callAction,
  };
}

const defaultClient = createYunpuClient();

module.exports = {
  ACTION_ROUTE_MAP,
  parseScanResult,
  createYunpuClient,
  callAction: defaultClient.callAction,
};
