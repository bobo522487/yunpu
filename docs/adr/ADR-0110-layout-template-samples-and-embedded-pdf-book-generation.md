# ADR-0110: 版式静态模板示例样张、新窗口仿真翻书阅读器与真实 PDF 导出

- **状态**: 已采纳（2026-12-17 修订：在线预览改为新窗口全屏仿真翻书阅读器，同时对齐 PDF 封面字体与扉页模板）
- **日期**: 2026-12-17
- **相关**: `apps/web/src/features/books/domain/bookTemplateSamples.ts`, `apps/web/src/features/books/components/BookLayoutStep.tsx`, `apps/web/src/features/books/domain/pdfBinaryWriter.ts`, `apps/web/src/features/books/domain/bookPdfGenerator.ts`, `apps/web/src/features/books/domain/bookFlipReaderModel.ts`, `apps/web/src/features/books/components/BookFlipReaderPage.tsx`, `apps/web/src/routes/book-reader/$projectId.$bookId.$editionId.tsx`, `apps/web/src/features/books/components/BookEditionsStep.tsx`

## 背景

1. 在 ADR-0109 完成「设置版式」三体例预设与六大分组配置后，右栏仍挂载 `CompiledPageRenderer` 实时渲染当前谱书页面。实际编谱场景中，用户在「设置版式」阶段期望看到的是各体例（欧式 / 苏式 / 现代式）的标准排版参考样张（静态示例图），而非半成品实时编译视图。
2. 在第三步「生成谱书」中，用户需要：
   - 保持清爽的单栏版本卡片列表，点击「在线预览」后在新标签页打开**像纸质谱书一样可左右翻页的仿真翻书阅读器**（默认双页对开、尊重右开/左开翻页方向、支持 3D 翻页过渡、可收起目录跳转、缩放与一键下载 PDF）；
   - 点击「下载 PDF」与「生成/下载高清印刷 PDF」导出真实多页 `application/pdf` 文件，且封面字体（齐伋复刻体 `QIJIC` / 马善政楷书等 `fieldStyles`）与扉页模板（宋韵山水、宫廷龙纹、古籍雅韵、现代素雅）须与谱书编辑配置严格一致。
3. 生产环境部署在 2C1G 阿里云 ECS 上，Node API 容器内存上限为 384MB（ADR-0090），不宜在后端引入 Chromium/Playwright 无头浏览器渲染 PDF。

## 决策

1. **第二步「设置版式」右栏改为静态「模板示例」样张**：
   - 将 6 张欧式古籍五世提行真实样张（`public/images/book-samples/euler-01.png`–`euler-06.png`）与苏式/现代式静态样张（`su-01.svg`、`modern-01.svg`）集中定义于 `bookTemplateSamples.ts`。
   - `BookLayoutStep.tsx` 移除 `edition` 与 `CompiledPageRenderer` 依赖，右栏与窄屏弹窗改为静态样张轮播（支持翻页与点击放大查看高清原图）。
2. **新窗口独立全屏仿真翻书阅读器（`/book-reader/$projectId/$bookId/$editionId`）**：
   - 脱离后台侧边栏壳，提供沉浸式全屏翻书舞台（`BookFlipReaderPage.tsx` + 纯逻辑模型 `bookFlipReaderModel.ts`）；
   - 复用 `CompiledPageRenderer`（含 `FrontMatterPage`）矢量渲染，保证打开秒开、任意缩放清晰锐利、100% 还原封面齐伋体与扉页底图；
   - 默认双页对开（封面独立居中，内页左右对开并绘制中缝书脊阴影），支持切换单页/双页、3D 轻量翻页过渡（兼容 `prefers-reduced-motion`）、左右箭头/页边点击/键盘 `←`/`→` 翻页，严格尊重右开/左开装订方向；左侧带可收起目录栏，顶部支持缩放与一键下载 PDF。
3. **纯前端确定性 PDF 生成引擎（`pdfBinaryWriter.ts` + `bookPdfGenerator.ts`）**：
   - 零外部重型依赖，基于浏览器原生 Canvas 2D 与纯 TS PDF 1.4 组装器导出标准多页 `.pdf`（精确写入正度16开/大度16开/线装毫米尺寸）；
   - 生成前主动通过 `document.fonts.load` 预热封面/扉页所用 WebFont（包括按 `unicode-range` 分片的 `QIJIC` / `QIJIFALLBACK` / `Ma Shan Zheng`）并等待 `document.fonts.ready`；
   - 封面、扉页、版权页全面读取 `publishingMeta.fieldStyles` 与 `TITLE_TEMPLATE_VISUALS`（含 `song_landscape` 宋韵山水图、`palace_dragon` 宫廷龙纹图），与 `FrontMatterPage` 保持单一真相源一致。

## 后果

- **正向**：第二步回归标准样张参考，第三步保持单栏版本列表并在新窗口提供真正的左右翻书体验，导出 PDF 与在线翻书所见即所得，全前端渲染零服务端内存压力。
- **兼容性**：完全复用既有后端版本快照 API、9 份版本上限与手机端同步机制，零数据库迁移与接口破坏性变更。

## 演进补充（2026-12-17）：物理翻书对开规则与第一步第一性原理版式精简

1. **物理纸书对开规则（封二/封三衬页 + 扉页正反物理隔离）**：
   - 双页对开翻书模式严格遵循实体装订物理规律：`封面（封一）`单页居中 → 翻开封面见`封二（素白衬页）+ 扉页正面（整本书第 2 页）` → 翻过扉页见`扉页背面（版权页，整本书第 3 页）+ 目录第 1 页` → 内页两两对开（末页前若落单则补`封三衬页`）→ `封底`单页居中。彻底消除「同一张纸的扉页正面与版权页同时并列」及右开视觉倒置问题。
   - 单页阅读模式与导出 PDF 仍保持紧凑页序，不额外插入空白衬页。
2. **纸面深墨锁定**：
   - `CompiledPageRenderer` 与 `BookFlipReaderPage` 宣纸容器显式锁死 `bg-[#fdfbf7] text-[#1c1917]`，防止暗色舞台或深色主题导致谱文正文继承浅白字色而不可见。
3. **步骤 2「设置版式」三栏重组与第一性原理精简**：
   - 布局调整为：**左栏三体例预设（欧式 / 苏式 / 现代式） + 中央翻书式模板预览（双页对开翻书、左右开方向一致、点击放大） + 右栏极简核心设置**。
   - 右栏取消 6 个子 Tab，收敛为 3 组共 8 项核心配置（装订方式、开本方向、装订尺寸；页码样式、显示堂号；谱系图每页世数、显示检索表、显示照片）。
   - 其余细粒度排版参数（正文字体、排版密度、目录/检索表/谱系图横竖排、页眉样式、传记断句与日期格式等）由左侧体例预设全量接管，切换预设即重置为该体例的标准组合，避免隐藏脏配置干扰成书效果。

## 2026-12-18 补充修订（纯白内页纸底与谱系印刷物理字号基准）

- **纯白内页纸底**：Web 内页预览、翻书阅读器以及 `proof` / `print` 双模式 PDF 内页统一采用纯白 `#ffffff` 背景（去除 `#fdfbf7` 偏黄宣纸底），保证高对比度与所见即所得。
- **谱系自动生成页物理字号（`pt → px`）**：废除 `drawLineageTreePage`、`drawLineageTablePage`、`drawLineageIndexPage` 中写死的像素上限，统一按 `pxPerMm` 从物理 `pt` 换算：
  - **吊线图**：节点姓名目标 **12pt**（最小不低于 9pt），世次标签 **11pt**，节点框宽高按物理 `mm`（宽 8.5–15mm、高 11–19mm）自适应。
  - **谱系表**：成员姓名 **12pt 加粗**，生平正文目标 **10.5pt（五号）**（最小不低于 9pt）。
  - **族人检索表**：单元格目标 **10pt**（最小不低于 8.5pt），行高随字号自适应。
