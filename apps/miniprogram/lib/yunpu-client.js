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
 * 解析采丁入口页启动参数：
 * 依次支持小程序太阳码 scene、内部跳转 code、以及微信「扫普通链接二维码打开小程序」透传的 options.q。
 */
function parseCensusLaunchOptions(options) {
  const opts = options || {};
  let rawScene = opts.scene || opts.code || "";
  if (!rawScene && opts.q) {
    try {
      const decodedUrl = decodeURIComponent(opts.q);
      const match = /[?&](?:code|scene)=([^&#]+)/i.exec(decodedUrl);
      if (match && match[1]) {
        rawScene = match[1];
      }
    } catch (_) {
      // ignore malformed q parameter
    }
  }
  return {
    code: rawScene ? safeDecode(rawScene) : "",
    editSubmissionId: opts.editId ? safeDecode(opts.editId) : "",
  };
}


/**
 * 统一解析小程序首页 wx.scanCode 的扫码结果：
 * 1) 微信太阳码：直接沿 res.path 跳转；
 * 2) 普通二维码：识别登录降级链接（wx_ticket/ticket）、采丁降级链接（/census/mp?code=...）
 *    以及直接的 6 位口令或 24 位十六进制票据。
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

  if (/\/census\/mp(?:[?#]|$)/i.test(raw)) {
    const censusMatch = /[?&](?:code|scene)=([^&#]+)/i.exec(raw);
    if (censusMatch && censusMatch[1]) {
      const code = safeDecode(censusMatch[1]);
      if (code) {
        return {
          type: "census",
          code,
          url: `/pages/census/entry?code=${encodeURIComponent(code)}`,
        };
      }
    }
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

  if (/^\d{6}$/.test(raw) || /^[a-f0-9]{24}$/i.test(raw)) {
    return {
      type: "auth",
      ticket: raw,
      url: `/pages/auth/confirm?ticket=${encodeURIComponent(raw)}`,
    };
  }

  return { type: "unknown", url: "" };
}

/**
 * 云谱小程序双通道通信与会话客户端（deep module）：
 * 统一封装云开发中继 / HTTPS 直连切换、跨页 mpToken 缓存、并发登录去重与 401 自动续期重试。
 */
function createYunpuClient(deps) {
  const options = deps || {};
  const config = options.config || defaultConfig;
  const routes = options.routes || ACTION_ROUTE_MAP;
  const getWx =
    typeof options.getWx === "function"
      ? options.getWx
      : () => options.wxApi || (typeof wx !== "undefined" ? wx : null);

  let cachedMpToken = "";
  let pendingSessionPromise = null;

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

  function ensureMpSession(forceRefresh) {
    if (!forceRefresh && cachedMpToken) {
      return Promise.resolve(cachedMpToken);
    }
    if (forceRefresh) {
      cachedMpToken = "";
    }
    if (pendingSessionPromise) {
      return pendingSessionPromise;
    }

    const wxApi = getWx();
    if (!wxApi || typeof wxApi.login !== "function") {
      return Promise.reject(new Error("wx_runtime_unavailable"));
    }

    pendingSessionPromise = new Promise((resolve, reject) => {
      wxApi.login({
        success: (loginRes) => {
          if (!loginRes || !loginRes.code) {
            reject(new Error("missing_js_code"));
            return;
          }
          callAction("census.session", { jsCode: loginRes.code })
            .then((res) => {
              const payload = res.data && res.data.data;
              if (res.statusCode === 200 && payload && payload.mpToken) {
                cachedMpToken = payload.mpToken;
                resolve(cachedMpToken);
                return;
              }
              reject(new Error("session_exchange_failed"));
            })
            .catch(reject);
        },
        fail: (err) => reject(err),
      });
    }).finally(() => {
      pendingSessionPromise = null;
    });

    return pendingSessionPromise;
  }

  function callCensusAuthed(action, body) {
    const payload = body || {};
    return ensureMpSession(false).then((mpToken) =>
      callAction(action, Object.assign({}, payload, { mpToken })).then((res) => {
        if (res && res.statusCode === 401) {
          return ensureMpSession(true).then((freshToken) =>
            callAction(action, Object.assign({}, payload, { mpToken: freshToken })),
          );
        }
        return res;
      }),
    );
  }

  function clearSession() {
    cachedMpToken = "";
  }

  return {
    callAction,
    ensureMpSession,
    callCensusAuthed,
    clearSession,
  };
}

const defaultClient = createYunpuClient();

module.exports = {
  ACTION_ROUTE_MAP,
  parseCensusLaunchOptions,
  parseScanResult,
  createYunpuClient,
  callAction: defaultClient.callAction,
  ensureMpSession: defaultClient.ensureMpSession,
  callCensusAuthed: defaultClient.callCensusAuthed,
  clearSession: defaultClient.clearSession,
};
