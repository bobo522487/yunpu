# ADR-0188: 谱书「检索表」统一术语、全局笔画排序与横竖排 1:1 出版级排版引擎

- **状态**: 已采纳（2026-12-25）
- **关联**: ADR-0186（九槽位全书骨架）、ADR-0152（Web/PDF 统一排印管线）、GLOSSARY.md

## 背景

在谱书编辑器中，整书统一寻根索引长期存在四类体验与出版质量问题：

1. **术语不统一**：左侧清单称为「族丁索引（自动生成）」，页内标题与版心混用「族丁检索表」「族人检索表」「族丁索引」。
2. **分页前未全局排序**：`bookCompiler` 先按世系遍历顺序切页，再在页内按笔画分组，导致每页重复出现「四画、五画、七画…」断层，无法像正规宗谱或辞书那样跨页连续检索。
3. **条目信息与交互割裂**：古典样式仅列「姓名 + 页码」缺失世次消歧，横排仅在部分样式下带点击跳页，竖排完全不可点击。
4. **横排与竖排排版失真**：
   - 横排依赖 CSS `column-count` 与 `break-inside: avoid`，在缩放画布中极易出现笔画标题孤立在栏底、列间割裂、Web 与 PDF 分栏结果不一致；
   - 竖排采用横向滚动的白色卡片流，背离传统古籍「上下分层 × 层内自右向左竖列」的线装/辞书检索表排式，且容易产生水平滚动条与白底卡片违和感。

## 决策

### 1. 术语与界面统一（Q1）

- 谱书编辑器九槽位一级段名及目录一级标题继续保持 `索引`（维持 ADR-0186 全书骨架与目录契约）；
- 清单子项名称、编译页 `title` / `banxinTitle`、`bookPageScene` 默认标题及设置提示文案统一收口为 `检索表`；
- 在 `GLOSSARY.md` 中将 `族丁索引`、`族丁索引（自动生成）`、`族丁检索表` 标为已废止的界面称谓。

### 2. 全局排序与全样式笔画分组（Q2）

- 新增纯函数 `sortIndexRowsGlobally`（`chineseIndexGrouper.ts`），在 `bookCompiler` 与 `bookLineagePages` 切页之前对全书所有索引条目执行全局确定性排序：
  1. `strokeCount` 升序（非汉字归入末尾 `0` 组）；
  2. `pinyinInitial` A–Z 升序（`#` 排最后）；
  3. `generation` 升序；
  4. `name`（`zh-CN` 字典序）；
  5. `pageRef` 升序。
- 现代式与古典式（欧式/苏式）**统一采用「笔画数 + 拼音首字母」二级分组**，仅通过视觉皮肤区分：现代式采用墨黑圆角胶囊标头，古典式采用朱墨线框印牌标头。

### 3. 条目密度与全模式跳页交互（Q3）

- 无论横排、竖排、Web 预览或 PDF 导出，每条索引统一展示：`姓名 + 简写世次（如「五世」）+ 点状引导线 + 目标页码`，避免同族重名混淆；
- Web 预览在横排与竖排模式下均支持点击条目触发 `onJumpToPage(targetPageNo)` 直达世系表对应页。

### 4. 纯函数确定性横竖排布局引擎，Web 与 PDF 1:1 复用（Q4）

新增零 DOM 依赖的纯布局引擎 `apps/web/src/features/books/domain/bookIndexLayout.ts`，由 `CompiledPageBody.tsx`（Web 预览）与 `pdfLineageRenderer.ts`（Canvas/PDF 导出）共同消费：

- **统一容量计算（`computeIndexRowsPerPage`）**：根据版式排向（`horizontal` / `vertical`）与栏数（`3–6`）给出确定性的每页承载容量。
- **横排确定性多栏引擎（`buildHorizontalIndexColumns`）**：
  - 将笔画标头、首字母分隔条与条目按权重分配至 `3–6` 个从左到右的竖栏（栏内自上而下阅读）；
  - 内置**孤立标头防护（orphan-header prevention）**：当笔画标头或首字母分隔条落在栏底且其下方没有至少一条紧随条目时，自动整体移入下一栏顶端；
  - 栏间绘制细竖分割线，彻底取代不可控的 CSS `column-count`。
- **竖排传统分层自右向左引擎（`buildVerticalIndexTiers`）**：
  - 采用传统古籍检索表排式：**上下分 2–3 层**（层间以细横线分隔），**层内自右向左排列竖列**；
  - 笔画标头以竖向方框/墨块独立占列，拼音首字母以顶标细竖线占列，每条族丁占一竖列（顶排竖写姓名 → 中段竖向点状引导线 → 底部竖写简写世次与页码）；
  - 零白底卡片、零横向滚动条，保持 `data-index-flow="rtl"` 语义属性。

## 影响与验证

- **受影响文件**：`bookIndexLayout.ts`（新增）、`chineseIndexGrouper.ts`、`bookCompiler.ts`、`bookLineagePages.ts`、`bookPageScene.ts`、`BookContentChecklist.tsx`、`LineageSettingsModal.tsx`、`bookLayoutPreviewData.ts`、`CompiledPageBody.tsx`、`pdfLineageRenderer.ts`、`GLOSSARY.md`。
- **测试覆盖**：`bookIndexLayout.test.ts` 覆盖全局跨页单调笔画排序、孤立标头防护、竖排分层 RTL 槽位与 Web/PDF 渲染输出；`bookUnifiedIndex.test.ts` 校验九槽位目录契约与 `检索表` 标题/版心一致性。

## 2026-12-25 修订（视觉回归修复）

实测窄 4 栏中文页码版面（如 `十六世 ... 七十七`）时，在条目内塞入简写世次与点状引导线会挤占姓名空间导致姓名被截断甚至完全消失。因此统一收敛为大谱师经典出版风格（与参考图 `01.png` 对齐）：

- **笔画标头**：现代与古典体例统一采用纯黑底白字圆角胶囊（`#111111`），去除了低对比浅红底框；
- **拼音首字母**：统一居中展示 `【 W 】`、`【 G 】`；
- **条目行**：仅保留「左对齐姓名（永不截断）+ 右对齐页码」，移除行内世次与点状引导线，确保窄多栏下每个姓名清晰完整；
- **栏间分割线**：全高细灰竖线（`#a8a29e` / `#9a948c`），Web 预览与 PDF 1:1 保持一致，同时保留全局笔画排序、孤立标头防护与点击跳页能力。
