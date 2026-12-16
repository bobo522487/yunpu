const { callAction, apiRequest } = require("./yunpu-client");

const STORAGE_TOKEN_KEY = "yunpu_mp_bearer_token";
const STORAGE_EXPIRES_KEY = "yunpu_mp_bearer_expires";
const STORAGE_USER_KEY = "yunpu_mp_user";
const STORAGE_PROJECT_ID_KEY = "yunpu_mp_active_project_id";
const STORAGE_LINEAGE_ID_KEY = "yunpu_mp_active_lineage_id";
const STORAGE_SIGNED_OUT_KEY = "yunpu_mp_signed_out";
const STORAGE_AUTH_DIAGNOSTIC_KEY = "yunpu_mp_last_auth_error_v1";

function guestSession(authError) {
  return {
    authenticated: false,
    token: "",
    user: null,
    authError: authError || null,
  };
}

function getLastAuthDiagnostic() {
  const raw = readStorage(STORAGE_AUTH_DIAGNOSTIC_KEY);
  if (!raw) return null;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch (_) {
    return null;
  }
}

function clearAuthDiagnostic() {
  writeStorage(STORAGE_AUTH_DIAGNOSTIC_KEY, "");
}

function recordAuthDiagnostic(stage, details) {
  const diagnostic = {
    stage,
    statusCode: Number(details && details.statusCode) || 0,
    code: String((details && details.code) || "UNKNOWN"),
    message: String((details && details.message) || ""),
    at: new Date().toISOString(),
  };
  writeStorage(STORAGE_AUTH_DIAGNOSTIC_KEY, JSON.stringify(diagnostic));
  return diagnostic;
}

function readStorage(key) {
  try {
    return wx.getStorageSync(key) || "";
  } catch (_) {
    return "";
  }
}

function writeStorage(key, value) {
  try {
    if (value === null || value === undefined || value === "") {
      wx.removeStorageSync(key);
    } else {
      wx.setStorageSync(key, value);
    }
  } catch (_) {
    // ignore storage errors
  }
}

function getStoredSession() {
  const token = readStorage(STORAGE_TOKEN_KEY);
  const expiresAt = readStorage(STORAGE_EXPIRES_KEY);
  const user = readStorage(STORAGE_USER_KEY);
  if (!token || !expiresAt) {
    return { authenticated: false, token: "", user: null };
  }
  const expMs = Date.parse(expiresAt);
  if (Number.isNaN(expMs) || expMs <= Date.now() + 60 * 1000) {
    clearSession();
    return { authenticated: false, token: "", user: null };
  }
  return {
    authenticated: true,
    token,
    user: user && typeof user === "object" ? user : null,
  };
}

function saveSession(token, expiresAt, user) {
  writeStorage(STORAGE_SIGNED_OUT_KEY, "");
  writeStorage(STORAGE_TOKEN_KEY, token);
  writeStorage(STORAGE_EXPIRES_KEY, expiresAt);
  writeStorage(STORAGE_USER_KEY, user || null);
}

function clearSession() {
  writeStorage(STORAGE_TOKEN_KEY, "");
  writeStorage(STORAGE_EXPIRES_KEY, "");
  writeStorage(STORAGE_USER_KEY, "");
}

function getActiveProjectId() {
  return readStorage(STORAGE_PROJECT_ID_KEY) || "";
}

function setActiveProjectId(projectId) {
  writeStorage(STORAGE_PROJECT_ID_KEY, projectId || "");
  writeStorage(STORAGE_LINEAGE_ID_KEY, "");
}

function getActiveLineageId() {
  return readStorage(STORAGE_LINEAGE_ID_KEY) || "";
}

function setActiveLineageId(lineageId) {
  writeStorage(STORAGE_LINEAGE_ID_KEY, lineageId || "");
}

function getWechatLoginCode() {
  return new Promise((resolve) => {
    if (typeof wx === "undefined" || typeof wx.login !== "function") {
      resolve("");
      return;
    }
    wx.login({
      success: (res) => resolve((res && res.code) || ""),
      fail: () => resolve(""),
    });
  });
}

/**
 * 静默恢复或换取小程序 Bearer 会话：
 * 1) 优先复用未过期的本地 Bearer 令牌；
 * 2) 否则调用 wx.login() + POST /api/v1/auth/wechat/miniprogram/session 静默换态。
 */
async function ensureMiniProgramSession() {
  const cached = getStoredSession();
  if (cached.authenticated) {
    return cached;
  }

  // 用户主动退出登录后，不再触发微信静默自动重登，直到用户显式重新登录
  if (readStorage(STORAGE_SIGNED_OUT_KEY) === "1") {
    return guestSession(null);
  }

  const jsCode = await getWechatLoginCode();
  if (!jsCode) {
    const authError = recordAuthDiagnostic("wx_login", {
      code: "WX_LOGIN_UNAVAILABLE",
      message: "wx.login 未返回有效 code",
    });
    return guestSession(authError);
  }

  try {
    const res = await callAction("mpSession", { jsCode });
    const payload = res.data && res.data.data;
    if (
      res.statusCode === 200 &&
      payload &&
      payload.bound &&
      payload.token &&
      payload.expiresAt
    ) {
      clearAuthDiagnostic();
      saveSession(payload.token, payload.expiresAt, payload.user);
      return {
        authenticated: true,
        token: payload.token,
        user: payload.user,
      };
    }
    if (res.statusCode === 200 && payload && payload.bound === false) {
      clearAuthDiagnostic();
      return guestSession(null);
    }

    const body =
      res.data && typeof res.data === "object" ? res.data : {};
    const missingToken =
      res.statusCode === 200 && payload && payload.bound === true;
    const authError = recordAuthDiagnostic("mp_session", {
      statusCode: res.statusCode,
      code: body.code || "UNEXPECTED_RESPONSE",
      message:
        body.message ||
        (missingToken ? "静默换态响应缺少令牌" : "静默换态返回异常"),
    });
    return guestSession(authError);
  } catch (error) {
    // 静默换态失败时降级为未登录态，不阻塞页面渲染；保留可上报诊断
    const message =
      (error && (error.errMsg || error.message)) || "静默换态失败";
    const code = /timeout/i.test(message) ? "TIMEOUT" : "NETWORK_ERROR";
    const authError = recordAuthDiagnostic("mp_session", {
      statusCode: 0,
      code,
      message,
    });
    return guestSession(authError);
  }
}

async function loginWithSms(phone, code) {
  const jsCode = await getWechatLoginCode();
  const body = { mode: "sms", phone, code };
  if (jsCode) body.jsCode = jsCode;
  const res = await callAction("mpLogin", body);
  const payload = res.data && res.data.data;
  if (res.statusCode === 200 && payload && payload.token) {
    saveSession(payload.token, payload.expiresAt, payload.user);
    return payload;
  }
  throw new Error((res.data && res.data.message) || "短信登录失败，请重试");
}

async function loginWithPassword(email, password) {
  const jsCode = await getWechatLoginCode();
  const body = { mode: "password", email, password };
  if (jsCode) body.jsCode = jsCode;
  const res = await callAction("mpLogin", body);
  const payload = res.data && res.data.data;
  if (res.statusCode === 200 && payload && payload.token) {
    saveSession(payload.token, payload.expiresAt, payload.user);
    return payload;
  }
  throw new Error((res.data && res.data.message) || "账号或密码错误");
}

async function signOutMiniProgram() {
  const current = getStoredSession();
  if (current.token) {
    try {
      await apiRequest({
        method: "POST",
        path: "/api/v1/auth/sign-out",
        token: current.token,
      });
    } catch (_) {
      // ignore network error during sign-out
    }
  }
  clearSession();
  clearAuthDiagnostic();
  writeStorage(STORAGE_SIGNED_OUT_KEY, "1");
}

async function authedGet(path, query) {
  const session = await ensureMiniProgramSession();
  if (!session.authenticated) {
    const err = new Error("请先登录云谱账号");
    err.code = "UNAUTHORIZED";
    throw err;
  }
  const res = await apiRequest({
    method: "GET",
    path,
    query,
    token: session.token,
  });
  if (res.statusCode === 401) {
    clearSession();
    const err = new Error("登录状态已过期，请重新登录");
    err.code = "UNAUTHORIZED";
    throw err;
  }
  if (res.statusCode >= 400 || !res.data || !res.data.ok) {
    throw new Error((res.data && res.data.message) || "请求失败");
  }
  return res.data.data;
}

async function authedMutate(method, path, body) {
  const session = await ensureMiniProgramSession();
  if (!session.authenticated) {
    const err = new Error("请先登录云谱账号");
    err.code = "UNAUTHORIZED";
    throw err;
  }
  const res = await apiRequest({
    method,
    path,
    body,
    token: session.token,
  });
  if (res.statusCode === 401) {
    clearSession();
    const err = new Error("登录状态已过期，请重新登录");
    err.code = "UNAUTHORIZED";
    throw err;
  }
  if (res.statusCode >= 400 || !res.data || !res.data.ok) {
    throw new Error((res.data && res.data.message) || "操作失败");
  }
  return res.data.data;
}

module.exports = {
  getStoredSession,
  saveSession,
  clearSession,
  getActiveProjectId,
  setActiveProjectId,
  getActiveLineageId,
  setActiveLineageId,
  ensureMiniProgramSession,
  getLastAuthDiagnostic,
  clearAuthDiagnostic,
  loginWithSms,
  loginWithPassword,
  signOutMiniProgram,
  authedGet,
  authedMutate,
};
