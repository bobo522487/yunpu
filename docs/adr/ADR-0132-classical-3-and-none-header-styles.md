# ADR-0132: 新增页眉样式「古典三」与「无样式」

- **状态**: 已采纳
- **日期**: 2026-12-19
- **关联**: ADR-0112, ADR-0114, ADR-0126, ADR-0127, ADR-0128

## 背景

用户需要两类新的谱书页眉/版心风格：

1. **古典三（`classical_3`）**：单侧窄版心，上下分别为白底黑框的书名与堂号方框，内接一对对向斜切实心黑栏，中段留白排卷次/篇名与页码。
2. **无样式（`none`）**：隐藏版心、顶部页眉文字/分隔线、底部页脚线与页码，仅保留纯净正文区（默认无外框，用户仍可在「通用 → 边框样式」重新开启边框）。

## 决策

1. **共享枚举与契约同步**：
   - 在 `packages/shared/src/enums.ts` 的 `BOOK_HEADER_STYLES` 新增 `"classical_3"` 与 `"none"`，并通过 `pnpm run contract:export && pnpm run clients:gen` 同步 `contracts/openapi.json` 与 `apps/web/src/lib/openapi.generated.ts`。
   - 版式设置面板「页眉样式」顺序（共 7 项）：`古典一 (style_1)`、`古典二 (style_2)`、`古典三 (classical_3)`、`筒子页 (tongzi)`、`筒子页-居中 (tongzi_center)`、`现代单线 (style_3)`、`无样式 (none)`。
2. **「无样式 (`none`)」行为**：
   - `banxinChromeModel.resolvePageChromeSpec` 在 `headerStyle === 'none'` 时返回 `variant: 'none'`，即便 `bindingStyle === 'thread'` 也不再回退为版心。
   - 选中「无样式」卡片时默认下发 `{ headerStyle: 'none', fishtailStyle: 'none', borderStyle: 'none' }`；若用户后续开启边框，React 预览、PDF Canvas 与编辑器叠加层仅绘制外框并保留内边距。
   - 默认页边距复用 `DEFAULT_BORDERLESS_PAGE_MARGINS_MM`（`22 / 22 / 26 / 18mm`）；编辑器 `resolveArticleSheetSpec` 不预留页眉/页脚条带高度（`railWidthPx: 0`）。
3. **「古典三 (`classical_3`)」几何规范**：
   - 单侧竖排窄版心，按 `effectiveBanxinSide` 镜像至外书口侧（与古典一/古典二一致）。
   - 自上而下：白底黑框书名方框（`showHeaderName`，竖排加粗居中）→ 上方斜切实心黑栏（靠近正文的内侧更长、外侧更短，比例约 `100% : 34%`）→ 中段留白（上排 `middleVolumeNo`/`middleBodyText` 竖排常规体，下排 `pageCode` 随 `pageNumberStyle` 切换）→ 下方对向斜切实心黑栏（对称镜像）→ 白底黑框堂号方框（`showHallName`，竖排加粗居中）。
4. **四层渲染一致**：
   - 同步覆盖 `banxinChromeModel.ts`、`CompiledPageRenderer.tsx`、`pdfChromeRenderer.ts`、`articleBookLayout.ts` 与 `BanxinPageOverlay.tsx`；同时 `bookTextMeasurer.ts` 与 `bookPageScene.ts` 将 `none` 视为无竖排版心的横排现代排版路径。

## 后果

- **正面**：共享枚举、OpenAPI 契约、双页预览、PDF 导出与谱文编辑器叠加层 1:1 对齐；线装模式下选择「无样式」也能彻底隐藏版心与页码。
- **权衡**：`BOOK_HEADER_STYLES` 仅做向后兼容的枚举追加，不破坏既有谱书记录。
