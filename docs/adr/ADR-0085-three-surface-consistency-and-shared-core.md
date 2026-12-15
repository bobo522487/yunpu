---
status: accepted
---

# ADR-0085: 三端一致性——Web 工作台、微信小程序与后端 API 的统一信息架构与共享谱系核心

2026-12-14，针对「小程序与 Web 差异过大、用户不觉得是同一套系统」的问题，确立三端一致性的优先级、命名与信息架构、能力边界、共享谱系核心包与共享设计令牌的治理方式（承接 `ADR-0077`、`ADR-0081`、`ADR-0082`、`ADR-0084`）。

## Context

1. **现状割裂**：Web 与小程序对同一批概念使用不同词汇与不同位置（Web「谱系 / 谱文 / 谱书 / 采丁 / 家族设置」，小程序「世系 / 谱书 / 我的」），同一人物在不同端展示不同卡片名与世次口径，用户无法建立「一套系统」的心理模型。
2. **两端逻辑重复实现**：世次计算、依附配偶（入嫁 / 入赘）判定、折叠口径、亲属称谓、生卒年文案在 Web（`features/lineage/**`）与小程序（`lib/tree-layout.js`）各有一份，规则随 ADR-0081/0082/0084 演进时反复出现单边漂移（例如「窗口第 X 世」与真实「第 X 世」并存）。
3. **两端定位不同**：小程序是**移动伴侣**（随时查谱、看谱书、本人资料轻修），Web 是**编修工作台**（谱文、采丁、批量导入、成书）。一致性不等于功能对等，而是**同一概念同一词汇、同一规则同一结果、能力边界清晰可预期**。
4. **技术约束**：小程序为原生小程序（非跨端框架），无法直接复用 React 组件；但纯 TypeScript 逻辑与设计令牌可以共享。

## Decision

### 1. 一致性优先级

视觉与信息架构 → 行为一致 → 单一事实源 → 功能对等。任何冲突按此顺序取舍：宁可不做某个功能，也不允许同一概念在两端有两种叫法或两套规则。

### 2. 规范模块集与命名

统一模块词：**家族 / 谱系 / 谱文 / 谱书 / 采丁 / 设置**，并严格区分：

- **设置** = 家族设置（成员、角色、危险操作），仅 `owner` / `editor` 可见；
- **我的** = 个人中心（身份卡、绑定、切换家族、登录），两端都有。

落地差异（有意保留）：

- Web 侧栏顺序调整为 `家族 / 谱系 / 谱文 / 谱书 / 采丁 / 设置`；
- 小程序底部 Tab 保持 `家族 / 谱系 / 谱书 / 我的`，**不新增「更多（电脑端）」入口卡**——不向只读移动用户提示其无法使用的 Web 专属功能。

废弃口径：`世系` → `谱系`；`窗口第 X 世` → `第 X 世`；`简介` → `行传`；已故人物置灰 → 取消（保持同等清晰度）。

### 3. 两端能力边界

| 能力 | Web | 小程序 |
| :--- | :--- | :--- |
| 家族切换、谱系浏览（五服 / 全谱）、人物详情、定位到我、搜索、绑定为我 | ✓ | ✓ |
| 谱书只读阅读 | ✓ | ✓ |
| 本人资料自编辑（`viewer` 安全字段白名单） | ✓ | ✓ |
| `owner` / `editor` 轻修（编辑资料、添加亲属） | ✓ | ✓ |
| 谱文编辑、采丁任务与审核、批量导入导出、谱书编排与导出、家族设置与成员管理、删除人物等高危操作 | ✓ | ✗ |
| 微信扫码 / 6 位口令登录、系统深浅色跟随、移动手势与横竖屏 | ✗ | ✓ |

能力矩阵的权威副本维护在 `docs/agents/parity-matrix.md`。

### 4. 共享谱系核心包 `packages/genealogy-core`

新建纯 TypeScript 包（禁 React / DOM / wx / 数据库类型），两端共用：

- 文件职责：`types` / `topology` / `layout` / `generation` / `kinship` / `display` / `date`；
- 入口签名：
  - `buildTopology({ persons, relations, projections, parentCounts, startGeneration })`
  - `layoutTree(topology, { direction: 'vertical' | 'horizontal', collapsedPersonIds, scope: 'wufu' | 'full' }) => { nodes, edges }`
- `LayoutNode = { personId, generation, row, lane, order, spouseGroupId, isAttachedSpouse, isFirstAncestor }`；边只携带 `from / to / kind`（`bloodline` / `marriage`），**像素与几何留在端侧**（卡片宽高、间距、连线曲率由端侧按设计令牌决定）。
- 折叠（`ADR-0084`）与横竖方向进入核心；`scope` 只作标注，五服 / 全谱的节点集合仍由后端 `/subgraph?mode=wufu` 决定，核心不重写窗口算法。
- 世次（`ADR-0081/0082`）与亲属称谓（`ADR-0077`）以核心为唯一实现；Web 原有模块改为 re-export，避免调用点扩散改动。
- **小程序消费方式（PR3）**：核心包保持零外部运行时依赖（关系种类内联为 `CoreRelationKind`，不再 `import` `@yunpu/shared` 的运行时常量），由 `pnpm core:cjs:gen`（`tsconfig.cjs.json`）产出 CommonJS 到 `apps/miniprogram/lib/generated/genealogy-core/`；`pnpm core:cjs:check` 为 CI 漂移门禁。小程序通过该产物使用 `resolveCardName / formatLifespan / formatGenerationLabel / resolvePersonTone / resolveSealChar`，不得再本地复制同名规则。
- 金样本测试（`test/fixtures/`）**只允许合成数据**（真实族谱含隐私，禁止入库），六类场景：顶层妻 UUID < 夫（#236）、多配偶、入赘 / 入嫁本人、同世次兄弟排序、`limit` 截断窗口、`viewer` 可见性降级；竖版与横版都断言 `generation / row / lane / order / spouseGroupId / isAttachedSpouse / isFirstAncestor`。

### 5. 共享设计令牌 `packages/design-tokens`

以 `tokens.json` 为唯一源，生成 Web 的 `tokens.css`、小程序的 `tokens.wxss` 与主题变量映射，CI 校验生成物与源一致；颜色 / 字体 / 圆角 / 间距 / 动效均已纳入。禁止在 `theme.css`、`theme.json`、`app.wxss`、`lib/theme.js` 中各自维护同一色值。

落地形态（PR2）：

- 源文件 `packages/design-tokens/tokens.json`，分 `web`（四套预设的有序令牌表 + `@theme inline` 映射）与 `miniprogram`（四套主题类的有序令牌表、预设清单、`webTokenMap` 语义对应表）两段。
- 生成器 `scripts/gen-design-tokens.ts`，产物四份：`apps/web/src/styles/theme.css`、`apps/miniprogram/styles/generated/tokens.wxss`、`apps/miniprogram/theme.json`、`apps/miniprogram/lib/theme-presets.generated.js`；`pnpm tokens:gen` 写入，`pnpm tokens:check` 只校验并作为 CI 门禁。
- 原生导航栏 / TabBar 调色板不单独维护：`bg` 取 `--bg`、`tabBg` 取 `--card`、`tabColor` 取 `--muted-fg`、`tabSelectedColor` 取 `--primary`，仅黑白文字风格是常量。
- **同名色值由生成器换算校验（PR3 第四批）**：Web 保留 `oklch()`（感知均匀、预留广色域），小程序 WXSS 需要 sRGB；`gen-design-tokens.ts` 内置 OKLCH→sRGB 换算，逐模式校验 `webTokenMap` 中每个小程序色值必须等于 Web 令牌换算结果（容差 ±1/通道），不一致即 `tokens:check` 失败。小程序色值不再手工调校，改为由 Web 令牌换算后写入 `tokens.json`。
- **语义例外**：小程序 `living-fg` 表示「`living` 实色底上的文字」（浅色白字 / 深色墨字），Web `lineage-living-fg` 表示 living 文字色，二者语义不同，故 `living-fg` 不纳入 `webTokenMap`；小程序新增 `living-text` 映射到 `lineage-living-fg`，用于 living 浅底上的绿色文字（如详情「我」徽标）。
- **间距 / 动效令牌**：Web 为 px 阶梯（`space-2xs`…`space-2xl` = 2/4/8/12/16/24/32px），小程序为 rpx 阶梯（4/8/16/24/32/48/64rpx）与 `motion-*` / `ease-motion-*`；画布卡片过渡、详情抽屉间距、世次标尺列间距均消费令牌，不再散落魔法数。

### 6. 术语与代码标识符分离

界面使用中文规范词，「界面词 ↔ 代码标识符」对照维护在 `GLOSSARY.md`：`project` = 家族、`lineage` = 谱系、`article` = 谱文、`book` = 谱书、`census` = 采丁、`person` = 谱系人物。API 与数据库标识符不因界面改词而重命名。

### 7. 人物详情分段结构（两端同构；已由 `ADR-0086` §3 演进为六段式）

① 身份卡 → ② 直系亲属 → ③ 行传 → ④ 基本资料与生卒纪事；动作按角色矩阵开放（`viewer` 仅本人安全字段自编辑；`owner` / `editor` 编辑资料与添加亲属；删除、改父、媒体管理等仅 Web）。

## Consequences

- **收益**：同一概念在两端同词同位；世次、折叠、称谓、生卒文案只维护一份，规则演进不再单边漂移；金样本可在两端复用，回归成本显著下降。
- **代价与约束**：
  - 核心包成为双端发布路径上的硬依赖，任何签名变更需同时验证 Web 与小程序；
  - 小程序放弃「随手加个功能」的自由度，新增能力须先更新能力矩阵与 ADR；
  - 设计令牌生成物必须入库并受 CI 校验，修改色值需改源文件而非直接改生成物。

## 分期落地

1. **PR1（本 ADR 范围，用户无感）**：本 ADR、`GLOSSARY.md` 术语、`docs/agents/parity-matrix.md` 能力矩阵、`packages/genealogy-core`（拓扑 / 布局 / 世次 / 称谓 / 文案 + 六类金样本）。**已完成**。
2. **PR2**：Web 侧栏调序、小程序与 Web 接线共享核心、设计令牌生成链路（颜色 / 字体 / 圆角）。**已完成**：
   - Web 侧栏顺序改为 `家族 / 谱系 / 谱文 / 谱书 / 采丁 / 设置`（`project-mini-rail.tsx` 的 `railItems`），`ADR-0079` 的采丁位置表述同步以本 ADR 为准；
   - Web 以 `@yunpu/genealogy-core` 为亲属称谓唯一实现，`features/lineage/domain/kinship.ts` 改为 re-export，调用点不变；
   - 设计令牌生成链路落地（见上文「落地形态」），生成物与手写时代逐项等值，CI 增加 `pnpm tokens:check` 门禁。
   - **小程序接线评估结论（留 PR3）**：小程序 `lib/tree-layout.js` 是像素与逻辑混写的 1071 行模块，直接吃本核心的逻辑节点等于重写布局层，应与「画布 UI 对齐」同批做；届时需为 `packages/genealogy-core` 增一条 CJS 产物（当前有 `@yunpu/shared` 运行时依赖，且源码为 ESM，需先去运行时依赖或用 `tsc --module commonjs` 单独产出并加漂移校验），不建议在 PR2 强行引入第二条构建链。
3. **PR3**：画布 UI 对齐（竖版卡片、横版大纲、世次标尺、详情抽屉四段式），并完成小程序对共享核心的接线。**已完成**：
   - 已对齐（第一批，纯文案与段落结构）：Web 人物详情抽屉改为 `直系亲属 → 行传 → 基本资料与生卒纪事`（其后保留 Web 专属「属性」「照片」），「基本资料与生卒纪事」段补齐性别 / 字辈 / 排行·称谓；Web 世次标尺文案由 `X世` 改为 `第 X 世`，aria 名改为「世次标尺」；小程序「生平简介」改为「行传」、`基本资料` 段标题改为「基本资料与生卒纪事」；小程序谱书页型默认标题 `世系索引 / 世系吊线 / 世系行传` 改为 `谱系索引 / 吊线图 / 谱系行传`；采丁审核与 H5 表单的「生平简介 / 简介」改为「行传」。回归守护见 `apps/web/src/features/lineage/components/PersonDetailPanel.sections.test.ts`。
   - 已完成（第二批，画布卡片口径）：竖版卡片字段同构（世次 / 生卒 / 称谓 / 徽标取舍）、横版大纲与小程序横排的信息密度对齐、小程序接线 `layoutTree` 评估。
     - **卡片名**：Web `features/lineage/utils/nameUtils.ts` 的 `stripSurname / formatGivenName / composeDisplayName / resolvePersonCardName` 改为 `@yunpu/genealogy-core` 的 re-export；小程序 `lib/tree-layout.js` 通过 `pnpm core:cjs:gen` 产出的 CJS 直接调用 core `resolveCardName`，并由布局入口传入「谱系姓氏优先、否则家族姓氏」的 `clanSurname`；详情身份卡与「直系亲属」chip 同规则。依附配偶保留自身姓氏，主脉与宗族同姓时省略姓氏。
     - **生卒**：两端卡片统一走 core `formatLifespan`（`1950–2020` / `1985–` / `–2010` / 仅已故无年份 `歿` / 负数 `公元前`）；Web 详情「基本资料与生卒纪事」仍保留带年龄的 `formatPersonGregorianLifespan`——详情与卡片是不同信息密度，见下文「已知差异」。
     - **徽标**：竖版「我 / 始祖」互斥（绑定本人时不再叠加始祖）；横版统一优先级 `我 > 始祖·称谓 > 配`，小程序改为单徽标渲染，不再同时出现「始祖」与「配」。世次仍只出现在左侧世次标尺与详情身份卡，统一 `第 X 世`。
     - **横版密度**：小程序横排对齐 Web `HorizontalPersonNode` 的单行字段（3px 性别色条 + 头像 + 姓名 + 单徽标 + 右对齐生卒）；列位置改按「绝对世次差」步进 180px（不再按递归深度），配偶右缩进 48px、干线偏移 24px、行高 44px + 行距 10px。像素常量仍留在端侧（ADR 决策 4）。
     - **回归守护**：`tests/miniprogram/tree-layout.test.ts` 直接 import core 源码，对 `resolveCardName / formatLifespan / formatGenerationLabel` 做逐例等值断言（同时可发现 CJS 产物漂移），并覆盖去姓、依附配偶徽标与横排几何；`pnpm core:cjs:check` 已加入 CI。
   - **结构接线（第三批，已完成）**：两端画布改为消费共享核心的结构节点，像素打包仍留端侧。
     - **Web**：`canvasLayoutEngine.buildVisibleFamilyTree` 先由 `lineageGraphIndex` 去重出 core 关系，再调 `buildTopology + buildVisibleTree + layoutTree`；可见集 / 折叠裁剪 / 主脉子女排序 / 依附配偶归组 / 根节点 / 绝对世次 / 始祖判定 / 夫妻组全部来自 core，本层只把结构节点映射回 `PersonDto`。竖版与横版像素引擎改用 `tree.getGeneration / getAttachedAnchorId / isFirstAncestor`，不再自行判定世次与始祖。
     - **小程序**：`lib/tree-layout.js` 把 `serverGenerations`（缺失时以本地 BFS 层级兜底）转为相对世次 `projections`，调 `buildTopology + layoutTree` 后按 `spouseGroupId / isAttachedSpouse / isFirstAncestor` 组装夫妻单元；单元宽度、子树测量与连线等像素打包保持不变。`hasMoreAncestors` 仍是小程序窗口的展示门控，叠加在 core 的始祖判定之上。
     - **跨端守护**：`tests/miniprogram/canvas-structure-parity.test.ts` 用同一合成族谱分别跑 core `layoutTree`、Web `buildCanvasGraph` 与小程序 `buildTreeLayout`，逐人断言节点集合、世次、`spouseGroupId`、`isAttachedSpouse`、`isFirstAncestor` 完全一致；`tests/miniprogram` 已纳入 `pnpm test:all`。
     - **保留差异**：像素几何（卡片宽高、间距、连线曲率、横版行高）仍由两端各自打包，符合决策 4「像素与几何留在端侧」。
   - **第四批（已完成）**：令牌补全、标尺跨端对齐、详情字段收敛、色阶统一。
     - **令牌**：`tokens.json` 增加 `space-2xs/xs/sm/md/lg/xl/2xl`（Web px / 小程序 rpx 两套阶梯）与小程序 `motion-*` / `ease-motion-*`；Web `GenerationRuler` 列间距与小程序画布卡片过渡、详情抽屉间距改为消费令牌。
     - **世次标尺**：小程序横版新增顶部标尺（`generationRuler` + `computeHorizontalRulerItems`），与 Web `GenerationRuler` 同口径——起点 `H_PAD_X=56`、单代步进 `H_LEVEL_INDENT=180`、`40px` 高、文案 `第 X 世`、`· N人` 在列宽 ≥76px 时展示、随画布平移/缩放与聚焦世代高亮实时联动；竖版左侧浮动标尺保持不变。`tests/miniprogram/tree-layout.test.ts` 覆盖列位、人数、选中态与像素换算。
     - **详情抽屉**：小程序身份卡补齐`排行·称谓`徽标与「我」徽标；直系亲属 chip 补齐生卒；「生卒纪事」在生卒年齐备时补「享年 N 岁」；性别文案与 Web `formatVitalGenderText` 对齐（非男/女一律「未知」）。
     - **色阶**：见上文「同名色值由生成器换算校验」，小程序 4 套主题的 23 个映射色值全部改为 Web 换算值，`tokens:check` 增加逐模式色值一致性与小程序四主题键集一致性校验。
   - **第五批（已完成）**：画布工具条跨端对齐。
     - **按钮集合与顺序**：缩放（缩小 → 百分比 → 放大）→ 重置视图 → 定位到我 → 视图切换（竖向 / 横向谱系图）；小程序工具栏按同序重排并补齐 `aria-label`。打印、五服 / 全谱切换属 Web 专属，保留在能力边界外（见 parity-matrix §5-6）。
     - **缩放语义**：两端共用同一谓词（`zoom < max - 0.001` / `zoom > min + 0.001`）；小程序新增当前缩放百分比与「点击恢复 100%」，边界处按钮 `opacity: .4` 且点击无效（Web 为 `disabled:opacity-40`）。谓词抽为 `computeZoomControlState`，由 `tests/miniprogram/tree-layout.test.ts` 覆盖三档边界与非法值回退。
     - **文案与状态**：视图切换统一为「竖向 / 横向（谱系图）」，加载态统一为「正在加载谱系图谱数据…」；两端均未提供图例，本批不新增图例组件。
   - **第六批（已完成）**：详情完整档案、谱书页型渲染、页面状态与世次记法收口。
     - **详情属性与事件时间线**：小程序打开详情后按需 `GET /projects/:projectId/persons/:personId` 拉取完整档案（子图只带卡片字段）。「基本资料与生卒纪事」按 Web `sortUnifiedFacts` 同序渲染时间线（出生 → 生前 / 夫妻事件 → 去世 → 葬仪），夫妻事件标注配偶卡片名，年龄口径 `N岁`；新增只读「属性」段（属性 + 地址，标签同 Web `ATTRIBUTE_KIND_LABELS / ADDRESS_KIND_LABELS`）。敏感属性值由后端按角色脱敏后下发，别名与照片仍只在 Web 维护。加载中 / 失败（含「重试」）与 Web「完整档案加载失败」同构。
     - **谱书页型渲染**：小程序三种谱系页型对齐 Web `CompiledPageRenderer`——谱系索引为「世次 / 谱名 / 父讳 / 页码」，世次写 `第一世`、页码写 `P.N` 且可点击跳页；吊线图按世次缩进并以 `[一世] 姓名（排行）` 起首；谱系行传为 `[第X世] 姓名（父之子）` + 行传摘要。标题 17/18px 两档、左对齐、行距与留白、总目空态文案均与 Web 同值。
     - **页面状态同词**：家族 / 谱系 / 谱书 / 我的统一使用 `请先登录云谱账号`、`正在校验登录状态…`、`加载失败，请稍后重试` + `重试`、`尚未加入任何家族`；空态容器间距改消费 `space-*` 令牌，与 Web `PageError` 的错误语义一致（只重发读请求）。
     - **世次记法**：共享核心 `formatGenerationLabel` 的唯一口径改为阿拉伯数字 `第 12 世`；小程序竖版浮动标尺、详情身份卡、家族「始于第 N 世」与横版标尺 / Web `GenerationRuler` 完全同形。谱书版面属古籍排版域，另以 `toChineseNumeral` 产 `第十二世`（与 Web 谱书页一致）。
     - **回归守护**：`tests/miniprogram/person-detail.test.ts` 守时间线顺序 / 年龄 / 配偶标注 / 属性与地址标签；`tests/miniprogram/book-reader.test.ts` 守三种页型的世次写法、世次缩进与页码引用；`tree-layout.test.ts` 与 core `display.test.ts` 守阿拉伯世次口径。