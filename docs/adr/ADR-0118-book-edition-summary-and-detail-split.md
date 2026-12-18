# ADR-0118: 谱书版本（`BookEdition`）列表摘要与详情载荷拆分

- **状态**: 已采纳
- **日期**: 2026-12-18
- **关联**: 承接 ADR-0099（谱书显式移动端发布）、ADR-0110（嵌入式 PDF 与谱书版本卡片）与 ADR-0116（`viewer` 可见性下沉 RLS）

## 背景

`book_edition.pages` 存储完整编译后逐页 JSONB 快照（单份常达数百 KB 至数 MB）。此前存在以下放大问题：

1. **列表接口全量拉取 `pages`**：`GET /api/v1/projects/:projectId/books/:bookId/editions` 最多一次性返回 9 份完整 `pages`，导致 PostgreSQL 强制解压 TOAST 大字段、API 序列化阻塞、Web 工作台 / 版本管理页 / 翻页阅读器 / 小程序首屏传输冗余载荷。
2. **写操作重复回传大字段**：`POST .../editions` 与 `PATCH .../editions/:editionId`（仅改 `printStatus` 或 `publishedAt`）同样返回完整 `pages`。
3. **缺少单版本详情端点**：翻页阅读器（`BookFlipReaderPage`）打开单个版本仍被迫拉取全部 9 个版本的全量数组再前端 `.find()`。

## 决策

1. **拆分 `BookEditionSummary` 与 `BookEdition` 双契约模型（不设双轨开关）**：
   - `packages/shared` 新增 `BookEditionSummarySchema` / `BookEditionSummaryDto`：包含 `id`、`projectId`、`bookId`、`bindingStyle`、`lineageStyle`、`paperSize`、`pageCount`、`memberCount`、`wordCount`、`printStatus`、`publishedAt`、`layoutSnapshot`、`createdAt`，**严格剔除 `pages`**。
   - `BookEditionSchema` 继承 `BookEditionSummarySchema` 并包含 `pages`；OpenAPI 契约（`contracts/openapi.json`）同步更新。
2. **接口载荷收口与单版本详情端点**：
   - `GET /projects/:projectId/books/:bookId/editions` 默认返回 `{ editions: BookEditionSummary[] }`，数据库查询不选 `pages` 列，跳过 TOAST 解压。
   - `POST /projects/:projectId/books/:bookId/editions`（`201`）与 `PATCH /projects/:projectId/books/:bookId/editions/:editionId`（`200`）统一返回 `{ edition: BookEditionSummary }`。
   - 新增 `GET /projects/:projectId/books/:bookId/editions/:editionId` 返回 `{ edition: BookEdition }`（含完整 `pages`）；权限与 `viewer` 未发布隔离完全复用 PostgreSQL RLS（未发布对 `viewer` 返回 `404`）。
3. **跨端消费者按需升级**：
   - **Web 工作台**：版本列表卡片与进度状态仅消费 `BookEditionSummary[]`（`BookCoverThumb` 使用 `layoutSnapshot` 渲染封面缩略图）；`BookFlipReaderPage`、查看者只读视图（`BookViewerReader`）及「下载 PDF」动作按需调用单版本详情接口并缓存结果；新建版本成功后可用本地已编译 `pages` 预填详情缓存。
   - **微信小程序**：`lib/routes.js` 纳入 `GET /api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}`；`pages/book/reader.js` 先请求 `editions?publishedOnly=true` 获取最新已发布版本 ID，若存在再按 ID 拉取详情 `pages`。

## 权衡与后果

- **正面**：消除谱书工作台进入与列表刷新的 MB 级无效 DB 读取与传输，翻页阅读器从 N 份降为 1 份，写操作回传降为 ~1 KB 摘要。
- **代价与约束**：阅读器与小程序在无本地缓存时由 1 次请求变为「1 次轻量列表 + 1 次按需详情」2 次串行请求；列表卡片缩略图依赖 `layoutSnapshot` 与 `BookRecord` 元数据现场推导，不再携带历史版本独立的 `cover` 页 DOM 文本快照（若未来谱书改名后需精确还原旧版封面标题，可再行单独抽出轻量化封面摘要字段）。
