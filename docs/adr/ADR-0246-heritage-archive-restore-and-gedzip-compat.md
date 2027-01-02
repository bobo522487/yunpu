# ADR-0246: 家族传世归档包一键整族还原与 GEDZIP 7.0 互操作深化

- **状态**: 已采纳 (Accepted)
- **日期**: 2027-01-02
- **关联**: ADR-0040（GEDCOM 7.0 域模型）、ADR-0146（外部溯源标识）、ADR-0239（家族传世归档包导出）、ADR-0241（离线 SHA-256 完整性核验）

## 背景与问题

ADR-0239 与 ADR-0241 实现了「家族传世归档包（`.zip`）」的流式导出与浏览器离线核验，但仍存在两处关键缺口：

1. **缺少一键整族还原闭环**：系统此前仅支持单支系 `.ged` 文本导入，用户若想用传世归档包恢复整个家族，必须手动解压并逐个导入 `lineage/*.ged`，且谱文、人物一寸肖像、相册原图及家族元数据全部丢失。
2. **GEDCOM 7.0 / GEDZIP 互操作与无损还原不足**：
   - `gedcomSerializer` 未为原生人物输出标准 `1 UID <uuid>`，导致还原后难以按 O(1) 精确映射旧 `personId` 到新 UUID；
   - `gedcomSerializer` 未输出标准 GEDCOM 7.0 顶层 `0 @O1@ OBJE` / `1 FILE` / `2 FORM` 与 `INDI -> 1 OBJE @O1@` 相对路径引用，且单支系根目录文件命名为 `lineage.ged` 而非 GEDZIP 7.0 规范要求的 `gedcom.ged`；
   - 谱文仅导出降级后的纯 Markdown（`articles/*.md`），直接回灌会丢失 TipTap 富文本排版结构。

同时，生产节点规格升级为 **2C2G**（2 vCPU / 2 GiB RAM），既允许服务端以单一深度模块承接整包还原，仍需通过流式落盘 + 按条目随机读取保持 Node 堆内存 O(1)。

## 决策

### 1. 导出侧向 GEDCOM 7.0 / GEDZIP 靠拢并支持谱文无损双轨

- **标准 `UID` 与 `OBJE/FILE` 输出（`apps/api/src/modules/gedcom/gedcomSerializer.ts`）**：
  - 导出 `INDI` 时，若人物无外部 `provenance.uid`，自动输出 `1 UID <person.id>`（标准 UUID，符合 GEDCOM 7.0 规范），保证整族还原时 O(1) 精确绑定人物肖像。
  - `GedcomExportBundle` 新增可选 `portraitMediaByPersonId`；归档导出时传入 `media/portraits/...` 相对路径与 MIME 类型，生成严格 GEDCOM 7.0 顶层 `0 @O<n>@ OBJE`（含 `1 FILE <path>` + `2 FORM <mime>`）并在对应 `INDI` 下引用 `1 OBJE @O<n>@`。
- **单支系根目录入口改用标准 `gedcom.ged`**：
  - 单支系归档包在根目录附带 `gedcom.ged`（符合 FamilySearch GEDZIP 7.0 容器规范），同时保留 `lineage/01-xxx.ged` 不变；导入与离线核验器兼容历史 `lineage.ged` 与新版 `gedcom.ged`。
- **谱文双轨留存（`manifest.schemaVersion = 2`）**：
  - 保留 `articles/<seq>-<title>.md` 供脱离平台长期阅读；
  - 新增 `.yunpu/articles/<seq>-<title>.tiptap.json` 存储无损 TipTap JSON 与元数据（标题、副标题、作者、文体、状态、隐私、引文、排序）并纳入 `manifest.json` 的 `files[]` SHA-256 清单。

### 2. 服务端深度模块：`ArchiveZipReader` Seam + `HeritageArchiveRestore` Module

- **单一深度还原模块（`apps/api/src/modules/project/archive-restore.ts`）**：
  - 对外仅暴露单一 Interface：`importProjectHeritageArchive(userId, zipReader, options)`，挂载于 `POST /api/v1/projects/import-archive`。
  - 一期严格限定为**「还原为新家族（新建 Project）」**，零冲突、权限隔离清晰，与现有「单支系 GEDCOM 追加合并工作台」职责正交。
  - 完整还原链路：校验 `manifest.json` 与逐文件 SHA-256 → 解析全部支系 `.ged` → 优先从 `.yunpu/articles/*.tiptap.json` 无损还原谱文（旧版 v1 包自动降级解析 `articles/*.md`）→ 逐张提取肖像与相册原图并按 magic bytes 校验后写入 `ObjectStorageAdapter` → 单事务创建新家族、全部支系/族人/关系/事件、回绑 `person.avatarKey`（优先按 `UID` 精确映射，旧包按唯一谱名兜底并输出警告）、写入谱文与相册资产。
  - 原子清理：数据库事务失败时，自动通过 `storage.deleteObjects(uploadedKeys)` 清理本次已上传对象，避免孤儿文件与半成品家族。
- **`ArchiveZipReader` Seam 与双 Adapter（`apps/api/src/lib/zip-reader.ts`）**：
  - `DiskZipReaderAdapter`：生产路由将上传的 `.zip`（上限 **300 MB**）直接流式落盘至 `/tmp`，按 Central Directory 偏移用 `fs.FileHandle.read` 逐条目随机读取与解压，Node 堆内存恒定 O(1)，`finally` 立即清理临时文件；同时内置 Zip-Slip 路径穿越拦截与条目上限护栏。
  - `MemoryZipReaderAdapter`：单测与 `导出 → 导入` 全量往返测试直接读取 `Uint8Array`，无需磁盘 I/O。
- **2C2G 并发护栏**：同一用户同时仅允许 1 个传世归档还原任务执行（并发冲突返回 `409`）。

### 3. 前端双入口与零上传预检

- **浏览器本地预检**：复用 ADR-0241 `heritageArchiveVerifier.ts`（兼容 `schemaVersion: 1 | 2` 与 300 MB 上限提示），用户在上传前即可在浏览器本地 0ms 完成 SHA-256 校验并预览支系数、人数、谱文数与图片数。
- **双恢复入口**：
  1. 家族列表页「新建家族」向导弹窗新增「从传世归档恢复」Tab（与「新建空白家族」并列）；
  2. 家族管理「数据统计」页离线核验通过后，提供快捷按钮「以此归档包恢复为新家族」。

## 后果

- **正向**：形成「导出 → 离线核验 → 一键整族还原」完整闭环；2C2G 生产机内存平稳可控；单支系归档包更贴近 GEDZIP 7.0 国际标准；全链路核心逻辑收口在单一深度模块内，易于通过内存 Adapter 做确定性往返测试。
- **权衡**：一期不提供往已有家族直接合入整包的模式（避免多支系同名冲突与谱文覆盖风险），既有家族的单支系增量合并继续走 GEDCOM 合并工作台。
