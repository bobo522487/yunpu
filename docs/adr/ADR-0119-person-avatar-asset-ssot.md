# ADR-0119: `person.avatar_asset_id` 单一真源收敛与 `avatar_key` 退场

- **状态**: 已采纳
- **日期**: 2026-12-18
- **关联**: 承接 ADR-0019（媒体防孤儿对账 GC）、ADR-0041（人物域模型 v2）与 ADR-0116（`viewer` 可见性与媒体下载防绕过）；配合 `0072_person_avatar_asset_ssot.sql` 与 `0073_fix_person_avatar_fk_set_null.sql`

## 背景

此前人物头像存在三处并行状态与多起偏移风险：

1. **库表双列冗余**：`public.person` 同时维护 `avatar_asset_id`（`FK -> public.media_asset ON DELETE SET NULL`）与 `avatar_key`（纯文本文件名），并由 `createMediaLinkInTx` / `deleteMediaLinkInTx` 手工双写。
2. **删除媒体资产导致悬空幽灵键**：当 `media_asset` 被删除时，外键 `ON DELETE SET NULL` 自动置空 `person.avatar_asset_id` 且 `ON DELETE CASCADE` 级联删除 `media_link`，但 `person.avatar_key` 仍保留旧值，形成「资产已删而头像字段仍指向死链接」的双写偏移。
3. **跨模块可见性与命名空间裂缝**：
   - `media_asset` 已通过迁移 `0069` 在 RLS 层对 `viewer` 隐藏 `editors_only` 资产（含采丁 `census-*` 暂存图），但直接读取 `person.avatar_key` 会绕过该可见性约束把不可下载的指针返回给 `viewer`；
   - `createMediaLinkInTx` 未禁止将 `namespace = 'article-assets'` 的图片以 `role = 'avatar'` 挂载到人物上。

## 决策

1. **删除 `public.person.avatar_key` 列，确立 `person.avatar_asset_id` 为人物表单一头像引用真源**：
   - 迁移 `0072_person_avatar_asset_ssot.sql` 先为存量「`avatar_key` 非空且 `avatar_asset_id IS NULL`」的记录按 `(project_id, object_key)` 匹配或补齐 `media_asset`（`namespace = 'projects'`）及 `media_link`（`role = 'avatar'`），再 `ALTER TABLE public.person DROP COLUMN IF EXISTS avatar_key`；并由 `0073_fix_person_avatar_fk_set_null.sql` 修复 `0039` 遗漏，将复合外键 `fk_person_avatar_asset` 修正为 `ON DELETE SET NULL (avatar_asset_id)`（防止删除 `media_asset` 时连带置空 `NOT NULL` 的 `project_id`）。
   - 应用写路径仅维护 `person.avatar_asset_id`（`createMediaLinkInTx`、`deleteMediaLinkInTx` 与 `media_link(role = 'avatar')` 同事务原子更新），不再写入或读取 `person.avatar_key` 列。
2. **统一读取端从受 RLS 保护的 `media_asset` 派生 DTO，保持跨端契约兼容**：
   - 外部 `PersonDto.avatarKey` 与 `DerivedPersonAvatar`（`{ avatarKey, avatarAssetId }`）保持不变，避免触发 Web / 小程序非必要重构。
   - 服务端所有人物读取链路（`getPerson`、`listPersons`、`queryLineageGraphData`、`executeSubgraphQuery`、`updatePersonMutation`）统一经 `fetchPersonAvatarMap` 批量查询受 PostgreSQL `tenant_select` RLS 保护的 `public.media_asset`（`avatarAssetId` 为空时零开销跳过）：
     - 仅当资产属于 `projects/<project_id>/`、非 `census-` 暂存前缀且对当前事务角色可见时，派生文件名 `avatarKey`；
     - 当 `media_asset` 对 `viewer` 不可见（如 `editors_only` / `census-*`）时，在 DTO 中同步置空 `avatarKey: null` 与 `avatarAssetId: null`，前端平滑展示默认单字印章。
3. **关联边界与 GC 对账同步收口**：
   - `createMediaLinkInTx` 在 `targetType = 'person'` 且 `role = 'avatar'` 时，强制校验资产 `namespace === 'projects'`，否则抛出 `400 VALIDATION`。
   - `scripts/gc-media.ts` 改为通过 `person.avatar_asset_id JOIN public.media_asset` 收集在用头像 `object_key`。

## 权衡与后果

- **正面**：消除结构性双写偏移与悬空 `avatar_key` 问题；人物头像与媒体资产的 `editors_only` RLS 权限模型彻底统一；删除 `media_asset` 通过外键天然清理人物头像。
- **代价**：含有人物头像的读取请求在存在非空 `avatar_asset_id` 时增加 1 次按主键集合的轻量批量查询（同 `fetchPrimaryNameMap` 策略，无头像谱系零额外查询）；采丁暂存图 `census-*` 在入谱审核转正为常规 UUID 资产一事留作独立后续优化。
