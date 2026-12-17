# ADR-0106: 谱书自定义分卷目录与一键模板

- **状态**: 已被 ADR-0108 替代
- **日期**: 2026-12-17
- **相关**: `packages/shared/src/schemas.ts`, `packages/shared/src/bookDefaults.ts`, `apps/web/src/features/books/domain/bookCatalog.ts`, `apps/web/src/features/books/bookCompiler.ts`, `apps/web/src/features/books/components/BookCatalogWorkbench.tsx`, `apps/web/src/features/books/components/CatalogSection.tsx`, `apps/web/src/features/books/components/CatalogVolumeBar.tsx`, `GLOSSARY.md`

## 背景

此前谱书目录编排固定为三段不可修改的硬编码分节（`preface` 卷首、`body` 正文、`appendix` 卷末），用户既无法新增/重命名/重排/删除分卷，也无法表达真实修谱中常见的多卷体例（如「卷首 + 卷一 源流与规制 + 卷二 祠堂・茔墓・大事记 + 卷三 世系图 + 卷四 世系行传 + 卷五 人物志与艺文 + 卷六 丛录・外编・纪实・余庆 + 卷末 索引」）。同时，同一谱系分支在纸本多卷宗谱中常需要按卷拆分呈现（例如一卷仅出吊线图、一卷仅出谱系表、卷末仅出检索表）。

## 决策

1. **自定义有序分卷模型（零数据库迁移）**：
   - 在 `BookSectionsSchema`（`book.sections` jsonb）中新增可选的 `volumes: CatalogVolume[]`（每卷含 `id / title / collapsed / items`），作为目录编排与编译的唯一真相源；保留 `preface / body / lineage / appendix` 四个旧键与现有接口完全兼容，无需数据库 Schema 变更。
   - 历史谱书（无 `volumes` 字段）在读路径 `normalizeBookCatalogSections` 中无损自动迁移为三卷可编辑结构（`卷首 / 正文 / 卷末`，并将残留 `lineage.items` 归并入 `正文`）。
   - 每卷均支持自由混排谱文（单篇/整夹）、谱系分支、系统活数据块与子编章，且支持同一谱系分支跨卷多次添加并独立勾选 `检索表 / 吊线图 / 谱系表`。

2. **默认骨架与一键套用分卷模板**：
   - 新建谱书默认生成「精简三卷本」（`卷首`、`卷一 正文`、`卷末`），所有卷名均可内联编辑。
   - 目录工作台提供「新增卷」与「套用模板」工具栏（`CatalogVolumeBar`），内置两套可编辑模板：
     - **传统八卷宗谱**（8 卷）：`卷首`、`卷一 源流与规制`、`卷二 祠堂・茔墓・大事记`、`卷三 世系图`、`卷四 世系行传`、`卷五 人物志与艺文`、`卷六 丛录・外编・纪实・余庆`、`卷末 索引`；
     - **精简三卷本**（3 卷）：`卷首`、`卷一 正文`、`卷末`。
   - 已有条目时套用模板或删除非空分卷前弹出确认对话框；至少保留一卷，防止目录被清空至无卷。

3. **成书编译、总目录与眉题联动**：
   - `总目录（TOC）` 固定生成于「扉页/版权页」之后、第一卷之前。
   - `compileBookEdition` 按 `volumes` 顺序编译全部非空分卷：每卷标题自动生成一级总目录项（`level: 1`），并作为卷内各页默认眉题（`eyebrowTitle`）；卷内编章、谱文、系统块与谱系子表生成二级目录项（`level: 2`）。

## 范围边界

本次仅聚焦「自定义分卷目录骨架 + 历史兼容迁移 + 模板套用 + 编译器/总目录联动」；祖墓二维码、单人传记字数上限、余庆录留白页、全书拼音人名索引等印刷内容增强留待后续独立任务处理。
