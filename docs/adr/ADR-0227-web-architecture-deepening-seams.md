# ADR-0227: Web 端核心热点深模块收口与接缝规范（谱书工作台 / 谱文编辑器 / 家族管理）

- **状态**: 已采纳（2026-12-30）
- **关联 ADR**: ADR-0206、ADR-0207、ADR-0210、ADR-0211、ADR-0219、ADR-0220、ADR-0221、ADR-0223、ADR-0224、ADR-0226

## 背景

在 ADR-0206–ADR-0226 连续迭代后，前端热点区域（`谱书工作台`、`谱文` 编辑器、`管理` 设置页）出现多处浅模块重复与接缝泄漏，直接导致近期多项跨模块回归（如 `#677`–`#682` 双编辑器漂移、`#685` 撤销后右侧草稿失步、`#689`/`#700`/`#702` 装帧页与组件页标准组件行为分裂）。

为提升局部性（locality）、杠杆（leverage）与可测性，同时保持后端与数据库 schema 零破坏性变更，本 ADR 确立 5 处内部深模块接缝与不变量，按 5 个独立小 PR 顺序落地。

## 决策

### 1. 谱书画布标准组件统一宿主（`PageWidgetHost` + `SelectedCanvasItem`）

- 底层存储保持零变更（`canvas_page` 仍落 `sections[].widgets`，`front_matter` 仍落 `publishingMeta.customPageWidgets[pageKey]`）。
- 引入 `apps/web/src/features/books/domain/pageWidgetHost.ts`，以强类型判别联合 `SelectedCanvasItem = { kind: 'spec'; specId } | { kind: 'widget'; widgetId }` 替代散落跨模块的 `'widget:<id>'` 裸字符串切片。
- `BookSidebarComponentTree` 合并两套重复 `<Tree>` 分支为单一标准组件树，`BookWorkspace` 消除 Portal 与非 Portal 下的双份 `<BookSidebarComponentTree>` JSX 挂载。

### 2. 谱文编辑会话内核统一（`ArticleEditorSession` + `ArticleZoomPill`）

- 将 `WordArticleEditor`（独立谱文）与 `BookInlineArticleEditor`（谱书内联谱文）之间重复的 TipTap 生命周期、IME 组合态守卫、外部同步防重入、切篇 flush、人物提及展开与悬浮缩放胶囊下沉为单一深模块。
- 两宿主的缩放范围与默认值（独立谱文 `1.0` / `0.5–2.0`，谱书内联 `0.88` / `0.55–1.6`）作为适配器配置传入，不硬编码为单一常数。

### 3. 谱书编辑会话与侧栏 Portal Store 解耦（`BookEditSession`）

- 将变更前快照入栈、按 `bookId` 隔离的撤销/重做修订号、自动保存队列取消及跨页组件剪贴板收口至由 `BookWorkspace` 持有的作用域会话，避免全局 `historyVersion` 串扰 `家族版式设置` 并消除 `onBeforeBookMetaChange` 三层回调透传。
- `useBookSidebarSlotStore` 回归纯侧栏 Portal 桥接与导航高亮，不再混入编辑历史或剪贴板状态。

### 4. 死接口剪枝与持久化守卫收口

- 硬删除 ADR-0211 / ADR-0219 / ADR-0223 演进后残留的未消费 prop（`WordArticleEditorProps`、`FlowArticleStageProps`、`BookPageCommonPropertySectionsProps` 共 25 项）及冗余 `useProjectMembersQuery` 请求，不保留 `@deprecated` 兼容壳。
- 将 `ArticlesPage` 与 `WordArticleEditor` 重复注册的 `beforeunload` / 保存错误补发收口为单一持久化守卫模块。

### 5. `管理` 三栏壳层单层化与 `最新动态` 聚合下沉（`useUpdatesFeed`）

- `ProjectSettingsPage` 对自带三栏工作台的分区（`体例设置` / `生成设置`）不再外包 `SettingsThreeColumnShell`，确保 DOM 中 `settings-three-column-shell` 始终单层唯一。
- 将 `updates-bell.tsx` 中的路由作用域解析、多家族 `最新动态` 扇出聚合、置顶排序与已读游标推进下沉至 `useUpdatesFeed` 模块，`UpdatesBell` 回归纯展示与导航。

## 约束与验证

- 所有重构均为前端内部深模块收口，不改变现有领域术语与 `GLOSSARY.md`。
- 每个子项独立成 PR，须通过 `web-check`、`web-unit`、`web-browser`、`e2e-web` 与 `ci-gate` 全绿后合并入 `main`。
