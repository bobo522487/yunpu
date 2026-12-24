# ADR-0152: 谱书印刷级 CMYK 矢量 PDF 输出架构

- **状态**: Accepted（2026-12-23 修订：电子版 PDF 统一收口为单一套前端快速导出管线 `generateBookPdfBlob` / `generateCompiledPagesPdfBlob`；服务端 DisplayList 重放引擎专供【导出印刷级 PDF/X-4】300 DPI 无损 ZIP CMYK + 裁切标记与套印准星）
- **日期**: 2026-12-22
- **关联**: ADR-0110（内嵌 PDF 谱书生成）、ADR-0122（谱书渲染场景 IR）、ADR-0127/0128（物理页边距与书脊镜像）、ADR-0135（统一排印切片预览与 PDF）、ADR-0150（小程序谱书在线预览）、ADR-0154（家族级 1:1 版式设置与谱书实例）

## 背景

云谱现有谱书 PDF 生成管线（`apps/web/src/features/books/domain/bookPdfGenerator.ts` + `pdfBinaryWriter.ts`）采用浏览器 Canvas 2D 逐页栅格化为 JPEG 并封装为 `/ColorSpace /DeviceRGB` 的 PDF 1.4 文件，在「印厂级专业印刷」场景下存在三项结构性缺口：

1. **色彩空间与分辨率不达标**：浏览器 Canvas 2D 原生仅输出 sRGB 位图，`mode: 'print'` 分辨率为 `7 px/mm`（约 177.8 DPI），无 CMYK 色彩通道与 ICC `OutputIntent`；RGB 黑色正文直转 CMYK 会变成「四色黑」，印刷套印极易发虚重影。
2. **无出血位与标准印前页面盒**：`MediaBox` 直接等于成品纸张净尺寸（`widthMm × heightMm`），未预留四边 3 mm 出血位，PDF 页面字典缺少 `/BleedBox`、`/TrimBox` 与可选裁切角线（Crop Marks）。
3. **版心齐栏缺少数值级回归门禁**：虽由 `banxinChromeModel.resolvePageChromeGeometry` 统一计算，但缺少针对「全书版心对齐」与「栏内齐栏误差 ≤ 0.5 mm」的自动化坐标校验。

同时，在首批 MVP 实现（`v1.0.15`–`v1.0.17`）及 Slice A（PR #475）验证中，暴露出四类必须从架构层根治的问题：

1. **渲染双轨分叉导致内文所见非所得**：虽然 Slice A 统一了封面/扉页/版权页与空白衬页，但服务端 `vector-print-renderer.ts` 对内文页（吊线图、谱系表、谱文、目录、检索表、版心）仍保留手写占位实现，未与前端 `apps/web/src/features/books/domain/` 共用同一套排版与绘制逻辑，导致符号、吊线图、文章标题层级、中文页码与在线预览持续不一致。
2. **页型分派遗漏导致错印元数据标题**（Slice A 已修）：`cover_inside`、`back_cover_inside`、`title_page`、`copyright` 曾误落正文默认分支。
3. **单字体渲染缺少缺字回退**：服务端单字体输出遇到主字体（如齐伋体）缺失的特殊符号、标点或生僻字时直接丢字或出方框。
4. **2C1G 生产容器内存尖峰**：在 2C1G 阿里云 ECS Podman 容器（ADR-0090）中加载 41 MB `qiji-combo.ttf` 叠加无隔离渲染易触发内存飙升甚至容器无响应。

## 决策

### 1. 双入口双档输出架构（电子版/分享版 PDF vs 印刷级 PDF/X-4）

将 PDF 导出明确收口为两个独立入口，两者共同消费同一条 `BookDisplayList` 录制与服务端确定性矢量重放管线（通过 `profile: "digital" | "print"` 切换输出档位）：

| 轨道 | 入口与术语 | 执行位置 | 色彩、分辨率与压缩 | 适用场景 | 对象存储字段 |
| --- | --- | --- | --- | --- | --- |
| **电子轨** | **导出电子版 / 分享版**（Digital / Share PDF） | 前端录制 DisplayList → 服务端 `profile: "digital"` 重放 | RGB、无出血、全矢量**保留可搜索文字层**（字体子集嵌入）、图片 120 DPI 轻量化 JPEG、体积极小 | 微信群下载分享（宗亲可直接搜人名）、发布到微信小程序手机在线浏览（共用同一份文件，点击发布时自动复用或生成） | `book_edition.pdf_object_key` |
| **印刷轨** | **导出印刷级 PDF（PDF/X-4）**（Print-Ready PDF） | 前端录制 DisplayList → 服务端 `profile: "print"` 重放 | PDF/X-4（兼容 PDF 1.6+）、全彩 `DeviceCMYK` + K100 单黑、全矢量文字与线条、字体子集全嵌入、300 DPI CMYK **无损 ZIP（`FlateDecode`）**图像（零 JPEG 噪点）、四边 3 mm 出血、可选**裁切标记（Trim Marks）+ 套印准星（Registration Marks）** | Web 端直接交付实体印厂制版印刷 | `book_edition.print_pdf_object_key` |

- 双文件分轨存储：电子版/分享版与小程序发布共用 `pdf_object_key`，确保手机端与微信群分享始终体积小且支持全文搜名，不被数十 MB 的 CMYK 无损印刷大文件拖垮。

### 2. 矢量绘制指令流（DisplayList）单一真源架构

为彻底根除双端排版分叉，无论**封面、谱文、检索表、吊线图还是谱系表**，全部消费同一份**家族版式设置**（ADR-0154）并共用唯一一套排版与绘制管线：

- **极薄原语抽象 `BookDrawContext`**：在 `@yunpu/book-engine` 定义统一的绘制原语协议与 `BookDisplayList` 数据结构，将前端全部 `pdf*Renderer.ts` 的 `CanvasRenderingContext2D` 调用收口为 `BookDrawContext`（矩形、线条、矢量路径、文字、图片、裁剪与状态栈）。
- **前端实时录制、按需提交**：
  - 在线预览与校样轨走 `Canvas2DContext` 直接绘制；
  - 用户点击「导出印刷级 PDF」时，用**同一套前端渲染管线**走 `RecordingDrawContext` 实时录制全书逐页**矢量绘制指令流（DisplayList）**，经 gzip 压缩后随 `print-jobs` 请求提交（无需改动 `book_edition` 存储结构，全部历史版本开箱即用）。
- **全书 100% 统一走 DisplayList 重放**：从第 1 页封面、扉页、版权页、目录、谱文、检索表、吊线图、谱系表到封底，全部页型统一录制并重放；**彻底删除**服务端 `vector-print-renderer.ts` 中手写的第二套内文占位实现（`drawLineageTreeBody`、`drawLineageTableBody`、`drawArticleBody`、`drawPageChrome`、`stripHtmlToParagraphs`），确保代码库物理上只存在一套谱书排版逻辑。
- **服务端纯重放引擎**：服务端 `pdfkit` 不再承担任何排版与折行计算，仅作为**确定性流式 CMYK 矢量重放引擎**，逐页消费 DisplayList 并完成色彩分流、高清图片嵌入、出血平移、字库子集嵌入与缺字回退。

### 3. 坐标系、出血（Bleed）与图片引用契约

- **TrimBox 物理 `pt` 坐标**：DisplayList 内所有坐标一律以成品裁切页（`TrimBox`）左上角为原点、物理 `pt` 为单位记录；服务端重放时统一平移 `(bleedPt, bleedPt)`（`bleedPt = mmToPt(3) ≈ 8.50 pt`）。
- **`extendToBleed` 自动外扩**：封面底色、封底底色及满版背景图等需铺满出血区的指令附加 `extendToBleed: true` 标记，由服务端自动延展至 `BleedBox` 边缘，避免前端到处计算出血偏移并杜绝裁切露白。
- **高清原图引用 `imageRef` 与双命名空间解析**：文章插图、人物肖像、宗祠照片在 DisplayList 中仅记录规范化资源引用（`imageRef`）与目标绘制框，禁止将大图 base64 塞入 JSON（仅当浏览器侧遇到临时 `blob:` URL 时，由 `RecordingDrawContext` 通过离屏 Canvas 转为 PNG data URL 兜底）。服务端 `createProjectMediaImageResolver` 统一支持本项目下 `projects/{projectId}/`（含 `/api/v1/projects/{projectId}/media/:fileName` 与 `/api/media/projects/{projectId}/...`）和 `article-assets/{projectId}/`（含 `/api/v1/projects/{projectId}/article-assets/:fileName` 与 `/api/media/article-assets/{projectId}/...`）两个命名空间，并保持严格的路径穿越与跨项目隔离校验。重放时直接拉取未降采样高清原图：`print` 档位经 **`sharp`** 转为 **300 DPI 四通道 CMYK 原始像素并封装为无损 ZIP（`/Filter /FlateDecode`）PDF Image XObject**（绝不静默降级为有损 JPEG，逐图流式释放缓冲守住 2C1G 内存）；`digital` 档位降采样至 **120 DPI sRGB JPEG** 以控制分享体积。
- **缺图可观测审计（`missingImages`）**：重放阶段禁止静默吞掉拉取失败、空字节或解码失败的图片；凡未成功嵌入的图像一律记录 `{ imageRef, pageIndex, reason }` 至任务结果 `missingImages` 字段，并在前端版本页以显式告警横幅提示。

### 4. 全彩 CMYK 输出 + 严格 K100 单黑自动分流

- **默认且唯一初始输出模式为全彩 CMYK**，服务端重放 DisplayList 颜色指令时按**三轨 CMYK 色彩路由**执行：
  1. **轨 1 — 经典封面与纹饰校准色表（优先于中性黑吸附）**：为 4 套经典封面（`pine_gold`、`cinnabar_gold`、`indigo_gold`、`ochre_ivory`）、题签（`#f4da6b` / `#faf7ee`）、传统装饰线（`#7c2d23` / `#b97a6b`）与朱红方印（`#b8332a`）维护显式 CMYK 配方表并最先匹配，防止深色彩色底（如 `pine_gold` `#132220`）被中性黑规则误吸为纯黑；同时 `drawCoverPage` 在 `mode === 'print'` 时跳过半透明径向暗角渐变叠层，避免在矢量重放中被压平为全页白雾蒙层。
  2. **轨 2 — 严格 K100 版心/正文单黑 + 零墨纸底**：版心/正文深色墨迹（`#111827`、`#2b2118`、`#1f2937`、`#1e293b`、`#141210`、`#161412`、`#1a1815`、`#1b1916`、`#1f2933` 及 `chroma <= 24 && lum <= 0.25`）一律锁定 `C0 M0 Y0 K100`，杜绝四色黑套印发虚；纸白与暖纸底（`#ffffff`、`#fdfcf8`、`#fafaf8` 及 `lum >= 0.985 && chroma <= 12`）锁定零墨 `C0 M0 Y0 K0`；其余近中性中/浅灰（`chroma <= 18`）走纯 K 通道 `C0 M0 Y0 K`。
  3. **轨 3 — 常规彩色矢量转换**：其余彩色元素按朱红印色捷径或标准 sRGB→DeviceCMYK 配方转换，确保输出 PDF 零 `/DeviceRGB` 残留。
- **输出意图（OutputIntent）**：统一内嵌国内胶印厂通用的 **Japan Color 2001 Coated** ICC 配置文件，声明 PDF/X-4 合规元数据。

### 5. 前页视觉还原与严格 1:1 页型契约

- **前页完整复现**：朱红实底白字堂号方印、8 套封面模板完整底色与装饰、郡望与堂号竖排同列、封底内容提要与 K100 单黑矢量小程序二维码全部由统一绘制管线录制并 1:1 矢量重放。
- **空白衬页与续页规则**：`cover_inside`（封二）、`back_cover_inside`（封三）与 `blank_spacer`（空白衬页）输出纯空白页（零版框、零版心/页眉/页码、零元数据标题，仅保留标准 `MediaBox` / `BleedBox` / `TrimBox`）；正文与谱系续页不在正文顶部重复打印 `page.title`。

### 6. 四边 3 mm 出血位与标准印前页面盒

- `TrimBox` = `[bleedPt, bleedPt, bleedPt + trimWidthPt, bleedPt + trimHeightPt]`（成品净尺寸）；
- `BleedBox` = `[0, 0, trimWidthPt + 2 * bleedPt, trimHeightPt + 2 * bleedPt]`；
- `MediaBox`：默认等于 `BleedBox`；勾选单一开关「**附带裁切标记与套印准星**」（默认关闭，兼容自动拼版 RIP）时，四边外扩标记区并用四色全满套印色（`C100 M100 Y100 K100`）同时绘制四角 `0.25 pt` **裁切标记（Trim Marks）**与四边中点圆形十字**套印准星（Registration Marks）**。

### 7. 嵌入式字库、逐字形回退链与 2C1G 内存保护

- **开源商用字库与轻量化**：正文 4 套字体（思源宋体、思源黑体、霞鹜文楷、朱雀仿宋）及封面书法体（马善政楷书、齐伋复刻体 `qiji.ttf` 约 11 MB）全部采用可商用开源字体；单次渲染按需懒加载实际用到的字库。
- **逐字形回退链、不可见控制符过滤与缺字审计**：服务端重放文字指令时，先静默剥离零宽与方向格式控制符（`U+00AD`、`U+200B..200F`、`U+2028..202E`、`U+2060..206F`、`U+FE00..FE0F`、`U+FEFF`），并对常规 Unicode 空白（`<= 0x20`、`0x7F`、`0x80..0xA0`、`0x2000..0x200A`、`0x202F`、`0x205F`、`0x3000`）直通主字体，杜绝「空白缺字」误报；对其余缺失字形按固定回退链自动切至可用字形（**当前主字体 → 思源宋体 → 思源黑体**），并在导出任务元数据与前端徽章中同时展示字符与 `U+XXXX` 码位，确保零丢字、零方框且异常字符可定位。
- **Worker 隔离与内存硬上限**：异步导出接口 `POST /api/v1/projects/:projectId/books/:bookId/editions/:editionId/print-jobs` 以**并发度 = 1** 串行执行，运行在独立 `node:worker_threads` Worker 中并配置显式 `resourceLimits`（如 `maxOldGenerationSizeMb: 192`），绝不拖垮 2C1G 生产容器或主 API 进程。

### 8. 「版心齐栏误差 ≤ 0.5 mm」与 WYSIWYG 回归门禁

CI 自动化测试直接解析生成的印刷级 PDF 二进制结构，断言：
- 零 `/DeviceRGB` 对象，全部页面与图像使用 `/DeviceCMYK` 且含 `OutputIntent`；
- 每页显式包含 `/MediaBox`、`/BleedBox`、`/TrimBox` 且四边出血差值精确为 `3.00 ± 0.05 mm`；
- 奇偶页版框与多栏坐标对齐误差 `≤ 0.5 mm`；
- 默认黑色文字与线条指令严格为 `0 0 0 K k / K`（单黑），彩色装饰与朱红方印包含预期 CMY 通道指令；
- `cover_inside`、`back_cover_inside`、`blank_spacer` 零文字绘制指令；
- 吊线图、富文本文章标题/正文、竖排标点与特殊符号零丢失且缺字回退清单可观测。

## 后果与演进路径

- **正面影响**：封面、谱文、检索表、吊线图、谱系表 100% 共用同一份家族版式设置与同一套前端排版绘制管线，服务端只做轻量化确定性 CMYK 重放，从架构上根绝双端分叉并把 2C1G 生产机内存占用降至最低。
- **分阶段实施**：
  1. **Phase 1（已完成，v1.0.15–v1.0.17）**：`packages/book-engine` 基础几何、`pdfkit` + `sharp` 管线、3 mm 出血/页面盒、异步 `print-jobs` API 与 `worker_threads` 离主线程隔离；
  2. **Slice A（已完成，PR #475）**：前页共享规格 `frontMatterSpec`、全彩 CMYK + K100 单黑调色板、空白衬页与页型契约修复；
  3. **前置重构（ADR-0154）**：落地家族级 1:1 版式设置、四角色权限与全站消费收口；
  4. **Slice B（DisplayList 全链路切换 + 删旧代码 + 2C1G 内存硬化）**：在 `@yunpu/book-engine` 定义 `BookDisplayList` 与 `BookDrawContext` → 前端接入 `RecordingDrawContext` 实时 gzip 上传 → 服务端实现逐页流式 CMYK 重放（单黑自动分流、`imageRef` 300 DPI 拉取、出血平移、逐字形回退、`qiji.ttf` 轻量化与 Worker `resourceLimits`）并彻底删除旧版内文占位渲染器；
  5. **Slice C（已完成，PR #480）**：在导出任务结果与前端版本页暴露缺字回退审计清单，补齐 3 mm 出血公差、奇偶页版心齐栏、全页型与缺字回退回归门禁；
  6. **Slice D（双入口电子版可搜索 PDF + 无损 ZIP 印刷图 + 套印准星）**：服务端重放引擎扩展 `profile: "digital" | "print"` 双档输出（电子版 RGB 120 DPI 可搜索文字层与小程序发布共用 `pdf_object_key`）；印刷档位切换为 300 DPI CMYK 无损 ZIP（`FlateDecode`）图像并在标记区补齐四边中点套印准星（Registration Marks）；前端版本页收口为「导出电子版」与「导出印刷级 PDF」两个明确入口。
  7. **2026-12-23 修订（电子版导出收口单一快速管线）**：将版本页「导出电子版」与「发布到小程序」统一收口至与在线预览页「下载 PDF」完全一致的浏览器本地管线 `generateBookPdfBlob` / `generateCompiledPagesPdfBlob`（`mode: 'print'`，约 178 DPI JPEG、带书签目录 `outlines`、零 2C1G 排队压力、直用浏览器 WebFont 避免 `QIJIC` 常见标点回退告警）；服务端 `print-jobs` 的 `profile: "digital"` 接口保持向后兼容但不再由前端默认触发，服务端矢量重放引擎聚焦服务「导出印刷级 PDF（PDF/X-4）」。
