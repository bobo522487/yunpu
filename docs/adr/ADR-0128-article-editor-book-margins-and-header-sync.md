# ADR-0128: 谱文编辑器同步谱书物理页边距分页与五种页眉版式

- **状态**: 已采纳 (Accepted)
- **日期**: 2026-12-19
- **关联**: ADR-0063, ADR-0067, ADR-0126, ADR-0127

## 背景

ADR-0127 将谱书物理页边距（仿古线装 `30 / 38 / 30 / 0mm`、硬壳精装 `30 / 25 / 30 / 0mm`、现代单线安全边距 `22 / 22 / 26 / 18mm`）统一到了谱书编译引擎、网页双页预览与高清 PDF 导出，但谱文编辑器（`WordArticleEditor`）仍沿用写死的 `720×1020px` 固定分页框与单一古典一（`style_1`）版心样式，导致编辑谱文时看到的每页行宽、行数、分页位置与页眉外观和最终入谱版式不一致。

## 决策

1. **四级回退解析当前生效谱书（`resolveActiveBookForArticle`）**
   - 在 `ArticlesPage.tsx` 通过 `useBooksQuery(activeProjectId)` 与 `useBookStore.selectedBookIdByProject` 为当前打开的谱文自动解析生效谱书：
     1. 优先匹配目录（`book.sections`）中收录了当前 `article.id` 的谱书（多本收录时优先当前选中的谱书，否则取第一本）；
     2. 若未入册，取当前项目选中的谱书；
     3. 否则取当前项目的第一本谱书；
     4. 若项目尚无谱书，回退至 `DEFAULT_BOOK_LAYOUT`（仿古线装 `185×290mm`、`30/38/30/0mm`、`style_1` 古典一）。
   - 同时从解析出的谱书同步 `bookName`（优先 `headerName`）、`volumeNo` 与 `hallName`。

2. **单一真相源动态分页规格（`resolveArticleSheetSpec`）**
   - 新增纯领域模块 `apps/web/src/features/articles/domain/articleBookLayout.ts`，以固定 `720px` 为编辑器视觉参考页宽（`pxPerMm = 720 / paperMm.widthMm`），直接调用 `resolvePaperDimensionsMm` 与 `resolvePageMarginsMm` 推导 `ArticleSheetSpec`（包含 `pageWidth / pageHeight / pageGap`、`PaginationPlus` 边距、外框 `frameTopPx / frameRightPx / frameBottomPx / frameLeftPx` 与版心栏宽 `railWidthPx`）。
   - 单列竖向滚动编辑体验下，所有页面采用统一侧对齐（页眉/版心在左 `foreEdgeMm`、书脊留白在右 `spineMm`），避免输入时奇偶页左右跳动。
   - `WordArticleEditor` 仅在分页几何键 `getArticleSheetSpecKey(sheetSpec)` 变化时重建 `PaginationPlus` 扩展，并在重建前无损保留当前编辑器内存文档，避免丢失未保存输入。
   - 同步打通 `WordEditorStage`、`useWordArticleViewport`（缩放与滚动页码）、`useWordPaginationSync`（含竖排 CSS Multi-column 变量）、`BanxinPageOverlay` 与 `printPaginatedStageVector`（浏览器矢量打印）。

3. **页眉五样式完整呈现（`BanxinPageOverlay`）**
   - `BanxinPageOverlay` 与 `CompiledPageRenderer` 保持 1:1 视觉一致，完整支持 **古典一（`style_1`，含黑/白鱼尾）**、**古典二（`style_2`，上下对向双黑鱼尾）**、**筒子页（`tongzi`）**、**筒子页-居中（`tongzi_center`）** 与 **现代单线（`style_3`，顶部单线页眉 + 底部居中页码）**，并严格遵循 `borderStyle`、`showHeaderName`、`showHallName` 与 `pageNumberStyle`。

## 后果

- **正面**：谱文撰写时的页面比例、分页位置与页眉样式与谱书版式实时一致，所见即所得；无谱书项目自动沿用标准仿古线装默认版式，无需额外配置。
- **兼容性**：保留 `PAGINATED_SHEET_SPEC` 作为缺省回退，确保既有单元测试、竖排模式与独立组件调用零破坏。


## Rev 2 (2026-12-19) — 谱文状态栏生效开本可见性与多书切换

- **状态栏版式标识**：`ArticleStatusBar` 左侧新增紧凑的当前生效谱书与开本尺寸标识（如 `《XX宗谱》· 大度16开 210×285mm`），悬停展示装订方式与物理四边距，方便修改谱书尺寸后一眼确认编辑器已同步。
- **多书收录切换**：维持既有 4 级自动跟随优先级；当同一篇谱文被项目内 `>= 2` 本谱书同时收录时，支持点击状态栏标识在收录它的谱书间切换参考版式（同步更新 `selectedBookId`）。
