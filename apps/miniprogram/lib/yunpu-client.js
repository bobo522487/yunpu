const defaultConfig = require("../config");
const {
  ACTION_ROUTE_MAP,
  ALLOWED_API_ROUTE_SPECS,
  isAllowedMiniProgramApiPath,
} = require("./routes");

const REQUEST_TIMEOUT_MS = 10000;

let requestSeq = 0;

function defaultGenerateRequestId() {
  requestSeq = (requestSeq + 1) % 1000000;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `mp-${ts}-${requestSeq.toString(36)}-${rand}`;
}

function createMiniProgramApiError(opts) {
  const info = opts || {};
  /** @type {Error & Record<string, any>} */
  const err = new Error(String(info.message || "请求失败"));
  err.name = "MiniProgramApiError";
  err.code = String(info.code || "UNKNOWN_ERROR");
  err.statusCode = Number(info.statusCode) || 0;
  err.details = info.details !== undefined ? info.details : null;
  err.requestId = info.requestId ? String(info.requestId) : "";
  if (info.cause !== undefined) {
    err.cause = info.cause;
  }
  return err;
}

function readHeaderCaseInsensitive(headers, name) {
  if (!headers || typeof headers !== "object") return "";
  const target = String(name || "").toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].toLowerCase() === target) {
      const val = headers[keys[i]];
      return val !== undefined && val !== null ? String(val).trim() : "";
    }
  }
  return "";
}

function normalizeTransportFailure(rawErr, requestId) {
  const message =
    (rawErr && (rawErr.errMsg || rawErr.message)) || "网络请求失败";
  const code = /timeout/i.test(String(message)) ? "TIMEOUT" : "NETWORK_ERROR";
  return createMiniProgramApiError({
    message,
    code,
    statusCode: 0,
    requestId,
    cause: rawErr,
  });
}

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
      pairs.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`,
      );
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
 * 统一封装公开动作与 Bearer 鉴权业务请求、X-Request-Id 透传与结构化网络错误。
 */
function createYunpuClient(deps) {
  const options = deps || {};
  const config = options.config || defaultConfig;
  const routes = options.routes || ACTION_ROUTE_MAP;
  const generateRequestId =
    typeof options.generateRequestId === "function"
      ? options.generateRequestId
      : defaultGenerateRequestId;
  const getWx =
    typeof options.getWx === "function"
      ? options.getWx
      : () => options.wxApi || (typeof wx !== "undefined" ? wx : null);

  function callAction(action, body) {
    const route =
      typeof action === "string" &&
      Object.prototype.hasOwnProperty.call(routes, action)
        ? routes[action]
        : null;
    if (!route) {
      return Promise.reject(
        createMiniProgramApiError({
          code: "UNKNOWN_ACTION",
          message: `unknown_action:${String(action)}`,
        }),
      );
    }

    const wxApi = getWx();
    if (!wxApi || typeof wxApi.request !== "function") {
      return Promise.reject(
        createMiniProgramApiError({
          code: "WX_RUNTIME_UNAVAILABLE",
          message: "wx_runtime_unavailable",
        }),
      );
    }

    const { baseUrl } = resolveClientTarget(config, wxApi);
    if (!isValidHttpsBaseUrl(baseUrl)) {
      return Promise.reject(
        createMiniProgramApiError({
          code: "INVALID_API_BASE_URL",
          message: "invalid_api_base_url",
        }),
      );
    }

    const requestId = generateRequestId();
    return new Promise((resolve, reject) => {
      wxApi.request({
        url: `${baseUrl}${route}`,
        method: "POST",
        header: {
          "content-type": "application/json",
          "X-Request-Id": requestId,
        },
        data: body || {},
        timeout: REQUEST_TIMEOUT_MS,
        success: (res) => {
          const responseRequestId =
            readHeaderCaseInsensitive(res && res.header, "x-request-id") ||
            (res && res.data && res.data.requestId) ||
            requestId;
          resolve({
            statusCode: res.statusCode,
            data: res.data,
            requestId: responseRequestId,
          });
        },
        fail: (err) => reject(normalizeTransportFailure(err, requestId)),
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
      return Promise.reject(
        createMiniProgramApiError({
          code: "DISALLOWED_API_PATH",
          message: `disallowed_api_path:${method}:${path}`,
        }),
      );
    }

    const wxApi = getWx();
    if (!wxApi || typeof wxApi.request !== "function") {
      return Promise.reject(
        createMiniProgramApiError({
          code: "WX_RUNTIME_UNAVAILABLE",
          message: "wx_runtime_unavailable",
        }),
      );
    }

    const { baseUrl } = resolveClientTarget(config, wxApi);
    if (!isValidHttpsBaseUrl(baseUrl)) {
      return Promise.reject(
        createMiniProgramApiError({
          code: "INVALID_API_BASE_URL",
          message: "invalid_api_base_url",
        }),
      );
    }

    const requestId = generateRequestId();
    return new Promise((resolve, reject) => {
      const header = {
        "X-Request-Id": requestId,
      };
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
        success: (res) => {
          const responseRequestId =
            readHeaderCaseInsensitive(res && res.header, "x-request-id") ||
            (res && res.data && res.data.requestId) ||
            requestId;
          resolve({
            statusCode: res.statusCode,
            data: res.data,
            requestId: responseRequestId,
          });
        },
        fail: (err) => reject(normalizeTransportFailure(err, requestId)),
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
  ALLOWED_API_ROUTE_SPECS,
  REQUEST_TIMEOUT_MS,
  isAllowedMiniProgramApiPath,
  parseScanResult,
  createMiniProgramApiError,
  createYunpuClient,
  callAction: defaultClient.callAction,
  apiRequest: defaultClient.apiRequest,
};
