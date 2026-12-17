/**
 * 云谱小程序动作与后端接口路径的单一真相源（ADR-0082 / ADR-0096 / ADR-0097）。
 * 所有允许的路径模板均采用 OpenAPI 路径格式，并由单测与 contracts/openapi.json 自动比对校验，
 * 杜绝手写白名单与服务端契约漂移。
 */
const ACTION_ROUTE_MAP = Object.freeze({
  scan: "/api/v1/auth/wechat/miniprogram/scan",
  confirm: "/api/v1/auth/wechat/miniprogram/confirm",
  mpSession: "/api/v1/auth/wechat/miniprogram/session",
  mpLogin: "/api/v1/auth/wechat/miniprogram/login",
  smsSend: "/api/v1/auth/sms/send",
});

const UUID_PARAM_PATTERN = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/**
 * 小程序 Bearer 鉴权业务接口白名单声明（OpenAPI 模板格式）：
 * 仅放行只读阅览、本人绑定/短信核验、权限化人物创建/资料编辑与会话退出，
 * 严禁删除族人或修改/导出谱书。
 */
const ALLOWED_API_ROUTE_SPECS = Object.freeze([
  // GET: 会话、家族、谱系、人物、绑定、谱书只读
  Object.freeze({ method: "GET", template: "/api/v1/auth/session" }),
  Object.freeze({ method: "GET", template: "/api/v1/projects" }),
  Object.freeze({ method: "GET", template: "/api/v1/projects/{projectId}" }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/lineages",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/lineages/{lineageId}/graph",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/subgraph",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/persons",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/persons/{personId}",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/persons/{personId}/media",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/person-binding",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/person-binding/candidates",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/books",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/books/{bookId}",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/projects/{projectId}/books/{bookId}/editions",
  }),
  Object.freeze({
    method: "GET",
    template: "/api/v1/invites/preview",
  }),

  // POST: 会话退出、本人绑定短信核验、权限化人物/亲属创建
  Object.freeze({ method: "POST", template: "/api/v1/auth/sign-out" }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/projects/{projectId}/person-binding/sms/send",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/projects/{projectId}/person-binding/sms/verify",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/projects/{projectId}/persons",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/projects/{projectId}/relatives",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/projects/{projectId}/invites",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/invites/submit-profile",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/invites/self-verify/sms/send",
  }),
  Object.freeze({
    method: "POST",
    template: "/api/v1/invites/self-verify/sms/verify",
  }),

  // PUT: 本人绑定、人物聚合编辑
  Object.freeze({
    method: "PUT",
    template: "/api/v1/projects/{projectId}/person-binding",
  }),
  Object.freeze({
    method: "PUT",
    template: "/api/v1/projects/{projectId}/persons/{personId}/aggregate",
  }),

  // DELETE: 解除本人绑定
  Object.freeze({
    method: "DELETE",
    template: "/api/v1/projects/{projectId}/person-binding",
  }),
]);

function compileTemplateToRegex(template) {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = escaped.replace(/\\\{[a-zA-Z0-9_]+\\\}/g, UUID_PARAM_PATTERN);
  return new RegExp(`^${pattern}$`);
}

const COMPILED_ALLOWED_ROUTES = ALLOWED_API_ROUTE_SPECS.reduce((acc, spec) => {
  if (!acc[spec.method]) {
    acc[spec.method] = [];
  }
  acc[spec.method].push(compileTemplateToRegex(spec.template));
  return acc;
}, Object.create(null));

/**
 * 小程序 Bearer 鉴权业务接口白名单校验。
 * 拦截路径穿越、查询串/片段注入与未声明接口。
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

  const matchers = COMPILED_ALLOWED_ROUTES[upper];
  if (!matchers || matchers.length === 0) return false;
  return matchers.some((regex) => regex.test(rawPath));
}

module.exports = {
  ACTION_ROUTE_MAP,
  ALLOWED_API_ROUTE_SPECS,
  isAllowedMiniProgramApiPath,
};
