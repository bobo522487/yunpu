// 通信模式配置（ADR-0079）：
// - 默认 HTTPS 直连公网后端（需在微信公众平台「开发管理 -> 服务器域名 -> request 合法域名」添加 https://yunpu-api.t-plus.com.cn）
// - 如需临时免配合法域名，可将 USE_CLOUD_RELAY 改为 true，并在云函数 yunpu-auth-relay 配置 YUNPU_API_BASE_URL=https://yunpu-api.t-plus.com.cn
module.exports = {
  USE_CLOUD_RELAY: false,
  API_BASE_URL: "https://yunpu-api.t-plus.com.cn",
  CLOUD_ENV_ID: "bobo522487-d7gfce1ou15ed473c",
  CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
};
