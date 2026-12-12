/**
 * 云谱小程序全部动作与后端接口路径的单一真相源。
 * 与 cloudfunctions/yunpu-auth-relay/index.js 的 ACTION_ROUTE_MAP 保持严格一致，
 * 由 tests/miniprogram/yunpu-client.test.ts 在 CI 中强校验防漂移。
 */
const ACTION_ROUTE_MAP = Object.freeze({
  scan: "/api/v1/auth/wechat/miniprogram/scan",
  confirm: "/api/v1/auth/wechat/miniprogram/confirm",
  "census.session": "/api/v1/census/mp/session",
  "census.inspect": "/api/v1/census/mp/inspect",
  "census.submit": "/api/v1/census/mp/submissions",
  "census.my.list": "/api/v1/census/mp/my-submissions",
  "census.my.update": "/api/v1/census/mp/my-submissions/update",
  "census.my.withdraw": "/api/v1/census/mp/my-submissions/withdraw",
  "census.avatar.upload": "/api/v1/census/mp/avatar-upload",
  "census.avatar.preview": "/api/v1/census/mp/avatar-preview",
});

module.exports = {
  ACTION_ROUTE_MAP,
};
