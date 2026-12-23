# ADR-0169: 小程序契约派生具名操作模块与 53 条路由暴露边界

- **状态**：已采纳
- **日期**：2026-12-23
- **关联**：ADR-0120、ADR-0143、ADR-0155

## 背景

在 [ADR-0120](ADR-0120-openapi-generated-clients-and-miniprogram-biome.md) 落地后，Web 端已全量切换为强类型 `contractRequest`，但微信小程序端仍处于「被动正则白名单 + 业务层手拼 URL」状态：

1. `scripts/miniprogram-routes.manifest.json` 仅声明 27 条旧接口，而业务代码实际调用了 53 条 OpenAPI 已声明接口，导致家族管理分包、我的日历与直系委托审批等 35 处调用点在运行期被 `DISALLOWED_API_PATH` 拦截；
2. 页面手拼 URL 与手写响应字段解包缺乏静态约束，出现 3 处 `?query` 混入 `path`、2 处不存在的响应字段（`jr.requests`、`memRes.members`）、2 处多余请求体 `{}` 以及 `subpackages/**/*.js` 未纳入 `checkJs` 检查。

## 决策

### 1. 扩展 `scripts/gen-api-clients.ts` 生成小程序具名操作模块

- 在 `scripts/miniprogram-routes.manifest.json` 中为全部允许路径声明稳定 `name`（以及可选 `auth: "optional"` 标记与 `urlBuilders`），继续由 `contracts/openapi.json` 校验存在性。
- `pnpm clients:gen` 同步输出三份小程序契约产物（`pnpm clients:check` 守卫零漂移）：
  - `apps/miniprogram/lib/routes.js`：保留为 `yunpu-client.js` 内部第二道运行时安全闸门；
  - `apps/miniprogram/lib/generated/api-client.js`：零外部依赖 CJS 具名操作模块，封装路径编码、query 过滤、GET 缓存 `{ fresh }` / `api.isFresh.<op>` 与非 JSON `urls.*` 构造器；
  - `apps/miniprogram/lib/generated/api-client.d.ts`：独立自包含类型声明，零 `@yunpu/shared` 外部导入，供 `jsconfig.json` 做 `checkJs` 校验。
- 新增极薄绑定模块 `apps/miniprogram/lib/api-client.js`，将生成操作绑定至 `session.js` 的传输适配器（新增 `optionalGet` 收口 `invites/preview` 的可选鉴权，5 个认证 `actions` 继续留在 `yunpu-client` / `session` 内部）。

### 2. 收口暴露边界至 53 条路由，并启用分包 `checkJs`

- 正式纳入缺失的 26 条 OpenAPI 已声明接口（覆盖家族管理全分包含删除家族、我的日历与提醒订阅、直系委托审批），总计 53 条。
- 继续严格禁止：删除谱系人物（`DELETE /persons/{personId}`）、谱文/谱书编辑与印刷级 PDF 导出任务。
- 响应与 OpenAPI `{ ok, data }` 的 `data` 保持 1:1 一致，不做隐式二次拆箱。
- 将 `subpackages/**/*.js` 纳入 `apps/miniprogram/jsconfig.json`。

### 3. 全量迁移与静态门禁

- 全部页面、分包、组件、5 个 `lib/*-flow.js` 及 2 处非 JSON URL 构造统一切换至 `lib/api-client.js`，并删除各页面冗余的 `clearGetCache()` 调用。
- 新增 `tests/miniprogram/api-client-contract.test.ts` 静态门禁，禁止在 `lib/session.js` / `lib/api-client.js` / `lib/routes.js` / `lib/generated/` 之外出现任何 `/api/v1/` 字面量或 `authedGet`/`authedMutate`/`optionalGet` 引用。

## 后果

- 新增或调整小程序后端接口时，必须同步更新 `scripts/miniprogram-routes.manifest.json` 并运行 `pnpm clients:gen`。
- 路径拼错、query 混入 path、响应字段漂移与多余请求体均在 `pnpm run lint:miniprogram` 与 `tests/miniprogram/` 阶段直接拦截。
