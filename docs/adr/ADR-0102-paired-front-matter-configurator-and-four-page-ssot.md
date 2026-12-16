# ADR-0102：成对封面组/扉页组配置器与四页前置/封底单一真相源

- **状态**：Accepted
- **日期**：2026-12-16
- **关联**：`ADR-0099`、`ADR-0100`、`ADR-0101`、`GLOSSARY.md`

## 背景

`ADR-0101` 已将「选择封面」提升为谱书四步工作流的独立第一步（`BookCoverStep`），但目前存在四项结构性缺口：

1. **封面与扉页割裂且存在重复入口**：封面装帧与 4 个旧开关在 Step 1，扉页和编委/出版信息藏在 `BookMetaModal` 折叠区，且 Step 2 `CatalogFrontMatter` 另挂「编辑封面与扉页信息」弹窗；封底缺失，扉页与版权信息混成单张表格页。
2. **假默认污染成书**：`bookCompiler.ts`、`CompiledPageRenderer.tsx` 与 `bookProofHtml.ts` 会在字段为空时兜底填充 `宗亲堂`、`家族正谱`、`家族编委会`、`—`，导致未填项污染正式成书。
3. **跨端页型未独立建模**：`CompiledPage.type` 仅有 `cover`，扉页被塞成 `type: 'article'` 表格 HTML，且卷末另有高度重合的 `colophon`（付印事项登记）系统节点；缺乏独立的 `title_page`、`copyright`、`back_cover` 页型。
4. **缺少字段级显隐与实时双页成对预览**：用户无法在不清空文字的前提下单独控制郡望、堂号、支系题、届次、卷号、内容提要、主编、责任编辑等要素是否上版，也无法在编辑时同步看到正反双页成页效果。

## 决策

### 1. 直接升级 Step 1 为双页签三栏成对配置器
- Step 1（步骤名升级为「封面与扉页」）直接承载双页签配置器：**「封面 · 封底」**（封面组）与 **「扉页 · 版权」**（扉页组）。
- Step 2 `CatalogFrontMatter` 的「编辑信息」按钮直接跳转回 Step 1，不再弹出重复表单；`BookMetaModal` 收敛为「新建谱书」单用途弹窗，仅必填「谱书名称」（`headerName` 默认继承 `bookName`）。
- 宽屏（`>= 1280px`）采用 **左栏要素表单（280px）| 中栏等比自适应双页并排预览 | 右栏模板卡（196px）**；中屏（`1024–1279px`）将右侧 2 张模板卡收拢到左栏顶部横向双卡；窄屏（`< 1024px`）上下堆叠（预览在上、表单在下）。左栏聚焦字段时，中栏预览对应元素以 `outline`（不引起排版跳动）高亮。

### 2. 成对模板与唯一原子事实源
- 封面与封底是同一张纸的正反、扉页正面与扉页背面（版权/牌记）是同一张纸的正反，因此模板按组绑定，不支持单页混搭：
  - `publishingMeta.pageTemplates = { cover?: 'traditional' | 'modern', title?: 'traditional' | 'modern' }`（缺省 `'traditional'`）。
  - `pageTemplates.cover` 同时作用于 `cover` 与 `back_cover`；`pageTemplates.title` 同时作用于 `title_page` 与 `copyright`。
- 两组前置页模板与 Step 3 `BookLayoutStep` 的 7 套整书版式预设互不联动；本轮保留 Step 3 既有预设不动。
- 谱名（`bookName`）、郡望（`junwang`）、堂号（`hallName`）、支系题（`ancestorLine`）、届次（`editionNo`）、成谱日期（`compilationDate`）、存档编号（`archiveCode`）在四页间共享同一份元数据，不做封面/扉页两套重复标题输入。
- 派生文案只读不落库：
  - 眉题：`[junwang, hallName].filter(Boolean).join('·')`
  - 干支年：按立春（约 2 月 4 日）为年界查六十甲子
  - 副题：`subtitleOverride || [ancestorLine, editionNo ? ganzhi + chineseOrdinal(editionNo) + '修' : ''].filter(Boolean).join(' · ')`
- 存档编号为空时不渲染、不注入假默认值；输入框旁提供轻量「自动生成」动作（按当前家族谱书数生成 `YP-{年}-{三位流水}`）。
- 内页版心「谱眉简称（`headerName`）」的可选编辑入口收归 Step 3「设置版式」版心设置区，紧邻「显示谱眉」开关。

### 3. 字段级独立显隐、清理假默认与移除 `colophon`
- 两组各设总开关 `publishingMeta.showCoverPage`（缺省 `true`）与 `publishingMeta.showTitlePage`（缺省 `true`）；关闭后跳过该组两页，预览区灰显并提示「不编入成书」。
- 字段级独立显隐统一存入 `publishingMeta.hiddenFields: string[]`（如 `cover.junwang`、`cover.hall`、`cover.ancestorLine`、`cover.editionNo`、`cover.volume`、`back.summary`、`back.archiveCode`、`title.ancestorLine`、`title.editionNo`、`title.publisher`、`title.compilationDate`、`copyright.editor`、`copyright.responsibleEditor`、`copyright.editorialBoard`、`copyright.compilationDate`、`copyright.issueDate`、`copyright.archiveCode`）。
- 兼容旧快照：读取时若旧 `showCoverHallName === false` 或 `showCoverVolume === false`，自动视为对应字段隐藏；封面上不再展示编者与编修年份（统一归入扉页/版权页）。
- **空不显示、关了不显示**：彻底删除 `宗亲堂`、`家族正谱`、`家族编委会`、`—` 等假默认；不设制作单位、电话、网址、地址等承印/联系方式字段。
- **彻底移除 `colophon`（付印事项登记）系统节点**：处于开发阶段，不保留重复的卷末 `colophon` 节点，以扉页背面（版权/牌记）为版权与编委信息的唯一载体。

### 4. 四页独立页型与全端单一真相源
- `CompiledPageSchema.type` 与 `sectionCode` 扩展 `title_page`、`copyright`、`back_cover`。
- 由纯函数 `buildFrontMatterPages(book)` 生成前置/封底页（`cover`、`title_page`、`copyright` 置于书首，`back_cover` 置于书末），四页均不渲染内页版心与页码。
- Web `CompiledPageRenderer.tsx`、印刷校样/导出 PDF `bookProofHtml.ts`、`packages/genealogy-core/src/bookPublication.ts` 与小程序 `apps/miniprogram/pages/book/reader.wxml` 消费同一份四页结构，保证预览、PDF 与移动端阅读全端同源。

## 术语约定
遵循 `GLOSSARY.md`（禁止 `世系`、`简介` 等废弃用词）：
- UI 表单与文档使用 **「支系题」**（字段 `ancestorLine`）、**「内容提要」**（字段 `summary`）、**「封面组」**、**「扉页组」**、**「版权 / 牌记」**。

## 后果与权衡
- **正向**：消除封面/扉页双入口与弹窗套壳；用户改任意字段或模板均可在中栏当帧看到正反双页成页效果；预览、PDF、小程序完全同源；彻底杜绝假默认污染印刷成品。
- **代价**：历史草稿若曾手动挂载卷末 `colophon` 系统节点，将在目录归一化时自动忽略/过滤；旧版 `BookMetaModal` 编辑弹窗被移除，所有封面与扉页编辑统一经 Step 1 完成。
