# ADR-0116: 查看者（`viewer`）读可见性下沉 PostgreSQL RLS 与媒体下载防绕过边界

- **状态**: 已采纳
- **日期**: 2026-12-18
- **关联**: 承接 ADR-0076（家族权限与脱敏）、ADR-0078（单表三角色）、ADR-0079（采丁暂存媒体）与 ADR-0099（谱书显式移动端发布）；配合 `0069_viewer_visibility_rls_and_media_guard.sql` 与 `0071_harden_media_download_guard.sql`

## 背景

迁移 `0052` 为所有家族内容表统一设置了仅校验成员身份的 `tenant_select` RLS 策略（`app.project_role(project_id) IS NOT NULL`），未在数据库层区分 `viewer` 与 `owner / editor`，导致应用层存在多处可见性漏防：

1. **谱文与修订**：`article.privacy = 'editors'` 在 `listArticles`、`getArticleForProject`、`listArticleRevisionsForProject` 中均未对 `viewer` 过滤。
2. **谱书单查与二维码**：`listBooksForProject` 与 `listBookEditionsForProject` 虽在服务层做了 `role === 'viewer'` 判断，但 `getBookForProject` 与 `getBookQrCodeForProject` 遗漏了未发布过滤，越权直查未发布谱书仍可成功。
3. **媒体资产与二进制下载**：`media_asset.visibility = 'editors_only'`（含迁移 `0060` 写入的采丁暂存头像）与关联 `media_link` 未在 `tenant_select` 拦截；`downloadProjectMedia` 仅校验项目读权限即直读 S3，使 `viewer` 可凭对象键名下载 `editors_only` 与 `census-*` 暂存媒体。
4. **`person.privacy_level`**：全仓零写入入口，且谱系树要求拓扑连通，不宜整行隐藏。

## 决策

1. **将内容表 `viewer` 读可见性下沉至 PostgreSQL `tenant_select` RLS**：
   - 更新 `article`、`article_revision`、`book`、`book_edition`、`media_asset`、`media_link` 的 `tenant_select` 策略：`owner / editor` 可见全量；`viewer` 仅可见非 `editors` 谱文及其修订、含已发布版本的谱书及已发布 `book_edition`、非 `editors_only` 媒体资产及其挂载。
   - `viewer` 越权单查或列修订时由数据库物理过滤并返回空结果，在 API 统一表现为 `404 NOT_FOUND`（不泄露存在性）；同步移除 `book/service.ts` 中的冗余 `role === 'viewer'` 手工过滤特例。
2. **`person` 不做整行 RLS 隐藏**：
   - 保持 `person` 拓扑连通性，继续严格执行 ADR-0076 / ADR-0086 的字段与属性级脱敏；`person.privacy_level` 列暂维持现状不动。
3. **媒体二进制下载通过 `SECURITY DEFINER` 函数判定（防 RLS 零行误判旁路）**：
   - 新增 `app.can_download_project_media(p_project_id uuid, p_object_key text)`（`OWNER TO rls_definer`），在 `downloadProjectMedia` 读 S3 前于单次只读事务内判定：
     - 数据库层独立校验入参非空、不含 `..` / 反斜杠，且必须落在 `projects/<project_id>/` 或 `article-assets/<project_id>/` 命名空间且文件名非空（对含 `owner / editor` 在内的所有角色生效），不满足直接返回 `false`；
     - 非家族成员返回 `false`；通过前缀校验的 `owner / editor` 返回 `true`；
     - `projects/<project_id>/census-*` 暂存文件对 `viewer` 一律 fail-closed 返回 `false`；
     - 对同一 `(project_id, object_key)` 多行记录使用 `EXISTS (... AND visibility = 'editors_only')` 执行 fail-closed 拦截，对 `viewer` 返回 `false`；
     - 未在 `media_asset` 登记的非 `census-` 历史对象（如旧 `project.iconKey`）暂放行给家族成员，避免存量旧资产断裂。
4. **保持 `article.privacy = 'editors'` 既有枚举值不变**：
   - 本次安全加固不修改 `article.privacy` 枚举字符串，避免触发跨端 API 契约破坏性变更。

## 权衡与后果

- **正面**：安全不变量下沉到数据库与单一判定入口，消除多接口重复 `if` 特例，未来新增查询自动受保护。
- **代价**：谱书 `book` 列表/单查的 RLS 策略需对 `book_edition` 做 `EXISTS` 子查询（已由 `idx_book_edition_published` 覆盖）；媒体下载多 1 次轻量只读查询（已由 `idx_media_asset_project_object_key` 覆盖）。
