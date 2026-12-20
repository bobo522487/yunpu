# ADR-0138: 统一 Chrome 原生风格谱书 PDF 预览页重构

- **状态**: 已采纳
- **日期**: 2026-12-20
- **关联**: ADR-0102, ADR-0109, ADR-0127, ADR-0135

## 背景

ADR-0135 虽已统一封面、谱文、谱系与整本谱书四端的 `CompiledPage[]` 排印管线与 PDF 导出，但前端预览交互壳仍分散在多处：

- 整本谱书 Step 3（`BookEditionsStep`）通过 `window.open('/book-reader/...', '_blank')` 弹开新浏览器窗口，易被弹窗策略拦截，且旧 `BookFlipReaderPage` 缺少缩略图轨与全书搜索；
- 封面（`BookMetaModal`）、谱文（`WordArticleEditor`）、谱系（`LineagePage`）仍以 `TypesetSlicePreviewModal` 弹窗承载，可视面积受限；
- 查看者（`viewer`）在谱书工作台内嵌独立的 `BookViewerReader`，视觉与交互均与编委预览割裂；
- 另残留已废弃的 `BookReaderModal`。

用户期望将四端预览彻底收口为**唯一一套同标签全屏新页面**，视觉与操作布局以 **Google Chrome 原生 PDF 查看器**为蓝本，移除涂鸦/注释/撤销/前进/保存至云端硬盘等无关控件，同时融入云谱刚需的**版式信息、全书搜索、左右翻页按钮与返回入口**。

## 决策

1. **Chrome 原生 PDF 查看器视觉与三区架构（`BookUnifiedReaderStage`）**
   - **色彩规范**：顶栏 `#323639`（48px，投影 `0 2px 4px rgba(0,0,0,0.32)`）、左侧双列侧栏 `#282A2D`（48px 图标轨，激活态左侧 `#8AB4F8` 蓝条）+ `#2A2D30`（256px 内容区）、主画布舞台 `#525659`（高对比度衬托白底宣纸谱页）。
   - **顶栏三段布局**：
     - 左侧：`←` 返回原页（内嵌查看者模式隐藏） + `☰` 展开/收起侧栏 + 文档标题；
     - 居中：`[ 当前页 ] / 总页数` 跳页输入 `|` `−` `[ 缩放% ]` `+` `|` 适配页面/适配宽度切换 + 逆时针旋转 `90°`（不引入文字注释、绘制、撤销、前进）；
     - 右侧：`🔍` 搜索快捷入口（支持 `Ctrl/Cmd+F`） + `⬇` 下载 PDF + `🖨` 打印 + `⋮` 更多菜单（双页视图开关、校对水印开关、全屏演示、文档版式属性；不引入保存到 Google 云端硬盘）。
   - **左侧双列侧栏**：
     - 图标轨提供 3 个视图：`页面缩略图`（`IntersectionObserver` 懒渲染，保障百页谱书流畅）、`大纲目录`（默认激活）、`全书搜索`；
     - 内容区顶部固定展示紧凑**版式信息**（装帧标签、体例、物理尺寸 `宽×高 厘米`；排印切片模式下附带「套用谱书版式」下拉切换）。
   - **主阅读舞台**：
     - 采用与实体书一致的单页/双页摊开翻页模型（默认双页视图，尊重 `openDirection` 古籍右翻/现代左翻），左右边缘悬浮圆形 `<` / `>` 翻页按钮，并支持键盘 `ArrowLeft` / `ArrowRight` / `Home` / `End` 与放大后自由滚动平移。

2. **全站四端收口与同标签 SPA 导航**
   - 整本谱书 Step 3 取消 `window.open('_blank')`，改为 TanStack Router 同标签导航至 `/book-reader/$projectId/$bookId/$editionId`。
   - 封面、谱文、谱系三端排印切片预览淘汰 `TypesetSlicePreviewModal`，改由前端内存 Store（`useTypesetSlicePreviewStore`）承载即时切片并同标签导航至 `/book-reader/slice`；切片严格不落库、不占用 `BookEdition` 9 版本配额，浏览器刷新丢失内存状态时提示一键返回原工作台。
   - `BookViewerReader` 改为 `BookUnifiedReaderStage` 的薄封装（`embedded` + `readOnlyViewer`），严格隐藏下载 PDF、打印与版式切换入口，守住 `viewer` 只读权限红线。
   - 退役并删除 `TypesetSlicePreviewModal`、`BookReaderModal` 与旧 `BookFlipReaderBars`。

3. **全书关键词搜索与原生 PDF 打印**
   - 新增纯领域检索模块 `bookReaderSearch.ts`，对内存中 `CompiledPage[]` 的章节标题、谱文正文、族丁检索表、吊线图与谱系表人名/行传进行全文检索，返回命中页码与上下文高亮片段，点击直达对应页。
   - 顶栏打印按钮（`🖨`）复用统一 PDF 引擎（`generateBookPdfBlob` / `generateCompiledPagesPdfBlob`）生成 PDF Blob 后经隐藏 iframe 调起浏览器原生打印预览，彻底保持预览、下载与打印像素一致。

## 备选方案与取舍

- **继续以 Modal 弹窗承载切片、以新窗口承载整书（已否决）**：弹窗在笔记本屏上可视面积不足，新窗口易被浏览器拦截且破坏 SPA 返回心智；统一为同标签全屏路由后，四端体验完全一致。
- **使用第三方 PDF.js iframe 渲染实时生成的 PDF（已否决）**：百页谱书每次打开需先全量光栅化生成 PDF 耗时数秒；继续复用 `CompiledPageRenderer` 直出实时 DOM 矢量页、仅在点击下载/打印时生成 PDF Blob，兼顾毫秒级开屏与像素级一致。

## 影响

- 新增路由 `/book-reader/slice` 与内存预览 Store `useTypesetSlicePreviewStore`。
- 改造 `BookEditionsStep`、`WordArticleEditor`、`BookMetaModal`、`LineagePage` 与 `BookViewerReader`，全部指向 `BookUnifiedReaderStage`。
- 清理已退役的 `BookReaderModal.tsx`、`TypesetSlicePreviewModal.tsx`、`BookFlipReaderBars.tsx` 并同步更新对应单测。
