// 微信云开发中继模式（推荐）：免在公众平台配置 request 合法域名
// 请在微信云开发控制台为云函数 yunpu-auth-relay 配置环境变量 YUNPU_API_BASE_URL（如 http://公网IP:3001 或 https://你的域名）
module.exports = {
  USE_CLOUD_RELAY: true,
  CLOUD_ENV_ID: "bobo522487-d7gfce1ou15ed473c",
  CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
  // 仅当 USE_CLOUD_RELAY 为 false 时使用直连地址
  API_BASE_URL: "https://your-yunpu-domain.example.com",
};
