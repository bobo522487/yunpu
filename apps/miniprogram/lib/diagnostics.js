/**
 * 小程序轻量错误诊断环形缓冲区（不上报外网，仅落本地最近 10 条，便于问题排查）。
 * 供 App.onError / onUnhandledRejection / onPageNotFound、更新失败与可选请求降级使用。
 */

const STORAGE_ERROR_LOG_KEY = "yunpu_mp_error_log";
const MAX_ERROR_ENTRIES = 10;

function pickWx(wxApi) {
  if (wxApi) return wxApi;
  return typeof wx !== "undefined" ? wx : null;
}

function serializeError(error) {
  if (!error) return { message: "" };
  if (typeof error === "string") return { message: error.slice(0, 300) };
  return {
    name: String(error.name || "Error"),
    message: String(error.message || error.errMsg || "").slice(0, 300),
    code: error.code ? String(error.code) : undefined,
    statusCode: Number(error.statusCode) || undefined,
    stack: error.stack ? String(error.stack).slice(0, 600) : undefined,
  };
}

function reportAppError(kind, error, context, wxApi) {
  /** @type {Record<string, any>} */
  const entry = {
    kind: String(kind || "error"),
    at: new Date().toISOString(),
    ...serializeError(error),
  };
  if (context && typeof context === "object") {
    entry.context = context;
  }
  const api = pickWx(wxApi);
  try {
    if (api && api.getStorageSync && api.setStorageSync) {
      const raw = api.getStorageSync(STORAGE_ERROR_LOG_KEY);
      const list = Array.isArray(raw) ? raw : [];
      list.push(entry);
      api.setStorageSync(STORAGE_ERROR_LOG_KEY, list.slice(-MAX_ERROR_ENTRIES));
    }
  } catch (_) {
    // 本地诊断写入失败不影响主流程
  }
  return entry;
}

function getRecentErrors(wxApi) {
  const api = pickWx(wxApi);
  try {
    const raw =
      api && api.getStorageSync
        ? api.getStorageSync(STORAGE_ERROR_LOG_KEY)
        : null;
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

module.exports = {
  STORAGE_ERROR_LOG_KEY,
  MAX_ERROR_ENTRIES,
  reportAppError,
  getRecentErrors,
};
