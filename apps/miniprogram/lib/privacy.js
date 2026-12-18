/**
 * 微信隐私授权协调器：全局注册一次 wx.onNeedPrivacyAuthorization，
 * 把平台挂起的隐私请求广播给页面上的 privacy-popup 组件，由用户点击
 * open-type="agreePrivacyAuthorization" 按钮后回调 resolve。
 */

/** @type {any} */
let pendingRequest = null;
let requestSeq = 0;
let registered = false;
const listeners = new Set();

function getWx() {
  return typeof wx !== "undefined" ? wx : null;
}

function notifyListeners() {
  const snapshot = pendingRequest
    ? { id: pendingRequest.id, eventInfo: pendingRequest.eventInfo || {} }
    : null;
  for (const listener of [...listeners]) {
    try {
      listener(snapshot);
    } catch (_) {
      // 单个订阅者异常不影响其余页面
    }
  }
}

function ensurePrivacyListener(wxApi) {
  if (registered) return;
  const api = wxApi || getWx();
  if (!api || typeof api.onNeedPrivacyAuthorization !== "function") return;
  registered = true;
  api.onNeedPrivacyAuthorization((resolve, eventInfo) => {
    pendingRequest = {
      id: ++requestSeq,
      resolve,
      eventInfo: eventInfo || {},
    };
    notifyListeners();
  });
}

function subscribePendingPrivacyRequest(listener, wxApi) {
  if (typeof listener !== "function") return () => {};
  ensurePrivacyListener(wxApi);
  listeners.add(listener);
  try {
    listener(
      pendingRequest
        ? { id: pendingRequest.id, eventInfo: pendingRequest.eventInfo || {} }
        : null,
    );
  } catch (_) {
    // ignore subscriber error
  }
  return () => {
    listeners.delete(listener);
  };
}

function resolvePendingPrivacyRequest(outcome) {
  const current = pendingRequest;
  pendingRequest = null;
  if (current && typeof current.resolve === "function") {
    try {
      current.resolve(outcome || { event: "disagree" });
    } catch (_) {
      // ignore resolve error
    }
  }
  notifyListeners();
  return Boolean(current);
}

/** 测试辅助：重置模块状态（生产代码不调用）。 */
function resetPrivacyStateForTests() {
  pendingRequest = null;
  requestSeq = 0;
  registered = false;
  listeners.clear();
}

module.exports = {
  ensurePrivacyListener,
  subscribePendingPrivacyRequest,
  resolvePendingPrivacyRequest,
  resetPrivacyStateForTests,
};
