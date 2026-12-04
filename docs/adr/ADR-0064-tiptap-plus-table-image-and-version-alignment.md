# ADR-0064: 接入 Tiptap Table Plus 与 Image Plus 完整生态及依赖版本统一

- **状态**: 已采纳
- **日期**: 2026-12-04
- **涉及范围**: `apps/web/package.json`、`apps/web/src/features/articles/`

## 背景

在完成 `tiptap-pagination-plus@tiptap-v2` 接入后，对云谱 TipTap v2 技术栈进行整体审计，发现三项可一次性闭环的工程改进：

1. **长表格跨页短板**：原生 `@tiptap/extension-table` 与 `PaginationPlus` 配合时无法自动跨页拆分长表格（如捐资芳名表、历代编委名录），也缺少百分比列宽持久化与复制行/列命令。
2. **插图交互短板**：现有 `FigureImageView` 仅静态展示图片，缺少所见即所得的拖拽缩放与对齐控件；用户明确要求引入 `tiptap-image-plus` 并同步完成项目鉴权与 Word 导入导出适配。
3. **依赖小版本混装隐患**：`apps/web/package.json` 中 `@tiptap/extension-image` 与 `@tiptap/extension-mention` 被写死为精确版本 `"2.11.5"`，与其余 `^2.11.5` 存在混装风险。

## 决策

1. **表格全面升级至 `tiptap-table-plus@tiptap-v2`**：替换原生 `Table / TableRow / TableHeader / TableCell`，接入 `TablePlus / TableRowPlus / TableHeaderPlus / TableCellPlus`，打通长表格跨页与百分比列宽拖拽，并在 `WordToolbar` 表格操作区补齐「复制行」「复制列」按钮。
2. **插图全面升级至 `tiptap-image-plus@tiptap-v2`（封装为 `ArticleImagePlus`）**：
   - 在 `ImagePlus`（节点名 `imagePlus`）上扩展 `assetId` 属性；
   - 在 `NodeView` 初始化时自动将 `assetId` 解析为带鉴权的项目资源路径 `articleAssetUrl(projectId, assetId)`，兼得 `ImagePlus` 原生拖拽缩放/对齐交互与后端对象存储安全；
   - 同步适配 `articleContentCodec.ts`（字数/段落统计与持久化清理）、`docxCodec.ts`（Word 导入生成 `imagePlus`、导出兼容 `imagePlus` 与历史 `figureImage`）以及 `WordArticleEditor.tsx`（上传插图与 Word 导入重映射）；
   - 保留 `FigureImage` 扩展注册以向后兼容历史谱文数据。
3. **统一 TipTap v2 依赖版本**：将 `@tiptap/extension-image` 与 `@tiptap/extension-mention` 统一调整为 `^2.11.5`，稳守 TipTap v2 生态。
