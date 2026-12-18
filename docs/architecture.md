# Yunpu System Architecture

本文档描述 Yunpu 仓库的整体架构、运行技术栈、模块职责、依赖方向与系统边界。所有路径、模块与约束均对照当前代码库（迁移至 `0073`、决策至 `ADR-0120`）整理。

---

## 一、运行环境与技术栈

- **运行时与包管理**：Node.js `>=26.13.0`（原生 TypeScript 类型剥离，经 `scripts/ts-ext-register.mjs` 通过同步 `module.registerHooks` 注册），`pnpm@12.18.0`。本仓库禁止使用 Bun 运行时或 `bun:test`。
- **后端（`@yunpu/api`）**：Hono + `@hono/node-server` + Zod + Better Auth + Drizzle ORM + `pg` + `@aws-sdk/client-s3`。只提供 `/api/*` JSON/媒体流，不渲染登录页。
- **Web 前端（`@yunpu/web`）**：React 19 + Vite 8 + TanStack Router / Query + Tailwind CSS 4 + Zustand，位于 `apps/web`。通过 `@yunpu/shared` 与 `@yunpu/genealogy-core` 复用跨端契约，并消费由 `contracts/openapi.json` 自动生成的强类型客户端 `apps/web/src/lib/openapi.generated.ts` + `contract-client.ts`（ADR-0120）。本地开发默认通过 `pnpm dev` 同时启动 API（`3001`）与 Vite `/api` 同源代理（`3000`）。
- **微信小程序（`apps/miniprogram`）**：微信原生 WXML/WXSS/CommonJS 运行时。共享逻辑（布局、称谓、写命令构造、权限谓词等）由 `packages/genealogy-core` 经 `pnpm core:cjs:gen` 生成 CJS 与 `.d.ts` 到 `apps/miniprogram/lib/generated/genealogy-core/`；设计令牌由 `packages/design-tokens` 经 `pnpm tokens:gen` 生成；路由白名单 `apps/miniprogram/lib/routes.js` 由 `scripts/gen-api-clients.ts` 从 OpenAPI 契约派生。
- **数据存储与基础设施**：PostgreSQL 18（启用 `ltree` 扩展与 `FORCE ROW LEVEL SECURITY`）、S3 兼容对象存储（开发/测试环境由 `scripts/env.sh` 拉起，使用 `pgsty/silo`）；生产为单机 Podman + Caddy 2 + OSS 拓扑（详见 [production-docker-deployment.md](production-docker-deployment.md)）。
- **代码检查与测试**：
  - 根目录与后端/小程序 JS 格式、导入边界与 API 类型：`biome.json` + `apps/api/tsconfig.json`（`pnpm run lint:api`）；
  - 小程序 JSDoc 与空安全静态检查：`apps/miniprogram/jsconfig.json`（`pnpm run lint:miniprogram`）；
  - Web 前端 ESLint + TypeScript：`apps/web/eslint.config.js` + `tsc -b`（`pnpm run lint:web`）；
  - 派生资产防漂移：`pnpm contract:check`、`pnpm clients:check`、`pnpm tokens:check`、`pnpm core:cjs:check`、`pnpm icons:check`。

---

## 二、工作区与模块划分

```text
yunpu/
├── apps/
│   ├── api/                 # Hono API 服务、Better Auth、租户事务与 12 个业务模块
│   │   ├── src/
│   │   │   ├── app.ts       # Hono 根应用、中间件、错误兜底、/api/health、/api/ready、AppType
│   │   │   ├── index.ts     # 启动入口（S3 初始化、HTTP 服务、优雅关闭连接池）
│   │   │   ├── access.ts    # 纯家族成员角色检查（public.project_member + deleted_at IS NULL）
│   │   │   ├── media.ts     # 公开/代理媒体探测与读取辅助
│   │   │   ├── storage.ts   # S3Client 初始化与 HeadBucket 探活
│   │   │   ├── openapi/     # OpenAPI 操作注册表（CONTRACT_OPERATIONS）
│   │   │   ├── db/          # withTenantTransaction / withAnonymousDefinerTx（唯一租户事务入口）
│   │   │   ├── lib/         # HTTP 助手、唯一 SQLSTATE/AppError 映射、分页、审计日志、限流
│   │   │   ├── middleware/  # authMiddleware、login-rate-limit
│   │   │   └── modules/     # auth / account / project / folder / lineage / person /
│   │   │                    # person-binding / article / book / census / gedcom / media
│   │   └── test/            # API 单元与契约/边界测试
│   ├── web/                 # @yunpu/web 前端工作台与 H5 采丁页
│   └── miniprogram/         # 微信小程序（原生页面、组件与纯 JS 会话/排版域控制器）
├── contracts/
│   └── openapi.json         # 只读 HTTP 契约权威，由 scripts/export-contract.ts 导出
├── packages/
│   ├── db/                  # Drizzle schema（auth / tenant / genealogy / documents / census）与迁移（0000~0073）
│   ├── shared/              # 跨端共享枚举、错误码、Zod 校验与 DTO Schema
│   ├── genealogy-core/      # Web 与小程序共享的无副作用谱系领域核（拓扑、布局、称谓、写命令等）
│   └── design-tokens/       # Web CSS 与小程序 WXSS/theme.json 唯一令牌源
├── scripts/                 # env.sh、dev.mjs、export-contract.ts、gen-*.ts/mjs、gc-media.ts、seed-demo.ts
└── tests/                   # 集成与边界测试（env / auth / api / console / genealogy / miniprogram / runtime / security）
```

### API 业务模块职责（`apps/api/src/modules/`）

所有业务路由统一挂载于 `/api/v1`，采用顶层家族工作区模型（ADR-0078 已彻底移除 `organization` 层）：

| 模块 | 职责概要 |
| :--- | :--- |
| `auth` | Better Auth 集成、密码/短信登录与重置、微信扫码与小程序静默交换/登录、新用户示例家族初始化 |
| `account` | 当前登录用户资料、改密、手机/邮箱/微信绑定与解绑 |
| `project` | 家族工作区 CRUD（姓氏、郡望、堂号、源流、配色主题）、成员管理、邀请创建/重发/撤销/接受、入族申请审批 |
| `folder` | 家族内按 `kind`（`lineage` / `article` / `book` / `media`）隔离的一级平铺分组 |
| `lineage` | 世系谱表 CRUD、始祖联动创建、整数 `version` CAS 与成员阅读目录 |
| `person` | 人物聚合与子树读写、`ltree` 增量投影、7 类人物关系、生平事件/属性、`window` / `wufu` 子图引擎、`person.avatar_asset_id` 头像派生（ADR-0119） |
| `person-binding` | 成员与本人节点绑定/解绑及待认领智能匹配推荐 |
| `article` | 谱文 CRUD、CAS 修订历史/恢复与富文本图片资产（`article-assets`）上传及受控读取 |
| `book` | 谱书 CRUD/排序/复制、摘要/详情拆分的版本快照（`book_edition`，ADR-0118）、印刷定稿与移动端发布、二维码生成 |
| `census` | 二维码微信/H5 采丁任务、AES-256-GCM 敏感字段加密暂存、审核合并入谱与宗亲自主撤回/修改 |
| `gedcom` | GEDCOM 7.0 导出、预检导入与全谱替换 |
| `media` | `media_asset` 与 `media_link` 资源管理、`projects/` 命名空间校验、魔数探测与离线媒体 GC 服务 |

---

## 三、依赖方向与架构护栏

由根目录 `biome.json`、`apps/web/eslint.config.js`、`apps/miniprogram/jsconfig.json` 与 `tests/runtime/` 共同强制守卫：

1. **包级单向依赖**：`packages/shared` 严禁导入 `apps/**` 或 `**/modules/**`；`packages/genealogy-core` 保持零运行时外部依赖；`apps/web` 仅允许依赖 `@yunpu/shared` 与 `@yunpu/genealogy-core`，严禁导入 `@yunpu/db`、`apps/api` 或 Bun API（见 `tests/runtime/web-workspace-boundary.test.ts`）。
2. **契约与派生客户端防漂移**：`apps/web/src` 业务模块与组件一律经 `contractRequest` 调用 OpenAPI 声明的 JSON 端点，禁止新增手写裸 `apiRequest`（仅保留二进制流上传与 GEDCOM 下载）；小程序接口白名单严格由 `scripts/miniprogram-routes.manifest.json` + OpenAPI 校验派生（见 `tests/runtime/openapi-client-drift.test.ts`）。
3. **模块封装边界**：禁止跨模块导入内部 `queries.ts`、`*.repo` 或 `*.route`，模块间协作统一经由对方公开服务 API（`biome.json` `noRestrictedImports` 拦截）；禁止引入纯透传中间层（见 `tests/runtime/no-passthrough-layer.test.ts`）。
4. **单连接事务卫生与禁止 Bun**：`apps/api/src/modules/**` 严禁导入 `db/pool`、`businessPool`、`withUser` 或调用 `createDb`（`modules/auth/better-auth.ts` 除外），且**禁止在单 `pg.Client` 事务内使用 `Promise.all/allSettled/race/any`** 避免并发出错连环触发 `25P02`（分别由 `tests/runtime/no-pool-import.test.ts` 与 `tests/runtime/no-tx-promise-all.test.ts` 守卫）。全仓禁用 `bun` / `bun:test`（`tests/runtime/no-bun-scripts.test.ts`）。

---

## 四、数据模型与契约概览

数据库分为两大 schema（定义位于 `packages/db/src/schema/`，迁移覆盖 `0000`~`0073`）：

- **`auth` schema**（Better Auth 管理）：`auth.user`、`auth.session`、`auth.account`、`auth.verification`。
- **`public` 租户业务 schema**（全表启用 `FORCE ROW LEVEL SECURITY`）：
  - **家族协作**：`project`、`project_member`、`invite`、`project_join_request`、`audit_log`。
  - **谱系与媒体**：`folder`、`lineage`、`media_asset`、`person`、`person_name`、`person_attribute`、`person_relation`、`lineage_projection`、`person_event`、`media_link`、`project_person_binding`。
  - **谱文与谱书**：`article`、`article_revision`、`book`、`book_edition`、`article_person_ref`、`article_lineage_ref`。
  - **采丁工作流**：`census_task`、`census_submission`。

核心数据库与系统级不变量：

- **可见性与隐私下沉 RLS**：`public.book`、`public.book_edition`、`public.article`、`public.person`、`public.media_asset` 与 `public.person_attribute`/`person_event` 的 `viewer` 可见性过滤统一在 PostgreSQL `tenant_select` RLS 策略强制执行（`0069`）；`app.can_download_project_media`（`0071`）对全角色校验对象键路径归属并对同名资产 fail-closed。
- **头像单一真源（ADR-0119 / `0072`–`0073`）**：`person.avatar_asset_id` 经复合外键 `fk_person_avatar_asset`（`ON DELETE SET NULL (avatar_asset_id)`）指向受 RLS 保护的 `media_asset`，读取端统一通过 `fetchPersonAvatarMap` 派生输出，已彻底删除冗余列 `person.avatar_key`。
- **谱系与并发约束**：`GX001` 祖先环检测触发器（`INITIALLY IMMEDIATE`）、`GX011` 父母边上限、配偶规范序、同项目同 `kind` 唯一目录、`ltree` 增量投影与 `text_pattern_ops` 前缀索引；项目/谱系图/人物/谱文/谱书均以整数 `version` 做乐观锁 CAS，冲突返回 `409 VERSION_CONFLICT`。
- **HTTP 契约唯一源**：`apps/api/src/openapi/operations.ts` 注册全量端点，`scripts/export-contract.ts` 生成 `contracts/openapi.json`（`pnpm contract:check`），`scripts/gen-api-clients.ts` 派生 Web/小程序契约产物（`pnpm clients:check`），`tests/runtime/contract-conformance.test.ts` 校验实时响应与 Schema 一致性；校验错误统一为裸 `fieldErrors`（表单级 `.refine()` 错误落于 `details._form`）。

---

## 五、租户事务与系统边界

所有业务读写租户表**必须**经 `apps/api/src/db/with-tenant-transaction.ts`：

- **`withTenantTransaction({ userId, readOnly }, fn)`**：
  - 将 `BEGIN [READ ONLY]` 与 `SET LOCAL ROLE genealogy_app` 合并为单次简单协议往返（纯读场景可设 `readOnly: true` 下推至 PostgreSQL 只读事务）；随后通过 `SELECT set_config('app.user_id', $1, true), current_user` 写入事务局部用户身份并断言角色，连接返回前统一 `COMMIT` 或 `ROLLBACK`（失败或连接级异常时 `release(true)` 销毁会话）。
  - 租户成员权限校验统一经 [access.ts](file:///home/bobo/Projects/yunpu/apps/api/src/access.ts) 基于 `public.project_member` + `project(deleted_at IS NULL)` 单关系判定。
- **`withAnonymousDefinerTx({ readOnly }, fn)`**：
  - 公开邀请预览、采丁扫码与 H5 匿名填报调用 `SECURITY DEFINER` 函数（`rls_definer`）的唯一入口，同样强制切换 `SET LOCAL ROLE genealogy_app`、清空 `app.user_id` 并执行角色断言与连接卫生校验。

**仅有的四处非租户事务特例（普通业务禁止复用）：**

1. **健康检查（`apps/api/src/app.ts` `probeDatabase`）**：复用 `businessPool` 执行 `SELECT version()` 供 `/api/health` 与 `/api/ready` 探测连通性。
2. **认证库（`apps/api/src/modules/auth/better-auth.ts`）**：使用 `AUTH_DATABASE_URL` 独立连接池访问 `auth` schema，不触碰租户表。
3. **数据库迁移（`packages/db/src/migrate.ts`）**：CLI 迁移执行跨租户 DDL 与策略变更，HTTP 请求禁止调用。
4. **孤立媒体对账清理（`scripts/gc-media.ts`）**：离线剧本在 `BEGIN READ ONLY` + `BYPASSRLS` 特权连接读取全租户 `person.avatar_asset_id` 关联资产、`project.icon_key` 与 `media_link` 对象键并比对 S3 清理孤立文件（详见 [ADR-0019](adr/ADR-0019-project-media-guard-and-gc.md) 与 [ADR-0119](adr/ADR-0119-person-avatar-asset-ssot.md)）。
