# ADR-0108: 固定四段谱书目录与添加谱文/谱系弹窗

- **状态**: 已采纳（替代 ADR-0106）
- **日期**: 2026-12-17
- **相关**: `packages/shared/src/bookDefaults.ts`, `apps/web/src/features/books/domain/bookCatalog.ts`, `apps/web/src/features/books/bookCompiler.ts`, `apps/web/src/features/books/components/BookCatalogWorkbench.tsx`, `apps/web/src/features/books/components/CatalogSection.tsx`, `apps/web/src/features/books/components/CatalogLineageCard.tsx`, `apps/web/src/features/books/components/BookCatalogStep.tsx`, `apps/web/src/features/books/components/AddArticleModal.tsx`, `apps/web/src/features/books/components/AddLineageModal.tsx`, `GLOSSARY.md`

## 背景

ADR-0106 引入的「套用模板」（传统八卷宗谱 / 精简三卷本）与自由增删改序分卷栏，在常规修谱编排中增加了不必要的结构决策负担；同时，竞品式的「添加谱系」表单要求填写「总谱||分谱标题」与「谱系谱眉名」，与新建谱书时已确定的谱书标题以及第二步「设置版式」中的谱眉简称设置重复。

## 决策

1. **收敛为单一默认四段目录骨架**：
   - 移除 `CatalogVolumeBar`（「套用模板」与「新增卷」）及分卷级重命名/上下移/删除操作，固定为四段标准结构：
     1. `preface`：**卷首**（提示：`显示在目录之前的内容`）
     2. `body`：**正文**（提示：`建议放源流、字辈、碑文等`）
     3. `lineage`：**谱系**（提示：`族丁检索表、吊线图、谱系表`）
     4. `appendix`：**附录**（无提示）
   - 用户在各段内通过「添加章节」自由组织细分结构，不再通过分卷层套模板。
   - 历史谱书（含 ADR-0106 自定义多卷或旧四段槽位）在读路径 `normalizeBookCatalogSections` 中无损归一化至上述四段（`preface` 归入卷首、`appendix` 归入附录、`lineage` 或含谱系节点的分卷归入谱系，其余归入正文），无需数据库迁移。

2. **编译页序调整：卷首位于谱书总目之前**：
   - `bookCompiler.ts` 成书顺序调整为：`封面 / 扉页 / 版权 → 卷首 → 谱书总目 → 正文 → 谱系 → 附录 → 封底`。
   - 新加入「卷首」的谱文与章节默认 `inToc: false`（不入总目），仍支持按条目独立切换。

3. **分节操作入口与弹窗**：
   - 四个分节标题栏均提供「添加章节」「添加谱文」按钮；「谱系」分节额外提供「添加谱系」按钮，并保留右侧 `BookAssetPickerPanel` 素材池快捷加入能力。
   - 新增 `AddArticleModal`（基于 `ModalShell` `size="lg"`）：按文件夹分组展示家族谱文，支持搜索、单篇勾选、整夹全选与「已入册」标识。
   - 新增单栏精简版 `AddLineageModal`（基于 `ModalShell` `size="md"`）：省略与谱书标题/版式谱眉重复的字段与右侧排版演示，仅保留三项核心配置：
     1. **起始族丁**（必填，支持按谱系切换与搜索，展示 `[X世] 姓名`）；
     2. **支派后裔范围**（`全部后代` / `指定结束族丁（不含）` / `指定结束族丁（含）` / `指定结束世数`）；
     3. **支系名称**（选填，留空默认 `${起始族丁}支系`，同时写入 `totalTitle` 与 `eyebrowTitle`）。
   - `CatalogLineageCard` 同步精简为单一可编辑标题「支系名称」，所有界面文案严格遵循 `GLOSSARY.md` 使用「谱系」。

## 后果

- **正向**：目录心智模型清晰、开箱即用；「卷首在目录之前」的语义与最终成书页序完全一致；添加谱文与添加谱系表单零冗余，与新建谱书及版式步骤职责边界分明。
- **兼容性**：保留 `BookSectionsSchema` 既有数据结构与 `volumes` 镜像同步，旧数据读路径自动无损归并，无破坏性变更。

## 2026-12-17 后续收口

- 移除目录区内的 `CatalogFrontMatter` 卡片，封面与扉页默认全部显示、统一由左侧谱书列表编辑，目录区直接从四段开始。
- 移除所有「进总目 / 不进目」及「列入目录」开关，编译器固定执行「卷首不入总目，正文 / 谱系 / 附录全部入总目」。
- 修复分区容器点击冒泡清空选人状态的问题，并新增 `LineageMemberPickerModal`，支持在谱系卡片上直接点击弹窗选择起始族人与结束族人。

## 2026-12-24 修订：删除级联清理、禁止静默回退与删除前影响提示

- 删除谱文、谱系或族人时，服务端同一事务内通过 `pruneDeletedBookSectionRefs` 级联清理本家族所有谱书 `book.sections`（同步维护 `volumes` 与四段镜像、保留空章节、递增 `book.version`）：
  - 删谱文：移除引用该谱文的 `article` 节点。
  - 删谱系：移除引用该谱系的 `lineage` 节点。
  - 删族人：若命中 `endMemberId`，清空 `endMemberId`/`endMemberName` 并将 `descendantScope` 回退为 `'all'`；`startMemberId` 保持原值以维持 Schema 合法。
- 历史 `book_edition` 快照保持不可变，不随源内容删除被篡改。
- 前端删除谱文 / 谱系 / 族人后同步失效 `booksKeys`（删谱系同步失效 `articlesKeys`）；删除谱文 / 谱系前通过 `ConfirmDialog` 提示被引用的谱书名称。
- 编译与巡检兜底：`bookCompiler.ts` 对缺失谱文直接跳过（不再输出虚假占位正文页）；`bookLineageOrdering.ts` 找不到 `startMemberId` 时返回空结果（禁止静默回退到 `allPersons[0]`）；`bookArticleAudit.ts` 扩展巡检 `lineage_missing` / `start_member_missing` / `end_member_missing`。
