# ADR-0097: 小程序跨端共享语义、契约校验与交付质量门禁

- **状态**: 已采纳
- **日期**: 2026-12-16
- **关联**: 承接 ADR-0085（三端一致与共享内核）、ADR-0093（小程序 UI/UX 对齐）、ADR-0094（本人绑定向导）；配合 ADR-0096 收敛运行链路

## 背景

对小程序与跨端代码的结构审计得出以下结论（证据均为当前仓库状态）：

1. **写命令语义双份实现**：人物聚合写载荷构建（`buildInlineAggregatePayload`、`buildEditPersonAggregatePayload`、`buildCreateRelativePayload`、`buildCreateProgenitorPayload`）仅存在于 `apps/miniprogram/lib/lineage-session.js`；Web 端 `apps/web/src/features/lineage/domain/lineageSession.ts` 另有独立会话与请求实现。两端几乎不共享业务函数，`packages/genealogy-core` 只覆盖拓扑、布局、展示与派生规则，**未覆盖写模型**。
2. **错误契约在客户端降级为字符串**：`apps/miniprogram/lib/session.js` 读取服务端 `{ ok:false, code, message, fieldErrors }` 后只保留 `message` 抛普通 `Error`；`lineage-session.js` 中对 `err.code === "BAD_REQUEST" / "CONFLICT"` 的判断永远不成立，只能依赖中文文案正则兜底，脆弱且不可测。
3. **编译门禁缺失导致真实回归**：`wx:else` 与 `wx:for` 写在同一 `<view>` 上的 WXML 编译错误未被 CI 捕获，直到打开微信开发者工具才暴露（提交 `a5a4270` 修复）。现有单元测试只覆盖 JS 逻辑层，不校验 WXML 模板编译；Biome 检查范围不含 `apps/miniprogram`。
4. **单体页面与状态耦合**：`pages/lineage/tree.wxml` 1702 行（79 个 `bindtap`）、`tree.wxss` 2636 行、`lib/lineage-session.js` 2940 行，单个闭包合并鉴权、家族/谱系加载、图布局、人物详情、就地编辑、短信绑定与三步向导；自定义组件仅 `yp-icon` 一个。小程序源码约 0.55 MB，包体尚无压力，但渲染载荷与状态边界未测量。
5. **可观测性空白**：服务端有结构化日志与 `request_id`，小程序无 `wx.onError`、`wx.onUnhandledRejection`、`wx.getRealtimeLogManager`、`wx.getUpdateManager`，线上异常无法关联定位。
6. **文档漂移无守护**：`docs/architecture.md` 仍描述已移除的 `organization` 模块、`organization_member`/`invite` 表与 `0000~0028` 迁移，而当前模块无 `organization`、迁移已到 `0063`（ADR-0078 已移除组织层）。

## 决策

### 1. 人物聚合写语义单一实现（SSOT）

- 将人物聚合的**纯写载荷构建、表单 ↔ 聚合映射、可选性/校验归一化**从页面与会话闭包中抽离，作为领域核心下沉到 `packages/genealogy-core`（或独立的纯领域命令包，最终仍由 `core:cjs:gen` 生成小程序 CJS 产物）。
- Web 直接引用 TypeScript 源；小程序只消费生成产物，禁止在 `apps/miniprogram` 再维护第二份同名逻辑。
- 生成的载荷必须在测试中以 `@yunpu/shared` 的 Zod 输入 Schema 校验，并以同一组用例同时覆盖 Web 与小程序；`core:cjs:check` 继续作为漂移门禁。

### 2. 客户端错误契约保真

- 小程序请求层将 `{ ok:false, code, message, details, fieldErrors }` 与 HTTP 状态映射为统一的 `ApiError` 对象（保留 `code`、`statusCode`、`details`、`fieldErrors`），在登录、会话恢复、读写接口全路径贯通。
- 业务分支依据 `code` 判定（如号码不匹配、并发冲突、未登录、限流），禁止新增基于中文文案的正则判断；既有正则兜底随迁移移除。
- 401/会话过期走统一重登录与当前页面状态恢复，不把用户留在半登录态。

### 3. 路由、白名单与 API 契约单一来源

- 小程序访问的 API 路径、方法集合与访问白名单必须与 `apps/api/src/openapi/operations.ts`（及其导出的 `contracts/openapi.json`）保持同源：由服务端路由注册表生成或由自动测试逐条比对；禁止在客户端与云函数/文档中手工维护平行清单。
- 小程序请求路径常量集中定义，业务模块不得散落字符串拼接。
- 该决策随 ADR-0096 删除中继后只剩一份客户端白名单，仍须有契约比对测试防止再次漂移。

### 4. 小程序交付门禁

- **WXML 静态守卫**：新增 Node 测试静态校验全部 WXML（标签配对、`wx:else` 必须紧邻 `wx:if`/`wx:elif`、禁止 `wx:else` 与 `wx:for` 同节点等已知编译约束），在 `pnpm test:all` 中运行。
- **真实编译预检**：发布/上传前以 `wechatide compile_wxml` 校验受影响页面（或全部页面），并在 `docs/wechat-miniprogram-setup.md` 写明命令；能进入 CI 时优先自动化。
- **逻辑层静态检查**：将 `apps/miniprogram/**/*.js`（排除 `lib/generated/**`、`components/yp-icon/icons.generated.js`）纳入 Biome 或等价 lint，禁止与现有 `lint:api` 规则相互污染。
- **架构文档可验证**：`docs/architecture.md` 的模块、表、迁移范围清单改为从代码/文件系统生成的区块并加 `--check`；手写区只保留原则与边界，禁止人肉同步清单。

### 5. 端侧边界与性能预算

- `lib/lineage-session.js` 按状态切片拆分（图谱浏览与导航、人物详情、人物编辑、本人绑定与向导），纯转换先下沉共享核心，状态机保留注入式 `transport/storage/clock` 测试接缝。
- 画布页拆分为自定义组件（画布、人物详情分区、三步向导、编辑/新增弹窗），`tree.wxss` 随组件拆分；单次 `setData` 载荷与 WXML 节点数量以代表性样本（至少 300 人谱系、展开全谱与五服初始两种态）实测并记录基线。
- **明确不做**：不引入 Taro/uni-app 等跨端框架重写；当前 0.55 MB 不提前分包，待实测首屏/包体接近预算或真机性能不达标再评估；不改数据库/RLS 权限模型。

### 6. 小程序可观测性

- 接入全局错误采集：`wx.onError`、`wx.onUnhandledRejection`、关键 Promise 失败；使用 `wx.getRealtimeLogManager` 或等价上报通道，记录页面路由、用户角色（脱敏）、错误码、请求关联 ID。
- 客户端为每个请求生成/透传请求关联标识（如 `X-Request-Id`，若服务端暂未支持则先落客户端日志），与服务端 `logEvent` 对齐；至少覆盖登录、静默换态、图加载、聚合保存、本人绑定。
- 接入 `wx.getUpdateManager` 提示与最低版本约束，避免旧版本客户端访问已变更契约。

### 7. 本地工具链可复现

- 修复并固定 Node 与 pnpm 版本（`.node-version` / Corepack 或文档化步骤），确保 `engines.node` 声明、CI Node 26 与本地可执行版本一致；新增 `miniprogram:verify` 一类的显式门禁脚本，避免本地无法运行测试/校验。

## 权衡与后果

- **收益**：Web 与小程序共享同一写语义后，行为漂移被压到领域层单测与契约测试；错误码可判定、可重试；WXML 编译类问题在 CI 就被拦截；页面拆分后 `setData` 粒度与模块所有权清晰；文档不再因代码演进失配。
- **代价**：抽取共享命令包与拆分状态切片需要同步调整现有测试与生成脚本；WXML 静态规则需随微信语法演进维护；可观测性引入上报端与隐私字段脱敏成本。
- **非目标**：不改变人物/关系/谱系数据模型与租户事务边界，不将家族谱系数据迁移至 CloudBase 文档库或认证体系，不重写 Web 端。

## 后续

- 改造任务与验收清单见 `docs/plans/2026-12-16-miniprogram-architecture-hardening-tasks.md`；实施阶段按 ADR 编号引用本决策。
