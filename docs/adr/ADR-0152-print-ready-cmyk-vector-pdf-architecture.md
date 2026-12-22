# ADR-0152: 谱书印刷级 CMYK 矢量 PDF 输出架构

- **状态**: Accepted（2026-12-22 修订：确立 WYSIWYG 共享场景 IR、全彩 CMYK + K100 单黑策略、完整前页/页型映射与 2C1G 内存保护基线）
- **日期**: 2026-12-22
- **关联**: ADR-0110（内嵌 PDF 谱书生成）、ADR-0122（谱书渲染场景 IR）、ADR-0127/0128（物理页边距与书脊镜像）、ADR-0135（统一排印切片预览与 PDF）、ADR-0150（小程序谱书在线预览）

## 背景

云谱现有谱书 PDF 生成管线（`apps/web/src/features/books/domain/bookPdfGenerator.ts` + `pdfBinaryWriter.ts`）采用浏览器 Canvas 2D 逐页栅格化为 JPEG 并封装为 `/ColorSpace /DeviceRGB` 的 PDF 1.4 文件，在「印厂级专业印刷」场景下存在三项结构性缺口：

1. **色彩空间与分辨率不达标**：浏览器 Canvas 2D 原生仅输出 sRGB 位图，`mode: 'print'` 分辨率为 `7 px/mm`（约 177.8 DPI），无 CMYK 色彩通道与 ICC `OutputIntent`；RGB 黑色正文直转 CMYK 会变成「四色黑」，印刷套印极易发虚重影。
2. **无出血位与标准印前页面盒**：`MediaBox` 直接等于成品纸张净尺寸（`widthMm × heightMm`），未预留四边 3 mm 出血位，PDF 页面字典缺少 `/BleedBox`、`/TrimBox` 与可选裁切角线（Crop Marks）。
3. **版心齐栏缺少数值级回归门禁**：虽由 `banxinChromeModel.resolvePageChromeGeometry` 统一计算，但缺少针对「全书版心对齐」与「栏内齐栏误差 ≤ 0.5 mm」的自动化坐标校验。

同时，在首批 MVP 实现（`v1.0.15`–`v1.0.17`）本地与生产验证中，暴露出四类必须从架构层根治的问题：

1. **渲染双轨分叉导致所见非所得**：服务端 `vector-print-renderer.ts` 绕过了前端 `frontMatterScene.ts` 与 `bookPageScene.ts`，另写了一套极简占位排版，导致封面缺底色、缺装饰、缺朱红堂号方印、扉页与版权页退化。
2. **页型分派遗漏导致错印元数据标题**：`cover_inside`（封面内页）、`back_cover_inside`（封底内页）、`title_page`、`copyright` 未纳入专用分派，落入正文默认分支后被绘出版框并在顶部以 18pt 粗体错印「封面内页」等元数据标题；正文与谱系续页也重复打印了页面标题。
3. **正文富文本丢失**：服务端使用 `stripHtmlToParagraphs` 剥离全部 HTML 标签，丢失字号、对齐、加粗、文字颜色、行内插图与竖排模式。
4. **2C1G 生产容器内存尖峰**：在 2C1G 阿里云 ECS Podman 容器（ADR-0090）中加载 41 MB `qiji-combo.ttf` 叠加无隔离渲染易触发内存飙升甚至容器无响应。

## 决策

### 1. 前后端双轨输出架构（校样 PDF vs 印刷级 PDF）

| 轨道 | 术语 | 执行位置 | 色彩与格式 | 适用场景 | 对象存储字段 |
| --- | --- | --- | --- | --- | --- |
| **校样轨** | 校样 PDF（Proof PDF） | 前端 Canvas（保留现有管线） | RGB、轻量化、无出血 | Web 实时预览、排印切片快览、小程序在线阅读器 | `book_edition.pdf_object_key` |
| **印刷轨** | 印刷级 PDF（Print-Ready PDF） | 服务端原生矢量引擎 | PDF/X-4（兼容 PDF 1.6+）、全彩 `DeviceCMYK` + K100 单黑、全矢量文字与线条、300 DPI CMYK 照片、四边 3 mm 出血 | Web 端「导出印刷级 PDF」直接交付印厂制版印刷 | `book_edition.print_pdf_object_key` |

- 双文件分轨存储，确保微信小程序端在线阅读始终加载轻量校样 PDF，不被数十 MB 的 CMYK 印刷大文件拖垮。

### 2. 所见即所得（WYSIWYG）单一布局真源与轻量矢量后端

- **单一布局真源**：将前端 `frontMatterScene.ts`（8 套封面/扉页/版权页模板、字体层级与装饰坐标）与 `bookPageScene.ts`（版心、分栏、目录、正文、世系表、吊线图布局）整体下沉至共享包 **`@yunpu/book-engine`**，统一产出无像素、无 DOM 依赖的页面场景 IR。
- **双端同源渲染**：Web 预览与校样轨消费该场景 IR 绘制 Canvas 2D；服务端印刷轨仅作为 **CMYK 矢量渲染后端**，通过 **`pdfkit`** 逐原语消费同一份场景 IR，严禁在服务端另起一套平行排版或占位绘制逻辑。
- **图像通道处理**：通过 **`sharp`** 将人物照片、谱文插图与装饰位图按 ICC 配置转换为 **300 DPI CMYK** 图像嵌入；不引入无头浏览器（Chromium）或外部重型排版二进制。

### 3. 全彩 CMYK 输出 + 严格 K100 单黑规则

- **默认且唯一初始输出模式为全彩 CMYK**（暂不新增黑白内页切换开关）：
  - **全彩元素**：封面/扉页/封底满版底色、金/朱红纹饰、朱红堂号方印、红框与红吊线、人物照片/谱文插图，以及用户在谱文中显式设置的彩色文字，一律按固定 CMYK 配方或 ICC 映射以全彩 `DeviceCMYK` 输出。
  - **严格单黑（K100）**：全书所有**默认黑色正文、标题、黑色版框、鱼尾、页码、黑色世系连线与吊线框、小程序二维码模块**强制锁定为 **`C0 M0 Y0 K100`**，禁止混入 CMY 通道产生「四色黑」套印重影。
- **输出意图（OutputIntent）**：统一内嵌国内胶印厂通用的 **Japan Color 2001 Coated** ICC 配置文件，声明 PDF/X-4 合规元数据。
- **传统专色固定 CMYK 配方**：封面蓝/青/红/褐/宣纸底色、烫金/描金纹饰、朱红堂号方印（如 `C0 M88 Y85 K15`）、浅赭辅线（`C18 M48 Y52 K8`）均在共享调色板中定义确定性 CMYK 配方，避免 RGB 临时估算导致的跨设备偏色。
- **图像通道转换**：所有相片、配图与非矢量装饰图统一按感知意图（Perceptual）经 ICC 转为 **300 DPI CMYK** 嵌入，输出 PDF 中零 `/DeviceRGB` 对象残留。

### 4. 前页完整视觉还原（封面 / 扉页 / 版权页 / 封底）

- 印刷级 PDF 必须 1:1 复现前端在线预览的全部前页视觉元素：
  - **朱红堂号方印**：朱红实底白字方印（含传统竖排四字/双列印文排版与圆角/边线细节），不再退化为空心方框；
  - **封面核心构图**：8 套模板完整底色（外扩至 3 mm 出血区）、书签贴纸、**郡望与堂号竖排同列**、线装订眼与包角装饰、双龙/云纹/角花装饰（优先矢量路径，复杂纹饰以 300 DPI CMYK 嵌入）；
  - **封底与二维码**：完整复现内容提要、编修落款与「扫码阅谱」小程序二维码（以 **K100 单黑矢量模块**绘制，确保扫码清晰度）。

### 5. 严格 1:1 页型分派与续页标题规则

所有 `CompiledPage.kind` 必须显式穷举处理，禁止未识别页型回退到正文渲染并打印元数据标题：

| 页型（`kind`） | 印刷级 PDF 渲染契约 |
| --- | --- |
| `cover` / `back_cover` | 走共享 `frontMatterScene` 封面 / 封底模板，满版底色外扩至 `BleedBox`，无正文版心 |
| `cover_inside`（封二）、`back_cover_inside`（封三）、`blank_spacer`（空白衬页） | **纯空白页**：不绘制版框、不绘制版心/页眉/页码、不打印任何 `page.title`；仅保留标准 `MediaBox` / `BleedBox` / `TrimBox`（四边 3 mm 出血） |
| `title_page`（扉页）、`copyright`（版权页） | 走共享 `frontMatterScene` 专属扉页 / 版权页模板，无正文版心，不打印元数据标题 |
| `toc`（目录） | 走目录场景 IR，严格遵守版心齐栏与点线引导 |
| `article`（谱文）与 `lineage_*`（世系/吊线） | **仅首块/首页**按场景 IR 渲染章节标题；**续页严禁在正文顶部重复打印 `page.title`**，仅保留版心或顶栏页眉中的书名与章节名 |

### 6. 谱文富文本高保真渲染

- 彻底移除服务端的 `stripHtmlToParagraphs` 纯文本降级路径。
- 在共享包中将谱文富文本（段落、标题层级、居中/右对齐、字号、加粗、斜体、删除线、高亮、文字颜色、行内插图及横排/竖排书写模式）编译为分页块与行级布局原语；服务端 `pdfkit` 按原语精确输出矢量文字（默认黑锁 K100，显式彩色转 CMYK）与 300 DPI CMYK 插图，与前端「谱文三端排版一致」（ADR-0131 / ADR-0132）保持同源。

### 7. 四边 3 mm 出血位与标准印前页面盒

- **全书统一四边 3 mm 出血**：
  - `TrimBox` = `[bleedPt, bleedPt, bleedPt + trimWidthPt, bleedPt + trimHeightPt]`（成品净尺寸）；
  - `BleedBox` = `[0, 0, trimWidthPt + 2 * bleedPt, trimHeightPt + 2 * bleedPt]`（`bleedPt = mmToPt(3) ≈ 8.50 pt`）；
  - `MediaBox`：无裁切角线时等于 `BleedBox`；勾选裁切角线时四边额外外扩标记区（如 `+6 mm`）并在出血线外侧绘制 `0.25 pt` 套版色（Registration / K100）裁切角线。
- **出血延伸规则**：封面、封底及满版底色/装饰底纹延伸至 `BleedBox` 边缘；内页白底自动外扩至出血区，所有版心与正文坐标一律以 `TrimBox` 左上角为原点计算，消除 3 mm 偏移误差。
- **裁切角线可配置**：默认关闭（现代印厂拼版软件直接读取 `/TrimBox` 与 `/BleedBox`），Web 导出面板提供「附带裁切角线」勾选项适配数码快印店。

### 8. 服务端嵌入式字库与 2C1G 内存安全保护

- **开源商用字库**：正文 4 套字体（思源宋体 `Source Han Serif SC`、思源黑体 `Source Han Sans SC`、霞鹜文楷 `LXGW WenKai`、朱雀仿宋 `Zhuque Fangsong`）及封面书法体（马善政楷书 `Ma Shan Zheng`、黄令东齐伋复刻体）全部采用可商用免费开源字体；实体字库不提交进 Git，由脚本拉取并做 SHA-256 校验后以只读卷挂载。
- **齐伋复刻体轻量化**：齐伋复刻体由 41 MB 的 `qiji-combo.ttf` 切换为官方主字库 **`qiji.ttf`（约 11 MB）**，生僻字按字形级回退至思源宋体，兼顾视觉风格与 2C1G 内存预算。
- **按需懒加载字库**：单次渲染仅加载该谱书版本实际用到的字体角色，禁止启动时全量加载所有字库。
- **Worker 隔离与内存硬上限**：
  - 异步导出接口 `POST /api/v1/projects/:projectId/books/:bookId/editions/:editionId/print-jobs` 与状态查询接口 `GET .../print-jobs/:jobId` 以**并发度 = 1** 串行执行；
  - 渲染逻辑在独立 `node:worker_threads` Worker 中运行，不阻塞主进程 HTTP 事件循环；
  - 为 Worker 配置显式 **`resourceLimits`**（如 `maxOldGenerationSizeMb: 192`），即使遇到超大规模异常谱书也在 Worker 内快速失败并回写任务错误状态，绝不拖垮 2C1G 宿主机或主 API 进程。

### 9. 「版心齐栏误差 ≤ 0.5 mm」与 WYSIWYG 双层门禁

1. **全书版心对齐**：同一谱书版本内所有正文、目录与谱系页的版框外沿、天头/地脚、订口/切口、奇偶页版心鱼尾镜像坐标偏差 **≤ 0.5 mm**（矢量 `pt` 坐标工程目标 **≤ 0.05 mm**）。
2. **栏内齐栏对齐**：多栏正文、欧式/苏式/现代世系表的栏线位置与栏首/栏尾基线偏差 **≤ 0.5 mm**。
3. **自动化回归测试**：CI 测试套件直接解析生成的印刷级 PDF 二进制结构，断言：
   - 零 `/DeviceRGB` 对象，全部页面与图像使用 `/DeviceCMYK` 且含 `OutputIntent`；
   - 每页显式包含 `/MediaBox`、`/BleedBox`、`/TrimBox` 且四边出血差值精确为 `3.00 ± 0.05 mm`；
   - 奇偶页版框与多栏坐标对齐误差 `≤ 0.5 mm`；
   - 默认黑色正文与版框指令严格为 `0 0 0 1 k / K`（K100 单黑），同时封面底色与朱红堂号方印包含预期非零 CMY 色彩指令；
   - `cover_inside`、`back_cover_inside`、`blank_spacer` 零文字绘制指令，且续页不重复绘制 `page.title`。

## 后果与演进路径

- **正面影响**：云谱印刷级 PDF 在色彩（全彩 CMYK + K100 单黑）、封面/扉页/版权页版式、空白衬页与续页标题、谱文富文本上与在线预览保持所见即所得，同时在 2C1G 生产容器内具备可控的内存上限与故障隔离能力。
- **分阶段实施**：
  1. **Phase 1（已完成，v1.0.15–v1.0.17）**：`packages/book-engine` 基础几何、`pdfkit` + `sharp` 管线、3 mm 出血/页面盒、异步 `print-jobs` API 与 `worker_threads` 离主线程隔离；
  2. **Slice A（页型契约 + 共享前页场景 + 全彩 CMYK/K100）**：将 `frontMatterScene` 与全彩 CMYK 调色板下沉至 `@yunpu/book-engine`，修复 `cover_inside`/`back_cover_inside`/`blank_spacer` 纯空白页、`title_page`/`copyright` 专属排版、续页去重标题，以及 8 套封面完整版式、朱红堂号方印、郡望堂号同列、装饰与 K100 矢量二维码；
  3. **Slice B（2C1G 内存硬化）**：齐伋复刻体切换为 `qiji.ttf`（11 MB）+ 按需字体懒加载 + Worker `resourceLimits` 硬上限；
  4. **Slice C（富文本谱文与全页型场景 IR 收敛）**：将谱文富文本分页原语与 `bookPageScene` 完整接入服务端 `pdfkit` 后端，消除 `stripHtmlToParagraphs` 降级并补齐 WYSIWYG 回归断言。
