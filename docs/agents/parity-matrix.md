# 三端能力矩阵（Parity Matrix）

权威副本：`ADR-0085`。任何一端新增 / 下线能力，必须同步修改本文件与 ADR，再改代码。

一致性优先级：**视觉与信息架构 → 行为一致 → 单一事实源 → 功能对等**。一致性不等于功能对等：小程序是移动伴侣，能力边界内「同词、同位、同结果」，边界外「明确不做」。

## 1. 导航与命名

| 项目 | Web 工作台 | 微信小程序 |
| :--- | :--- | :--- |
| 模块词 | 家族 / 谱系 / 谱文 / 谱书 / 采丁 / 设置 | 家族 / 谱系 / 谱书 / 我的 |
| 侧栏 / Tab 顺序 | 家族、谱系、谱文、谱书、采丁、设置（设置置底） | 家族、谱系、谱书、我的 |
| 家族设置入口 | 侧栏「设置」 | 不提供 |
| 个人中心 | 头像下拉 | 「我的」Tab |
| Web 专属功能提示 | — | **不出现**（不新增「更多（电脑端）」入口卡） |

## 2. 能力矩阵

| 能力 | Web | 小程序 | 说明 |
| :--- | :--- | :--- | :--- |
| 家族切换 | ✓ | ✓ | 同一 `project` 上下文，切换后各模块同步生效 |
| 谱系浏览：五服范围 | ✓ | ✓ | 共用后端 `GET /subgraph?mode=wufu` |
| 谱系浏览：全谱范围 | ✓ | ✓ | 共用 `GET /graph`；小程序按 `limit` 截断并给出降级提示 |
| 默认范围规则 | 已绑定本人 → 五服，否则 → 全谱 | 同左 | 规则由共享核心 `resolveDefaultScope` 提供 |
| 竖版 / 横版布局 | ✓ | ✓ | 卡片名 / 生卒 / 世次文案已共用 `packages/genealogy-core` 口径；布局次序当前两端各自打包，`layoutTree` 接线与画布重排同批（见 §5-5） |
| 搜索并定位族人 | ✓ | ✓ | 五服范围内检索到谱外族人时自动切全谱并定位 |
| 定位到我 | ✓ | ✓ | 仅当当前谱系包含已绑定本人时显示（ADR-0077） |
| 人物详情四段式 | ✓ | ✓ | ① 身份卡 ② 直系亲属 ③ 行传 ④ 基本资料与生卒纪事 |
| 亲属称谓 | ✓ | ✓ | 共用 `computeKinshipTitle` |
| 绑定为我 / 解除绑定 | ✓ | ✓ | 绑定关系与权限完全复用后端 |
| 本人资料自编辑 | ✓ | ✓ | `viewer` 仅本人安全字段白名单 |
| 编辑资料（他人） | ✓ | ✓ | 仅 `owner` / `editor` |
| 添加亲属 | ✓ | ✓ | 仅 `owner` / `editor`；空谱系「添加始祖」 |
| 谱书只读阅读 | ✓ | ✓ | 小程序基于 `BookEdition.pages` 结构化翻阅 |
| 谱文编辑 | ✓ | ✗ | 长文本编辑只在 Web |
| 采丁任务与审核 | ✓ | ✗ | 采丁由移动 H5 `/c/:code` 承载（ADR-0082），不入小程序 |
| 批量导入 / 导出（GEDCOM 等） | ✓ | ✗ | — |
| 谱书编排 / 导出 | ✓ | ✗ | 小程序仅消费已生成版次 |
| 家族设置 / 成员管理 | ✓ | ✗ | 仅 Web 侧栏「设置」 |
| 删除人物 / 改父 / 媒体挂载 | ✓ | ✗ | 高危操作只留 Web |
| 微信扫码 / 6 位口令登录 | ✗ | ✓ | — |
| 系统深浅色跟随、横竖屏手势 | ✗ | ✓ | ADR-0082 修订（二） |

## 3. 角色 × 动作

| 动作 | `owner` | `editor` | `viewer` |
| :--- | :--- | :--- | :--- |
| 浏览谱系 / 谱书 / 人物详情 | ✓ | ✓ | ✓（敏感字段剔除） |
| 绑定为我 | ✓ | ✓ | ✓（需手机号核验） |
| 编辑本人资料 | ✓ | ✓ | ✓（安全字段白名单） |
| 编辑他人资料 / 添加亲属 | ✓ | ✓ | ✗ |
| 家族设置 / 成员管理 | ✓ | ✗ | ✗ |
| 删除人物 / 谱文 / 谱书编排 | ✓ | ✓（按现有策略） | ✗ |

## 4. 一致性守护

- **逻辑单一事实源**：世次、依附配偶判定、折叠、布局次序、亲属称谓、卡片名、生卒文案的目标源为 `packages/genealogy-core`。现状：Web 亲属称谓与卡片名已 re-export；卡片生卒两端统一 `formatLifespan`；小程序通过 `pnpm core:cjs:gen` 产出的零依赖 CJS 直接调用 core 的 `resolveCardName / formatLifespan / formatGenerationLabel / resolvePersonTone / resolveSealChar`，`pnpm core:cjs:check` 为 CI 漂移门禁，`tests/miniprogram/tree-layout.test.ts` 另做 core 源码等值断言。布局次序的 `layoutTree` 接线尚未落地（§5-5）。
- **卡片字段约定（PR3 第二批）**：竖版 = 性别色条 + 头像 + 姓名（去宗族姓氏）+ 生卒 + 「我」/「始祖」互斥徽标；横版 = 3px 性别色条 + 小头像 + 姓名 + 单徽标（`我 > 始祖·称谓 > 配`）+ 右对齐生卒。世次只在左侧标尺与详情身份卡展示，统一 `第 X 世`。
- **金样本**：`packages/genealogy-core/test/fixtures/` 的六类合成场景（顶层妻 UUID < 夫、多配偶、入赘 / 入嫁、同世次兄弟、`limit` 截断、`viewer` 降级）同时断言竖版与横版；禁止使用真实族谱数据。
- **设计令牌**：颜色 / 字体 / 圆角以 `packages/design-tokens/tokens.json` 为唯一源，`pnpm tokens:gen` 生成四份产物（Web `theme.css`、小程序 `tokens.wxss` / `theme.json` / `theme-presets.generated.js`），`pnpm tokens:check` 为 CI 门禁；两端色值仍为逐端字面量（Web `oklch()` / 小程序 sRGB 十六进制），对应关系记在 `webTokenMap`。间距与动效留待后续批次。
- **界面词回归**：`PersonDetailPanel.sections.test.ts` 守四段式段落名与「第 X 世」；`CanvasToolbar.test.ts`、`BookPageViewer.test.ts` 守「世系」等废弃用词不回退。小程序谱书页型默认标题统一为 谱系索引 / 吊线图 / 谱系行传；`tests/miniprogram/tree-layout.test.ts` 守卡片名 / 生卒 / 世次与 core 等值，以及横排徽标优先级与列距口径。
- **验收**：`pnpm --filter @yunpu/genealogy-core test` 全绿 + 两端现有单测全绿 + `pnpm tokens:check` 与 `pnpm core:cjs:check` 通过，方可合入涉及核规则、能力边界或令牌的改动。

## 5. 已知差异（有意保留）

1. 小程序不提供谱文编辑、采丁、批量导入导出、家族设置与高危删除。
2. 小程序全谱范围受 `limit` 约束，超限时展示降级提示而非完整图。
3. 谱书内页在小程序保留典藏书页阅读质感，外围控件仍跟随主题令牌。
4. 色值记法不同：Web 用 `oklch()`，小程序 WXSS 用 sRGB 十六进制；暖阳暮色为两端各自调校，同名令牌存在细微色差（如 `--living`、`--female`、`--edge`、`--destructive`）。统一色阶属视觉变更，单独批次处理。
5. 小程序布局层（`apps/miniprogram/lib/tree-layout.js`）仍自行计算布局次序，与核心 `layoutTree` 的逻辑节点尚未接线。前置能力已就绪：core 已消除 `@yunpu/shared` 运行时依赖，CJS 产物与 `pnpm core:cjs:check` 漂移门禁已落地。评估结论：`layoutTree` 只产出 `row / lane / order`，像素几何在端侧；Web 画布当前也未接 `layoutTree`，仅接小程序会形成新的双源。剩余接线需同时迁移 Web 画布、补 `/subgraph.generations → projections` 适配层，并把两端像素打包改为消费 `nodes / edges`，故与画布重排同批进行，单独批次不强行落地。