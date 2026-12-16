const defaultConfig = require("../config");
const { ACTION_ROUTE_MAP, isAllowedMiniProgramApiPath } = require("./routes");

const REQUEST_TIMEOUT_MS = 10000;

function isValidHttpsBaseUrl(url) {
  return typeof url === "string" && /^https:\/\/[^/\s]+/i.test(url);
}

function safeDecode(value) {
  if (typeof value !== "string") return "";
  try {
    return decodeURIComponent(value).trim();
  } catch (_) {
    return value.trim();
  }
}

function buildQueryString(query) {
  if (!query || typeof query !== "object") return "";
  const pairs = [];
  Object.keys(query).forEach((key) => {
    const val = query[key];
    if (val !== undefined && val !== null && val !== "") {
      pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
    }
  });
  return pairs.length > 0 ? `?${pairs.join("&")}` : "";
}

function resolveClientTarget(config, wxApi) {
  if (config && typeof config.resolveRuntimeConfig === "function") {
    const resolved = config.resolveRuntimeConfig(wxApi);
    return { env: resolved.env, baseUrl: resolved.apiBaseUrl };
  }
  const env = config && config.API_ENV === "dev" ? "dev" : "prod";
  const baseUrl = String((config && config.API_BASE_URL) || "")
    .trim()
    .replace(/\/+$/, "");
  return { env, baseUrl };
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
 * 云谱小程序 HTTPS 直连客户端（deep module，ADR-0096）：
 * 统一封装公开动作与 Bearer 鉴权业务请求，仅保留直连单通道。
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
    if (!wxApi || typeof wxApi.request !== "function") {
      return Promise.reject(new Error("wx_runtime_unavailable"));
    }

    const { baseUrl } = resolveClientTarget(config, wxApi);
    if (!isValidHttpsBaseUrl(baseUrl)) {
      return Promise.reject(new Error("invalid_api_base_url"));
    }

    return new Promise((resolve, reject) => {
      wxApi.request({
        url: `${baseUrl}${route}`,
        method: "POST",
        header: { "content-type": "application/json" },
        data: body || {},
        timeout: REQUEST_TIMEOUT_MS,
        success: (res) =>
          resolve({ statusCode: res.statusCode, data: res.data }),
        fail: (err) => reject(err),
      });
    });
  }

  function apiRequest(req) {
    const method = String((req && req.method) || "GET").toUpperCase();
    const path = String((req && req.path) || "");
    const query = (req && req.query) || undefined;
    const body = (req && req.body) || undefined;
    const token = (req && req.token) || "";

    if (!isAllowedMiniProgramApiPath(method, path)) {
      return Promise.reject(new Error(`disallowed_api_path:${method}:${path}`));
    }

    const wxApi = getWx();
    if (!wxApi || typeof wxApi.request !== "function") {
      return Promise.reject(new Error("wx_runtime_unavailable"));
    }

    const { baseUrl } = resolveClientTarget(config, wxApi);
    if (!isValidHttpsBaseUrl(baseUrl)) {
      return Promise.reject(new Error("invalid_api_base_url"));
    }

    return new Promise((resolve, reject) => {
      const header = {};
      if (token) {
        header.Authorization = `Bearer ${token}`;
      }
      if (method !== "GET") {
        header["content-type"] = "application/json";
      }

      wxApi.request({
        url: `${baseUrl}${path}${buildQueryString(query)}`,
        method,
        header,
        data: method === "GET" ? undefined : body || {},
        timeout: REQUEST_TIMEOUT_MS,
        success: (res) =>
          resolve({ statusCode: res.statusCode, data: res.data }),
        fail: (err) => reject(err),
      });
    });
  }

  return {
    callAction,
    apiRequest,
  };
}

const defaultClient = createYunpuClient();

module.exports = {
  ACTION_ROUTE_MAP,
  REQUEST_TIMEOUT_MS,
  isAllowedMiniProgramApiPath,
  parseScanResult,
  createYunpuClient,
  callAction: defaultClient.callAction,
  apiRequest: defaultClient.apiRequest,
};
