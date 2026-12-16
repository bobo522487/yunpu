# 云谱小程序架构硬化改造任务清单

- **日期**：2026-12-16
- **来源决策**：ADR-0096（运行边界、生产微信登录、中继退役）、ADR-0097（跨端共享语义、契约与质量门禁）
- **术语依据**：`GLOSSARY.md`（人物聚合、单一真相源、契约优先、环境对等性、优雅降级）
- **状态**：实施中（A1 代码/文档完成，生产秘密待注入；A2、A3 代码/文档/测试完成，CloudBase 控制台下线待执行）；本清单为本地跟踪底稿，可按 `docs/agents/issue-tracker.md` 拆为 GitHub Issues（父 Issue 对应本清单）。
- **非目标**：不重写小程序框架（Taro/uni-app）、不改数据库/RLS 模型、不迁移 CloudBase 数据/认证、不提前分包。

## 决策摘要

1. `develop → prod` 为**临时过渡**，最终恢复 `develop → dev` 的开发/生产隔离（ADR-0096 §1）。
2. 生产启用完整微信登录链路（静默换态、登录自动绑定微信、扫码），`WECHAT_MP_APP_SECRET` 通过部署秘密注入（ADR-0096 §2）。
3. 删除 `apps/miniprogram/cloudfunctions/yunpu-auth-relay` 与云开发中继模式（ADR-0096 §3）。
4. 人物聚合写语义、API 契约与客户端错误映射收敛为单一来源，并补齐 WXML/JS 门禁、页面拆分、性能基线与可观测性（ADR-0097）。

## 任务总览

| ID | 任务 | 优先级 | 依赖 | ADR |
| --- | --- | --- | --- | --- |
| A1 | 生产微信小程序凭据与启动校验 | P0 | — | 0096 §2 |
| A2 | 静默换态/微信绑定失败的结构化降级与可观测 | P0 | — | 0096 §2 |
| A3 | 删除 `yunpu-auth-relay` 与小程序云开发模式 | P0 | — | 0096 §3 |
| A4 | 生产微信链路冒烟与回滚预案 | P1 | A1, A2 | 0096 §2 |
| A5 | 恢复开发环境并退出 `develop → prod` 过渡 | P1 | — | 0096 §1 |
| B1 | 小程序统一 `ApiError` 映射，移除文案正则分支 | P1 | — | 0097 §2 |
| B2 | 全量 WXML 静态守卫测试 | P1 | — | 0097 §4 |
| B3 | 小程序逻辑层 lint 门禁 | P1 | — | 0097 §4 |
| B4 | 发布前 WXML 真实编译预检 | P1 | — | 0097 §4 |
| B5 | 人物聚合写载荷与表单转换下沉共享核心 | P1 | — | 0097 §1 |
| B6 | 小程序 API 路径/白名单单一来源与契约比对 | P1 | A3 | 0097 §3 |
| B7 | 架构文档清单去漂移并加生成校验 | P1 | — | 0097 §4 |
| C1 | 建立 `setData` / 渲染性能基线（先测后改） | P2 | — | 0097 §5 |
| C2 | 拆分 `lineage-session` 状态切片 | P2 | C1, B5 | 0097 §5 |
| C3 | 拆分画布页组件与样式 | P2 | C1, C2 | 0097 §5 |
| C4 | 全局错误遥测、请求关联与更新管理 | P1 | — | 0097 §6 |
| C5 | 固定 Node/pnpm 本地工具链并加小程序校验脚本 | P1 | — | 0097 §7 |

---

## A. 运行边界与认证（ADR-0096）

### A1 生产微信小程序凭据与启动校验（P0）

- [ ] 生产部署秘密配置 `WECHAT_PROVIDER=miniprogram`、`WECHAT_MP_APP_ID=wx6e775e5a09ac0465`、`WECHAT_MP_APP_SECRET`、`WECHAT_MP_ENV_VERSION`（与实际发布版本一致）；确认秘密不入库、不进客户端与日志。（待运维在生产注入；代码与文档已就绪）
- [x] `apps/api/src/env.ts` 增加生产启动校验：显式 `WECHAT_PROVIDER=miniprogram` 时缺少 AppID/Secret 应启动失败并指出缺项；不允许生产隐式落入 `dev` 模式。
- [x] 补充/更新 `apps/api/test/env-production.test.ts` 与 `wechat-mp-gateway` 相关单测。

**验收标准**
- 生产 `POST /api/v1/auth/wechat/miniprogram/session` 不再返回 `500 尚未配置微信小程序密钥`；已绑定用户返回 `200 + token`，未绑定返回 `bound: false`。
- 生产短信/密码登录返回 `boundWechat: true`（首次登录绑定 openid），数据库中该用户存在 `auth.account(providerId=wechat)` 记录。
- 缺失配置的生产启动测试断言失败并给出明确缺失项。

### A2 静默换态/微信绑定失败的结构化降级与可观测（P0）

- [x] `exchangeMiniProgramSession` 将微信侧失败与配置缺失映射为结构化 `AppError`（区分未配置、微信拒绝、网络超时），不返回裸 `INTERNAL 500`。
- [x] `bindMiniProgramWechatAccount` 失败不阻断主登录，但记录事件与失败原因（含 `request_id`、`user_id`、错误码），不再静默吞错。
- [x] 小程序 `lib/session.js`：静默换态失败降级为已确认的游客态；区分非预期错误并保留可上报数据；不阻塞页面渲染。

**验收标准**
- 单元测试覆盖：配置缺失、微信返回错误、网络超时、已绑定/未绑定、绑定冲突（openid 属于其他账号）五种分支。
- 模拟微信失败时，页面仍可进入「我的」页并完成短信/密码登录。
- 服务端日志可按 `request_id` 检索到失败原因。

### A3 删除 `yunpu-auth-relay` 与小程序云开发模式（P0）

- [x] 删除 `apps/miniprogram/cloudfunctions/yunpu-auth-relay/` 目录与 `project.config.json` 的 `cloudfunctionRoot`。
- [x] 移除 `apps/miniprogram/config.js` 的 `USE_CLOUD_RELAY`、`CLOUD_ENV_ID`、`CLOUD_FUNCTION_NAME` 及对应注释；移除 `app.js` 中 `wx.cloud.init`。
- [x] 精简 `apps/miniprogram/lib/yunpu-client.js` 为单一 HTTPS 直连通道；保留路径白名单，后续按 B6 收敛来源。
- [x] 删除/改写中继相关测试（`tests/miniprogram/yunpu-client.test.ts` 中 ACTION_ROUTE_MAP 正则比对与中继分支用例），保留直连与白名单断言。
- [x] 文档收口：`docs/wechat-miniprogram-setup.md` 第二节移除操作步骤（仅保留历史链接）、ADR-0095 对应段落标注已退役。
- [ ] 运营操作：在 CloudBase 控制台确认 `yunpu-auth-relay` 已无流量后下线（不回退代码删除）。（待运维在控制台执行）

**验收标准**
- `grep -rn "yunpu-auth-relay\|USE_CLOUD_RELAY\|CLOUD_ENV_ID\|CLOUD_FUNCTION_NAME" apps tests docs` 仅剩 ADR/历史说明中的引用。
- `apps/miniprogram` 中不存留 `wx.cloud` 调用；`pnpm run test:all` 中小程序相关测试通过；`wechatide compile_wxml` 全部页面编译通过。

### A4 生产微信链路冒烟与回滚预案（P1）

- [ ] 编写并执行生产/体验版冒烟用例：首次登录（密码/SMS）自动绑定微信 → 重开小程序静默换态免登 → 退出后短信登录 → 网页端扫码登录确认。
- [ ] 明确配置回滚方式（回退环境变量/重启 API），记录在 `docs/wechat-miniprogram-setup.md`。
- [ ] 验证失败时记录微信侧 errcode 与 `request_id`。

**验收标准**
- 真机（至少 iOS 或 Android 其一）与开发者工具均通过；冒烟结果与时间写入发布记录。

### A5 恢复开发环境并退出 `develop → prod` 过渡（P1）

- [ ] 恢复本地开发链路（`scripts/env.sh up development` + API/Vite + `yunpu-dev.t-plus.com.cn` 隧道或等效预览环境），提供可重复的健康检查命令与执行记录。
- [ ] 微信公众平台 `request` 合法域名补齐 `https://yunpu-dev.t-plus.com.cn`。
- [ ] 满足退出条件后：`ENV_VERSION_MAP.develop` 恢复为 `"dev"`；同步更新 `config.js` 注释、ADR-0095 指向、`docs/wechat-miniprogram-setup.md`、`tests/miniprogram/yunpu-client.test.ts`。
- [ ] 若开发环境仍未就绪，在本清单记录阻塞原因与下一次检查时间，保持过渡期约束（不在开发版对生产真实家族执行破坏性调试）。

**验收标准**
- 开发者工具 `develop` 请求命中开发域名且登录/图加载正常；生产默认路由矩阵单测恢复为 `release/trial → prod`、`develop → dev`。
- 过渡期间生产域名不回退、不变更合法域名列表。

## B. 契约、共享语义与门禁（ADR-0097）

### B1 小程序统一 `ApiError` 映射（P1）

- [ ] 在 `apps/miniprogram/lib/` 新增统一错误构造/解码，保留 `code`、`statusCode`、`message`、`details`、`fieldErrors`。
- [ ] `lib/session.js` 的 `loginWithSms`、`loginWithPassword`、`authedGet`、`authedMutate` 与 `callAction` 全量改用统一错误；401 统一清会话并抛出 `UNAUTHORIZED`。
- [ ] `lib/lineage-session.js` 中依赖 `err.code`/中文文案正则的分支（如本人绑定手机号不一致判定）改为依据错误码；补齐 409 并发冲突提示与刷新重试路径（如适用）。

**验收标准**
- 新增单测覆盖服务端 `{ ok:false, code, message, fieldErrors }` → `ApiError` 字段保真；不存在仅凭中文文案判码的新逻辑。
- 绑定短信发送失败、验证码错误、并发冲突在模拟传输层下走正确分支。

### B2 全量 WXML 静态守卫测试（P1）

- [ ] 新增 `tests/miniprogram/wxml-static-guard.test.ts`：遍历 `apps/miniprogram/**/*.wxml`，校验标签配对、引号闭合、`wx:else` 必须紧邻 `wx:if`/`wx:elif`、禁止同一节点混用 `wx:else` 与 `wx:for`。
- [ ] 测试内置反例夹具（复现 `a5a4270` 修复前的 `wx:else + wx:for` 片段）断言能拦截。
- [ ] 确认 `pnpm test:all` 会执行该测试。

**验收标准**
- 注入上述错误模式时测试失败并指出文件与位置；当前仓库全量通过。

### B3 小程序逻辑层 lint 门禁（P1）

- [ ] 为 `apps/miniprogram/**/*.js`（排除 `lib/generated/**`、`icons.generated.js`、`theme-presets.generated.js`）配置 Biome 或等价 lint，并纳入 `pnpm run lint`。
- [ ] 不改变 `apps/api`/`packages` 现有 Biome 规则集；处理存量违规（未使用变量、重复键、不可达代码等）。

**验收标准**
- `pnpm run lint` 在小程序 JS 违规时失败；存量代码检查通过。

### B4 发布前 WXML 真实编译预检（P1）

- [ ] 新增 `pnpm miniprogram:verify`（或 `miniprogram:compile`）脚本/文档流程：使用 `wechatide compile_wxml` 编译 `pages/**/*.wxml` 与自定义组件模板（至少覆盖 `pages/lineage/tree`、`pages/me/index`、`pages/family/index`、`pages/book/reader`、`pages/book/index`、`pages/auth/confirm`）。
- [ ] 在 `docs/wechat-miniprogram-setup.md` 增加发布前必跑步骤与失败处理；具备 CI 条件时再接入自动化。

**验收标准**
- 预检脚本/流程可重复执行并输出逐页成功结果；出现 WXML 语法错误时退出码非 0。

### B5 人物聚合写载荷与表单转换下沉共享核心（P1）

- [ ] 识别并迁移纯函数：`buildInlineAggregatePayload`、`buildEditPersonAggregatePayload`、`buildCreateRelativePayload`、`buildCreateProgenitorPayload`、`emptyEditForm`/`toEditForm`、相关日期/字段归一化（优先无 wx/DOM 依赖部分）。
- [ ] 落到 `packages/genealogy-core`（或独立纯包），Web 直接导入；小程序经 `pnpm core:cjs:gen` 生成 CJS 消费，删除小程序侧重复实现。
- [ ] 测试使用 `@yunpu/shared` Zod 输入 Schema 校验生成载荷，并共享同一组用例覆盖 Web 与小程序（含字号/名号/属性/事件增删改、在世/卒年约束、关系角色映射、只读本人自编辑边界）。

**验收标准**
- 小程序与 Web 不再各自实现同一载荷构建；`core:cjs:check` 通过；两端共享用例通过；改动后小程序编译与既有 862 行 `lineage-session.test.ts` 等价覆盖不退化。

### B6 小程序 API 路径/白名单单一来源与契约比对（P1）

- [ ] 以 `apps/api/src/openapi/operations.ts` 或服务端路由注册表为权威，生成/导出供小程序使用的路径常量与允许的方法集合（或测试内自动比对）。
- [ ] 小程序内所有 `/api/v1/...` 字面量与模板路径收敛到集中模块；白名单不再手工复制。
- [ ] 新增测试：从 `apps/miniprogram` 提取全部请求路径模式并断言与 API operations 匹配，未知路径失败。

**验收标准**
- 新增 API 路径遗漏登记时测试失败；`tests/miniprogram/yunpu-client.test.ts` 不再包含对中继源码的正则对象抽取。

### B7 架构文档清单去漂移并加生成校验（P1）

- [ ] 更新 `docs/architecture.md`：移除已删除的 `organization`/`invite` 模型与旧迁移范围，补充 `census`、`gedcom`、`media`、`person-binding` 等现行模块/边界说明。
- [ ] 将「API 模块清单、数据库表清单、迁移范围、工作区脚本」改为脚本生成区块 + `--check` 校验（或测试断言），手写区仅保留原则与边界。

**验收标准**
- 实际目录/迁移变更未同步文档时 `pnpm run docs:check`（或等价门禁）失败；当前文档与代码一致。

## C. 端侧结构、性能与可观测性（ADR-0097）

### C1 建立 `setData` / 渲染性能基线（先测后改）（P2）

- [ ] 构造/复用 ≥300 人谱系夹具（含五服初始折叠与展开全谱两种状态），在开发者工具与真机测量：`setData` 调用次数与字节量、布局计算耗时、首屏可交互时间、滚动/缩放帧率感受。
- [ ] 记录数值基线到本清单或独立 `docs/` 记录；设定后续拆分不得劣化的阈值。

**验收标准**
- 有可复现的测量方法与前后数据；C2/C3 的改动以该基线对比验收。

### C2 拆分 `lineage-session` 状态切片（P2）

- [ ] 按职责拆分（可先作为 `lib/lineage-session/` 子模块）：图谱加载/导航/搜索、人物详情与扩展档案、就地编辑与聚合保存、本人绑定与三步向导；共享状态通过显式状态对象与注入接缝传递。
- [ ] 纯转换函数随 B5 下沉共享核心；保留 `createMiniProgramLineageSession` 对页面暴露的稳定接口或做一次显式迁移。
- [ ] 为每个切片补充/迁移单测，保持 `lineage-session.test.ts` 场景全通过。

**验收标准**
- 单文件职责边界清晰（无跨切片私有状态直改）；测试全绿；页面层仅保留 wx 适配与视图状态。

### C3 拆分画布页组件与样式（P2）

- [ ] 拆分 `pages/lineage/tree.wxml` 与 `tree.wxss` 为自定义组件：画布与工具条、人物详情分区面板、本人绑定向导、编辑/新增人物弹窗（按依赖与复用价值排序）。
- [ ] 组件通过 properties/events 交互，避免把整页 `session` 透传为组件内部全局；保持现有视觉与交互（以 ADR-0093 对齐基线为准）。
- [ ] 配合 C1 复测 `setData` 字节量与渲染耗时，不劣化基线。

**验收标准**
- 模板拆分后核心流程（打开详情、分区编辑、绑定、加人）人工/自动化验证通过；`wx:key` 与滚动性能无回退。

### C4 全局错误遥测、请求关联与更新管理（P1）

- [ ] 在 `app.js` 接入 `wx.onError`、`wx.onUnhandledRejection`，通过 `wx.getRealtimeLogManager`（或约定上报通道）记录脱敏后的错误摘要与当前页面。
- [ ] 客户端请求附带请求关联 ID（若服务端暂不支持 `X-Request-Id`，先落客户端日志并与响应时间关联），覆盖登录、静默换态、图加载、聚合保存、绑定关键路径。
- [ ] 接入 `wx.getUpdateManager`，发现新版本提示重启；关键接口变更配套最低版本策略（或服务端兼容期说明）。
- [ ] 隐私审查：日志不记录密码、验证码、Bearer 令牌、完整手机号/邮箱与敏感字段。

**验收标准**
- 模拟未捕获异常可在实时日志/上报中按页面与请求 ID 检索；隐私字段扫描单测通过。

### C5 固定 Node/pnpm 本地工具链并加小程序校验脚本（P1）

- [ ] 在仓库固定 Node 版本（`.node-version` 或等价方式）并与 `engines`/CI 对齐；明确 Corepack/pnpm 启用步骤，修复本机 pnpm shim 不可用问题。
- [ ] 在根 `package.json` 提供 `miniprogram:verify` 汇总入口（WXML 静态守卫 + 小程序 JS lint + 可选真实编译预检），并写入 README/贡献说明。

**验收标准**
- 新克隆环境按文档可执行 `pnpm install && pnpm run miniprogram:verify`；本地与 CI 的 Node 主版本一致（当前 CI 为 Node 26）。
