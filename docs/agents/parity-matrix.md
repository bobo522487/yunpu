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
| 竖版 / 横版布局 | ✓ | ✓ | 卡片名 / 生卒 / 世次文案已共用 `packages/genealogy-core` 口径；可见集 / 折叠 / 世次 / 夫妻组 / 始祖判定由 core `layoutTree` 统一，像素几何仍端侧打包（见 §5-5）。横版顶部世次标尺两端同口径：起点 56px、单代步进 180px、40px 高、`第 X 世`、`· N人`、随平移/缩放与聚焦世代联动；竖版左侧浮动标尺与详情身份卡同样使用阿拉伯数字 `第 X 世` |
| 画布工具条 | ✓ | ✓ | 同序：缩放（缩小 → 百分比 → 放大）→ 重置视图 → 定位到我 → 视图切换（竖向 / 横向）；百分比点击恢复 100%，边界禁用态同谓词（`< max-0.001` / `> min+0.001`）。菜单内不再提供「展开全谱」入口。小程序无打印、无五服 / 全谱切换（见 §5-6），搜索入口在顶部搜索条 |
| 搜索并定位族人 | ✓ | ✓ | 五服范围内检索到谱外族人时自动切全谱并定位 |
| 定位到我 | ✓ | ✓ | 仅当当前谱系包含已绑定本人时显示（ADR-0077） |
| 人物详情四段式 | ✓ | ✓ | ① 身份卡 ② 直系亲属 ③ 行传 ④ 基本资料与生卒纪事；身份卡含世次 / 排行·称谓 / 「我」/ 亲属称谓徽标，亲属 chip 含生卒，基本资料含性别 / 字辈 / 排行·称谓 / 生卒纪事（生卒年齐备时含享年）。事件时间线两端同序（出生 → 生前 / 夫妻事件 → 去世 → 葬仪，夫妻事件标注配偶）；属性段两端只读同构（敏感值按角色脱敏）。Web 另有别名与照片 |
| 亲属称谓 | ✓ | ✓ | 共用 `computeKinshipTitle` |
| 绑定为我 / 解除绑定 | ✓ | ✓ | 绑定关系与权限完全复用后端 |
| 本人资料自编辑 | ✓ | ✓ | `viewer` 仅本人安全字段白名单 |
| 编辑资料（他人） | ✓ | ✓ | 仅 `owner` / `editor` |
| 添加亲属 | ✓ | ✓ | 仅 `owner` / `editor`；空谱系「添加始祖」 |
| 谱书只读阅读 | ✓ | ✓ | 小程序基于 `BookEdition.pages` 结构化翻阅；三种谱系页型（索引 / 吊线图 / 行传）的世次写法、缩进、父讳括注与页码引用同 Web `CompiledPageRenderer` |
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

- **逻辑单一事实源**：世次、依附配偶判定、折叠、布局次序、亲属称谓、卡片名、生卒文案的源为 `packages/genealogy-core`。现状：Web 亲属称谓与卡片名已 re-export；卡片生卒两端统一 `formatLifespan`；两端画布的可见集 / 折叠 / 世次 / 夫妻组 / 始祖判定均由 core `buildTopology + layoutTree` 产出（Web 经 `buildVisibleFamilyTree` 适配，小程序经 CJS 产物接线），像素几何仍端侧打包；小程序通过 `pnpm core:cjs:gen` 产出的零依赖 CJS 直接调用 core，`pnpm core:cjs:check` 为 CI 漂移门禁。
- **卡片字段约定（PR3 第二批）**：竖版 = 性别色条 + 头像 + 姓名（去宗族姓氏）+ 生卒 + 「我」/「始祖」互斥徽标；横版 = 3px 性别色条 + 小头像 + 姓名 + 单徽标（`我 > 始祖·称谓 > 配`）+ 右对齐生卒。世次只在左侧标尺与详情身份卡展示，统一 `第 X 世`。
- **金样本**：`packages/genealogy-core/test/fixtures/` 的六类合成场景（顶层妻 UUID < 夫、多配偶、入赘 / 入嫁、同世次兄弟、`limit` 截断、`viewer` 降级）同时断言竖版与横版；禁止使用真实族谱数据。
- **设计令牌**：颜色 / 字体 / 圆角 / 间距 / 动效以 `packages/design-tokens/tokens.json` 为唯一源，`pnpm tokens:gen` 生成四份产物（Web `theme.css`、小程序 `tokens.wxss` / `theme.json` / `theme-presets.generated.js`），`pnpm tokens:check` 为 CI 门禁。Web 用 `oklch()`、小程序用 sRGB，生成器内置 OKLCH→sRGB 换算，逐模式校验 `webTokenMap` 内同名色值完全一致（容差 ±1/通道），并校验小程序四主题键集一致；`living-fg`（living 实色底上的文字）语义不同于 Web `lineage-living-fg`，不纳入映射，另设 `living-text` 映射到 Web 文字色。
- **画布工具条（PR3 第五批）**：`CanvasToolbar.test.ts` 守 Web 的按钮顺序、缩放百分比与边界禁用；`computeZoomControlState`（`apps/miniprogram/lib/tree-layout.js`）与 Web 使用同一谓词，`tests/miniprogram/tree-layout.test.ts` 守 100% / 180% / 45% 三档与非法值回退。两端均未提供图例，本批不新增。
- **详情完整档案与谱书页型（PR3 第六批）**：小程序详情按需拉取 `GET /persons/:personId`，时间线由 `buildPersonTimelineFacts` 产出行序（出生 → 生前 / 夫妻事件 → 去世 → 葬仪）与 Web `sortUnifiedFacts` 同序，`buildPersonDetailAttributes` 以 Web 同词标签产出属性 / 地址只读行；`tests/miniprogram/person-detail.test.ts` 守顺序、年龄、配偶标注与标签。谱书三种页型的世次写法（索引 / 行传 `第X世`、吊线图 `[X世]`）、按世代缩进与 `P.N` 页码引用由 `apps/miniprogram/lib/book-reader.js` 预计算，`tests/miniprogram/book-reader.test.ts` 守护。世次唯一口径为 core `formatGenerationLabel` 的阿拉伯数字 `第 12 世`，`packages/genealogy-core/test/display.test.ts` 与 `tests/miniprogram/tree-layout.test.ts` 共同守卫。
- **界面词回归**：`PersonDetailPanel.sections.test.ts` 守四段式段落名与「第 X 世」；`CanvasToolbar.test.ts`、`BookPageViewer.test.ts` 守「世系」等废弃用词不回退。小程序谱书页型标题回退值与 Web 同词（族丁检索表 / 吊线图 / 谱系表，正式标题仍取编译产物）；`tests/miniprogram/tree-layout.test.ts` 守卡片名 / 生卒 / 世次与 core 等值，以及横排徽标优先级、列距口径与横版世次标尺的列位 / 人数 / 选中态 / 像素换算；`tests/miniprogram/canvas-structure-parity.test.ts` 用同一合成族谱逐人比对 core / Web / 小程序的节点集合、世次、`spouseGroupId`、`isAttachedSpouse`、`isFirstAncestor`。
- **验收**：`pnpm --filter @yunpu/genealogy-core test` 全绿 + 两端现有单测全绿 + `pnpm tokens:check` 与 `pnpm core:cjs:check` 通过，方可合入涉及核规则、能力边界或令牌的改动。

## 5. 已知差异（有意保留）

1. 小程序不提供谱文编辑、采丁、批量导入导出、家族设置与高危删除。
2. 小程序全谱范围受 `limit` 约束，超限时展示降级提示而非完整图。
3. 谱书内页在小程序保留典藏书页阅读质感，外围控件仍跟随主题令牌。
4. 色值记法不同：Web 用 `oklch()`，小程序 WXSS 用 sRGB 十六进制；同名映射令牌的取值已由生成器换算校验保持一致（见 §4）。唯一语义例外为小程序 `living-fg`（living 实色底上的文字），不计入 `webTokenMap`。
5. 像素几何仍由两端各自打包：`layoutTree` 只产出结构与次序（`row / lane / order / spouseGroupId` 等），Web 的卡片宽高、分支间距、连线曲率与小程序横排行高、干线偏移等按各自设计令牌计算，遵循 ADR-0085 决策 4「像素与几何留在端侧」。结构事实（可见集、折叠、世次、夫妻组、始祖）已由核心统一，跨端断言见 §4。
6. 画布工具条的能力边界：小程序不提供打印、五服 / 全谱切换；搜索入口为页面顶部搜索条而非工具条内联；两端均未提供图例。
7. 小程序人物详情不展示别名与照片（别名在 Web 属性弹窗维护、照片在 Web 图集维护）；其余四段式字段、事件时间线与只读属性行与 Web 同构。小程序谱书版面沿用典藏阅读质感（见 §5-3），页型行文与 Web 一致。