# ADR-0110: 版式静态模板示例样张与步三真实 PDF 谱书生成

- **状态**: 已采纳（2026-12-17 修订：第三步保持单栏版本列表布局，点击「在线预览」后新窗口打开真实 PDF 查看器）
- **日期**: 2026-12-17
- **相关**: `apps/web/src/features/books/domain/bookTemplateSamples.ts`, `apps/web/src/features/books/components/BookLayoutStep.tsx`, `apps/web/src/features/books/domain/pdfBinaryWriter.ts`, `apps/web/src/features/books/domain/bookPdfGenerator.ts`, `apps/web/src/features/books/components/BookEditionsStep.tsx`

## 背景

1. 在 ADR-0109 完成「设置版式」三体例预设与六大分组配置后，右栏仍挂载 `CompiledPageRenderer` 实时渲染当前谱书页面。实际编谱场景中，用户在「设置版式」阶段期望看到的是各体例（欧式 / 苏式 / 现代式）的标准排版参考样张（静态示例图），而非半成品实时编译视图。
2. 在第三步「生成谱书」中，此前仅展示版本快照卡片，点击「在线预览」弹出 DOM 模拟阅读器，点击下载导出 `.html` 校对稿，尚未根据前两步（目录编排 + 版式设置）直接生成真实 PDF 文档并在浏览器新窗口调用原生 PDF 查看器。
3. 生产环境部署在 2C1G 阿里云 ECS 上，Node API 容器内存上限为 384MB（ADR-0090），不宜在后端引入 Chromium/Playwright 无头浏览器渲染 PDF。

## 决策

1. **第二步「设置版式」右栏改为静态「模板示例」样张**：
   - 将 6 张欧式古籍五世提行真实样张（`public/images/book-samples/euler-01.png`–`euler-06.png`）与苏式/现代式静态样张（`su-01.svg`、`modern-01.svg`）集中定义于 `bookTemplateSamples.ts`。
   - `BookLayoutStep.tsx` 移除 `edition` 与 `CompiledPageRenderer` 依赖，右栏与窄屏弹窗改为静态样张轮播（支持翻页与点击放大查看高清原图），随左栏版式预设切换自动展示对应体例样张。
2. **纯前端确定性 PDF 生成引擎（`pdfBinaryWriter.ts` + `bookPdfGenerator.ts`）**：
   - 零外部重型依赖，基于浏览器原生 Canvas 2D（直接复用系统高清中文字体，免去十余 MB 字体包下载）逐页精确绘制 `CompiledPage`（封面线装书签、扉页、版权页太阳码、目录、谱文正文、检索表、谱系图、谱系表、封底），支持古籍竖排（右起竖列）与现代横排、双边黑/白鱼尾版心、欧式五世分格、苏式垂丝、现代精装等全部前两步配置。
   - 通过纯 TypeScript PDF 1.4 二进制组装器（`buildPdfDocument`）将每页高分辨率 JPEG 页面封装为标准 `application/pdf` 文档，精确写入物理页面尺寸（正度16开 `524.41×737.01pt` / 大度16开 `595.28×841.89pt`），保证所有主流浏览器、PDF 阅读器与印厂软件原生打开。
3. **第三步「生成谱书」保持单栏版本卡片布局 + 新窗口真实 PDF 查看器**：
   - 保留单栏居中的版本生成区与版本列表卡片（含 9 份上限、手机端同步切换、删除），不强拆双栏占用列表空间；
   - 点击卡片上的「在线预览」时，在同步点击栈内先打开新标签页展示生成进度提示（防止浏览器弹窗拦截），生成并缓存该版本真实 PDF Blob 后跳转至 `${blobUrl}#view=FitH`，在浏览器原生 PDF 查看器中全屏审阅、缩放、跳页与打印；
   - 「下载 PDF」与「生成/下载高清印刷 PDF」直接导出对应质量的 `.pdf` 文件，取代旧版 `.html` 校对稿与 `BookReaderModal` 弹窗。

## 后果

- **正向**：第二步彻底回归「选体例 + 调参数 + 看标准样张」，第三步保持清爽的版本卡片列表并在点击「在线预览」时以新窗口原生 PDF 查看器全屏审阅，同时支持一键下载真实 `.pdf`；全前端生成零服务端内存压力。
- **兼容性**：完全复用既有后端版本快照 API、9 份版本上限与手机端同步机制，零数据库迁移与接口破坏性变更。
