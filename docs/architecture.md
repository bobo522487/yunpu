# Yunpu System Architecture

本文档描述 Yunpu 仓库的整体架构、运行技术栈、模块职责、依赖方向与系统边界。所有路径与组件均对照当前代码实现整理。

---

## 一、运行环境与技术栈

- **运行时与包管理**：Node.js `>=26.13.0`（原生 TypeScript 类型剥离，经 `scripts/ts-ext-register.mjs` 通过同步 `module.registerHooks` 注册），`pnpm@12.18.0`（workspace 包含 `apps/api`、`apps/web` 与 `packages/*`）。本仓库禁止使用 Bun 运行时或 `bun:test`。
- **后端（`@yunpu/api`）**：Hono `4.13.19` + `@hono/node-server` + Zod `4.6.7` + Better Auth `1.7.27` + Drizzle ORM `0.45.4` + `pg` `8.23.1` + `@aws-sdk/client-s3`。只提供 `/api/*` JSON，不渲染登录页。
- **前端（`@yunpu/web`）**：React 19 + Vite 8 + TanStack Router / Query + Tailwind CSS 4 + Zustand，位于 `apps/web`。通过 `"@yunpu/shared": "workspace:*"` 直接复用共享枚举、错误码与 Schema，并继续由 `pnpm contract:export` 导出 `contracts/openapi.json`（Hono 路由 + `@yunpu/shared` Zod schema）作为跨端契约权威。本地开发默认通过 `pnpm dev` 同时启动 API 与 Vite `/api` 同源代理，跨源联调可配置 `CORS_ORIGINS`。见 [ADR-0013](adr/ADR-0013-monorepo-web-integration.md)。
- **数据存储与基础设施**：PostgreSQL 18（启用 `ltree` 扩展与 `FORCE ROW LEVEL SECURITY`）、S3 兼容对象存储（测试/开发环境由 `scripts/env.sh` 拉起容器，使用 `pgsty/silo`）。
- **代码检查与测试**：后端与共享包使用 Biome `2.2.6` + TypeScript `7.0.2`（`tsc --noEmit`，`pnpm run lint:api`）+ Vitest `5.1.0`；前端（`@yunpu/web`）使用 ESLint `10`（`typescript-eslint` `^8.58.2`）+ `tsc -b`（`pnpm run lint:web`）+ Vitest `5.1.0`（`@vitest/browser-playwright` / `@vitest/coverage-v8` / `@vitest/ui` 已全仓对齐 `5.1.0`，`vitest-browser-react` 为 `^2.3.0`）。前端 `typescript` 暂保留 `~6.0.3`（锁定 `6.0.3`），原因：`typescript-eslint@8.74.0`（含最新 `8.x` / `canary`）的 peerDependency 仍为 `typescript: ">=4.8.4 <6.1.0"`，在 TS `7.0.2` 下运行 `eslint .` 会直接报错 `typescript-eslint does not support TS 7.0.`（官方需待 `typescript-eslint#10940` 对接 TS `>=7.1` 后再统一升级）。`apps/api/tsconfig.json` 使用 `moduleResolution: bundler`，与仓库里的无扩展名 `.ts` 导入一致。

---

## 二、工作区与模块划分

```text
yunpu/
├── apps/
│   ├── api/                 # Hono API 服务、Better Auth 挂载、租户事务与业务模块
│   │   ├── src/
│   │   │   ├── app.ts       # Hono 根应用、全局中间件、错误兜底、/api/health、/api/ready、导出 AppType
│   │   │   ├── index.ts     # 进程启动入口（初始化 S3、启动 HTTP 服务、SIGTERM/SIGINT 优雅关闭连接池）
│   │   │   ├── access.ts    # 组织成员角色检查（非成员 404 / 权限不足 403 / 所有者冲突 409）
│   │   │   ├── media.ts     # 独立媒体/存储探测端点
│   │   │   ├── storage.ts   # S3 客户端初始化与健康检查
│   │   │   ├── db/
│   │   │   │   └── with-tenant-transaction.ts  # 业务租户唯一事务入口与瞬态重试
│   │   │   ├── lib/
│   │   │   │   ├── http.ts       # 路由共用的 HTTP 助手（如 Set-Cookie 透传）
│   │   │   │   ├── errors.ts     # 唯一的数据库错误码到 HTTP 结果映射
│   │   │   │   ├── pagination.ts # 统一游标解析与 limit + 1 切片
│   │   │   │   └── sql.ts        # 统一 SQL 时间格式等片段助手
│   │   │   ├── middleware/
│   │   │   │   └── auth.ts  # 会话校验中间件
│   │   │   └── modules/     # 业务领域模块：auth / organization / project / account / folder / lineage / person / article / book
│   │   └── test/            # API 单元与集成测试
│   └── web/                 # @yunpu/web 前端应用（Vite + React 19 + TanStack）
│       ├── src/             # 路由、组件、业务域模块（仅消费 @yunpu/shared，严禁导入 db/api）
│       └── e2e/             # Playwright 端到端测试
├── contracts/
│   └── openapi.json         # 只读契约，由 scripts/export-contract.ts 生成
├── packages/
│   ├── db/                  # PostgreSQL Drizzle schema（auth / tenant / genealogy / documents）与 SQL 迁移（0000~0028）
│   └── shared/              # 跨端共享枚举（enums.ts）、错误定义（errors.ts）、校验 Schema（schemas.ts）
├── scripts/                 # env.sh、ts-ext-register.mjs、export-contract.ts
└── tests/                   # 端到端集成测试（env / auth / console / genealogy / runtime / security）
```

### API 业务模块职责

`apps/api/src/modules/` 下按业务域分模块，所有路由统一挂载于 `/api/v1`（`app.ts` 导出 `AppType`）：

| 模块 | 挂载与职责 | 主要文件 |
| :--- | :--- | :--- |
| `auth` | 登录、注册、登出、Better Auth 集成、默认组织上下文与新用户个人默认组织范例家族数据初始化 | `better-auth.ts`, `router.ts`, `service.ts`, `provisioning.ts`, `demo-seed.ts` |
| `organization` | 组织创建、切换、成员角色管理、所有权转移、邀请创建/撤回/兑换 | `router.ts`, `service.ts`, `queries.ts`, `schema.ts`, `errors.ts` |
| `project` | 组织下谱系项目 CRUD、项目元数据（姓氏、始迁祖 `ancestor`、堂号、源流、配色主题等）与已鉴权项目媒体（`/projects/:projectId/media`）S3 上传（含魔数校验）/防嗅探读取与离线对账 GC | `router.ts`, `service.ts`, `queries.ts`, `media-gc.ts` |
| `folder` | 家族项目内平铺一级目录分组（`Folder`，支持 `kind` 区分 `lineage` / `article` / `book`）CRUD 与排序，删除时仅解绑下属内容 `folderId` | `router.ts`, `service.ts`, `queries.ts` |
| `lineage` | 家族项目内世系谱表（`Lineage`）CRUD、始祖联动生成与整数 `version` CAS | `router.ts`, `service.ts`, `queries.ts` |
| `account` | 当前登录用户个人资料与账户操作 | `router.ts`, `service.ts` |
| `person` | 谱系人物 CRUD（含生卒葬地结构化字段与 `avatarKey`）、多姓名（`person_name`）、全部 7 类人物关系（`person_relation`）、生平事件（`person_event`）、整张谱系图加载与受控子图查询 | `router.ts`, `service.ts`, `queries.ts` |
| `article` | 谱文（`Article`）CRUD 与整数 `version` CAS（冲突返回 409 及服务端最新文档）、修订快照（`ArticleRevision`）记录与恢复、已鉴权谱文富文本图片资产（`/projects/:projectId/article-assets`）S3 上传/防嗅探读取 | `router.ts`, `service.ts`, `queries.ts` |
| `book` | 谱书（`Book`）CRUD、排序、复制与整数 `version` CAS，以及谱书版本快照（`BookEdition`）生成（最多 9 份，超限显式拒绝）、印刷定稿与移动端发布状态更新、删除 | `router.ts`, `service.ts`, `queries.ts` |

---

## 三、依赖方向与架构护栏

由根目录 `biome.json` 的 `noRestrictedImports` 与 `tests/runtime/` 共同强制约束：

1. **包级单向依赖**：`packages/shared` 不得导入 `apps/**` 或 `**/modules/**`；`apps/web` 只能依赖 `@yunpu/shared`，严禁导入 `@yunpu/db`、`apps/api` 运行时代码或 `bun` API（由 `apps/web/eslint.config.js` 与 `tests/runtime/web-workspace-boundary.test.ts` 强制拦截）。
2. **模块封装边界**：任意文件不得跨模块导入其他模块的 `queries.ts`、`*.repo` 或 `*.route`，模块间协作只能调用对方的 `service.ts` 对外 API。
3. **禁止无意义中间层**：请求链路直接为 `router`（Zod 参数校验）→ `service`（事务与领域逻辑）→ `queries`（Drizzle 查询），禁止引入只做原样拷贝的 `mapper` 或 `.repo.ts` 层（由 `tests/runtime/no-passthrough-layer.test.ts` 验证）。
4. **唯一租户数据库入口**：`apps/api/src/modules/**` 禁止导入 `db/pool`、`businessPool`、`withUser` 或调用 `createDb`（`modules/auth/better-auth.ts` 访问独立 `auth` schema 除外），统一经 `withTenantTransaction` 访问租户表。

---

## 四、数据模型概览

数据库分为两个主要 schema（定义位于 `packages/db/src/schema/`）：

- **`auth` schema**（Better Auth 管理）：`auth.user`、`auth.session`、`auth.account`、`auth.verification`。
- **`public` 租户与谱系 schema**（启用 `FORCE ROW LEVEL SECURITY`）：
  - **组织与协作**：`organization`、`organization_member`、`invite`、`project`、`audit_log`。
  - **谱系核心**：`folder`、`lineage`、`person`、`person_name`、`person_relation`、`person_event`、`lineage_projection`（使用 `ltree` 存储主脉路径与世代）。
  - **谱文与谱书**：`article`、`article_revision`、`book`、`book_edition`。

数据库级不变量（在 `0012`~`0028` 迁移中落地）包括：平铺 `folder` 同项目同 `kind` 名称唯一与删除 `ON DELETE SET NULL` 解绑、目录分组类型匹配触发器（`trg_*_folder_kind`）、人物在世/生卒年份约束、同名类型唯一与唯一主名部分索引、关系防自环/禁跨谱系连边与配偶规范序（`from_person_id < to_person_id`）、父母边上限（`GX011`）、归档组织禁止写入（`GX012`）、所有者角色防降级（`GX013`）、环检测立即约束触发器（`trg_person_relation_no_cycle` `INITIALLY IMMEDIATE` / `GX001`）与基于角色的行级写策略。谱系投影由 0017 之后的逐边增量 reflow 维护，不再全表重建，也不再静默截断 64 代；路径前缀索引为 btree `text_pattern_ops`（`idx_lineage_projection_path_text`），子图查询以 `~>=~` / `~<~` 关联前缀走索引扫描。项目、谱系图、人物、谱文与谱书统一使用整数 `version` 做 CAS（0019 / 0027 / 0028），不再用 `updated_at` 字符串作为并发令牌。`@yunpu/web` 谱系、谱文与谱书工作区均经 TanStack Query 直接消费上述真实 API 与已鉴权 S3 媒体/资产端点，已彻底移除前端 IndexedDB 业务持久化与 Mock 分支，`useLineageStore`、`useArticleStore` 与 `useBookStore` 仅保留纯界面交互状态（详见 [ADR-0018](adr/ADR-0018-lineage-persistence-and-no-mock.md)）。

HTTP 契约的唯一权威是 `apps/api/src/openapi/operations.ts`；`scripts/export-contract.ts` 从注册表生成 `contracts/openapi.json`，CI 的 `contract:check` 与运行时契约测试 `tests/runtime/contract-conformance.test.ts` 防止路由、Schema 与响应漂移。校验错误统一为裸 `fieldErrors`（顶层 `.refine()` 错误保留在 `details._form`），详见 ADR-0012。

登录限流只把 `X-Forwarded-For` 当作受信任输入（`TRUST_PROXY=true`）；默认从 `@hono/node-server` 的 `getConnInfo` 读真实 socket 远端，并同时维护来源频率、账号+来源与账号渐进退避三套计数。对象存储只通过 `S3Client` 的 `HeadBucketCommand` 探活，`region` 来自配置，初始化失败由 `index.ts` 决定进程退出；不再有手写 SigV4 或 MinIO 专属健康路径。

---

## 五、租户事务与系统边界

业务请求与后台任务读写任何租户表，**必须且只能**通过 `apps/api/src/db/with-tenant-transaction.ts` 的 `withTenantTransaction({ userId }, fn)`：

- `BEGIN` 与 `SET LOCAL ROLE genealogy_app` 合并为一次简单协议往返；随后用一条 `SELECT set_config('app.user_id', $1, true), current_user` 同时写入事务局部身份并断言角色，前置往返由 5 次降为 2 次。
- `app.current_org_id` 从未被任何 RLS 策略读取，已从租户入口移除；租户隔离只依赖 `app.user_id`、RLS 谓词与成员角色校验。
- 连接释放前事务结束（`COMMIT` 或 `ROLLBACK`），`SET LOCAL` 作用域自动失效；`ROLLBACK` 失败、连接级故障或角色断言失败时以 `release(true)` 销毁会话，避免连接池复用导致跨租户串数据。
- `authMiddleware` 只挂在 `/api/v1/*`；`/api/health`、`/api/ready` 与 `/api/media/*` 不查会话。列表接口统一使用共享分页 schema 与 `limit + 1` 游标，游标非法时在查库前返回 `VALIDATION`。

**仅有的四处非租户事务入口（严禁普通业务复用）：**

1. **健康检查（`apps/api/src/app.ts` `probeDatabase`）**：复用 `businessPool` 仅执行 `SELECT version()`，供 `/api/health` 与 `/api/ready` 探测数据库连通性与 PostgreSQL 18 版本；不新建短连接，也不访问租户表。
2. **认证库（`apps/api/src/modules/auth/better-auth.ts` `authDatabase`）**：使用 `AUTH_DATABASE_URL` 独立连接池，只访问 `auth` schema 下的表，不查询业务租户表。
3. **数据库迁移（`packages/db/src/migrate.ts`）**：使用迁移命令行独立连接执行跨租户 DDL 与策略变更，HTTP 请求与普通后台任务禁止借用。
4. **孤立媒体对账清理（`scripts/gc-media.ts`）**：离线/定时对账脚本，在 `BEGIN READ ONLY` 事务中经特权/`BYPASSRLS` 连接读取全租户 `public.person.avatar_asset_id` 关联的 `public.media_asset.object_key`、`public.project.icon_key` 与 `media_link` 引用（强制校验角色权限，防止 RLS 静默过滤导致误删），再与 S3 `projects/` 前缀比对，仅清理超过宽限期且无引用的孤立对象；HTTP 请求禁止借用，详见 [ADR-0019](adr/ADR-0019-project-media-guard-and-gc.md)、[ADR-0022](adr/ADR-0022-project-rail-redesign-and-family-icon.md) 与 [ADR-0119](adr/ADR-0119-person-avatar-asset-ssot.md)。

新增第五种例外时，必须同步更新本文档并在 `docs/adr/` 记录原因。当前系统不存在「事务提交后再异步删除外部对象」的产品级写入流程。
