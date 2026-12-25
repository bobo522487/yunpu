# ADR-0185: 谱文横竖排向单一真相源与古籍竖排出版体例

- **状态**: 已采纳（2026-12-25）
- **背景**: 此前谱文横/竖排存在严重割裂：
  1. 编辑器按单篇 `contentJson.attrs.writingMode` 切换横/竖排，而版式设置缺少 `articleDirection`，成书编译与 PDF 渲染完全忽略编辑器开关并硬编码 `bindingStyle === 'thread'`；
  2. 谱书 Web 在线预览（`CompiledPageBody`）从未实现竖排谱文分支，线装模式下按竖排分页却以横排渲染，导致页码与版面彻底错乱；
  3. 竖排编辑态中第 2/4/6 偶数页版心翻到左侧直接压字，且 `.is-vertical` CSS 硬编码 `text-orientation: upright`、`line-height: 1.95` 并缺少图片/表格/引文等块元素的竖排逻辑轴规则；
  4. PDF 竖排渲染未接入 GB/T 15835 第 13 条（数字/拉丁字母/半角符号顺时针转 90°）与竖排标点/避行首禁则。

## 决策

1. **排向控制权与存量兼容（母版默认 + 单篇可选覆写）**
   - `BookLayoutConfig` 新增 `articleDirection?: 'horizontal' | 'vertical'`（欧式/苏式预设默认 `'vertical'`，现代书籍默认 `'horizontal'`），解耦 `bindingStyle === 'thread'`。
   - `ArticleDocument`（TipTap `doc.attrs`）新增 `writingModeOverride?: 'horizontal' | 'vertical' | null`，编辑器工具栏收口为三态按钮 `随版式` / `横排` / `竖排`。
   - **存量兼容**：历史文档中仅存在默认 `writingMode: 'horizontal'`（无 `writingModeOverride`）视为 `null`（随版式），避免线装全书设竖排后旧谱文被锁死为横排；历史 `writingMode: 'vertical'` 自动保留为单篇竖排覆写。
   - 三端（编辑器、单篇预览、整书编译、Web 在线预览、电子/印刷 PDF）统一经由 `resolveArticleWritingDirection(layout, override)` 解析，结果写入 `CompiledPage.writingDirection`（历史快照缺省时回退 `resolveDefaultArticleDirection(layout)`）。

2. **古籍竖排体例（现代标点竖排最佳实践）**
   - **篇名与署名**：未触发正文 H1 去重时，篇名置于首页最右首列顶格（取版式 `H1` 字体字号）；若有署名，次列低二格排落款；其后留约 `0.8em` 列距起正文。
   - **段落缩进与等距齐列**：普通正文段首行低二格（`2em`）；跨页续段（`data-cont="1"`）、显式 `text-indent: 0`、居中/居下段不缩进；正文段间不额外加宽列距（乌丝栏等距齐列）。
   - **标题与引文**：`h1`–`h3` 顶格不缩进，按版式 `proseTypography` 渲染并留清晰列距；`blockquote` 整列顶头低二格、右侧配细竖线，内部段落不叠加缩进。
   - **标尺与行距**：列距遵循版式 `proseTypography.lineHeight`（竖排保底 `1.35` 以避免旋转 ASCII 碰撞），列内字距约 `1.08em`。

3. **GB/T 15835 §13、避行首禁则与非纯文本块**
   - 汉字与全角标点正立（`0°`），全角括号/书名号/破折号/省略号使用竖排字形；阿拉伯数字、拉丁字母与半角符号顺时针转 90°（CSS `text-orientation: mixed`；Canvas/PDFKit 复用 `tokenizeVerticalRegisterText` 与 `ctx.rotate(Math.PI / 2)`）。
   - 共享 `planVerticalTokenColumns` 实现竖排避行首禁则（`，。、；：！？》」』）】` 等先尝试 ≤ `0.55em` 列尾悬挂，仍超界则连同前一字推至下一列）。
   - 图片保持正向直立并统一垂直居中（不映射横排左/右对齐至天头/地脚），图注位于正下方横排居中；图片外框容器宽度在编辑器（`--puwen-img-width`）、成书预览（`--puwen-fig-w-pct`）与 PDF/分页器三端统一按页面净宽的 `widthPct%`（`10%–90%`，缺省 `70%`）约束、高度在页面净高内等比自适应，与前后竖排文字同页混排，剩余宽度不足时保持设定宽度顺延下一页；表格强制 `horizontal-tb` 正向阅读；列表项编号居列顶且不叠加缩进；分割线转为竖直细线。

4. **竖排编辑态单侧版心避让（vs 预览/PDF 奇偶镜像）**
   - CSS Multi-column 在单个连续可编辑容器中无法为奇偶页切换不同左右内边距；因此竖排**编辑态**统一对齐奇数页版心（保持与 PDF 1:1 物理内容区宽度且零压字），而**单篇预览、谱书在线预览与电子/印刷 PDF** 均按单页独立渲染，保留完整物理奇偶镜像版心。

## 权衡与后果

- **收益**：彻底消除编辑态、在线预览与 PDF 之间的排向错位与竖排压字；零后端数据库迁移（`layout_config` 与 `content_json` 均为 JSONB）。
- **权衡**：竖排编辑态暂不镜像偶数页版心位置，以换取单容器可编辑稳定性与 1:1 物理列宽；浏览器端避行首依赖引擎内建 CJK 断行，分页引擎与 PDF 则由 `planVerticalTokenColumns` 精确执行。
