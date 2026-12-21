---
status: accepted
---

# ADR-0150: 小程序谱书门户式书架与发布版 PDF 原生预览

2026-12-21，重构微信小程序「谱书」Tab 展现方式与阅谱链路，修订 `ADR-0099` 中小程序端阅读器实现形态：谱书列表复用家族门户「一屏一卷 / 横向滑屏书架」古籍封面展现，阅读体验由旧版原生 WXML 文本阅读器切换为 **Web 端发布时生成上传 PDF → 小程序鉴权下载 + 本地缓存 + `wx.openDocument` 原生打开**，在不引入 `<web-view>` 与业务域名依赖的前提下，实现与 Web 成书 100% 一致的古籍版式阅读体验。

## Context

1. **旧版小程序谱书列表与家族门户割裂**：`apps/miniprogram/pages/book/index` 采用普通横向卡片列表（`book-card`），视觉质感明显弱于「家族门户（`pages/family/index`）」的「一屏一卷」古籍题签封面舞台。
2. **旧版原生 WXML 文本阅读器还原度不足且维护成本高**：`apps/miniprogram/pages/book/reader` 用 WXML 简化渲染 `CompiledPage` 文本流，无法呈现 Web 端成书的古籍版心、双鱼尾、装订线、吊线图与图文混排效果；若在小程序端用 WXML/Canvas 重写整套排版引擎，将长期维护两套排版代码，违背单一真相源原则。
3. **权衡 `<web-view>` 与原生 PDF 打开**：
   - 使用 `<web-view>` 内嵌 Web `/book-reader/...` 需要非个人主体小程序、配置微信「业务域名」及额外的 `webview-ticket` 跨端鉴权链路；
   - 云谱线上为 2C1G 轻量服务器，不适合在服务端运行无头浏览器渲染 PDF，但 Web 端已具备纯前端 `generateCompiledPagesPdfBlob`（含完整目录书签），且后端已具备 S3 兼容对象存储适配器与孤儿媒体 GC；
   - 因此选择在 Web 端点击「发布」时由浏览器生成无水印 PDF 上传托管，小程序端通过同域 API 鉴权下载并用 `wx.openDocument` 原生打开，兼顾版式 100% 还原、零 `<web-view>` 依赖、2C1G 服务器零渲染压力与系统级流畅缩放。

## Decision

### 1. 小程序谱书页（`pages/book/index`）复用家族门户书架形态

- **视觉与布局**：复用家族门户（`pages/family/index`）的「一屏一卷」古籍封面舞台与 `family-cover` 组件：
  - 当前家族仅有 1 本已发布谱书时，封面居中静止展示；
  - 有多本已发布谱书时，使用 `swiper` 横向滑屏书架（`previous-margin="126rpx"`、`next-margin="126rpx"`）配合底部指示点切换；
  - 顶部 `stage-top` 仅展示轻量居中的当前家族名称标识，不重复做家族切换器（延续 `GLOSSARY.md`「家族门户为唯一切换入口」原则）；
  - 去掉家族门户的「邀请亲友」按钮与「最新动态」区块，底部操作区精简为单一主按钮 **「在线预览」**。
- **封面语义收口**：
  - 按每本谱书各自的 `layoutConfig` 渲染封面配色（松墨/靛蓝/赭黄/朱砂/现代）、装订样式与翻口方向；
  - 与家族门户隐藏卷号不同，谱书封面题签显式展示该书 **卷号**（`volumeNo`，如 `全卷` / `卷一`）；
  - 仅展示存在已发布版本（`publishedAt IS NOT NULL`）的谱书，空态保持简洁引导。

### 2. Web 端「发布」联动生成并托管无水印 PDF

- **数据库与契约**：
  - `book_edition` 表新增可空字段 `pdf_object_key`（`text`，新增幂等迁移 `0086`），DTO 暴露 `hasPdf: boolean`（不向客户端直接暴露内部 `object_key`）；
  - `listBooks(..., { publishedOnly: true })` 同步补充每本谱书的最新已发布版本摘要字段（如 `latestPublishedEditionId`、`latestPublishedHasPdf`），减少小程序点击时的串行查询；
  - 将 `book_edition.pdf_object_key` 纳入 `media-gc` 的活对象引用集合，防止对象存储定时垃圾回收误删已发布谱书 PDF。
- **上传与生命周期接口**：
  - 新增 `PUT /api/v1/projects/:projectId/books/:bookId/editions/:editionId/pdf`（或 `POST`，需 `write` 权限，校验 `application/pdf` 与文件大小上限），接收 Web 端生成的无水印正式版 PDF 写入对象存储（`projects/{projectId}/books/{bookId}/editions/{editionId}.pdf`）并回写 `pdf_object_key`；
  - Web 端「生成谱书」步骤（`BookEditionsStep`）点击 **「发布」** 时：若该版本尚无 `hasPdf`，先在浏览器调用 `generateCompiledPagesPdfBlob`（无水印）生成 PDF 并上传，上传成功后再将 `publishedAt` 置为已发布，并在按钮上呈现生成/上传进度；
  - 对于历史已发布但 `hasPdf === false` 的旧版本，在 Web 端版本卡片提供 **「补传 PDF」** 操作；
  - 取消发布或删除谱书版本时，按生命周期清理对应 `pdf_object_key` 与对象存储文件（删除版本时必删对象，取消发布时保留或清理以降低重发布开销——推荐删除版本时清理对象，取消发布时保留 `pdf_object_key` 以便再次快速发布）。
- **下载接口**：
  - 新增 `GET /api/v1/projects/:projectId/books/:bookId/editions/:editionId/pdf`（支持 Cookie 与小程序 Bearer Token 鉴权，需该项目 `read` 权限；对 `viewer` 及小程序端强制校验 `publishedAt IS NOT NULL`），由后端流式读取对象存储并返回 `application/pdf`（复用 `https://yunpu.t-plus.com.cn`，仅需在微信公众平台将同域名加入 `downloadFile 合法域名`）。

### 3. 小程序下载、本地缓存与原生 `wx.openDocument` 打开

- **无中间页直拉预览**：
  - 在 `pages/book/index` 点击谱书封面或底部「在线预览」按钮，若该书最新已发布版本 `hasPdf === false`，弹出明确提示「该版本尚未生成移动端 PDF，请在 Web 端点击『补传 PDF』或重新发布」；
  - 若 `hasPdf === true`，先检查本地缓存（`wx.env.USER_DATA_PATH/book-pdfs/{editionId}.pdf`）：命中缓存则秒开 `wx.openDocument`；未命中则调用 `wx.downloadFile`（携带 `Authorization: Bearer ...`）并在当前页展示下载进度，写入本地缓存后立即调用 `wx.openDocument({ filePath, fileType: 'pdf', showMenu })`；
  - 遇到本地存储空间不足时，按 LRU/最旧优先自动清理旧版本 PDF 缓存后重试。
- **角色级 `showMenu` 防导出控制**：
  - 与 `GLOSSARY.md` 中查看者（`viewer`）不可导出/打印的口径对齐：`owner` / `editor` 角色传 `showMenu: true`（允许通过微信右上角菜单转发或保存），`viewer` 角色传 `showMenu: false`（仅在线阅读）。
- **精简 `pages/book/reader` 为扫码落地页并下线旧版 WXML 阅读器**：
  - 彻底移除旧版 WXML 逐页文本渲染代码与 `lib/book-reader.js` 排版适配逻辑；
  - 保留 `pages/book/reader` 路由路径以兼容已印制谱书版权页小程序码（`scene=b=<bookId>`）与微信分享卡片：进入后自动解析最新已发布版本、下载并拉起 `wx.openDocument`，用户退出文档后页面提供「重新打开」与「返回谱书」操作。

## Consequences

- **正向收益**：
  - 彻底摆脱微信 `<web-view>` 主体与业务域名限制，个人/企业主体小程序均可稳定运行；
  - 2C1G 后端零 PDF 渲染算力开销，小程序阅谱版式与 Web 端成书 100% 一致，系统级缩放与翻页流畅，同版本二次打开秒开；
  - 谱书页与家族门户视觉语言统一，且删除了一整套难以维护的小程序 WXML 排版代码。
- **权衡与运维前提**：
  - 微信原生 PDF 阅读器不支持自定义在线人名全文搜索与古籍双页对开动效（依赖微信文档阅读器自带的目录/缩放能力）；
  - 首次打开大体积谱书需要经历一次整文件下载（后续命中本地缓存即秒开）；
  - 微信公众平台需将 `https://yunpu.t-plus.com.cn` 同步配置至「开发管理 -> 开发设置 -> 服务器域名 -> `downloadFile 合法域名`」；
  - 历史在本次升级前已发布的旧版本，需在 Web 端点击一次「补传 PDF」后方可在小程序端打开。
