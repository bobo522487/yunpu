const http = require("node:http");
const https = require("node:https");

const ACTION_ROUTE_MAP = Object.freeze({
  scan: "/api/v1/auth/wechat/miniprogram/scan",
  confirm: "/api/v1/auth/wechat/miniprogram/confirm",
  mpSession: "/api/v1/auth/wechat/miniprogram/session",
  mpLogin: "/api/v1/auth/wechat/miniprogram/login",
  smsSend: "/api/v1/auth/sms/send",
});
const REQUEST_TIMEOUT_MS = 8000;

function isAllowedApiPath(method, path) {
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

function buildQueryString(query) {
  if (!query || typeof query !== "object") return "";
  const params = new URLSearchParams();
  Object.keys(query).forEach((key) => {
    const val = query[key];
    if (val !== undefined && val !== null && val !== "") {
      params.append(key, String(val));
    }
  });
  const str = params.toString();
  return str ? `?${str}` : "";
}

/**
 * 以 JSON 方式请求云谱后端并原样透传状态码与响应体：
 * 支持 GET/POST/PUT/DELETE，非 GET 请求序列化 body，携带 Bearer 令牌，超时抛 upstream_timeout。
 */
function requestJson(urlString, options) {
  const opts = options || {};
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const transport = parsed.protocol === "https:" ? https : http;
    const method = String(opts.method || "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD";
    const rawBody = hasBody ? JSON.stringify(opts.body || {}) : "";
    const headers = {};
    if (hasBody) {
      headers["content-type"] = "application/json";
      headers["content-length"] = Buffer.byteLength(rawBody);
    }
    if (typeof opts.token === "string" && opts.token) {
      headers.authorization = `Bearer ${opts.token}`;
    }

    const req = transport.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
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
    if (hasBody) {
      req.write(rawBody);
    }
    req.end();
  });
}

function resolveBaseUrl(eventEnv, envMap) {
  const source = envMap || process.env;
  const normalizedEnv = eventEnv === "dev" ? "dev" : "prod";
  const envVarName =
    normalizedEnv === "dev"
      ? "YUNPU_API_BASE_URL_DEV"
      : "YUNPU_API_BASE_URL_PROD";
  const raw = source[envVarName] || source.YUNPU_API_BASE_URL || "";
  return {
    env: normalizedEnv,
    envVarName,
    baseUrl: String(raw).trim().replace(/\/+$/, ""),
  };
}

exports.resolveBaseUrl = resolveBaseUrl;

/**
 * 微信云开发中继云函数（ADR-0082 / ADR-0095）：
 * 严格按动作白名单、业务路径白名单与环境白名单（prod / dev）转发请求并透传 Bearer 令牌，防止 SSRF 与串环境；
 * 需在云开发控制台配置 YUNPU_API_BASE_URL_PROD / YUNPU_API_BASE_URL_DEV（或兼容配置 YUNPU_API_BASE_URL）。
 */
exports.main = async (event) => {
  const target = resolveBaseUrl(event && event.env, process.env);
  const baseUrl = target.baseUrl;
  if (!baseUrl) {
    return {
      statusCode: 500,
      data: {
        ok: false,
        message: `云函数未配置环境变量 ${target.envVarName}（或 YUNPU_API_BASE_URL）`,
      },
    };
  }

  if (event && event.mode === "api") {
    const method = String(event.method || "GET").toUpperCase();
    const path = String(event.path || "");
    if (!isAllowedApiPath(method, path)) {
      return {
        statusCode: 403,
        data: { ok: false, message: "不允许访问该接口路径或方法" },
      };
    }
    const qs = buildQueryString(event.query);
    const targetUrl = `${baseUrl}${path}${qs}`;
    try {
      return await requestJson(targetUrl, {
        method,
        body: event.body,
        token: typeof event.token === "string" ? event.token : "",
      });
    } catch (error) {
      return {
        statusCode: 502,
        data: {
          ok: false,
          message: `转发云谱后端失败: ${error && error.message ? error.message : "unknown"}`,
        },
      };
    }
  }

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

  const targetUrl = `${baseUrl}${routePath}`;
  try {
    return await requestJson(targetUrl, {
      method: "POST",
      body: event.body || {},
    });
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
