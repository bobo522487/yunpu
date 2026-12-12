const http = require("node:http");
const https = require("node:https");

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
const REQUEST_TIMEOUT_MS = 8000;

function postJson(urlString, payload) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const transport = parsed.protocol === "https:" ? https : http;
    const rawBody = JSON.stringify(payload || {});

    const req = transport.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(rawBody),
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let data = null;
          try {
            data = JSON.parse(text);
          } catch {
            data = { ok: false, message: text || "invalid_json" };
          }
          resolve({ statusCode: res.statusCode || 500, data });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error("upstream_timeout"));
    });
    req.on("error", reject);
    req.write(rawBody);
    req.end();
  });
}

/**
 * 微信云开发中继云函数（ADR-0079）：
 * 严格按动作白名单转发扫码认证与小程序采丁接口，防止 SSRF；
 * 需在云开发控制台配置环境变量 YUNPU_API_BASE_URL（如 http://公网IP:3001 或 https://api.example.com）。
 */
exports.main = async (event) => {
  const action = event && event.action;
  const routePath =
    typeof action === "string" && Object.hasOwn(ACTION_ROUTE_MAP, action)
      ? ACTION_ROUTE_MAP[action]
      : null;

  if (!routePath) {
    return {
      statusCode: 400,
      data: { ok: false, message: "不支持的操作类型" },
    };
  }

  const baseUrl = (process.env.YUNPU_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (!baseUrl) {
    return {
      statusCode: 500,
      data: {
        ok: false,
        message: "云函数未配置环境变量 YUNPU_API_BASE_URL",
      },
    };
  }

  const targetUrl = `${baseUrl}${routePath}`;
  try {
    return await postJson(targetUrl, event.body || {});
  } catch (error) {
    return {
      statusCode: 502,
      data: {
        ok: false,
        message: `转发云谱后端失败: ${error && error.message ? error.message : "unknown"}`,
      },
    };
  }
};
