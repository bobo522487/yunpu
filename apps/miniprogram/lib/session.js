const {
  createYunpuClient,
  createMiniProgramApiError,
} = require("./yunpu-client");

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

function createApiErrorFromResponse(res, fallbackMessage, overrideCode) {
  const statusCode = Number(res && res.statusCode) || 0;
  const body =
    res && res.data && typeof res.data === "object" ? res.data : null;
  const code =
    overrideCode ||
    (body && typeof body.code === "string" && body.code.trim()) ||
    (statusCode === 401
      ? "UNAUTHORIZED"
      : statusCode >= 400
        ? `HTTP_${statusCode}`
        : "REQUEST_FAILED");
  const message =
    (body && typeof body.message === "string" && body.message.trim()) ||
    fallbackMessage ||
    "请求失败";
  const details = body && body.details !== undefined ? body.details : null;
  const requestId =
    (res && res.requestId) ||
    (body && typeof body.requestId === "string" ? body.requestId : "") ||
    "";

  return createMiniProgramApiError({
    message,
    code,
    statusCode,
    details,
    requestId,
  });
}

function isTransientTransportErrorCode(code) {
  return code === "TIMEOUT" || code === "NETWORK_ERROR";
}

/**
 * 统一的「当前家族」上下文仲裁纯辅助函数：
 * 供深会话模块与支持依赖注入的 lineage-session 共享同一份引导逻辑。
 */
async function resolveActiveFamilyContextWithDeps(deps) {
  const { ensureSession, get, getActiveProjectId, setActiveProjectId } = deps;
  const session = await ensureSession();
  if (!session || !session.authenticated) {
    return {
      authenticated: false,
      session: session || guestSession(null),
      projects: [],
      activeProject: null,
      projectIndex: -1,
    };
  }

  let payload;
  try {
    payload = await get("/api/v1/projects");
  } catch (err) {
    if (err && err.code === "UNAUTHORIZED") {
      return {
        authenticated: false,
        session: guestSession(null),
        projects: [],
        activeProject: null,
        projectIndex: -1,
        unauthorized: true,
      };
    }
    throw err;
  }

  const projects = (payload && payload.items) || [];
  if (projects.length === 0) {
    return {
      authenticated: true,
      session,
      projects: [],
      activeProject: null,
      projectIndex: -1,
    };
  }

  const savedProjectId = getActiveProjectId();
  let projectIndex = projects.findIndex((p) => p && p.id === savedProjectId);
  if (projectIndex < 0) projectIndex = 0;
  const activeProject = projects[projectIndex];
  if (activeProject && activeProject.id !== savedProjectId) {
    setActiveProjectId(activeProject.id);
  }

  return {
    authenticated: true,
    session,
    projects,
    activeProject,
    projectIndex,
  };
}

/**
 * 小程序客户端会话深模块（Candidate 04）：
 * 通过单一注入运行时适配器隔离 wx，集中处理：
 * - 本地会话与诊断持久化
 * - 静默换态并发去重与 sessionEpoch 竞态隔离
 * - 统一 401 静默换态恢复（令牌比对避免误清并发新令牌）
 * - 结构化错误通道（保留 code / statusCode / details / requestId）
 * - 当前家族上下文仲裁（resolveActiveFamilyContext）
 */
function createMiniProgramSession(deps) {
  const options = deps || {};
  const getWx =
    typeof options.getWx === "function"
      ? options.getWx
      : () => options.wxApi || (typeof wx !== "undefined" ? wx : null);
  const now =
    typeof options.now === "function" ? options.now : () => Date.now();
  const client =
    options.client ||
    createYunpuClient({
      config: options.config,
      routes: options.routes,
      getWx,
      generateRequestId: options.generateRequestId,
    });

  /** @type {Promise<any> | null} */
  let inFlightEnsure = null;
  let sessionEpoch = 0;

  // GET 响应短 TTL 缓存：tab 回显先读缓存、写操作与登录态变化立即失效。
  const cacheTtlMs =
    options.cacheTtlMs !== undefined &&
    Number.isFinite(Number(options.cacheTtlMs)) &&
    Number(options.cacheTtlMs) >= 0
      ? Number(options.cacheTtlMs)
      : 30 * 1000;
  const getCache = new Map();

  function buildGetCacheKey(path, query) {
    if (!query || typeof query !== "object") return String(path);
    const keys = Object.keys(query)
      .filter(
        (key) =>
          query[key] !== undefined && query[key] !== null && query[key] !== "",
      )
      .sort();
    if (keys.length === 0) return String(path);
    const queryString = keys
      .map(
        (key) =>
          `${encodeURIComponent(key)}=${encodeURIComponent(String(query[key]))}`,
      )
      .join("&");
    return `${String(path)}?${queryString}`;
  }

  function clearGetCache() {
    getCache.clear();
  }

  function isGetCacheFresh(path, query) {
    if (cacheTtlMs <= 0) return false;
    const entry = getCache.get(buildGetCacheKey(path, query));
    return Boolean(entry && now() - entry.at < cacheTtlMs);
  }

  function readStorage(key) {
    const wxApi = getWx();
    if (!wxApi || typeof wxApi.getStorageSync !== "function") return "";
    try {
      return wxApi.getStorageSync(key) || "";
    } catch (_) {
      return "";
    }
  }

  function writeStorage(key, value) {
    const wxApi = getWx();
    if (!wxApi) return;
    try {
      if (value === null || value === undefined || value === "") {
        if (typeof wxApi.removeStorageSync === "function") {
          wxApi.removeStorageSync(key);
        }
      } else if (typeof wxApi.setStorageSync === "function") {
        wxApi.setStorageSync(key, value);
      }
    } catch (_) {
      // ignore storage errors
    }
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
      requestId: String((details && details.requestId) || ""),
      at: new Date(now()).toISOString(),
    };
    writeStorage(STORAGE_AUTH_DIAGNOSTIC_KEY, JSON.stringify(diagnostic));
    return diagnostic;
  }

  function clearSession() {
    clearGetCache();
    writeStorage(STORAGE_TOKEN_KEY, "");
    writeStorage(STORAGE_EXPIRES_KEY, "");
    writeStorage(STORAGE_USER_KEY, "");
  }

  function clearSessionIfTokenMatches(expectedToken) {
    if (!expectedToken) return;
    if (readStorage(STORAGE_TOKEN_KEY) === expectedToken) {
      clearSession();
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
    if (Number.isNaN(expMs) || expMs <= now() + 60 * 1000) {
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
    sessionEpoch += 1;
    inFlightEnsure = null;
    clearGetCache();
    writeStorage(STORAGE_SIGNED_OUT_KEY, "");
    writeStorage(STORAGE_TOKEN_KEY, token);
    writeStorage(STORAGE_EXPIRES_KEY, expiresAt);
    writeStorage(STORAGE_USER_KEY, user || null);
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
      const wxApi = getWx();
      if (!wxApi || typeof wxApi.login !== "function") {
        resolve("");
        return;
      }
      wxApi.login({
        success: (res) => resolve((res && res.code) || ""),
        fail: () => resolve(""),
      });
    });
  }

  function isEpochStale(capturedEpoch) {
    return (
      capturedEpoch !== sessionEpoch ||
      readStorage(STORAGE_SIGNED_OUT_KEY) === "1"
    );
  }

  async function runSilentExchange(capturedEpoch) {
    // 用户主动退出登录后，不再触发微信静默自动重登，直到用户显式重新登录
    if (isEpochStale(capturedEpoch)) {
      return guestSession(null);
    }

    const jsCode = await getWechatLoginCode();
    if (isEpochStale(capturedEpoch)) {
      return guestSession(null);
    }
    if (!jsCode) {
      const authError = recordAuthDiagnostic("wx_login", {
        code: "WX_LOGIN_UNAVAILABLE",
        message: "wx.login 未返回有效 code",
      });
      return guestSession(authError);
    }

    try {
      const res = await client.callAction("mpSession", { jsCode });
      if (isEpochStale(capturedEpoch)) {
        return guestSession(null);
      }
      const payload = res.data && res.data.data;
      if (
        res.statusCode === 200 &&
        res.data &&
        res.data.ok !== false &&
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

      const body = res.data && typeof res.data === "object" ? res.data : {};
      const missingToken =
        res.statusCode === 200 && payload && payload.bound === true;
      const authError = recordAuthDiagnostic("mp_session", {
        statusCode: res.statusCode,
        code: body.code || "UNEXPECTED_RESPONSE",
        message:
          body.message ||
          (missingToken ? "静默换态响应缺少令牌" : "静默换态返回异常"),
        requestId: res.requestId || "",
      });
      return guestSession(authError);
    } catch (error) {
      if (isEpochStale(capturedEpoch)) {
        return guestSession(null);
      }
      // 静默换态失败时降级为未登录态，不阻塞页面渲染；保留可上报诊断
      const message =
        (error && (error.errMsg || error.message)) || "静默换态失败";
      const code =
        (error && error.code) ||
        (/timeout/i.test(message) ? "TIMEOUT" : "NETWORK_ERROR");
      const authError = recordAuthDiagnostic("mp_session", {
        statusCode: Number(error && error.statusCode) || 0,
        code,
        message,
        requestId: (error && error.requestId) || "",
      });
      return guestSession(authError);
    }
  }

  /**
   * 静默恢复或换取小程序 Bearer 会话：
   * 1) 优先复用未过期的本地 Bearer 令牌（除非显式 forceRefresh）；
   * 2) 否则调用 wx.login() + POST /api/v1/auth/wechat/miniprogram/session 静默换态，
   *    并发调用共享同一次在途换态，并受 sessionEpoch 保护防止过期响应覆盖显式登录/退出。
   */
  async function ensureMiniProgramSession(opts) {
    const forceRefresh = Boolean(opts && opts.forceRefresh);
    if (!forceRefresh) {
      const cached = getStoredSession();
      if (cached.authenticated) {
        return cached;
      }
    }

    if (inFlightEnsure) {
      return inFlightEnsure;
    }

    const capturedEpoch = sessionEpoch;
    const promise = runSilentExchange(capturedEpoch).finally(() => {
      if (inFlightEnsure === promise) {
        inFlightEnsure = null;
      }
    });
    inFlightEnsure = promise;
    return promise;
  }

  async function sendLoginSmsCode(phone) {
    const res = await client.callAction("smsSend", {
      phone,
      purpose: "login",
    });
    if (res.statusCode >= 400 || !res.data || !res.data.ok) {
      throw createApiErrorFromResponse(res, "发送验证码失败");
    }
    return res.data.data;
  }

  async function loginWithSms(phone, code) {
    const jsCode = await getWechatLoginCode();
    const body = { mode: "sms", phone, code };
    if (jsCode) body.jsCode = jsCode;
    const res = await client.callAction("mpLogin", body);
    const payload = res.data && res.data.data;
    if (
      res.statusCode === 200 &&
      res.data &&
      res.data.ok !== false &&
      payload &&
      payload.token &&
      payload.expiresAt
    ) {
      clearAuthDiagnostic();
      saveSession(payload.token, payload.expiresAt, payload.user);
      return payload;
    }
    throw createApiErrorFromResponse(res, "短信登录失败，请重试");
  }

  async function loginWithPassword(email, password) {
    const jsCode = await getWechatLoginCode();
    const body = { mode: "password", email, password };
    if (jsCode) body.jsCode = jsCode;
    const res = await client.callAction("mpLogin", body);
    const payload = res.data && res.data.data;
    if (
      res.statusCode === 200 &&
      res.data &&
      res.data.ok !== false &&
      payload &&
      payload.token &&
      payload.expiresAt
    ) {
      clearAuthDiagnostic();
      saveSession(payload.token, payload.expiresAt, payload.user);
      return payload;
    }
    throw createApiErrorFromResponse(res, "账号或密码错误");
  }

  async function signOutMiniProgram() {
    const current = getStoredSession();
    sessionEpoch += 1;
    inFlightEnsure = null;
    clearGetCache();
    clearSession();
    clearAuthDiagnostic();
    writeStorage(STORAGE_SIGNED_OUT_KEY, "1");
    if (current.token) {
      try {
        await client.apiRequest({
          method: "POST",
          path: "/api/v1/auth/sign-out",
          token: current.token,
        });
      } catch (_) {
        // ignore network error during sign-out
      }
    }
  }

  /**
   * 鉴权请求统一执行器：
   * - 仅对 HTTP 401 执行单次静默换态并重试（鉴权中间件在写操作执行前拦截 401，
   *   因此 authedMutate 单次 401 重试无重复写入风险；网络异常与 5xx 绝不重试）。
   * - 并发请求先后收到 401 时，先检查存储中是否已有其他请求刷新出的新令牌，
   *   若已有新令牌则直接复用，避免误清有效会话或重复触发 wx.login()。
   */
  /**
   * @param {{ method: string; path: string; query?: Record<string, any>; body?: unknown; fallbackMessage?: string }} req
   */
  async function executeAuthedRequest({
    method,
    path,
    query,
    body,
    fallbackMessage,
  }) {
    const session = await ensureMiniProgramSession();
    if (!session.authenticated) {
      throw createMiniProgramApiError({
        message: "请先登录云谱账号",
        code: "UNAUTHORIZED",
        statusCode: 401,
      });
    }

    let usedToken = session.token;
    let res = await client.apiRequest({
      method,
      path,
      query,
      body,
      token: usedToken,
    });

    if (res.statusCode === 401) {
      const latest = getStoredSession();
      if (latest.authenticated && latest.token && latest.token !== usedToken) {
        usedToken = latest.token;
        res = await client.apiRequest({
          method,
          path,
          query,
          body,
          token: usedToken,
        });
      } else {
        clearSessionIfTokenMatches(usedToken);
        const recovered = await ensureMiniProgramSession({
          forceRefresh: true,
        });
        if (recovered && recovered.authenticated && recovered.token) {
          usedToken = recovered.token;
          res = await client.apiRequest({
            method,
            path,
            query,
            body,
            token: usedToken,
          });
        } else if (
          recovered &&
          recovered.authError &&
          isTransientTransportErrorCode(recovered.authError.code)
        ) {
          throw createMiniProgramApiError({
            message: recovered.authError.message || "网络异常，请稍后重试",
            code: recovered.authError.code,
            statusCode: 0,
            requestId: recovered.authError.requestId || res.requestId || "",
          });
        }
      }
    }

    if (res.statusCode === 401) {
      clearSessionIfTokenMatches(usedToken);
      throw createApiErrorFromResponse(
        res,
        "登录状态已过期，请重新登录",
        "UNAUTHORIZED",
      );
    }

    if (res.statusCode >= 400 || !res.data || !res.data.ok) {
      throw createApiErrorFromResponse(res, fallbackMessage);
    }
    return res.data.data;
  }

  async function authedGet(path, query, opts) {
    const forceFresh = Boolean(opts && opts.fresh);
    const cacheKey = buildGetCacheKey(path, query);
    if (!forceFresh && cacheTtlMs > 0) {
      const cached = getCache.get(cacheKey);
      if (cached && now() - cached.at < cacheTtlMs) {
        return cached.value;
      }
    }
    const data = await executeAuthedRequest({
      method: "GET",
      path,
      query,
      fallbackMessage: "请求失败",
    });
    if (cacheTtlMs > 0) {
      if (getCache.size >= 100 && !getCache.has(cacheKey)) {
        const oldestKey = getCache.keys().next().value;
        if (oldestKey !== undefined) getCache.delete(oldestKey);
      }
      getCache.set(cacheKey, { value: data, at: now() });
    }
    return data;
  }

  async function optionalGet(path, query, opts) {
    const explicitToken =
      opts && typeof opts.token === "string" ? opts.token : "";
    const stored = getStoredSession();
    const token = explicitToken || (stored && stored.token) || "";
    const res = await client.apiRequest({
      method: "GET",
      path,
      query,
      token,
    });
    if (res.statusCode >= 400 || !res.data || !res.data.ok) {
      throw createApiErrorFromResponse(res, "请求失败");
    }
    return res.data.data;
  }

  async function authedMutate(method, path, body) {
    const data = await executeAuthedRequest({
      method,
      path,
      body,
      fallbackMessage: "操作失败",
    });
    clearGetCache();
    return data;
  }

  async function resolveActiveFamilyContext() {
    // 当前家族上下文必须实时反映服务端权威状态（登出/401 立即生效），
    // 因此仅 `/projects` 列表绕过 GET 缓存，其余业务数据仍享受短 TTL 缓存。
    return resolveActiveFamilyContextWithDeps({
      ensureSession: ensureMiniProgramSession,
      get: (path, query) =>
        authedGet(
          path,
          query,
          path === "/api/v1/projects" ? { fresh: true } : undefined,
        ),
      getActiveProjectId,
      setActiveProjectId,
    });
  }

  return {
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
    sendLoginSmsCode,
    loginWithSms,
    loginWithPassword,
    signOutMiniProgram,
    authedGet,
    optionalGet,
    authedMutate,
    isGetCacheFresh,
    clearGetCache,
    resolveActiveFamilyContext,
    callAction: client.callAction,
    apiRequest: client.apiRequest,
  };
}

const defaultSession = createMiniProgramSession();

module.exports = {
  createMiniProgramSession,
  createMiniProgramApiError,
  resolveActiveFamilyContextWithDeps,
  getStoredSession: defaultSession.getStoredSession,
  saveSession: defaultSession.saveSession,
  clearSession: defaultSession.clearSession,
  getActiveProjectId: defaultSession.getActiveProjectId,
  setActiveProjectId: defaultSession.setActiveProjectId,
  getActiveLineageId: defaultSession.getActiveLineageId,
  setActiveLineageId: defaultSession.setActiveLineageId,
  ensureMiniProgramSession: defaultSession.ensureMiniProgramSession,
  getLastAuthDiagnostic: defaultSession.getLastAuthDiagnostic,
  clearAuthDiagnostic: defaultSession.clearAuthDiagnostic,
  sendLoginSmsCode: defaultSession.sendLoginSmsCode,
  loginWithSms: defaultSession.loginWithSms,
  loginWithPassword: defaultSession.loginWithPassword,
  signOutMiniProgram: defaultSession.signOutMiniProgram,
  authedGet: defaultSession.authedGet,
  optionalGet: defaultSession.optionalGet,
  authedMutate: defaultSession.authedMutate,
  isGetCacheFresh: defaultSession.isGetCacheFresh,
  clearGetCache: defaultSession.clearGetCache,
  resolveActiveFamilyContext: defaultSession.resolveActiveFamilyContext,
};
