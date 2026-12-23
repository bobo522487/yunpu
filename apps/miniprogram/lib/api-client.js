/**
 * 云谱小程序契约派生业务操作客户端（ADR-0120 / ADR-0169）。
 * 将生成的具名操作绑定到 `session.js` 传输适配器；业务页面、分包、组件与流模块
 * 必须一律经本模块调用后端，禁止直调 `authedGet` / `authedMutate` 或拼接 `/api/v1/`。
 */

const session = require("./session");
const { createMiniProgramApi, urls } = require("./generated/api-client");

const api = createMiniProgramApi({
  get: (path, query, opts) => session.authedGet(path, query, opts),
  optionalGet: (path, query, opts) => session.optionalGet(path, query, opts),
  mutate: (method, path, body) => session.authedMutate(method, path, body),
  isFresh: (path, query) => session.isGetCacheFresh(path, query),
});

module.exports = {
  api,
  urls,
  createMiniProgramApi,
};
