/**
 * 云谱小程序动作与后端接口路径的单一真相源（ADR-0082）。
 * 与 cloudfunctions/yunpu-auth-relay/index.js 的 ACTION_ROUTE_MAP 和白名单保持严格一致，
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
 * 小程序 Bearer 鉴权业务接口白名单校验（只读阅览 + 本人绑定/短信核验 + 会话退出）。
 * 仅放行权限化人物创建/资料编辑与本人绑定，严禁删除族人或导出/修改谱书、谱书编修、导出接口或路径穿越/查询串注入，防止云函数中继被滥用。
 */
function isAllowedMiniProgramApiPath(method, path) {
  const upper = String(method || "GET").toUpperCase();
  const rawPath = String(path || "");
  if (!rawPath.startsWith("/api/v1/")) return false;
  if (
    rawPath.includes("..") ||
    rawPath.includes("?") ||
    rawPath.includes("#")
  ) {
    return false;
  }

  if (upper === "GET") {
    return (
      rawPath === "/api/v1/auth/session" ||
      rawPath === "/api/v1/projects" ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/lineages$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/lineages\/[0-9a-f-]{36}\/graph$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/subgraph$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons\/[0-9a-f-]{36}$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons\/[0-9a-f-]{36}\/media$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding\/candidates$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books\/[0-9a-f-]{36}$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/books\/[0-9a-f-]{36}\/editions$/i.test(
        rawPath,
      )
    );
  }

  if (upper === "POST") {
    return (
      rawPath === "/api/v1/auth/sign-out" ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding\/sms\/send$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding\/sms\/verify$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons$/i.test(rawPath) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/relatives$/i.test(rawPath)
    );
  }

  if (upper === "PUT") {
    return (
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding$/i.test(
        rawPath,
      ) ||
      /^\/api\/v1\/projects\/[0-9a-f-]{36}\/persons\/[0-9a-f-]{36}\/aggregate$/i.test(
        rawPath,
      )
    );
  }

  if (upper === "DELETE") {
    return /^\/api\/v1\/projects\/[0-9a-f-]{36}\/person-binding$/i.test(
      rawPath,
    );
  }

  return false;
}

module.exports = {
  ACTION_ROUTE_MAP,
  isAllowedMiniProgramApiPath,
};
