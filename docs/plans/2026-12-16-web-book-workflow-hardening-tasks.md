# Web 谱书工作流与发布模型改造任务清单

- **日期**：2026-12-16
- **来源决策**：ADR-0099（Web 谱书三步工作流、显式移动端发布与无付费高清印刷版），并遵循 ADR-0058 的确定性编译器与所见即所得原则
- **术语依据**：`GLOSSARY.md`（谱书版本、移动端发布；废弃「谱例 / 发行版本 / 版次」）
- **状态**：W1–W15 已实施；本清单为本地跟踪底稿，可按 `docs/agents/issue-tracker.md` 拆为 GitHub Issues（父 Issue 对应本清单）
- **非目标**：不恢复旧式互斥盲页签；不引入支付/权益/页数余额系统；不重写 `bookCompiler` 版式算法；不改变谱文与谱书实体关系

## 决策摘要

1. 用户可见术语统一为「谱书版本」；内部标识符仍用 `BookEdition` / `book_edition`。
2. `/projects/:projectId/books` 恢复显式三步导航（目录编排 → 设置版式 → 生成谱书）并写入 URL；每一步内部保持实时编译与所见即所得，不回到 ADR-0058 之前的互斥盲页签。
3. 取消伪「保存」按钮，改为自动保存状态（保存中/已保存/保存失败重试），生成前确保草稿已落库。
4. `book_edition` 增加 `published_at`（迁移 `0064`）；生成时勾选或事后切换显式发布；小程序与只读视图仅看最新已发布版本；生成或定稿印刷版不自动发布。
5. 9 份上限改为服务端显式拒绝 + 前端说明与删除/替换确认，移除 `trimBookEditionsToLimit` 静默淘汰。
6. 高清印刷版不付费：保留显式确认、等待 `finalizeEditionPrint` 成功后下载、失败可重试；无余额与支付 UI。

## 任务总览

| ID | 任务 | 优先级 | 依赖 | ADR |
| --- | --- | --- | --- | --- |
| W1 | 全站术语切换为「谱书版本」并清理废弃词 | P0 | — | 0099 §1 |
| W2 | 三步工作流外壳与 URL 深链（`step`、`book`） | P0 | W1 | 0099 §2 |
| W3 | 「设置版式」独立视图：预设卡片 + 实时预览 + 高级参数 | P0 | W2 | 0099 §2 |
| W4 | 「生成谱书」独立视图：版本列表、生成成功后直达新版本 | P0 | W2 | 0099 §2 |
| W5 | 自动保存状态条与伪「保存」按钮移除 | P0 | W2 | 0099 §3 |
| W6 | `book_edition.published_at` 迁移与共享契约扩展 | P0 | — | 0099 §4 |
| W7 | 发布/取消发布 API、只读过滤与 Web 发布开关 | P0 | W1, W6, W4 | 0099 §4 |
| W8 | 小程序「查看谱书」仅展示最新已发布版本 | P0 | W6, W7 | 0099 §4 |
| W9 | 9 份上限显式拒绝（移除静默淘汰） | P0 | W6 | 0099 §5 |
| W10 | 高清印刷版确认与定稿落库后下载（无付费） | P0 | W4 | 0099 §6 |
| W11 | 三步流程、发布、上限与定稿的测试补齐 | P0 | W2–W10 | 0099 |
| W12 | 弹窗焦点管理、步骤可访问性与键盘操作 | P1 | W2 | 0099 §7 |
| W13 | 窄屏响应式与触控基线（抽屉、44px、字号） | P1 | W2 | 0099 §7 |
| W14 | 拆分 `BookCatalogWorkbench` / `BookWorkspace` 大组件 | P2 | W3, W4 | 0099 §8 |
| W15 | 编译耗时基线与共享编译口径收敛评估 | P2 | W14 | 0099 §8 |

---

## A. 术语与三步流程骨架

### W1 全站术语切换为「谱书版本」（P0）

- [x] 清理 `apps/web/src/features/books/` 界面文案与帮助提示中的「谱例」「发行版本」「版次」「谱例明细」，统一替换为「谱书版本」或语境合适的「版本明细」；不要改动内部变量/类型 `BookEdition`。
- [x] 同步更新 `HelpTipButton`、`BookEditionsStep`、`BookWorkspace` 顶栏/弹窗标题、空状态、错误提示、确认框、测试断言中的文案。
- [x] 检查 `apps/miniprogram/pages/book/` 与 `apps/api` 返回给用户的消息文案是否出现废弃词并统一。
- [x] 更新 `docs/architecture.md` 中 `book` 模块说明的「成书谱例快照」表述。

**验收标准**
- `grep -rn "谱例\|发行版本\|版次" apps/web/src/features/books apps/miniprogram/pages/book GLOSSARY.md docs/architecture.md` 不再命中用户可见文案与现行文档（历史 ADR 引用除外）。
- 类型检查与现有 books 相关测试通过。

### W2 三步工作流外壳与 URL 深链（P0）

- [x] 在 `/projects/:projectId/books` 增加常驻步骤导航：`目录编排 → 设置版式 → 生成谱书`，展示当前步骤、完成状态与说明入口。
- [x] 用路由 search params 同步当前步骤与选中谱书（如 `?step=catalog|layout|editions&book=<bookId>`），刷新、直达链接、浏览器前进/后退均可恢复；无参数时默认落在当前已选谱书的 `catalog`。
- [x] `BookWorkspace` 作为步骤壳与数据协调层；各步骤内部继续使用 `compileBookEdition` 实时结果，保证所见即所得，不改成互斥盲页签。
- [x] 调整顶栏：保留元信息编辑、保存状态、帮助；移除仅以弹窗承载第二步/第三步的旧入口（或保留为步骤直达按钮）。

**验收标准**
- 直接访问 `?step=layout`、`?step=editions` 能打开对应视图；切换步骤不丢失当前谱书与草稿编辑状态。
- 任一步骤均可通过可见按钮到达下一步；无仅存在于弹窗的隐藏步骤。
- 组件测试覆盖默认步骤、非法 `step` 回退、`book` 不存在时的回退选择。

### W3 「设置版式」独立视图（P0）

- [x] 将 `BookPreviewModal` 的版式能力迁移为独立步骤视图：左侧或主区为版式预设卡片网格（缩略图、名称、适用说明、推荐/当前使用标识、`高级参数` 折叠），右侧/下方为实时分页预览。
- [x] 纳入现有 `BUILTIN_BOOK_TEMPLATES` 分组与自定义模板（应用、收藏、重命名、删除）；客制化入口与预设卡片保持同一视觉语言。
- [x] 保留 `分页浏览 / 印刷校样` 切换与页面缩略图；顶栏不再堆叠全部下拉参数，常用参数可保留精简入口，高级参数收进卡片/折叠区。
- [x] 应用模板或修改参数后即时更新实时预览与草稿保存状态。

**验收标准**
- 在设置版式步骤内可完成“选预设/自定义模板 → 预览分页 → 调整高级参数 → 返回目录”闭环，无需打开隐藏弹窗。
- 现有模板与预览相关测试迁移并保持通过；新增预设卡片选择与模板应用断言。

### W4 「生成谱书」独立视图（P0）

- [x] `BookEditionsStep` 从 `BookWorkspace` 的 modal 提升为 `step=editions` 主视图。
- [x] 版本卡片展示 `谱书版本` 名称、规格、页数、世系人数、总字数、生成时间、印刷状态与移动端发布状态；操作按 `在线预览`、`下载校对稿`、`生成高清印刷版`、`发布/取消发布`、`删除` 呈现权限与状态。
- [x] 生成成功后刷新列表并直接提供打开新版本阅读器的入口（可默认打开或突出主 CTA）；失败保留表单与重试，不只弹 toast。
- [x] 达到 9 份上限时禁用主按钮并给出原因与「删除旧版本」入口。

**验收标准**
- `?step=editions` 可直接进入；生成一份新版本后无需寻找其他弹窗即可打开阅读。
- 删除与生成操作均有 loading/禁用态，避免重复提交。

### W5 自动保存状态条与伪「保存」按钮移除（P0）

- [x] 移除 `handleSave` / `touchBookSaved` 伪保存操作及顶栏「保存」按钮，改为自动保存状态展示：`保存中…`、`已保存 HH:mm`、`保存失败·重试`。
- [x] 生成谱书版本前校验当前谱书草稿已完成保存（或先等待/ flush 保存队列）；未保存完成时阻止生成并提示。
- [x] 版本冲突时展示明确错误与「重新加载」动作，不静默覆盖或继续生成。
- [x] 保持现有乐观更新、串行队列与 `version` CAS 逻辑不回退。

**验收标准**
- 编辑目录/版式后状态条从保存中切换为已保存；模拟保存失败出现重试且可恢复；生成入口在保存未完成时不可用或等待。
- 测试覆盖保存状态流转与生成前 flush 行为。

## B. 发布模型、上限与印刷

### W6 `book_edition.published_at` 迁移与共享契约扩展（P0）

- [x] 新增数据库迁移 `0064_book_edition_published_at.sql`：为 `book_edition` 增加可空 `published_at timestamptz`；视查询需要增加索引（如按 `project_id, book_id, published_at desc`）。
- [x] 更新 `packages/db/src/schema/documents.ts` 的 `book_edition` 字段定义。
- [x] 更新 `packages/shared`：`BookEditionSchema` 增加 `publishedAt: timestamp.nullable()`；`CreateBookEditionSchema` 增加可选 `publishToMobile?: boolean`；`UpdateBookEditionSchema` 支持可选 `publishToMobile?: boolean`（与既有 `printStatus` 并存，至少提交一项）。
- [x] 同步 OpenAPI/契约生成物与相关测试夹具。

**验收标准**
- 迁移可正向/回滚执行；`contract:check` 与类型检查通过；旧数据 `publishedAt = null`（默认不发布）。
- DTO 测试覆盖新建（默认未发布 / 勾选发布）与更新切换。

### W7 发布/取消发布 API、只读过滤与 Web 发布开关（P0）

- [x] `apps/api/src/modules/book/`：创建版本时按 `publishToMobile` 写入 `publishedAt`；更新版本时支持切换发布状态（置当前时间/清 null）；未传保持原值。
- [x] 查询路径明确区分编辑视图与只读视图：编辑器/所有者返回全部版本；只读角色与小程序仅返回已发布版本，且列表仅包含存在已发布版本的谱书（避免客户端自行过滤）。
- [x] Web 「生成谱书」步骤提供：生成时勾选「同步到手机端」；已有版本「发布 / 取消发布」操作与状态标记；操作有确认/反馈与错误处理。
- [x] 生成或定稿印刷版不得自动设置 `publishedAt`。

**验收标准**
- API 测试覆盖：默认未发布不可见、勾选后可见、取消发布后不可见、定稿印刷不改变发布状态、只读角色看不到未发布版本。
- Web 端发布状态与小程序可见性对应；取消发布后小程序不再显示该版本（若谱书无其他已发布版本则谱书列表隐藏）。

### W8 小程序「查看谱书」仅展示最新已发布版本（P0）

- [x] 调整 `apps/miniprogram/pages/book/index.js` 与 `reader.js` 使用的接口/字段：列表仅展示含已发布版本的谱书；阅读器读取最新已发布版本（按 `publishedAt` 或创建时间确定，口径写入契约/注释）。
- [x] 空状态文案明确「尚无可查阅的谱书版本」，不暴露草稿或未发布快照。
- [x] 小程序相关单测/契约测试更新。

**验收标准**
- 存在多版本时小程序展示最新已发布版本；全部未发布时列表为空；取消发布后再次进入页面刷新不可见。
- 不新增基于客户端过滤的平行可见性规则。

### W9 9 份上限显式拒绝（移除静默淘汰）（P0）

- [x] `createBookEditionForProject`：事务内锁定谱书行（`FOR UPDATE` 或等价）并统计版本数；达到 9 份时拒绝创建，返回明确错误码（以 `@yunpu/shared` 契约为准，建议 `BOOK_EDITION_LIMIT_REACHED`）与错误信息。
- [x] 删除 `trimBookEditionsToLimit` 的静默删除调用与 dead code；确认删除操作是移除历史版本的唯一路径。
- [x] Web 端处理该错误码：展示「已达 9 份上限，请先删除旧谱书版本」与跳转/聚焦删除确认，不写中文正则判断。
- [x] 并发测试：并行请求创建版本不会突破 9 份或静默删数据。

**验收标准**
- 第 10 份创建返回明确错误且数据库版本数不变；并发测试通过；前端在 9 份时禁用并可显式删除旧版本后再生成。

### W10 高清印刷版确认与定稿落库后下载（无付费）（P0）

- [x] `handleGeneratePrint` 改为显式确认弹窗：展示页数、谱书版本快照不可变说明、操作按钮；确认后 `await finalizeEditionPrint(...)`。
- [x] 仅当 `printStatus = finalized` 成功返回后再生成并下载印刷版 HTML；失败展示可重试错误，不提前下载、不吞错。
- [x] 不引入任何余额、页数计费、微信/支付宝支付 UI 或后端表；印刷定稿按钮不显示价格/余额文案。
- [x] 定稿后的版本卡片展示已定稿状态，重复点击说明已定稿并允许重新下载。

**验收标准**
- 模拟定稿 API 失败时无下载且出现错误；成功时先 PATCH 成功再下载；确认框可取消。
- 代码中不存在付费/余额相关调用与文案；测试覆盖确认、失败重试与成功顺序。

## C. 体验、可访问性与性能

### W11 三步流程、发布、上限与定稿的测试补齐（P0）

- [x] Web 组件测试：步骤导航深链与回退、版式卡片应用、保存状态条、生成后打开版本、发布/取消发布、9 份上限提示、印刷确认/失败路径。
- [x] API 测试：发布字段、只读过滤、并发上限、定稿状态转换。
- [x] 运行受影响测试、类型检查与 Biome 检查，结果写入实施记录。

**验收标准**
- 新增测试在改动前可复现旧缺陷（静默淘汰、未发布泄漏、伪保存、定稿失败仍下载），改动后全部通过。

### W12 弹窗焦点管理、步骤可访问性与键盘操作（P1）

- [x] 新建/编辑元信息、阅读器与确认弹窗统一使用可访问对话框：初始聚焦、焦点陷阱、Escape 关闭、关闭归还触发按钮焦点、`aria-labelledby`/`aria-describedby`。
- [x] 步骤导航支持键盘与语义化按钮/标签（当前步骤 `aria-current`），帮助提示可键盘触发与关闭。
- [x] 目录上移/下移保留并补全可见焦点环与可读 `aria-label`，不依赖 hover 才显示关键操作。

**验收标准**
- 仅用键盘可完成步骤切换、模板应用、生成确认与关闭弹窗并回到触发控件；自动化或手工检查记录结果。

### W13 窄屏响应式与触控基线（P1）

- [x] 窄屏下右侧 `BookAssetPickerPanel` 改为抽屉/底部面板，工作台从三栏折叠为单栏；不产生横向滚动。
- [x] 触屏断点交互目标 ≥44×44 CSS 像素；11px 文本提升到至少 12px，阅读区正文保持可读字号。
- [x] 版式卡片网格、版本卡片操作在窄屏可换行且主操作可达。

**验收标准**
- 在 375px、768px 与桌面宽度下无横向滚动、无遮挡焦点；主流程（目录→版式→生成）可完成。

### W14 拆分 `BookCatalogWorkbench` / `BookWorkspace` 大组件（P2）

- [x] 拆分 `CatalogSection`、`CatalogArticleCard`、`CatalogLineageCard`、`CatalogToolbar`、步骤壳与步骤视图；状态与命令回调保持单一数据流。
- [x] 拆分后现有目录命令与测试不回归，避免复制第二套目录状态。

**验收标准**
- 目录相关组件职责清晰、单文件规模明显下降；测试通过且无重复领域逻辑。

### W15 编译耗时基线与共享编译口径收敛评估（P2）

- [x] 对代表性大谱系记录 `compileBookEdition`、预览渲染与步骤切换耗时基线。
- [x] 评估将 `CompiledPage` 编译/归一化口径下沉共享包（供 Web 与小程序阅读器复用）并记录后续方案，不在本阶段盲目迁移。

**验收标准**
- 产出基线数据与是否需要缓存/Worker/共享包的明确结论；若实施缓存，验证编辑目录后实时更新仍正确。

## 实施记录（2026-12-16）

- **P0 范围**：W1–W11 代码与文档已落地；`contracts/openapi.json` 已重新导出（133 routes）。
- **后端**：新增迁移 `0064_book_edition_published_at.sql`；`publishedOnly` 查询仅对显式参数或 viewer 角色生效；第 10 份谱书版本返回 `409 BOOK_EDITION_LIMIT_REACHED`，行锁计数避免并发超限；定稿不再改变发布状态；复制谱书不继承发布状态。
- **小程序**：谱书列表与阅读器请求均携带 `publishedOnly: "true"`，只展示已发布谱书版本。
- **Web**：三步步骤与 `step/book` URL 同步；`BookLayoutStep` 独立版式视图（版式卡片、高级参数、实时分页/印刷校样）；`BookEditionsStep` 独立视图（同步开关、发布切换、上限说明、定稿确认后下载）；伪保存按钮移除并改为自动保存状态条（含重试/重新加载）；viewer 使用已发布快照版式渲染。
- **验证**：Web 全量单元测试 92 文件 383 用例通过；小程序测试 10 文件 73 用例通过；`apps/api/test/book-edition-contract.test.ts`、`env-production.test.ts` 共 10 用例通过；Web typecheck/build、Web lint（0 error）、API tsc、Biome（改动文件）通过；OpenAPI 导出一致。
- **未在本机执行**：依赖 PostgreSQL 的 `tests/genealogy/article-book-cloud.test.ts` 集成用例与 Web 浏览器组件测试（本机无测试数据库与 Chromium 浏览器）；已在 CI/有数据库环境执行。`tsc`/`lint` 对未改动共享文件的 CRLF 提示不属于本次变更。

### W12–W15 实施记录（2026-12-16 续）

- **W12 弹窗焦点与键盘可访问性**：`ModalShell` 统一 focusin 触发元素记录、打开时初始聚焦（保留子元素 autoFocus，否则聚焦对话框）、Tab/Shift+Tab 焦点陷阱、关闭归还触发元素焦点，并支持 `aria-describedby` 与全屏模式；`BookMetaModal`、`BookReaderModal`（全屏）与 `ConfirmDialog` 统一迁移到 `ModalShell`。步骤导航拆为 `BookStepNav`，使用语义化 `ol/li`、`aria-current="step"`、完整 `aria-label`，支持左右方向键/Home/End 切换并移动焦点；`HelpTipButton` 增加 `aria-expanded/aria-controls/aria-describedby`、Escape 关闭与 `data-help-popover`；目录操作取消 `group-hover:opacity-100` 依赖并补全焦点环。
- **W13 窄屏响应式与触控基线**：`BookCatalogStep` 在 `<lg` 隐藏右侧素材池，改为底部抽屉（复用 `ModalShell`），桌面保留常驻面板；`BookLayoutStep` 在窄屏改为上下堆叠、模板卡片 1/2 列网格，`BookRightPanel` 在 `<xl` 隐去；`BookEditionsStep` 版本卡片窄屏纵向堆叠、按钮可换行。`index.css` 增加 `@media (pointer: coarse), (max-width: 767px)` 下 `.yp-touch-target` 最小 44×44 CSS 像素；谱书工作流组件 10/11px 文案统一提升为 12px，弹窗、步骤、目录、版式、版本与阅读器控件补充触控类。
- **W14 组件拆分**：`BookCatalogWorkbench` 从 1270+ 行收敛为 ~177 行编排层，拆出 `CatalogFrontMatter`、`CatalogSection`、`CatalogToolbar`、`CatalogDnd`、`CatalogArticleCard`、`CatalogSystemCard`、`CatalogLineageCard`；`BookWorkspace` 拆分出 `BookStepNav`、`BookCatalogStep` 与 `useBookCatalogInteractions` Hook（~640 行），目录状态与 `dispatchCatalogCommand` 保持单一数据流，无第二套目录状态。
- **W15 性能基线与共享口径**：新增 opt-in 基准 `apps/web/src/features/books/bookCompiler.perf.test.ts` 与报告 `docs/plans/2026-12-16-book-compiler-performance-baseline.md`。开发服务器（Linux/Node 26.13.1）1000 人/30 篇/296 页：`compileBookEdition` 中位 178.71 ms（p95 211.59 ms），印刷 HTML 4.44 ms，单页预览 0.66–0.85 ms，版式步骤切换 SSR 32.25 ms；规模 300/1000/2500 人中位 65.49/175.64/877.28 ms。结论：步骤切换无需重编译，但编辑触发全量同步编译超过帧预算，生成版本存在重复编译；本阶段不实施缓存/Worker，建议后续复用 `liveEdition`、大谱书 Worker/防抖与按文章/谱系节点增量缓存；不整体迁移 `compileBookEdition` 到共享包，优先抽取双端重复的 `CompiledPage` 展示归一化/中文数字口径到共享纯函数模块（详见基线条目报告）。
- **W12–W15 验证**：Web 全量单元测试 97 文件（96 通过、1 个 opt-in 性能基准默认跳过），394 用例通过、1 跳过（含 `modal.test.ts`、`bookA11y.test.ts`、`bookResponsive.test.ts`、`bookWorkflowSplit.test.ts`）；Web typecheck、生产构建通过；Web ESLint 0 error；小程序 `book-reader.test.ts` 与 `yunpu-client.test.ts` 共 17 用例通过；W15 基线用例在开发服务器 Node 26.13.1 执行通过并清理临时文件。
- **说明**：本机无 Playwright/Chromium，W12–W13 的键盘与 375/768 视口验收以 DOM 测试（happy-dom）、SSR 断言与静态约束覆盖，未做真实浏览器截图回归；`tests/genealogy/article-book-cloud.test.ts` 等依赖 PostgreSQL 的集成用例仍由 CI/开发服务器数据库环境执行。

### W16 封面独立为第一步、工作流回到四步（2026-12-16 续，ADR-0101）

- [x] 新增 `BookCoverStep`（`选择封面`）：封面信息摘要 + 编辑入口、装帧样式切换（`BINDING_LABELS`）、4 个封面字段显示开关（迁移自 `BookLayoutStep`）、复用 `liveEdition` 的封面大图预览；组件内不调用 `compileBookEdition`，与印刷校样、导出 PDF 同源。
- [x] `bookWorkspaceStep` 状态机三步 → 四步：`BOOK_WORKSPACE_STEPS = [cover, catalog, layout, editions]`，`resolveBookWorkspaceStep` 默认 `cover`，旧 `?step=catalog|layout|editions` 深链继续有效；`BookStepNav` 键盘导航与 `stepCompleted` 扩展到四步。
- [x] `BookLayoutStep` 移除封面确认区（顶部按钮、左侧字段区、cover 预览分支），回归纯版式配置；`HelpTipButton` 新增 `book-cover` 并更新四步提示文案；空态文案改四步。
- [x] ADR-0101 取代 ADR-0100 决策 1；ADR-0100 顶部加状态标注，决策 2/3 继续有效。
- [x] 测试：`BookCoverStep.test.ts`（2 用例）、`bookWorkspaceStep.test.ts` 四步断言、`BookLayoutStep.test.ts` 去封面断言、`bookCoverFields.test.ts` 静态断言改指向 `BookCoverStep`；Web typecheck 通过。

