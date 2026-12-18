# ADR-0121: 行传设置项级化重构（前/后拼接词与换行、空格、加粗开关）

- **状态**: 已采纳
- **日期**: 2026-12-18
- **关联**: ADR-0115（可配置行传模板）、ADR-0119（吊线图与行传润色）、ADR-0120（修谱最佳实践行传规范）

## 背景与问题

在谱书版式设置中，原有的「传记标点（`biographyPunctuation`）」「出生日期格式（`birthDateFormat`）」「去世日期格式（`deathDateFormat`）」三个全局下拉项与「调整传记内容与顺序」弹窗存在明显职责重叠与表达受限：
1. 生卒日期仅能从 3–4 个写死枚举里选，无法针对单个字段自由定制前拼接词与后拼接词。
2. 全局标点开关无法实现单字段前换行、单字段前空格、单字段加粗等常见家谱排版需求。
3. 原模板仅对部分白名单字段开放 `prefix`，且不支持 `suffix`。

## 决策

1. **移除全局冗余下拉项，保留只读兼容迁移**：
   - 从谱书版式设置面板（`BookLayoutSettingsPanel`）中移除「传记标点」「出生日期格式」「去世日期格式」三个下拉控件。
   - `BookLayoutConfigSchema` 中上述三个旧字段保留为废弃 `optional()` 字段，仅在读取历史未定制谱书时由 `resolveBiographyTemplate` 自动折算为对应字段的 `prefix` / `suffix` 与 `space` 开关，保证老谱书零破坏迁移。

2. **统一扩展 `BookBiographyItemConfig` 单项配置模型**：
   - 保持现有 17 项核心字段不变，全部字段均开放 6 个属性：
     - `enabled`（显示/隐藏）
     - `prefix`（前拼接词，最多 12 字）
     - `suffix`（后拼接词，最多 12 字；如 `birth_date` 默认 `suffix: '生'`，`death_date` 默认 `suffix: '殁'`，`age` 默认 `prefix: '享年'`、`suffix: '岁'`）
     - `newline`（是否在该字段前换行，默认 `false`）
     - `space`（是否在该字段前插入空格，默认 `false`）
     - `bold`（是否在谱书预览与 PDF 中加粗渲染，默认 `false`）

3. **语义前后缀 + 智能衔接规则**：
   - `prefix` / `suffix` 专注包裹字段自身语义文本；对 `birth_date` / `death_date` 的缺级「失考」后缀（如 `，月日时失考`），固定追加在 `prefix + dateText + suffix` 之后。
   - 相邻已输出字段之间的衔接顺序：`curr.newline`（换行 `\n`） > `curr.space`（空格 `' '`） > 前一项 `suffix` 末尾自带标点（不重复补标点） > 默认逻辑分组标点（同组 `，`，跨组 `。`，段尾收 `。`）。字段为空或隐藏时自动跳过，绝不产生孤立标点。

4. **富文本片段（`BiographyTextSpan[]`）贯穿预览、排版估算与 PDF**：
   - `generatePersonBiographyRuns` 输出结构化片段（`{ text, bold }[]`），`generatePersonBiography` 由其拼接纯文本以兼容人物详情页与所有既有调用方。
   - 谱书编译（`bookCompiler.ts`）同时携带 `summaryText` 与 `summaryRuns`；网页预览（`CompiledPageRenderer.tsx`）与 PDF 渲染（`bookPdfGenerator.ts`）合并「字段加粗」与「亲属名高亮加粗」并完整支持 `\n` 换行；排版引擎（`bookTypesettingEngine.ts`）按 `\n` 分段累加行数。

5. **弹窗交互精简为双 Tab 主视图**：
   - 行传设置弹窗默认展示「人物行传设置 | 配偶行传设置」两 Tab，每行提供拖拽/上下排序、行内前后拼接词预览、`换行 / 空格 / 加粗 / 隐藏` 四项开关及 `前拼接词` / `后拼接词` 快捷编辑，顶部右上角保留可选「按性别分别配置」开关。

## 后果

- 版式设置面板更聚焦，所有行传内容、顺序、前后缀与排版修饰收归单一「行传设置」入口。
- 历史谱书草稿与已发布快照无损兼容，无需数据库回填脚本。
