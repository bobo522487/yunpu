# ADR-0120: OpenAPI 派生跨端强类型客户端、小程序路由生成与 Biome 门禁

- **状态**: 已采纳
- **日期**: 2026-12-18
- **关联**: 承接 Candidate 04（声明式 OpenAPI 单一契约）、ADR-0082 / ADR-0096 / ADR-0097（小程序直连路由白名单）与 ADR-0118（谱书版本摘要/详情契约拆分）

## 背景

此前后端已落地 `CONTRACT_OPERATIONS` → `contracts/openapi.json` 自动导出与零漂移校验，但下游双端仍停留在「手写拼路径 + 手写 DTO」状态：

1. **Web 端手写路径与泛型脱离契约**：9 个模块文件共百余处 `apiRequest<T>(path, options)` 手写路径字符串与返回类型（甚至存在组件直接调 `apiRequest` 与重复手写 `SignInPayload`、`CandidatePerson` 等 DTO）；后端改路径或收紧响应（如 ADR-0118）时 Web 编译期无法感知。
2. **微信小程序 `routes.js` 仍手工同步**：每次新增/调整白名单路径需手工修改 `apps/miniprogram/lib/routes.js`，再等单测报不一致。
3. **小程序手写 JS 未纳入 Biome 检查**：`biome.json` 的 `includes` 此前仅覆盖 `apps/api/src/**`、`packages/**/src/**` 与 `tests/**`，`apps/miniprogram/` 游离在统一格式化与静态检查门禁之外。

## 决策

1. **单一生成器 `scripts/gen-api-clients.ts`（零额外外部依赖，支持 `--check`）**：
   - 以 `contracts/openapi.json` 与声明式小程序暴露清单 `scripts/miniprogram-routes.manifest.json` 为输入，新增 `pnpm clients:gen` 与 `pnpm clients:check`。
   - **Web 产物**：生成 `apps/web/src/lib/openapi.generated.ts`，将每条 JSON OpenAPI 路径模板及 HTTP 方法编译为精确 `OpenApiOperations` 类型映射（响应直接复用 `@yunpu/shared` 命名 Schema 的 `SchemaOutput`，请求参数与请求体由 OpenAPI JSON Schema 精确展开，避免 Zod `z.coerce` 输入类型退化；排除非 JSON 字节流/HTML 端点，防止误用 `contractRequest`）；搭配 `apps/web/src/lib/contract-client.ts`（`contractRequest(method, template, options)`），编译期强校验路径模板、`params`、`query`、`body` 与返回值 `data`。
   - **小程序产物**：校验证明清单元数据每一项均存在于 `contracts/openapi.json` 后，确定性生成 `apps/miniprogram/lib/routes.js`（保持 `ACTION_ROUTE_MAP`、`ALLOWED_API_ROUTE_SPECS` 与 `isAllowedMiniProgramApiPath` 导出契约不变）。
2. **全量切换 Web 请求层至 `contractRequest`，消灭双轨**：
   - 将 Web 全部业务 API 模块（`auth`、`account/project/dashboard`、`person-binding`、`lineage`、`articles`、`books`、`census`、`census/h5` 及组件内直调）统一收口至 `contractRequest`，删除重复手写响应 DTO；仅保留文件流上传 `apiUpload` 与通用低层 `performEnvelopeFetch`。
3. **将小程序手写 JS 纳入 Biome 检查并接入 CI 防漂移门禁**：
   - `biome.json` 纳入 `apps/miniprogram/**/*.js`（排除 `lib/generated/**` 与 `*.generated.js`），清理既有格式与 lint 问题，随 `pnpm exec biome check .` 在 `lint:api` 自动执行。
   - 在 `tests/runtime/` 新增契约派生一致性测试，并将 `pnpm clients:check` 接入 `.github/workflows/verify.yml`。

## 权衡与后果

- **正面**：任何后端 OpenAPI 路径、参数、请求体或响应变更都会在 Web TypeScript 编译期、小程序白名单构建期与 `pnpm clients:check` 中即时暴露；消除双端手写重复定义与规范检查盲区。
- **代价**：新增或修改后端接口后，流程更新为 `pnpm contract:export && pnpm clients:gen`；跨仓库场景仍可继续单独读取只读契约文件 `contracts/openapi.json`。
