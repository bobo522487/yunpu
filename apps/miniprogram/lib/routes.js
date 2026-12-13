/**
 * 云谱小程序动作与后端接口路径的单一真相源。
 * 与 cloudfunctions/yunpu-auth-relay/index.js 的 ACTION_ROUTE_MAP 保持严格一致，
 * 由 tests/miniprogram/yunpu-client.test.ts 在 CI 中强校验防漂移。
 */
const ACTION_ROUTE_MAP = Object.freeze({
  scan: "/api/v1/auth/wechat/miniprogram/scan",
  confirm: "/api/v1/auth/wechat/miniprogram/confirm",
});

module.exports = {
  ACTION_ROUTE_MAP,
};
