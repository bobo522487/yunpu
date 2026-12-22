# ADR-0152: 谱书印刷级 CMYK 矢量 PDF 输出架构

- **状态**: Accepted
- **日期**: 2026-12-22
- **关联**: ADR-0110（内嵌 PDF 谱书生成）、ADR-0122（谱书渲染场景 IR）、ADR-0127/0128（物理页边距与书脊镜像）、ADR-0135（统一排印切片预览与 PDF）、ADR-0150（小程序谱书在线预览）

## 背景

云谱现有谱书 PDF 生成管线（`apps/web/src/features/books/domain/bookPdfGenerator.ts` + `pdfBinaryWriter.ts`）采用浏览器 Canvas 2D 逐页栅格化为 JPEG 并封装为 `/ColorSpace /DeviceRGB` 的 PDF 1.4 文件，在「印厂级专业印刷」场景下存在三项结构性缺口：

1. **色彩空间与分辨率不达标**：浏览器 Canvas 2D 原生仅输出 sRGB 位图，`mode: 'print'` 分辨率为 `7 px/mm`（约 177.8 DPI），无 CMYK 色彩通道与 ICC `OutputIntent`；RGB 黑色正文直转 CMYK 会变成「四色黑」，印刷套印极易发虚重影。
2. **无出血位与标准印前页面盒**：`MediaBox` 直接等于成品纸张净尺寸（`widthMm × heightMm`），未预留四边 3 mm 出血位，PDF 页面字典缺少 `/BleedBox`、`/TrimBox` 与可选裁切角线（Crop Marks）。
3. **版心齐栏缺少数值级回归门禁**：虽由 `banxinChromeModel.resolvePageChromeGeometry` 统一计算，但缺少针对「全书版心对齐」与「栏内齐栏误差 ≤ 0.5 mm」的自动化坐标校验。

同时，云谱生产环境运行于 **2C1G 阿里云 ECS Podman 容器**（ADR-0090），无法承载高内存的无头浏览器（Chromium）或重型并发排版进程。

## 决策

### 1. 前后端双轨输出架构（校样 PDF vs 印刷级 PDF）

| 轨道 | 术语 | 执行位置 | 色彩与格式 | 适用场景 | 对象存储字段 |
| --- | --- | --- | --- | --- | --- |
| **校样轨** | 校样 PDF（Proof PDF） | 前端 Canvas（保留现有管线） | RGB、轻量化、无出血 | Web 实时预览、排印切片快览、小程序在线阅读器 | `book_edition.pdf_object_key` |
| **印刷轨** | 印刷级 PDF（Print-Ready PDF） | 服务端原生矢量引擎 | PDF/X-4（兼容 PDF 1.6+）、纯 `DeviceCMYK`、全矢量文字与线条、300 DPI CMYK 照片、四边 3 mm 出血 | Web 端「导出印刷级 PDF」直接交付印厂制版印刷 | `book_edition.print_pdf_object_key` |

- 双文件分轨存储，确保微信小程序端在线阅读始终加载轻量校样 PDF，不被数十 MB 的 CMYK 印刷大文件拖垮。

### 2. 共享场景 IR + 轻量 Node 矢量 PDF 引擎

- 将现有无像素排版与几何核心（`banxinChromeModel`、`bookTypesettingEngine`、`bookPageScene` 及版式预设）下沉至共享包（`packages/book-engine`），供 Web 预览与服务端印刷引擎共同消费。
- 服务端采用原生 TypeScript 轻量矢量 PDF 库 **`pdfkit`**（原生支持 `DeviceCMYK`、矢量路径、TTF/OTF 字形子集嵌入、精确 `pt` 坐标与自定义页面盒），配合 **`sharp`** 将内嵌人物照片与谱文插图按 ICC 配置转换为 300 DPI CMYK 图像嵌入。
- 避免引入无头浏览器或独立外部排版二进制（如 Typst），单次 200–500 页谱书导出内存控制在 60–120 MB 内，适配 2C1G 生产容器。

### 3. PDF/X-4 与 CMYK 色彩规范

- **输出意图（OutputIntent）**：统一内嵌国内胶印厂通用的 **Japan Color 2001 Coated**（或同等级 FOGRA39）ICC 配置文件，声明 PDF/X-4 合规元数据。
- **严格单黑（K100）**：正文文字、标题、版框、鱼尾、页码、世系连线与吊线框强制使用 **`C0 M0 Y0 K100`**，禁止任何黑色文字与细线混入 CMY 通道。
- **传统朱砂/红线固定配方**：朱红堂号方印、红吊线与仿古雕花红框使用固定 CMYK 专色配方（如朱红 `C0 M88 Y85 K15`、浅赭辅线 `C18 M48 Y52 K8`），避免跨设备偏色。
- **图像通道转换**：所有人物相片与谱文配图统一按感知意图（Perceptual）经 ICC 转为 **300 DPI CMYK** 嵌入，输出 PDF 中零 `/DeviceRGB` 对象残留。

### 4. 四边 3 mm 出血位与标准印前页面盒

- **全书统一四边 3 mm 出血**：
  - `TrimBox` = `[bleedPt, bleedPt, bleedPt + trimWidthPt, bleedPt + trimHeightPt]`（成品净尺寸）；
  - `BleedBox` = `[0, 0, trimWidthPt + 2 * bleedPt, trimHeightPt + 2 * bleedPt]`（`bleedPt = mmToPt(3) ≈ 8.50 pt`）；
  - `MediaBox`：无裁切角线时等于 `BleedBox`；勾选裁切角线时四边额外外扩标记区（如 `+6 mm`）并在出血线外侧绘制 `0.25 pt` 套版色（Registration / K100）裁切角线。
- **出血延伸规则**：封面、封底及满版底色/装饰底纹延伸至 `BleedBox` 边缘；内页白底自动外扩至出血区，所有版心与正文坐标一律以 `TrimBox` 左上角为原点计算，消除 3 mm 偏移误差。
- **裁切角线可配置**：默认关闭（现代印厂拼版软件直接读取 `/TrimBox` 与 `/BleedBox`），Web 导出面板提供「附带裁切角线」勾选项适配数码快印店。

### 5. 服务端嵌入式字库管理

- 正文 4 套字体（宋体、仿宋、楷体、黑体）及封面书法体全部采用**可商用免费开源中文字体**（思源宋体 `Source Han Serif SC`、思源黑体 `Source Han Sans SC`、霞鹜文楷 `LXGW WenKai`、朱雀仿宋 `Zhuque Fangsong` 及对应书法体）。
- 实体 `.ttf`/`.otf` 字库**不提交进 Git 仓库**，由部署脚本/容器层从对象存储拉取并做 SHA-256 完整性校验挂载至服务端只读字体目录。
- 导出时自动执行**字形子集化嵌入（Subset Embedding）**，仅打包全书实际出现的字形，并配置生僻字回退字体链防止方框缺字。

### 6. 异步单并发导出任务（2C1G 保护）

- 新增异步导出接口 `POST /api/v1/projects/:projectId/books/:bookId/editions/:editionId/print-jobs` 与状态查询接口 `GET .../print-jobs/:jobId`。
- 服务端以**并发度 = 1** 的串行队列执行印刷级 PDF 生成，防止多用户并发触发 OOM；完成后自动上传至对象存储并回写 `book_edition.print_pdf_object_key`，前端轮询进度后提供流式下载。

### 7. 「版心齐栏误差 ≤ 0.5 mm」双层门禁

1. **全书版心对齐**：同一谱书版本内所有正文、目录与谱系页的版框外沿、天头/地脚、订口/切口、奇偶页版心鱼尾镜像坐标偏差 **≤ 0.5 mm**（矢量 `pt` 坐标工程目标 **≤ 0.05 mm**）。
2. **栏内齐栏对齐**：多栏正文、欧式/苏式/现代世系表的栏线位置与栏首/栏尾基线偏差 **≤ 0.5 mm**。
3. **自动化回归测试**：CI 测试套件直接解析生成的印刷级 PDF 二进制结构，断言：
   - 零 `/DeviceRGB` 对象，全部页面与图像使用 `/DeviceCMYK` 且含 `OutputIntent`；
   - 每页显式包含 `/MediaBox`、`/BleedBox`、`/TrimBox` 且四边出血差值精确为 `3.00 ± 0.05 mm`；
   - 奇偶页版框与多栏坐标对齐误差 `≤ 0.5 mm`；
   - 正文与版框指令严格为 `0 0 0 1 k / K`（K100 单黑）。

## 后果与演进路径

- **正面影响**：云谱正式具备直接交付实体印厂制版印刷的能力，同时不牺牲 Web 实时校样速度与小程序端在线阅读加载体验。
- **分阶段实施**：
  1. **Slice 1**：抽取 `packages/book-engine` 共享几何与场景 IR，补齐「版心齐栏误差 ≤ 0.5 mm」几何单测；
  2. **Slice 2**：搭建服务端 `pdfkit` + `sharp` 矢量 CMYK 渲染器、字体子集挂载脚本、3 mm 出血/页面盒与 PDF/X-4 断言测试；
  3. **Slice 3**：落库 `print_pdf_object_key` 迁移、单并发异步 `print-jobs` API 与 Web Step 3「导出印刷级 PDF」交互（含裁切角线开关与进度轮询）。
