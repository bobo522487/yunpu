// 通信模式与多环境自动路由配置（ADR-0095）：
// - 默认 HTTPS 直连公网后端（USE_CLOUD_RELAY: false）
//   需在微信公众平台「开发管理 -> 开发设置 -> 服务器域名 -> request 合法域名」添加：
//   1) https://yunpu.t-plus.com.cn       （正式版 release / 体验版 trial）
//   2) https://yunpu-dev.t-plus.com.cn   （开发版 develop）
// - 若需临时切回微信云开发中继，可将 USE_CLOUD_RELAY 改为 true，
//   并在云函数 yunpu-auth-relay 配置 YUNPU_API_BASE_URL_PROD 与 YUNPU_API_BASE_URL_DEV。

const API_BASE_URLS = Object.freeze({
  prod: "https://yunpu.t-plus.com.cn",
  dev: "https://yunpu-dev.t-plus.com.cn",
});

const ENV_VERSION_MAP = Object.freeze({
  release: "prod",
  trial: "prod",
  develop: "dev",
});

// 本地真机联调可选覆盖项（留空则按微信 envVersion 自动分流；提交前请保持为空）
const API_ENV_OVERRIDE = "";
const API_BASE_URL_OVERRIDE = "";

function normalizeBaseUrl(url) {
  return String(url || "")
    .trim()
    .replace(/\/+$/, "");
}

function readMiniProgramEnvVersion(wxApi) {
  try {
    const runtime =
      wxApi || (typeof wx !== "undefined" && wx ? wx : null);
    if (!runtime || typeof runtime.getAccountInfoSync !== "function") {
      return "";
    }
    const info = runtime.getAccountInfoSync();
    return String(
      (info && info.miniProgram && info.miniProgram.envVersion) || "",
    ).trim();
  } catch (_) {
    return "";
  }
}

function resolveRuntimeConfig(wxApi, overrides) {
  const opts = overrides || {};
  const envOverride =
    opts.envOverride !== undefined ? opts.envOverride : API_ENV_OVERRIDE;
  const baseUrlOverride =
    opts.baseUrlOverride !== undefined
      ? opts.baseUrlOverride
      : API_BASE_URL_OVERRIDE;

  const envVersion = readMiniProgramEnvVersion(wxApi);
  let env = "prod";
  if (envOverride === "prod" || envOverride === "dev") {
    env = envOverride;
  } else if (
    envVersion &&
    Object.prototype.hasOwnProperty.call(ENV_VERSION_MAP, envVersion)
  ) {
    env = ENV_VERSION_MAP[envVersion];
  }

  const apiBaseUrl =
    normalizeBaseUrl(baseUrlOverride) || API_BASE_URLS[env] || API_BASE_URLS.prod;

  return {
    env,
    envVersion: envVersion || "unknown",
    apiBaseUrl,
  };
}

module.exports = {
  USE_CLOUD_RELAY: false,
  API_BASE_URLS,
  ENV_VERSION_MAP,
  API_ENV_OVERRIDE,
  API_BASE_URL_OVERRIDE,
  get API_ENV() {
    return resolveRuntimeConfig().env;
  },
  get API_BASE_URL() {
    return resolveRuntimeConfig().apiBaseUrl;
  },
  CLOUD_ENV_ID: "bobo522487-d7gfce1ou15ed473c",
  CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
  resolveRuntimeConfig,
};
