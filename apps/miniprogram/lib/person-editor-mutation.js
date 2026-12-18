const {
  isUnauthorizedApiError,
  isVersionConflictApiError,
} = require("./generated/genealogy-core/index.js");

/**
 * 小程序人物写操作统一执行管线（ADR-0097 / B1 / P3-1）：
 * 收口 loading 切换、401 会话过期退回访客态、409 版本冲突清缓存提示，
 * 以及写成功后的子树刷新与详情视图同步。
 *
 * @param {object} opts
 * @param {() => void} opts.onStart
 * @param {() => Promise<any> | any} opts.execute
 * @param {() => void} opts.onResetLoading
 * @param {(err: any) => void} [opts.onUnauthorized]
 * @param {(err: any) => void} [opts.onConflict]
 * @param {(err: any) => void} [opts.onError]
 * @param {(toast: { title: string; icon?: string }) => void} opts.onToast
 * @param {string} opts.fallbackErrorMsg
 */
async function runPersonMutation(opts) {
  opts.onStart();
  try {
    const res = await opts.execute();
    return res;
  } catch (err) {
    opts.onResetLoading();
    if (isUnauthorizedApiError(err)) {
      if (typeof opts.onUnauthorized === "function") {
        opts.onUnauthorized(err);
      }
      opts.onToast({
        title: (err && err.message) || "登录状态已过期，请重新登录",
        icon: "none",
      });
      return null;
    }
    if (isVersionConflictApiError(err)) {
      if (typeof opts.onConflict === "function") {
        opts.onConflict(err);
      }
      opts.onToast({
        title: (err && err.message) || "资料已被他人更新，请刷新后重试",
        icon: "none",
      });
      return null;
    }
    if (typeof opts.onError === "function") {
      opts.onError(err);
    }
    opts.onToast({
      title:
        (err && err.message) || opts.fallbackErrorMsg || "操作失败，请重试",
      icon: "none",
    });
    return null;
  }
}

module.exports = {
  runPersonMutation,
};
