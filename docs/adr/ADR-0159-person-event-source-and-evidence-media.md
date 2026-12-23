# ADR-0159: 事件级轻量出处（`source`）与证据照片挂载

- **状态**: 已采纳（2026-12-22）
- **关联 ADR**: [ADR-0146](./ADR-0146-gedcom-lossless-import-and-diagnostics.md), [ADR-0148](./ADR-0148-person-event-taxonomy-and-picker.md), [ADR-0158](./ADR-0158-person-event-place-cause-agency.md)

## 背景

在对比 GEDCOM 7.0（交换标准）、Gramps（开源桌面标杆）与 My Family Tree（现代体验标杆）三套家谱核心抽象后，云谱与三大标杆差距最大、同时对修谱考证价值最高的缺口是**事件级出处与佐证**（例如标注某条生卒或安葬记录出自「民国二十四年老谱卷三」「毛台老坟墓碑拓片」「家族口述」并附上对应的墓碑或老谱照片）。

但云谱面向当代家族协作者，不宜在现阶段直接引入 Gramps 式的三层 `Repository → Source → Citation` 表单链路与抽象可信度（`QUAY`）打分——这会显著增加普通族人的录入心智负担。

## 决策

采用**轻量单字段出处 + 复用现有 `media_link` 证据照片**（不设可信度枚举）：

1. **数据库与契约**：
   - 在 `public.person_event` 表新增可空纯文本列 `source TEXT`（迁移 `0093_person_event_source.sql`），上限 500 字，记录单条事件的文献/口述/碑刻出处。
   - 不新增 `confidence` 枚举列，不新建 `repository` / `source` / `citation` 表。
   - 复用现有 `media_link` 表（已内置 `target_type = 'person_event'` 与 `role = 'document' | 'tombstone'`），新增通用查询接口 `GET /api/v1/projects/:projectId/media-links?targetType=...&targetId=...`，配合既有 `POST /media-links` 与 `DELETE /media-links/:linkId` 完成事件级证据照片的读取、挂载与移除。

2. **GEDCOM 7.0 `SOUR` 无损往返**：
   - **导出**：收集世系下所有个人事件与夫妻事件的非空 `source`，按原文去重生成顶层 `0 @S1@ SOUR` / `1 TITL <source>` 记录（输出于 `0 TRLR` 之前），并在每条事件子树下写入 `2 SOUR @Sn@`。
   - **导入**：构建顶层 `0 @Sn@ SOUR` 标题映射（优先 `TITL`，回退 `ABBR`），解析事件下的 `2 SOUR @Sn@`（若含 `3 PAGE` 则以空格拼接）及内联 `2 SOUR <text>` 写入 `ev.source`；已被事件引用的 `SOUR` 记录不再计入 `UNSUPPORTED_RECORD_SKIPPED`，未被任何事件引用的孤立 `SOUR` 记录保持既有非静默提示。

3. **Web 交互与高频出处复用**：
   - 在 `PersonEventModal` 底部新增默认折叠的「出处与考证」区域；编辑已有 `source` 或已挂载证据照片的事件时自动展开。
   - 「出处」采用单行自由文本输入 + 本家族高频出处自动补全（复用 `ClanPlaceInput` 联想模式，按家族内事件 `source` 使用频次降序提示），避免重复手打同卷老谱名称。
   - 「证据照片」在已保存事件编辑态下支持缩略图预览、新标签查看大图、一键上传（`burial` 事件默认归类 `tombstone`，其余归类 `document`）与移除；新建未保存事件提示「保存后可上传证据照片」。
   - `PersonEventsSection` 在事件条目底部按轻量样式展示 `出处：...`（未填时不占位）。

## 后果

- **正向**：以极低录入成本覆盖 90% 的中文修谱考证场景（老谱页码、墓碑照片、口述记录），同时实现 GEDCOM 7.0 `SOUR` 顶层去重引用往返；完全复用既有媒体资产与挂载基础设施，无额外存储表维护负担。
- **演进路径**：未来若需要书目级元数据（编纂者、藏馆、馆藏编号）或独立来源目录页，可由 `person_event.source` 按文本聚类无损迁移至正式 `source` 实体，无需破坏现有数据与 GEDCOM 映射。

## 2026-12-23 修订：个人照片栏统一存放、事件仅做引用
- **统一归属**：任何通过事件（如安葬、去世、毕业、结婚）上传的证据照片，服务端在写入 `target_type = 'person_event'` 的同时自动确保对应人物（夫妻事件为双方）拥有同一 `media_asset` 的 `target_type = 'person'` 关联，单份图片零冗余，同步进入个人底部「照片」栏；迁移 `0095_backfill_event_media_to_person_gallery.sql` 补齐历史数据。
- **事件侧引用交互**：事件弹窗「证据照片」支持「从照片选择」（直接勾选个人照片栏缩略图建立/取消引用）与「上传新照片」（上传后自动汇入个人照片栏并引用）。在事件弹窗移除照片仅取消事件引用，保留个人照片栏原图。
- **照片栏展示与级联删除**：个人照片栏 4 列缩略图保持简洁（仅保留「肖像」角标）；点击大图预览时展示 `关联事件` 标签。在照片栏删除正被事件引用的照片时，弹窗二次提示并确认后级联清理该人名下对应的 `person_event` 引用。
