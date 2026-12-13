/**
 * 云谱小程序动作与后端接口路径的单一真相源（ADR-0082）。
 * 与 cloudfunctions/yunpu-auth-relay/index.js 的 ACTION_ROUTE_MAP 保持严格一致，
 * 由 tests/miniprogram/yunpu-client.test.ts 在 CI 中强校验防漂移。
 */
const ACTION_ROUTE_MAP = Object.freeze({
  scan: "/api/v1/auth/wechat/miniprogram/scan",
  confirm: "/api/v1/auth/wechat/miniprogram/confirm",
  mpSession: "/api/v1/auth/wechat/miniprogram/session",
  mpLogin: "/api/v1/auth/wechat/miniprogram/login",
  smsSend: "/api/v1/auth/sms/send",
});

/**
 * 小程序 Bearer 鉴权业务接口白名单校验（只读阅览 + 本人绑定 + 会话退出）。
 * 严禁放行谱系写操作、谱书编修或无关管理接口，防止云函数中继被滥用。
 */
function isAllowedMiniProgramApiPath(method, path) {
  const upper = String(method || "GET").toUpperCase();
  const cleanPath = String(path || "").split("?")[0];
  if (!cleanPath.startsWith("/api/v1/")) return false;
  if (cleanPath.includes("..")) return false;

  if (upper === "GET") {
    return (
      cleanPath === "/api/v1/auth/session" ||
      cleanPath === "/api/v1/projects" ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/lineages$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/lineages\/[0-9a-f-]{36}\/graph$/i.test(
        cleanPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/subgraph$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons\/[0-9a-f-]{36}$/i.test(
        cleanPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books$/i.test(cleanPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books\/[0-9a-f-]{36}$/i.test(
        cleanPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books\/[0-9a-f-]{36}\/editions$/i.test(
        cleanPath,
      )
    );
  }

  if (upper === "POST") {
    return cleanPath === "/api/v1/auth/sign-out";
  }

  if (upper === "PUT" || upper === "DELETE") {
    return /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding$/i.test(
      cleanPath,
    );
  }

  return false;
}

module.exports = {
  ACTION_ROUTE_MAP,
  isAllowedMiniProgramApiPath,
};
