# ADR-0103: 四眼线装古籍美学封面模板、字段级 QIJIC 排版与版权页小程序码

- **状态**: 已采纳（2026-12-16）
- **关联**: ADR-0100（封面字段级可见性与同源架构）、ADR-0102（封面/扉页成对配置器与四页前置页唯一真相源）

## 背景

ADR-0102 完成了封面/封底与扉页/版权页的成对架构与四页单一真相源（SSOT），但在实际出版审美与易用性上仍有三处可显著提升的空间：

1. **视觉质感**：原传统模板仅为浅宣纸双线框，尚未达到传统四眼线装家谱（玄青松烟/藏青绀蓝/御黄洒金布面、四眼白色订线、右上御黄双线书签、竖排右起刻本书法、朱文方印）与古籍扉页（双龙祥云纹饰、水墨屋檐梅枝飞鹤、墨圈小程序码与山水底纹）的出版级美学水准。
2. **输入精简与字段级微调**：复选框开关增加了操作负担；编辑者更希望「输入框留空即不显示」，并能针对每个文字元素独立微调字体（引入 `QIJIC` 黄令东齐伋复刻体）、字号与字间距。
3. **版权页数字连接**：印刷版谱书需要在扉页背面（版权页）自动印制可扫码阅谱的微信小程序码，打通纸本与数字宗谱。

## 决策

### 1. 精简字段与「空即隐藏」（无复选框）
- **移除第一步所有字段级显示复选框**，遵循「输入框为空即不渲染，非空即渲染」。
- **封面 · 封底**页签仅保留 5 项核心输入：`标题`、`副标题`、`郡望`、`堂号`、`卷号`；封底为纯素净对称四眼线装布面（现代精装保留简洁居中守谱语）。
- **扉页 · 版权**页签共享上述 5 项，额外提供 3 项版权信息：`主编`、`责任编辑`、`编修日期`（均遵循留空隐藏）。
- 新建谱书自动带出家族初始值（标题 ← `bookName`、堂号 ← 家族 `hallName`、卷号 ← `卷一`，副标题与郡望默认留空并提供占位提示）；一旦用户清空，持久化为空并不再显示。
- 保留对历史 `subtitleOverride` / `ancestorLine + editionNo` 的只读兼容迁移。

### 2. 四套封面模板与两套扉页模板
- **封面 · 封底（4 套）**：
  - `pine_gold`（**墨绿松烟**，默认）：深玄松烟布面 `#132220` + 御黄书签 `#F4DA6B` + 左四眼白线装订（封底右对称四眼线装）。
  - `indigo_gold`（**藏青绀蓝**）：深绀蓝布面 `#0F213A` + 御黄书签 `#F4DA6B` + 左四眼白线装订。
  - `ochre_ivory`（**御黄洒金**）：御黄绫面 `#C9A735` + 宣白书签 `#FAF7EE` + 左四眼白线装订。
  - `modern`（**现代素雅**）：素白精装横排居中。
  - 兼容历史 `"traditional"` 模板值自动映射为 `"pine_gold"`。
- **扉页 · 版权（2 套）**：
  - `traditional`（**古籍雅韵**，默认）：扉页正面采用竖排居中大标题、双竖细线、金色双龙祥云矢量纹饰、右上竖排副标题、左下双列竖排（郡望·堂号·卷号 + 中文年月如「二零二六年十月」）；扉页背面（版权页）包含顶部水墨黛瓦屋檐/梅枝/飞鹤、居中墨圈小程序码与朱文「扫码阅谱」竖印及双燕、左下横排书名/主编/责任编辑、右下淡墨山水底纹。
  - `modern`（**现代素雅**）：现代横排留白扉页与规整版权页（含小程序码）。
- **朱文方印**：线装封面自动由堂号派生 4 字朱文印章（如 `聚兴堂` → `聚兴堂印`，无堂号回退 `宗谱珍藏`），以矢量 SVG 内联渲染，无需额外表单字段。

### 3. 每字段独立排版与 QIJIC 字体
- 扩展 `BookPublishingMeta.fieldStyles`（`Record<string, { fontFamily?, fontSize?, letterSpacing? }>`），支持封面 5 项与扉页/版权 8 项各自独立调节字体、字号（px）与字间距（px），并提供「恢复默认排版」一键重置。
- 提供 6 款精选中文出版字体：
  1. `qijic` — **黄令东齐伋复刻体 (`QIJIC`)**（SIL OFL-1.1，通过 `https://fontsapi.zeoseven.com/81/main/result.css` 分片 woff2 按需加载，作为 3 套四眼线装模板默认字体）
  2. `song` — 思源宋体 (`Noto Serif SC`)
  3. `kai` — 楷体 (`KaiTi`)
  4. `fangsong` — 仿宋 (`FangSong`)
  5. `mashanzheng` — 马善政书法楷 (`Ma Shan Zheng`)
  6. `hei` — 思源黑体 (`Noto Sans SC`，现代模板默认字体）
- 印刷校样 HTML（`bookProofHtml.ts`）同样注入 `QIJIC` 样式表并应用每字段内联排版样式，保证所见即所得与打印输出一致；小程序端同步支持三套线装配色与四眼订线视觉（字体回退系统衬线）。

### 4. 版权页自动生成小程序码
- 新增后端接口 `GET /api/v1/projects/:projectId/books/:bookId/qrcode`，复用 `WeChatMiniProgramGateway.generateSceneQr` 调用 `wxa/getwxacodeunlimit`（`scene` 为去连字符 32 位 `bookId`，`page: "pages/book/reader"`）。
- 在 `WECHAT_MP_QR_MODE=fallback`、开发态或微信未认证环境下自动降级返回 Web 阅读页 `qrUrl`，前端使用 `qrcode` 生成可扫描二维码 Data URL，并统一写入 `frontMatter.qrImageDataUrl`，使预览、版本快照与印刷校样均自带真实可扫二维码。
- 小程序 `pages/book/reader.js` 兼容解析 `options.scene`（32 位无连字符 UUID 或 `b=<id>`），扫码后可直接进入对应谱书阅读。

## 影响
- `packages/shared`：`BOOK_FRONT_MATTER_STYLES` 扩展为 5 值；新增 `FRONT_MATTER_FONT_FAMILIES`、`FrontMatterFieldTypographySchema`、`BookQrCodeResponseSchema`；`BookPublishingMetaSchema` 新增 `coverSubtitle` 与 `fieldStyles`。
- `packages/genealogy-core`：扩展 `CoreFrontMatterStyle` 与 `CoreFrontMatterPayload`（含 `junwang`、`hallName`、`sealText`、`editor`、`responsibleEditor`、`compilationDateText`、`qrImageDataUrl`、`qrUrl`、`fieldStyles`），同步生成小程序 CJS 产物。
- `apps/api`：新增 `GET /api/v1/projects/:projectId/books/:bookId/qrcode` 路由、服务方法与 OpenAPI 契约。
- `apps/web`：重构第一步配置器、前端页矢量艺术组件、渲染器与印刷校样 HTML。
- `apps/miniprogram`：`pages/book/reader` 支持 `scene` 扫码进入与四眼线装多配色渲染。
