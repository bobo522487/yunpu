# ADR-0070: 谱文图片库复用 `folder` 与 `media_asset` 表及一体化画廊弹窗

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: ADR-0019, ADR-0064

## 背景

谱文编辑器的插图功能此前仅直接唤起浏览器原生文件选择器上传单图，缺乏图片复用与分组管理能力；同时用户明确希望：
1. 图片分组复用现有 `public.folder` 表（与谱系、谱文、谱书保持一致），避免造新表或前端孤岛状态；
2. 复用谱系人物详情（`PersonGallerySection`）的直接画廊体验：点击插图直接展示已有图片并可拖拽/点击继续上传，不再嵌套多余的二次「上传照片」弹窗。

## 决策

1. **复用 `public.folder` + `public.media_asset`（迁移 `0042_media_folder_kind.sql`）**
   - 扩展 `public.folder.kind` 约束为 `('lineage', 'article', 'book', 'media')`，复用现有 `/api/v1/projects/:projectId/folders` 全套新建/重命名/删除接口。
   - 在 `public.media_asset` 增加 `folder_id` 与常量列 `folder_kind = 'media'`，建立复合外键 `(project_id, folder_kind, folder_id) REFERENCES public.folder (project_id, kind, id) ON DELETE SET NULL`，删除分组时图片自动归入未分组（`folder_id = null`），零孤儿数据。
   - 保持 `folder` 表纯净，不在数据库灌入写死的默认空文件夹；前端始终展示「全部图片」「未分组」两个系统视图及用户按需新建的分组。

2. **补齐 `article-assets` 图片库后端接口**
   - `uploadProjectMedia` 在 `namespace = 'article-assets'` 时同步写入 `media_asset`（支持可选 `folderId` 与 `title`）。
   - 新增 `GET /projects/:projectId/article-assets`（返回 `{ folders, assets }`）、`PATCH /projects/:projectId/article-assets/:assetId`（移动分组 / 重命名）、`DELETE /projects/:projectId/article-assets/:assetId`（删除素材记录）。

3. **一体化双栏谱文图片库弹窗（`ArticleImageLibraryModal.tsx`）**
   - 点击工具栏「插图」直接打开单个双栏弹窗：左侧为基于 `folder (kind = 'media')` 的文件夹分组栏（新建/重命名/删除），右侧直接展示当前分组已有图片网格，且整块右侧区域支持拖拽本地图片直接上传（带「松开上传」虚线浮层与内联上传卡片）以及内联点击选择上传，彻底消除多余的二次上传弹窗。
   - 支持单选/多选后底部点击「插入到谱文 (N)」或双击图片直接以 `imagePlus` 节点插入光标处。

## 后果

- **正面**：数据模型与谱系/谱文目录完全同构，跨设备共享素材库分组；前端单层弹窗即完成「浏览已有图片 + 拖拽上传 + 分组管理 + 插入正文」全闭环。
- **权衡**：需要执行数据库迁移 `0042_media_folder_kind.sql`。
